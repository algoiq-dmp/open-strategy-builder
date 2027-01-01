import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnprocessableEntityException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { buildKuberAlphaServiceHeadersFromEnv } from '../../common/service-auth/service-auth';
import {
  buildCanonicalEnvelope,
  canonicalJson,
  sha256Hex,
} from '../strategies/canonical-strategy';

export type SyncOutboxStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'DEAD_LETTER';

export interface SyncClientConfig {
  baseUrl: string;
  username: string;
  password: string;
}

export interface SyncOutcome {
  status: number;
  body: any;
}

export interface SyncProcessSummary {
  processed: number;
  sent: number;
  failed: number;
  deadLetter: number;
  skipped: number;
}

export const DEFAULT_SYNC_MAX_ATTEMPTS = 5;
export const MAX_SYNC_BACKOFF_SECONDS = 300;

/** Exponential backoff (seconds) after the given number of failed attempts. */
export function computeBackoffSeconds(attempts: number): number {
  const n = Math.max(0, Math.floor(attempts));
  return Math.min(MAX_SYNC_BACKOFF_SECONDS, Math.pow(2, n));
}

/** HTTP status classification for the sync worker. */
export function classifyImportStatus(status: number): 'SUCCESS' | 'RETRYABLE' | 'PERMANENT' {
  if (status >= 200 && status < 300) return 'SUCCESS';
  if (status === 408 || status === 425 || status === 429 || status >= 500) return 'RETRYABLE';
  return 'PERMANENT';
}

/** Next immutable patch version for conflict remediation (e.g. 1.1.0 -> 1.1.1). */
export function bumpPatchVersion(version?: string | null): string {
  const raw = String(version ?? '').trim();
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(raw);
  if (match) {
    return `${Number(match[1])}.${Number(match[2])}.${Number(match[3]) + 1}`;
  }
  return `${raw || '1.0.0'}.1`;
}

export function normalizeHash(hash?: string | null): string {
  if (!hash) return '';
  const h = String(hash).trim().toLowerCase();
  return h.startsWith('sha256:') ? h.slice('sha256:'.length) : h;
}

/**
 * T-18 / R-12: service-to-service HMAC headers matching Kuber Alpha
 * ServiceAuthMiddleware: canonical = METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce.
 * Returns null when no service secret is configured (legacy JWT path remains).
 */
export function buildKuberAlphaServiceHeaders(
  env: NodeJS.ProcessEnv,
  method: string,
  path: string,
  rawBody: string,
  nowMs: number = Date.now(),
): Record<string, string> | null {
  // Shared implementation in common/service-auth keeps the exact legacy
  // canonical string/header behaviour used by existing sync/reconcile callers.
  return buildKuberAlphaServiceHeadersFromEnv(env, method, path, rawBody, nowMs);
}

/**
 * Wave 3 (R-11): transactional outbox worker + Kuber Alpha reconciliation client.
 *
 * Outbox rows are written on strategy save and retried with exponential backoff;
 * duplicates are suppressed by UNIQUE(strategyId, snapshotHash, eventType), and the
 * same outbox id is sent as Idempotency-Key so Kuber Alpha can replay its stored
 * import result safely. Permanent 4xx responses go straight to DEAD_LETTER.
 */
@Injectable()
export class StrategySyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StrategySyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private cachedToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  onModuleInit() {
    if (process.env.VITEST || process.env.STRATEGY_SYNC_WORKER_ENABLED === 'false') return;
    const interval = Math.max(2000, Number(process.env.STRATEGY_SYNC_INTERVAL_MS || 15000));
    this.timer = setInterval(() => {
      void this.processPendingSafe();
    }, interval);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async processPendingSafe() {
    if (this.running) return;
    this.running = true;
    try {
      await this.processPending();
    } catch (error) {
      this.logger.warn(`Strategy sync worker tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.running = false;
    }
  }

  /** Build and enqueue a canonical definition push for a strategy (idempotent). */
  async enqueueStrategy(strategyId: string, eventType = 'STRATEGY_SAVED', exportedBy?: string | null) {
    const strategy = await this.db.strategy.findUnique({
      where: { id: strategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');

    const template = await this.db.strategyRuleTemplate?.findFirst({
      where: { baseStrategyId: strategyId },
      orderBy: { configVersion: 'desc' },
      select: { templateCode: true, riskConfig: true },
    });
    const { envelope, errors } = buildCanonicalEnvelope({
      strategy,
      legs: strategy.legs ?? [],
      template: template ?? null,
      exportedBy: exportedBy ?? 'strategy-sync-outbox',
    });
    if (!envelope) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'CANONICAL_EXPORT_INVALID',
        message: 'Strategy cannot be enqueued for Kuber Alpha sync',
        details: errors,
      });
    }

    const snapshotHash = envelope.snapshotHash;
    const definitionVersion = String(envelope.definition?.strategyVersion ?? '0.0.0');
    const payloadHash = sha256Hex(canonicalJson(envelope));
    const existing = await this.db.strategySyncOutbox.findUnique({
      where: {
        strategyId_snapshotHash_eventType: { strategyId, snapshotHash, eventType },
      },
    });
    let row = existing;
    if (!existing) {
      row = await this.db.strategySyncOutbox.create({
        data: {
          strategyId,
          definitionVersion,
          snapshotHash,
          eventType,
          payload: envelope as any,
          payloadHash,
          status: 'PENDING',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      });
    }
    await this.db.strategyImportLink.upsert({
      where: { strategyId },
      create: {
        strategyId,
        lastSnapshotHash: snapshotHash,
        lastImportStatus: 'PENDING',
      },
      update: {
        lastSnapshotHash: snapshotHash,
        lastImportStatus: 'PENDING',
        lastError: null,
        lastErrorCode: null,
      },
    });
    return row;
  }

  async listStatus(limit = 100) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const [outbox, links] = await Promise.all([
      this.db.strategySyncOutbox.findMany({
        orderBy: { createdAt: 'desc' },
        take,
        select: {
          id: true,
          strategyId: true,
          definitionVersion: true,
          snapshotHash: true,
          payloadHash: true,
          eventType: true,
          status: true,
          attempts: true,
          lastError: true,
          lastErrorCode: true,
          nextAttemptAt: true,
          sentAt: true,
          createdAt: true,
          updatedAt: true,
          strategy: { select: { name: true } },
        },
      }),
      this.db.strategyImportLink.findMany({
        orderBy: { updatedAt: 'desc' },
        take,
        // Sprint 6 payload trim: explicit select matches the readiness read-model
        // contract and avoids returning any extra columns.
        select: {
          id: true, strategyId: true, kuberAlphaStrategyId: true, kuberAlphaVersion: true,
          kuberAlphaMasterId: true, importId: true, lastSnapshotHash: true, lastImportStatus: true,
          lastImportedVersion: true, lastSyncedAt: true, lastErrorCode: true, lastError: true,
          createdAt: true, updatedAt: true,
          strategy: { select: { name: true } },
        },
      }),
    ]);
    const summary = {
      pending: 0,
      processing: 0,
      sent: 0,
      failed: 0,
      deadLetter: 0,
    };
    for (const row of outbox) {
      if (row.status === 'PENDING') summary.pending += 1;
      else if (row.status === 'PROCESSING') summary.processing += 1;
      else if (row.status === 'SENT') summary.sent += 1;
      else if (row.status === 'FAILED') summary.failed += 1;
      else if (row.status === 'DEAD_LETTER') summary.deadLetter += 1;
    }
    // Current per-strategy state (latest outbox row by createdAt) so resolved
    // historical dead-letter rows do not make the live status look failed.
    const currentSummary = { pending: 0, processing: 0, sent: 0, failed: 0, deadLetter: 0 };
    const latestByStrategy = new Set<string>();
    for (const row of outbox) {
      if (latestByStrategy.has(row.strategyId)) continue;
      latestByStrategy.add(row.strategyId);
      if (row.status === 'PENDING') currentSummary.pending += 1;
      else if (row.status === 'PROCESSING') currentSummary.processing += 1;
      else if (row.status === 'SENT') currentSummary.sent += 1;
      else if (row.status === 'FAILED') currentSummary.failed += 1;
      else if (row.status === 'DEAD_LETTER') currentSummary.deadLetter += 1;
    }
    return { generatedAt: new Date().toISOString(), summary, currentSummary, outbox, links };
  }

  async retryOutbox(id: string) {
    const row = await this.db.strategySyncOutbox.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Sync outbox entry not found');
    const updated = await this.db.strategySyncOutbox.update({
      where: { id },
      data: {
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
        lastErrorCode: null,
      },
    });
    await this.db.strategyImportLink
      ?.update({
        where: { strategyId: updated.strategyId },
        data: { lastImportStatus: 'PENDING', lastError: null, lastErrorCode: null },
      })
      .catch(() => undefined);
    return updated;
  }

  /**
   * Sprint 2: remediate permanent STRATEGY_VERSION_CONFLICT dead-letter rows.
   *
   * Kuber Alpha stores immutable strategy definitions per (strategyId, version);
   * re-importing different content under the same version is refused. For each
   * strategy whose latest outbox row is dead-lettered for that reason, bump the
   * strategy patch version inside a transaction with an append-only snapshot +
   * audit, then enqueue a fresh canonical outbox row. Dry-run by default; the
   * old dead-letter row is retained as history.
   */
  async remediateVersionConflicts(opts: { apply?: boolean; strategyIds?: string[]; actorId?: string | null } = {}) {
    const apply = Boolean(opts.apply);
    const filterIds = Array.isArray(opts.strategyIds) && opts.strategyIds.length > 0
      ? new Set(opts.strategyIds.map(String))
      : null;
    const strategies = await this.db.strategy.findMany({
      where: filterIds ? { id: { in: Array.from(filterIds) } } : undefined,
      include: { legs: { orderBy: { legNumber: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    const outbox = await this.db.strategySyncOutbox.findMany({ orderBy: { createdAt: 'desc' } });
    const latestByStrategy = new Map<string, any>();
    for (const row of outbox) {
      if (!latestByStrategy.has(row.strategyId)) latestByStrategy.set(row.strategyId, row);
    }
    const results: any[] = [];
    for (const strategy of strategies) {
      const latest = latestByStrategy.get(strategy.id);
      if (!latest || latest.status !== 'DEAD_LETTER' || String(latest.lastErrorCode || '') !== 'STRATEGY_VERSION_CONFLICT') {
        results.push({
          strategyId: strategy.id,
          status: 'SKIPPED',
          reason: !latest
            ? 'NO_OUTBOX'
            : `LATEST_OUTBOX_${latest.status}${latest.lastErrorCode ? `:${latest.lastErrorCode}` : ''}`,
          currentVersion: strategy.version,
          nextVersion: null,
        });
        continue;
      }
      const currentVersion = String(strategy.version || '0.0.0');
      const nextVersion = bumpPatchVersion(currentVersion);
      if (!apply) {
        results.push({
          strategyId: strategy.id,
          status: 'PLANNED',
          currentVersion,
          nextVersion,
          deadLetterOutboxId: latest.id,
        });
        continue;
      }
      try {
        await this.db.$transaction(async (tx: any) => {
          const fresh = await tx.strategy.findUnique({
            where: { id: strategy.id },
            include: { legs: { orderBy: { legNumber: 'asc' } } },
          });
          if (!fresh) throw new Error('Strategy disappeared during version remediation');
          const latestSnapshot = await tx.strategyVersion.findFirst({
            where: { strategyId: strategy.id },
            orderBy: { version: 'desc' },
          });
          const nextSnapshotVersion = Number(latestSnapshot?.version || 0) + 1;
          const updatedRow = await tx.strategy.update({
            where: { id: strategy.id },
            data: { version: nextVersion },
            include: { dna: true, legs: { orderBy: { legNumber: 'asc' } } },
          });
          const { versions: _versions, ...rest } = updatedRow as Record<string, any>;
          await tx.strategyVersion.create({
            data: {
              strategyId: strategy.id,
              version: nextSnapshotVersion,
              snapshot: {
                ...rest,
                snapshotSchemaVersion: 2,
                snapshottedAt: new Date().toISOString(),
              } as any,
              changes: `Version bumped ${currentVersion} -> ${nextVersion} for Kuber Alpha sync conflict remediation (dead-letter outbox ${latest.id})`,
              createdBy: opts.actorId || 'SYSTEM_SYNC_REMEDIATION',
            },
          });
          await tx.auditLog.create({
            data: {
              strategyId: strategy.id,
              action: 'strategy.version_bumped_for_sync',
              field: 'version',
              newValue: JSON.stringify({
                previousVersion: currentVersion,
                nextVersion,
                deadLetterOutboxId: latest.id,
                deadLetterErrorCode: latest.lastErrorCode,
                actor: opts.actorId || null,
              }),
              userId: opts.actorId || null,
            },
          }).catch(() => undefined);
        }, { timeout: 30_000 });
        let newOutbox: any = null;
        let enqueueError: string | null = null;
        try {
          newOutbox = await this.enqueueStrategy(strategy.id, 'STRATEGY_SAVED', opts.actorId || 'sync-version-remediation');
        } catch (error: any) {
          enqueueError = error?.message || String(error);
        }
        results.push({
          strategyId: strategy.id,
          status: enqueueError ? 'BUMPED_ENQUEUE_FAILED' : 'BUMPED',
          currentVersion,
          nextVersion,
          deadLetterOutboxId: latest.id,
          newOutboxId: newOutbox?.id ?? null,
          newOutboxVersion: newOutbox?.definitionVersion ?? null,
          newOutboxStatus: newOutbox?.status ?? null,
          enqueueError,
        });
      } catch (error: any) {
        results.push({
          strategyId: strategy.id,
          status: 'ERROR',
          currentVersion,
          nextVersion,
          deadLetterOutboxId: latest.id,
          error: error?.message || String(error),
        });
      }
    }
    const active = results.filter((r) => ['PLANNED', 'BUMPED', 'BUMPED_ENQUEUE_FAILED', 'ERROR'].includes(r.status));
    return {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      generatedAt: new Date().toISOString(),
      totalConsidered: strategies.length,
      conflictsFound: active.length,
      planned: results.filter((r) => r.status === 'PLANNED').length,
      bumped: results.filter((r) => r.status === 'BUMPED').length,
      skipped: results.filter((r) => r.status === 'SKIPPED').length,
      errors: results.filter((r) => r.status === 'ERROR' || r.status === 'BUMPED_ENQUEUE_FAILED').length,
      results,
    };
  }

  private getClientConfig(): SyncClientConfig {
    const baseUrl = process.env.KUBER_ALPHA_BASE_URL?.trim() || '';
    const username = process.env.KUBER_ALPHA_USERNAME?.trim() || '';
    const password = process.env.KUBER_ALPHA_PASSWORD?.trim() || '';
    if (!baseUrl || !username || !password) {
      throw new ServiceUnavailableException(
        'KUBER_ALPHA_BASE_URL, KUBER_ALPHA_USERNAME and KUBER_ALPHA_PASSWORD are required for Strategy Factory sync/outbox worker.',
      );
    }
    if (!/^https?:\/\//i.test(baseUrl)) {
      throw new ServiceUnavailableException('KUBER_ALPHA_BASE_URL must be an absolute http(s) URL.');
    }
    return { baseUrl: baseUrl.replace(/\/+$/, ''), username, password };
  }

  private syncTimeoutMs(): number {
    const configured = Number(process.env.STRATEGY_SYNC_TIMEOUT_MS ?? 15000);
    return Number.isFinite(configured) && configured > 0 ? Math.min(configured, 120000) : 15000;
  }

  private async timedFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.syncTimeoutMs());
    timer.unref?.();
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private async login(cfg: SyncClientConfig, force = false): Promise<string> {
    if (!force && this.cachedToken && this.cachedToken.expiresAt > Date.now() + 5000) {
      return this.cachedToken.value;
    }
    const res = await this.timedFetch(`${cfg.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ Username: cfg.username, Password: cfg.password }),
    });
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    const token = body?.token || body?.Token;
    if (!res.ok || !token) {
      throw new Error(`Kuber Alpha login failed (HTTP ${res.status})`);
    }
    let expiresAt = Date.now() + 10 * 60 * 1000;
    try {
      const parts = String(token).split('.');
      if (parts.length > 1) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        if (typeof payload.exp === 'number') expiresAt = payload.exp * 1000;
      }
    } catch {
      /* keep conservative default */
    }
    this.cachedToken = { value: String(token), expiresAt };
    return this.cachedToken.value;
  }

  private async postImport(cfg: SyncClientConfig, outbox: any): Promise<SyncOutcome> {
    const path = '/api/v1/strategy-imports';
    const rawBody = JSON.stringify(outbox.payload);
    const serviceHeaders = buildKuberAlphaServiceHeaders(process.env, 'POST', path, rawBody);
    let res: Response;
    if (serviceHeaders) {
      // Service identity (T-18): HMAC-signed request, no human JWT needed.
      res = await this.timedFetch(`${cfg.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...serviceHeaders,
          'Idempotency-Key': String(outbox.id),
          'X-Correlation-Id': `sf-sync-${outbox.id}`,
        },
        body: rawBody,
      });
    } else {
      const send = async (token: string) =>
        this.timedFetch(`${cfg.baseUrl}${path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'Idempotency-Key': String(outbox.id),
            'X-Correlation-Id': `sf-sync-${outbox.id}`,
          },
          body: rawBody,
        });
      let token = await this.login(cfg);
      res = await send(token);
      if (res.status === 401) {
        token = await this.login(cfg, true);
        res = await send(token);
      }
    }
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: res.status, body };
  }

  async processPending(limit = 20): Promise<SyncProcessSummary> {
    const summary: SyncProcessSummary = { processed: 0, sent: 0, failed: 0, deadLetter: 0, skipped: 0 };
    const cfg = this.getClientConfig();
    const maxAttempts = Math.max(1, Number(process.env.STRATEGY_SYNC_MAX_ATTEMPTS || DEFAULT_SYNC_MAX_ATTEMPTS));
    const now = new Date();
    const leaseTimeoutMsRaw = Number(process.env.STRATEGY_SYNC_PROCESSING_TIMEOUT_MS ?? 120000);
    const leaseTimeoutMs =
      Number.isFinite(leaseTimeoutMsRaw) && leaseTimeoutMsRaw > 0
        ? Math.min(leaseTimeoutMsRaw, 3_600_000)
        : 120000;
    const staleBefore = new Date(now.getTime() - leaseTimeoutMs);
    const candidates = await this.db.strategySyncOutbox.findMany({
      where: {
        OR: [
          { status: 'PENDING', nextAttemptAt: { lte: now } },
          { status: 'FAILED', nextAttemptAt: { lte: now } },
          // Reclaim rows abandoned in PROCESSING by a crash/restart/hung fetch.
          { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
        ],
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: Math.min(Math.max(limit, 1), 200),
    });

    for (const row of candidates) {
      const claimWhere =
        row.status === 'PROCESSING'
          ? { id: row.id, status: 'PROCESSING', updatedAt: { lt: staleBefore } }
          : { id: row.id, status: row.status };
      const claimed = await this.db.strategySyncOutbox.updateMany({
        where: claimWhere,
        data: { status: 'PROCESSING', updatedAt: new Date() },
      });
      if (claimed.count === 0) {
        summary.skipped += 1;
        continue;
      }
      summary.processed += 1;
      let outcome: SyncOutcome | null = null;
      let errorCode = '';
      let errorMessage = '';
      try {
        outcome = await this.postImport(cfg, row);
      } catch (error) {
        errorCode = 'SYNC_TRANSPORT_ERROR';
        errorMessage = (error as Error)?.message || String(error);
      }

      const attempts = Number(row.attempts || 0) + 1;
      const finishNow = new Date();
      if (outcome && classifyImportStatus(outcome.status) === 'SUCCESS') {
        const body = outcome.body ?? {};
        const status = String(body.status || 'IMPORTED').toUpperCase() === 'DUPLICATE' ? 'DUPLICATE' : 'IMPORTED';
        const definition = body.definition ?? row.payload?.definition ?? {};
        const kaStrategyId = String(definition.strategyId ?? row.payload?.definition?.strategyId ?? row.strategyId);
        const kaVersion = String(definition.strategyVersion ?? row.payload?.definition?.strategyVersion ?? row.definitionVersion);
        await this.db.strategySyncOutbox.update({
          where: { id: row.id },
          data: {
            status: 'SENT',
            attempts,
            sentAt: finishNow,
            lastError: null,
            lastErrorCode: null,
          },
        });
        await this.db.strategyImportLink.upsert({
          where: { strategyId: row.strategyId },
          create: {
            strategyId: row.strategyId,
            kuberAlphaStrategyId: kaStrategyId,
            kuberAlphaVersion: kaVersion,
            importId: body.importId ?? body.requestId ?? null,
            lastSnapshotHash: row.snapshotHash,
            lastImportStatus: status,
            lastImportedVersion: kaVersion,
            lastSyncedAt: finishNow,
          },
          update: {
            kuberAlphaStrategyId: kaStrategyId,
            kuberAlphaVersion: kaVersion,
            importId: body.importId ?? body.requestId ?? null,
            lastSnapshotHash: row.snapshotHash,
            lastImportStatus: status,
            lastImportedVersion: kaVersion,
            lastSyncedAt: finishNow,
            lastError: null,
            lastErrorCode: null,
          },
        });
        // Master Risk Governance two-way sync: persist Kuber Alpha's independent
        // validation result (Accepted / Rejected / Pending Approval / Validation Failed /
        // Approved for Live Activation) against the Strategy Factory strategy.
        const riskGovernanceResult = body.riskGovernance ?? body.report ?? null;
        if (riskGovernanceResult && this.db.strategy?.update) {
          try {
            const strategyRow = await this.db.strategy.findUnique({ where: { id: row.strategyId } }).catch(() => null);
            if (strategyRow) {
              const kaStatus = String(riskGovernanceResult.status || riskGovernanceResult.decision || '').toUpperCase();
              // Two-way sync: a strategy previously marked READY_FOR_KUBER_ALPHA must be downgraded back to
              // APPROVED (Strategy Factory approval retained, Kuber Alpha readiness revoked) when Kuber Alpha
              // later reports REJECTED / VALIDATION_FAILED / PENDING_APPROVAL / ACCEPTED.
              const kaNotLiveReady = ['REJECTED', 'VALIDATION_FAILED', 'PENDING_APPROVAL', 'ACCEPTED'].includes(kaStatus);
              const nextStatus =
                kaStatus === 'APPROVED_FOR_LIVE_ACTIVATION'
                  ? 'READY_FOR_KUBER_ALPHA'
                  : strategyRow.riskGovernanceStatus === 'READY_FOR_KUBER_ALPHA' && kaNotLiveReady
                    ? 'APPROVED'
                    : strategyRow.riskGovernanceStatus;
              await this.db.strategy.update({
                where: { id: row.strategyId },
                data: {
                  kuberAlphaRiskValidation: riskGovernanceResult as any,
                  kuberAlphaRiskValidatedAt: finishNow,
                  ...(nextStatus !== strategyRow.riskGovernanceStatus ? { riskGovernanceStatus: nextStatus } : {}),
                },
              });
            }
          } catch {
            /* two-way status sync is best-effort after a successful import */
          }
        }
        summary.sent += 1;
        continue;
      }

      const classification = outcome ? classifyImportStatus(outcome.status) : 'RETRYABLE';
      if (outcome) {
        errorCode = String(outcome.body?.error?.code || `HTTP_${outcome.status}`);
        errorMessage = String(outcome.body?.error?.message || outcome.body?.message || `HTTP ${outcome.status}`);
      }
      const permanent = classification === 'PERMANENT';
      const deadLetter = permanent || attempts >= maxAttempts;
      const nextAttemptAt = deadLetter
        ? finishNow
        : new Date(finishNow.getTime() + computeBackoffSeconds(attempts) * 1000);
      await this.db.strategySyncOutbox.update({
        where: { id: row.id },
        data: {
          status: deadLetter ? 'DEAD_LETTER' : 'FAILED',
          attempts,
          nextAttemptAt,
          lastError: errorMessage,
          lastErrorCode: errorCode,
        },
      });
      await this.db.strategyImportLink.upsert({
        where: { strategyId: row.strategyId },
        create: {
          strategyId: row.strategyId,
          lastSnapshotHash: row.snapshotHash,
          lastImportStatus: 'FAILED',
          lastErrorCode: errorCode,
          lastError: errorMessage,
        },
        update: {
          lastSnapshotHash: row.snapshotHash,
          lastImportStatus: deadLetter ? 'DEAD_LETTER' : 'FAILED',
          lastErrorCode: errorCode,
          lastError: errorMessage,
        },
      });
      if (deadLetter) summary.deadLetter += 1;
      else summary.failed += 1;
    }
    return summary;
  }

  /** R-11: push expected hashes to Kuber Alpha and report drift without overwriting ACTIVE versions. */
  async reconcileWithKuberAlpha(limit = 200) {
    const cfg = this.getClientConfig();
    const links = await this.db.strategyImportLink.findMany({
      orderBy: { updatedAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 200, 1), 1000),
    });
    const items = links
      .filter((l: any) => l.kuberAlphaStrategyId && (l.kuberAlphaVersion || l.lastImportedVersion))
      .map((l: any) => ({
        strategyId: l.kuberAlphaStrategyId,
        version: l.kuberAlphaVersion || l.lastImportedVersion,
        snapshotHash: l.lastSnapshotHash || undefined,
      }));
    const reconcilePath = '/api/v1/strategy-sync/reconcile';
    const reconcileBody = JSON.stringify({ source: 'STRATEGY_FACTORY', items });
    const serviceHeaders = buildKuberAlphaServiceHeaders(process.env, 'POST', reconcilePath, reconcileBody);
    let res: Response;
    if (serviceHeaders) {
      res = await this.timedFetch(`${cfg.baseUrl}${reconcilePath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...serviceHeaders },
        body: reconcileBody,
      });
    } else {
      const token = await this.login(cfg);
      res = await this.timedFetch(`${cfg.baseUrl}${reconcilePath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: reconcileBody,
      });
    }
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      throw new ServiceUnavailableException(
        `Kuber Alpha reconciliation failed (HTTP ${res.status}): ${body?.error?.message || body?.message || 'no detail'}`,
      );
    }
    const drifts: any[] = Array.isArray(body?.items) ? body.items : [];
    const driftByKey = new Map<string, string>();
    for (const d of drifts) {
      const key = `${d.strategyId}||${d.version}`;
      driftByKey.set(key, `${d.driftType}: ${d.message}`);
    }
    const now = new Date();
    const updatedLinks: any[] = [];
    for (const l of links) {
      const kaId = l.kuberAlphaStrategyId;
      const ver = l.kuberAlphaVersion || l.lastImportedVersion;
      if (!kaId || !ver) continue;
      const drift = driftByKey.get(`${kaId}||${ver}`);
      if (drift) {
        updatedLinks.push(
          await this.db.strategyImportLink.update({
            where: { strategyId: l.strategyId },
            data: { lastImportStatus: 'DRIFT', lastErrorCode: 'SYNC_DRIFT', lastError: drift },
          }),
        );
      } else if (l.lastImportStatus === 'DRIFT') {
        updatedLinks.push(
          await this.db.strategyImportLink.update({
            where: { strategyId: l.strategyId },
            data: { lastImportStatus: 'IMPORTED', lastErrorCode: null, lastError: null, lastSyncedAt: now },
          }),
        );
      }
    }
    return {
      success: true,
      generatedAt: now.toISOString(),
      expectedCount: items.length,
      driftCount: body?.driftCount ?? drifts.length,
      clean: body?.clean ?? drifts.length === 0,
      items: drifts,
      updatedLinks: updatedLinks.length,
      kuberAlpha: body,
    };
  }
}
