import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { buildServiceAuthHeaders } from '../../common/service-auth/service-auth';
import {
  buildCanonicalEnvelope,
  canonicalJson,
  sha256Hex,
} from '../../common/canonical-strategy/canonical-strategy';
import {
  assertRouteAConfigOrThrow,
  buildRouteAHealthReport,
  canonicalStrategyIdMatchesOwner,
  isValidCanonicalStrategyId,
  isValidOwnerSubLogin,
  loadRouteAConfig,
  normalizeOwnerSubLogin,
  toPublicRouteAConfig,
  validateRouteAConfig,
  type RouteAConfig,
} from './route-a.config';
import {
  resolveRouteAApprovalContext,
  type RouteAApprovalStatus,
} from './route-a-approval';

export const ROUTE_A_PUSH_MAX_ATTEMPTS = 5;
export const ROUTE_A_PUSH_MAX_BACKOFF_SECONDS = 300;

export type RouteACanonicalPushOutboxStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SENT'
  | 'ACK_PENDING'
  | 'ACK_REJECTED'
  | 'FAILED'
  | 'DEAD_LETTER';

export interface RouteACanonicalPushSummary {
  processed: number;
  sent: number;
  pendingAck: number;
  rejected: number;
  failed: number;
  deadLetter: number;
  skipped: number;
}

export interface RouteACanonicalPushPacket {
  externalStrategyId: string;
  ownerSubLogin: string;
  sourceId: string | null;
  approvalStatus: RouteAApprovalStatus;
  approvalEvidenceRef: string | null;
  operation: 'POST' | 'PUT';
  definitionVersion: string;
  definitionSha256: string;
  fingerprint: string;
  effectiveFromUtc: string;
  payload: Record<string, any>;
  payloadHash: string;
  configHash: string;
  approvalId: string | null;
}

export function buildExternalStrategyId(strategyId: string): string {
  return `SF-STRAT-${String(strategyId).trim()}`;
}

export function computeRouteAFingerprint(
  version: string,
  definitionSha256: string,
  definitionCanonicalJson: string,
): string {
  return sha256Hex(`${version}|${definitionSha256}|${definitionCanonicalJson}`);
}

export function routeAPushBackoffSeconds(attempts: number): number {
  const n = Math.max(0, Math.floor(Number(attempts) || 0));
  return Math.min(ROUTE_A_PUSH_MAX_BACKOFF_SECONDS, Math.pow(2, n));
}

export function classifyS6HttpStatus(status: number): 'SUCCESS' | 'RETRYABLE' | 'PERMANENT' {
  if (status >= 200 && status < 300) return 'SUCCESS';
  if (status === 408 || status === 425 || status === 429 || status >= 500) return 'RETRYABLE';
  return 'PERMANENT';
}

/**
 * Pure builder for the frozen S6 `strategy-factory-push-v1` request body.
 * Only the exact allowed root properties are emitted; null optionals are omitted.
 */
export function buildRouteACanonicalPushPayload(input: {
  externalStrategyId: string;
  ownerSubLogin: string;
  sourceId?: string | null;
  approvalStatus: RouteAApprovalStatus;
  approvalEvidenceRef?: string | null;
  definition: Record<string, any>;
  strategyName: string;
  version: string;
  effectiveFromUtc: string;
  notes?: string | null;
}): {
  payload: Record<string, any>;
  definitionSha256: string;
  fingerprint: string;
  payloadHash: string;
} {
  const definitionCanonical = canonicalJson(input.definition);
  const definitionSha256 = sha256Hex(definitionCanonical);
  const version = String(input.version ?? '').trim() || '1.0.0';
  const payload: Record<string, any> = {
    externalStrategyId: input.externalStrategyId,
    name: input.strategyName,
    version,
    ownerSubLogin: input.ownerSubLogin,
    originModule: 'STRATEGY_FACTORY',
    ...(input.sourceId ? { sourceId: input.sourceId } : {}),
    approvalStatus: input.approvalStatus,
    ...(input.approvalEvidenceRef ? { approvalEvidenceRef: input.approvalEvidenceRef } : {}),
    canonicalDefinition: input.definition,
    definitionSha256,
    effectiveFromUtc: input.effectiveFromUtc,
    ...(input.notes ? { notes: input.notes } : {}),
  };
  return {
    payload,
    definitionSha256,
    fingerprint: computeRouteAFingerprint(version, definitionSha256, definitionCanonical),
    payloadHash: sha256Hex(canonicalJson(payload)),
  };
}

@Injectable()
export class RouteACanonicalPushService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RouteACanonicalPushService.name);
  private timer: NodeJS.Timeout | null = null;
  private reconcileTimer: NodeJS.Timeout | null = null;
  private running = false;
  private reconciling = false;

  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  onModuleInit() {
    // Fail closed when a flag is enabled with invalid config. When all flags are
    // off (default) this is a no-op and never affects existing startup.
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.canonicalPushEnabled) return;
    if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
    if (process.env.ROUTE_A_WORKER_DISABLED === 'true') return;
    this.timer = setInterval(() => {
      void this.processPendingSafe();
    }, config.pushIntervalMs);
    this.timer.unref?.();
    // Periodically reconcile ACK_PENDING outbox rows against the signed S6
    // status endpoint so pending external approvals resolve automatically.
    this.reconcileTimer = setInterval(() => {
      void this.reconcileAckPendingSafe();
    }, config.reconcileIntervalMs);
    this.reconcileTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    this.reconcileTimer = null;
  }

  private async processPendingSafe() {
    if (this.running) return;
    this.running = true;
    try {
      await this.processPending();
    } catch (error) {
      this.logger.warn(`Route A canonical push worker tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.running = false;
    }
  }

  private async reconcileAckPendingSafe() {
    if (this.reconciling) return;
    this.reconciling = true;
    try {
      await this.reconcileAckPending();
    } catch (error) {
      this.logger.warn(`Route A canonical ACK_PENDING reconcile tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.reconciling = false;
    }
  }

  /**
   * Automatic remote reconciliation for S6 ACK_PENDING rows. Reads the signed
   * status endpoint (never resends a push) and marks a row SENT only when the
   * remote reports the strategy as found with a valid, immutable canonical id.
   * Not-found or errors leave the row ACK_PENDING for a later retry.
   */
  async reconcileAckPending(limit = 20) {
    this.requireEnabled();
    const take = Math.min(Math.max(Number(limit) || 20, 1), 200);
    const rows = this.db.routeACanonicalPushOutbox?.findMany
      ? await this.db.routeACanonicalPushOutbox.findMany({
          where: { status: 'ACK_PENDING' },
          orderBy: { sentAt: 'asc' },
          take,
        })
      : [];
    const pendingRows = (Array.isArray(rows) ? rows : [])
      .filter((row: any) => row && row.status === 'ACK_PENDING')
      .slice(0, take);
    const results: Array<{ id: string; strategyId: string; ok: boolean; status: string; error?: string }> = [];
    let reconciled = 0;
    let pending = 0;
    let failed = 0;
    for (const row of pendingRows) {
      try {
        const refreshed = await this.refreshStatus(row.strategyId);
        const remote = refreshed?.remoteStatus ?? {};
        const canonicalStrategyId =
          remote?.canonicalStrategyId ??
          remote?.data?.canonicalStrategyId ??
          refreshed?.mapping?.canonicalStrategyId ??
          null;
        if (remote?.found === true && canonicalStrategyId) {
          const configVersion = remote?.configVersion ?? remote?.data?.configVersion ?? refreshed?.mapping?.configVersion ?? null;
          await this.db.routeACanonicalPushOutbox.update({
            where: { id: row.id },
            data: {
              status: 'SENT',
              ack: 'ACCEPTED',
              reasonCode: 'RECONCILED_REMOTE_STATUS',
              reasonMessage: 'Remote status reconciled as registered/acknowledged by Kuber Alpha.',
              canonicalStrategyId,
              ...(configVersion !== null && configVersion !== undefined ? { configVersion } : {}),
              ...(row.sentAt ? {} : { sentAt: new Date() }),
              lastError: null,
              lastErrorCode: null,
            },
          });
          reconciled += 1;
          results.push({ id: row.id, strategyId: row.strategyId, ok: true, status: 'SENT' });
        } else {
          pending += 1;
          results.push({ id: row.id, strategyId: row.strategyId, ok: true, status: 'ACK_PENDING' });
        }
      } catch (error) {
        failed += 1;
        const message = (error as Error)?.message || String(error);
        await this.db.routeACanonicalPushOutbox
          .update({
            where: { id: row.id },
            data: { lastError: message, lastErrorCode: 'ROUTE_A_RECONCILE_FAILED' },
          })
          .catch(() => undefined);
        results.push({ id: row.id, strategyId: row.strategyId, ok: false, status: 'ACK_PENDING', error: message });
      }
    }
    return {
      checked: pendingRows.length,
      reconciled,
      pending,
      failed,
      results,
    };
  }

  private requireEnabled(): RouteAConfig {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.canonicalPushEnabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_CANONICAL_PUSH_DISABLED',
        message: 'Canonical Strategy Push is disabled (ROUTE_A_CANONICAL_PUSH_ENABLED=false).',
      });
    }
    return config;
  }

  async getStatus(limit = 100) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const recentLimit = Math.min(take, 25);
    const config = loadRouteAConfig(process.env);
    const errors = validateRouteAConfig(process.env);
    const health = buildRouteAHealthReport(process.env);
    const [mappings, outbox, signalRows, returnRows, sourceEventRows, outboxGroups, signalGroups, returnGroups, sourceEventGroups, reconcileCandidatesCounted] = await Promise.all([
      this.db.routeAStrategyMapping?.findMany
        ? this.db.routeAStrategyMapping.findMany({
            orderBy: { updatedAt: 'desc' },
            take,
            include: { strategy: { select: { id: true, name: true, version: true, status: true } } },
          })
        : [],
      this.db.routeACanonicalPushOutbox?.findMany
        ? this.db.routeACanonicalPushOutbox.findMany({
            orderBy: { createdAt: 'desc' },
            take,
            select: {
              id: true,
              strategyId: true,
              externalStrategyId: true,
              operation: true,
              definitionVersion: true,
              definitionSha256: true,
              fingerprint: true,
              payloadHash: true,
              status: true,
              ack: true,
              reasonCode: true,
              reasonMessage: true,
              canonicalStrategyId: true,
              configVersion: true,
              idempotentReplay: true,
              attempts: true,
              nextAttemptAt: true,
              lastError: true,
              lastErrorCode: true,
              correlationId: true,
              sentAt: true,
              createdAt: true,
              updatedAt: true,
              strategy: { select: { name: true } },
            },
          })
        : [],
      this.db.routeASignalOutbox?.findMany
        ? this.db.routeASignalOutbox.findMany({
            orderBy: { createdAt: 'desc' },
            take: recentLimit,
            select: {
              id: true,
              signalId: true,
              strategyId: true,
              externalStrategyId: true,
              canonicalStrategyId: true,
              ownerSubLogin: true,
              sourceId: true,
              sourceType: true,
              signalType: true,
              status: true,
              routeARequestId: true,
              mainStatus: true,
              reasonCode: true,
              reasonMessage: true,
              attempts: true,
              latestStatus: true,
              latestStatusAt: true,
              filledQuantity: true,
              averagePrice: true,
              lastReturnSequence: true,
              latestReturnStatus: true,
              latestReturnAt: true,
              returnFeedback: true,
              createdAt: true,
              updatedAt: true,
              strategy: { select: { name: true } },
            },
          })
        : [],
      this.db.routeAReturnEvent?.findMany
        ? this.db.routeAReturnEvent.findMany({
            orderBy: { receivedAt: 'desc' },
            take: recentLimit,
            select: {
              id: true,
              eventId: true,
              eventType: true,
              sequence: true,
              occurredAtUtc: true,
              receivedAt: true,
              correlationId: true,
              signalId: true,
              routeARequestId: true,
              externalStrategyId: true,
              canonicalStrategyId: true,
              ownerSubLogin: true,
              sourceId: true,
              clientOrderId: true,
              vegaOrderId: true,
              tradeId: true,
              status: true,
              filledQuantity: true,
              averagePrice: true,
              reasonCode: true,
              reasonMessage: true,
              processingStatus: true,
              rejectionReason: true,
            },
          })
        : [],
      this.db.routeASourceEvent?.findMany
        ? this.db.routeASourceEvent.findMany({
            orderBy: { receivedAt: 'desc' },
            take: recentLimit,
            select: {
              id: true,
              sourceId: true,
              provider: true,
              sourceType: true,
              eventKey: true,
              externalStrategyId: true,
              direction: true,
              instrument: true,
              status: true,
              reasonCode: true,
              reasonMessage: true,
              strategyId: true,
              signalId: true,
              receivedAt: true,
              processedAt: true,
            },
          })
        : [],
      this.db.routeACanonicalPushOutbox?.groupBy
        ? this.db.routeACanonicalPushOutbox.groupBy({ by: ['status'], _count: { _all: true } })
        : null,
      this.db.routeASignalOutbox?.groupBy
        ? this.db.routeASignalOutbox.groupBy({ by: ['status'], _count: { _all: true } })
        : null,
      this.db.routeAReturnEvent?.groupBy
        ? this.db.routeAReturnEvent.groupBy({ by: ['processingStatus'], _count: { _all: true } })
        : null,
      this.db.routeASourceEvent?.groupBy
        ? this.db.routeASourceEvent.groupBy({ by: ['status'], _count: { _all: true } })
        : null,
      (async () => {
        const model = this.db.routeASignalOutbox;
        if (!model?.count) return null;
        try {
          const [unknown, failed, deadLetter, acceptedNoFeedback, pendingMainNoFeedback] = await Promise.all([
            model.count({ where: { status: 'UNKNOWN' } }),
            model.count({ where: { status: 'FAILED' } }),
            model.count({ where: { status: 'DEAD_LETTER' } }),
            model.count({ where: { status: 'ACCEPTED', latestReturnAt: null } }),
            model.count({ where: { status: 'PENDING_MAIN', latestReturnAt: null } }),
          ]);
          return [unknown, failed, deadLetter, acceptedNoFeedback, pendingMainNoFeedback]
            .reduce((sum, value) => sum + Number(value || 0), 0);
        } catch {
          return null;
        }
      })(),
    ]);

    const groupCount = (group: any): number =>
      typeof group?._count === 'number' ? group._count : Number(group?._count?._all ?? 0);
    const countRows = (groups: any[] | null, rows: any[], key: string): Record<string, number> => {
      const out: Record<string, number> = {};
      if (Array.isArray(groups)) {
        for (const g of groups) {
          const status = String(g?.[key] ?? '').toUpperCase();
          if (status) out[status] = (out[status] ?? 0) + groupCount(g);
        }
        return out;
      }
      for (const row of rows) {
        const status = String(row?.[key] ?? '').toUpperCase();
        if (status) out[status] = (out[status] ?? 0) + 1;
      }
      return out;
    };
    const outboxStatusCounts = countRows(outboxGroups, outbox as any[], 'status');
    const summary: Record<string, number> = {
      total: Object.values(outboxStatusCounts).reduce((a, b) => a + b, 0),
      pending: outboxStatusCounts.PENDING ?? 0,
      processing: outboxStatusCounts.PROCESSING ?? 0,
      sent: outboxStatusCounts.SENT ?? 0,
      ackPending: outboxStatusCounts.ACK_PENDING ?? 0,
      ackRejected: outboxStatusCounts.ACK_REJECTED ?? 0,
      failed: outboxStatusCounts.FAILED ?? 0,
      deadLetter: outboxStatusCounts.DEAD_LETTER ?? 0,
    };
    const signalStatusCounts = countRows(signalGroups, signalRows as any[], 'status');
    const signalSummary = {
      total: Object.values(signalStatusCounts).reduce((a, b) => a + b, 0),
      pending: signalStatusCounts.PENDING ?? 0,
      processing: signalStatusCounts.PROCESSING ?? 0,
      accepted: signalStatusCounts.ACCEPTED ?? 0,
      pendingMain: signalStatusCounts.PENDING_MAIN ?? 0,
      rejected: signalStatusCounts.REJECTED ?? 0,
      failed: signalStatusCounts.FAILED ?? 0,
      deadLetter: signalStatusCounts.DEAD_LETTER ?? 0,
      unknown: signalStatusCounts.UNKNOWN ?? 0,
    };
    const returnStatusCounts = countRows(returnGroups, returnRows as any[], 'processingStatus');
    const returnSummary = {
      total: Object.values(returnStatusCounts).reduce((a, b) => a + b, 0),
      applied: returnStatusCounts.APPLIED ?? 0,
      duplicate: returnStatusCounts.DUPLICATE ?? 0,
      stale: returnStatusCounts.STALE ?? 0,
      gap: returnStatusCounts.GAP ?? 0,
      deadLetter: returnStatusCounts.DEAD_LETTER ?? 0,
    };
    const sourceStatusCounts = countRows(sourceEventGroups, sourceEventRows as any[], 'status');
    const sourceEventSummary = {
      total: Object.values(sourceStatusCounts).reduce((a, b) => a + b, 0),
      emitted: sourceStatusCounts.EMITTED ?? 0,
      held: sourceStatusCounts.HELD ?? 0,
      received: sourceStatusCounts.RECEIVED ?? 0,
    };
    const reconcileCandidates =
      typeof reconcileCandidatesCounted === 'number'
        ? reconcileCandidatesCounted
        : (signalRows as any[]).filter((row) => {
            const status = String(row?.status ?? '').toUpperCase();
            if (['UNKNOWN', 'FAILED', 'DEAD_LETTER'].includes(status)) return true;
            return ['ACCEPTED', 'PENDING_MAIN'].includes(status) && !row?.latestReturnAt;
          }).length;

    return {
      generatedAt: new Date().toISOString(),
      healthStatus: health.status,
      config: toPublicRouteAConfig(config),
      configurationErrors: errors,
      summary,
      mappings,
      outbox,
      routeA: {
        blockers: health.blockers,
        flagsEnabledCount: health.flagsEnabledCount,
        signals: { summary: signalSummary, recent: signalRows },
        returns: { summary: returnSummary, recent: returnRows },
        sourceEvents: { summary: sourceEventSummary, recent: sourceEventRows },
        reconciliation: {
          enabled: config.reconciliationEnabled,
          candidates: reconcileCandidates,
          lastReconcileHint:
            'POST /api/route-a/signals/reconcile or /api/route-a/returns/reconcile (admin/trader); signed status queries only.',
        },
      },
    };
  }

  async listMappings(limit = 200) {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 1000);
    return this.db.routeAStrategyMapping?.findMany
      ? this.db.routeAStrategyMapping.findMany({
          orderBy: { updatedAt: 'desc' },
          take,
          include: { strategy: { select: { id: true, name: true, version: true, status: true } } },
        })
      : [];
  }

  async upsertMapping(
    strategyId: string,
    input: { ownerSubLogin?: string; sourceId?: string | null; externalStrategyId?: string },
    _actorId?: string | null,
  ) {
    const strategy = await this.db.strategy.findUnique({ where: { id: strategyId } });
    if (!strategy) throw new NotFoundException(`strategy ${strategyId} not found`);

    const config = loadRouteAConfig(process.env);
    const rawOwner = input.ownerSubLogin ?? config.defaultOwnerSubLogin;
    const ownerSubLogin = normalizeOwnerSubLogin(rawOwner);
    if (!ownerSubLogin) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_OWNER_SUB_LOGIN_INVALID',
        message: 'ownerSubLogin must match ^K[0-9]{2}-[0-9]{2}$ (for example K01-01)',
      });
    }
    const sourceId =
      input.sourceId === undefined || input.sourceId === null
        ? undefined
        : String(input.sourceId).trim().slice(0, 128) || null;

    const existing = this.db.routeAStrategyMapping?.findUnique
      ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId } })
      : null;
    if (
      existing?.canonicalStrategyId &&
      input.externalStrategyId &&
      String(input.externalStrategyId).trim() !== existing.externalStrategyId
    ) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_EXTERNAL_STRATEGY_ID_IMMUTABLE',
        message: 'externalStrategyId cannot change after a canonicalStrategyId has been assigned',
      });
    }
    if (
      existing?.canonicalStrategyId &&
      normalizeOwnerSubLogin(existing.ownerSubLogin) !== ownerSubLogin
    ) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_OWNER_IMMUTABLE_AFTER_CANONICAL',
        message: 'ownerSubLogin cannot change after a canonicalStrategyId has been assigned; canonical STR- ownership suffix must remain consistent with Kuber Alpha.',
      });
    }
    const externalStrategyId = String(
      input.externalStrategyId || existing?.externalStrategyId || buildExternalStrategyId(strategyId),
    ).trim();
    if (externalStrategyId.length < 1 || externalStrategyId.length > 128) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_EXTERNAL_STRATEGY_ID_INVALID',
        message: 'externalStrategyId must be 1-128 characters',
      });
    }
    const data = {
      ownerSubLogin,
      ...(sourceId !== undefined ? { sourceId } : {}),
      externalStrategyId,
    };
    if (existing) {
      return this.db.routeAStrategyMapping.update({ where: { strategyId }, data });
    }
    return this.db.routeAStrategyMapping.create({
      data: {
        strategyId,
        externalStrategyId,
        ownerSubLogin,
        sourceId: sourceId ?? null,
      },
    });
  }

  private async resolveMappingForPush(strategyId: string, config: RouteAConfig) {
    const existing = this.db.routeAStrategyMapping?.findUnique
      ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId } })
      : null;
    if (existing) return existing;
    if (!isValidOwnerSubLogin(config.defaultOwnerSubLogin)) return null;
    return this.upsertMapping(
      strategyId,
      { ownerSubLogin: config.defaultOwnerSubLogin },
      null,
    );
  }

  async prepareCanonicalPush(
    strategyId: string,
    opts: { notes?: string | null; exportedBy?: string | null } = {},
  ): Promise<
    | { eligible: false; reasonCode: string; reasonMessage: string; approvalStatus: RouteAApprovalStatus }
    | ({ eligible: true } & RouteACanonicalPushPacket)
  > {
    const config = loadRouteAConfig(process.env);
    const approvalCtx = await resolveRouteAApprovalContext(this.db, strategyId);
    if (!approvalCtx) {
      throw new NotFoundException(`strategy ${strategyId} not found`);
    }
    const mapping = await this.resolveMappingForPush(strategyId, config);
    if (!mapping) {
      return {
        eligible: false,
        reasonCode: 'ROUTE_A_MAPPING_REQUIRED',
        reasonMessage: 'No Route A strategy mapping/ownerSubLogin is configured for this strategy.',
        approvalStatus: approvalCtx.approvalStatus,
      };
    }
    if (approvalCtx.approvalStatus !== 'APPROVED') {
      return {
        eligible: false,
        reasonCode: 'ROUTE_A_APPROVAL_REQUIRED',
        reasonMessage: `Strategy release approval is ${approvalCtx.approvalStatus}; only APPROVED strategies may be pushed as APPROVED.`,
        approvalStatus: approvalCtx.approvalStatus,
      };
    }

    const strategy = approvalCtx.strategy;
    const legs = approvalCtx.legs;
    const template = this.db.strategyRuleTemplate?.findFirst
      ? await this.db.strategyRuleTemplate.findFirst({
          where: { baseStrategyId: strategyId },
          orderBy: { configVersion: 'desc' },
          select: { templateCode: true, riskConfig: true },
        })
      : null;
    const { envelope, errors } = buildCanonicalEnvelope({
      strategy,
      legs,
      template: template ?? null,
      exportedBy: opts.exportedBy ?? 'route-a-canonical-push',
    });
    if (!envelope) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'ROUTE_A_CANONICAL_EXPORT_INVALID',
        message: 'Strategy cannot be exported as a canonical definition for S6 push',
        details: errors,
      });
    }

    const strategyName = String(strategy.name ?? '').trim();
    if (!strategyName || strategyName.length > 200) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'ROUTE_A_STRATEGY_NAME_INVALID',
        message: 'Strategy name must be 1-200 characters for S6 push',
      });
    }
    const version = String(strategy.version ?? '').trim() || '1.0.0';
    if (version.length > 64) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'ROUTE_A_STRATEGY_VERSION_INVALID',
        message: 'Strategy version must be <= 64 characters for S6 push',
      });
    }
    const built = buildRouteACanonicalPushPayload({
      externalStrategyId: mapping.externalStrategyId,
      ownerSubLogin: mapping.ownerSubLogin,
      sourceId: mapping.sourceId ?? null,
      approvalStatus: 'APPROVED',
      approvalEvidenceRef: approvalCtx.approvalEvidenceRef,
      definition: envelope.definition,
      strategyName,
      version,
      effectiveFromUtc: approvalCtx.effectiveFromUtc,
      notes: opts.notes ?? null,
    });
    const operation: 'POST' | 'PUT' = mapping.canonicalStrategyId ? 'PUT' : 'POST';
    return {
      eligible: true,
      externalStrategyId: mapping.externalStrategyId,
      ownerSubLogin: mapping.ownerSubLogin,
      sourceId: mapping.sourceId ?? null,
      approvalStatus: 'APPROVED',
      approvalEvidenceRef: approvalCtx.approvalEvidenceRef,
      operation,
      definitionVersion: version,
      definitionSha256: built.definitionSha256,
      fingerprint: built.fingerprint,
      effectiveFromUtc: approvalCtx.effectiveFromUtc,
      payload: built.payload,
      payloadHash: built.payloadHash,
      configHash: approvalCtx.configHash,
      approvalId: approvalCtx.approval?.id ?? null,
    };
  }

  async enqueueStrategy(
    strategyId: string,
    opts: { notes?: string | null; exportedBy?: string | null } = {},
  ) {
    this.requireEnabled();
    const packet = await this.prepareCanonicalPush(strategyId, opts);
    if (!packet.eligible) {
      throw new ConflictException({
        statusCode: 409,
        error: packet.reasonCode,
        message: packet.reasonMessage,
      });
    }
    const uniqueKey = {
      strategyId_definitionSha256_operation: {
        strategyId,
        definitionSha256: packet.definitionSha256,
        operation: packet.operation,
      },
    };
    const existing = this.db.routeACanonicalPushOutbox?.findUnique
      ? await this.db.routeACanonicalPushOutbox.findUnique({ where: uniqueKey })
      : null;
    if (existing) return existing;

    const row = await this.db.routeACanonicalPushOutbox.create({
      data: {
        strategyId,
        externalStrategyId: packet.externalStrategyId,
        operation: packet.operation,
        definitionVersion: packet.definitionVersion,
        definitionSha256: packet.definitionSha256,
        fingerprint: packet.fingerprint,
        payload: packet.payload,
        payloadHash: packet.payloadHash,
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
      },
    });
    if (this.db.routeAStrategyMapping?.update) {
      await this.db.routeAStrategyMapping
        .update({
          where: { strategyId },
          data: {
            lastApprovalStatus: packet.approvalStatus,
            approvalEvidenceRef: packet.approvalEvidenceRef,
            lastError: null,
          },
        })
        .catch(() => undefined);
    }
    return row;
  }

  async retryOutbox(id: string) {
    this.requireEnabled();
    const row = await this.db.routeACanonicalPushOutbox.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Route A canonical push outbox entry not found');
    return this.db.routeACanonicalPushOutbox.update({
      where: { id },
      data: {
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
        lastErrorCode: null,
        ack: null,
        reasonCode: null,
        reasonMessage: null,
      },
    });
  }

  private validateIncomingCanonicalStrategyId(
    mapping: any | null,
    incoming: unknown,
  ): { ok: true; id: string | null } | { ok: false; code: string; message: string } {
    if (incoming === undefined || incoming === null || String(incoming).trim() === '') {
      return { ok: true, id: null };
    }
    const id = String(incoming).trim();
    if (!isValidCanonicalStrategyId(id)) {
      return {
        ok: false,
        code: 'ROUTE_A_CANONICAL_ID_INVALID',
        message: `Kuber Alpha canonicalStrategyId '${id}' is not a valid STR-XXXXXX-Kxx-yy identifier.`,
      };
    }
    if (mapping?.canonicalStrategyId && String(mapping.canonicalStrategyId) !== id) {
      return {
        ok: false,
        code: 'ROUTE_A_CANONICAL_ID_IMMUTABLE',
        message: `mapping already has canonicalStrategyId ${mapping.canonicalStrategyId}; refusing to change it to ${id}.`,
      };
    }
    if (!canonicalStrategyIdMatchesOwner(id, mapping?.ownerSubLogin)) {
      return {
        ok: false,
        code: 'ROUTE_A_CANONICAL_ID_OWNER_MISMATCH',
        message: `canonicalStrategyId ${id} does not belong to mapped owner ${mapping?.ownerSubLogin ?? 'unknown'}.`,
      };
    }
    return { ok: true, id };
  }

  private async failAckForCanonical(
    row: any,
    mapping: any | null,
    check: { code: string; message: string },
    ack: string,
    attempts: number,
    configVersion: any = null,
  ) {
    const finalReasonCode = check.code;
    const finalReasonMessage = check.message;
    await this.db.routeACanonicalPushOutbox.update({
      where: { id: row.id },
      data: {
        status: 'ACK_REJECTED',
        ack: ack || 'REJECTED',
        reasonCode: finalReasonCode,
        reasonMessage: finalReasonMessage,
        canonicalStrategyId: null,
        configVersion,
        attempts,
        lastError: finalReasonMessage,
        lastErrorCode: finalReasonCode,
      },
    });
    if (mapping && this.db.routeAStrategyMapping?.update) {
      await this.db.routeAStrategyMapping
        .update({
          where: { strategyId: row.strategyId },
          data: { lastError: finalReasonMessage, lastErrorCode: finalReasonCode },
        })
        .catch(() => undefined);
    }
  }

  private pushPath(operation: string, externalStrategyId: string): string {
    if (String(operation).toUpperCase() === 'PUT') {
      return `/api/v2/strategy-factory/strategies/${encodeURIComponent(externalStrategyId)}`;
    }
    return '/api/v2/strategy-factory/strategies';
  }

  private async signedFetch(
    config: RouteAConfig,
    method: string,
    path: string,
    rawBody: string,
    extraHeaders: Record<string, string> = {},
  ): Promise<{ status: number; body: any; text: string }> {
    if (!config.hasServiceSecret) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_SERVICE_SECRET_MISSING',
        message: 'KUBER_ALPHA_SERVICE_SECRET is required for Route A canonical push.',
      });
    }
    const body = rawBody ?? '';
    const headers = buildServiceAuthHeaders({
      method,
      path,
      rawBody: body,
      secret: config.serviceSecret,
      serviceId: config.serviceId,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    timer.unref?.();
    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...headers,
          ...extraHeaders,
        },
        ...(method.toUpperCase() === 'GET' ? {} : { body }),
        signal: controller.signal,
      });
    } catch (error) {
      const message = (error as Error)?.name === 'AbortError'
        ? `Route A request timed out after ${config.timeoutMs}ms`
        : (error as Error)?.message || String(error);
      throw new Error(`ROUTE_A_TRANSPORT_ERROR: ${message}`);
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed, text };
  }

  private extractErrorCode(body: any, status: number): string {
    return String(
      body?.reasonCode ||
        body?.error?.code ||
        body?.error?.reasonCode ||
        body?.code ||
        body?.errorCode ||
        `HTTP_${status}`,
    );
  }

  private extractErrorMessage(body: any, status: number): string {
    return String(
      body?.message ||
        body?.error?.message ||
        body?.error ||
        `Route A canonical push failed with HTTP ${status}`,
    ).slice(0, 1000);
  }

  async processPending(limit = 20): Promise<RouteACanonicalPushSummary> {
    const config = this.requireEnabled();
    const summary: RouteACanonicalPushSummary = {
      processed: 0,
      sent: 0,
      pendingAck: 0,
      rejected: 0,
      failed: 0,
      deadLetter: 0,
      skipped: 0,
    };
    const maxAttempts = Math.max(1, Number(process.env.ROUTE_A_PUSH_MAX_ATTEMPTS || ROUTE_A_PUSH_MAX_ATTEMPTS));
    const now = new Date();
    const leaseTimeoutRaw = Number(process.env.ROUTE_A_PUSH_PROCESSING_TIMEOUT_MS ?? 120000);
    const leaseTimeoutMs =
      Number.isFinite(leaseTimeoutRaw) && leaseTimeoutRaw > 0
        ? Math.min(leaseTimeoutRaw, 3600000)
        : 120000;
    const staleBefore = new Date(now.getTime() - leaseTimeoutMs);

    const candidates = await this.db.routeACanonicalPushOutbox.findMany({
      where: {
        OR: [
          { status: 'PENDING', nextAttemptAt: { lte: now } },
          { status: 'FAILED', nextAttemptAt: { lte: now } },
          { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
        ],
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: Math.min(Math.max(Number(limit) || 20, 1), 200),
    });

    for (const row of candidates) {
      const claimWhere =
        row.status === 'PROCESSING'
          ? { id: row.id, status: 'PROCESSING', updatedAt: { lt: staleBefore } }
          : { id: row.id, status: row.status };
      const claimed = await this.db.routeACanonicalPushOutbox.updateMany({
        where: claimWhere,
        data: { status: 'PROCESSING', updatedAt: new Date() },
      });
      if (claimed.count === 0) {
        summary.skipped += 1;
        continue;
      }
      summary.processed += 1;
      const path = this.pushPath(row.operation, row.externalStrategyId);
      const rawBody = JSON.stringify(row.payload ?? {});
      let status = 0;
      let body: any = null;
      let transportError: string | null = null;
      try {
        const result = await this.signedFetch(config, row.operation === 'PUT' ? 'PUT' : 'POST', path, rawBody, {
          'Idempotency-Key': `route-a-push-${row.id}`,
          'X-Correlation-Id': row.correlationId || `route-a-push-${row.id}`,
        });
        status = result.status;
        body = result.body;
      } catch (error) {
        transportError = (error as Error)?.message || String(error);
      }
      const attempts = Number(row.attempts || 0) + 1;
      const finishNow = new Date();

      if (!transportError && status >= 200 && status < 300) {
        const ack = String(body?.ack ?? body?.data?.ack ?? '').toUpperCase();
        const successFlag = body?.success !== false;
        if (successFlag && ack === 'ACCEPTED') {
          const mapping = this.db.routeAStrategyMapping?.findUnique
            ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId: row.strategyId } })
            : null;
          const canonicalCheck = this.validateIncomingCanonicalStrategyId(
            mapping,
            body?.canonicalStrategyId ?? body?.data?.canonicalStrategyId ?? null,
          );
          if (!canonicalCheck.ok) {
            await this.failAckForCanonical(
              row,
              mapping,
              canonicalCheck,
              'ACCEPTED',
              attempts,
              body?.configVersion ?? body?.data?.configVersion ?? null,
            );
            summary.rejected += 1;
            continue;
          }
          const canonicalStrategyId = canonicalCheck.id;
          const configVersion = body?.configVersion ?? body?.data?.configVersion ?? null;
          const kuberStatus = body?.status ?? body?.data?.status ?? 'REGISTERED_INACTIVE';
          const idempotentReplay = Boolean(body?.idempotentReplay ?? body?.data?.idempotentReplay);
          await this.db.routeACanonicalPushOutbox.update({
            where: { id: row.id },
            data: {
              status: 'SENT',
              ack: 'ACCEPTED',
              reasonCode: body?.reasonCode ?? 'REGISTERED_INACTIVE',
              reasonMessage: body?.message ?? null,
              canonicalStrategyId,
              configVersion,
              idempotentReplay,
              attempts,
              sentAt: finishNow,
              lastError: null,
              lastErrorCode: null,
            },
          });
          if (this.db.routeAStrategyMapping?.update) {
            await this.db.routeAStrategyMapping
              .update({
                where: { strategyId: row.strategyId },
                data: {
                  ...(canonicalStrategyId ? { canonicalStrategyId } : {}),
                  ...(configVersion !== null && configVersion !== undefined ? { configVersion } : {}),
                  kuberStrategyStatus: kuberStatus ? String(kuberStatus) : null,
                  mapStatus: kuberStatus ? String(kuberStatus) : null,
                  kuberFingerprint: row.fingerprint,
                  lastPushedVersion: row.definitionVersion,
                  lastPushedSnapshotHash: row.definitionSha256,
                  lastStatusAt: finishNow,
                  lastPushAt: finishNow,
                  lastError: null,
                },
              })
              .catch(() => undefined);
          }
          summary.sent += 1;
          continue;
        }
        if (successFlag && ack === 'PENDING') {
          const mapping = this.db.routeAStrategyMapping?.findUnique
            ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId: row.strategyId } })
            : null;
          const canonicalCheck = this.validateIncomingCanonicalStrategyId(
            mapping,
            body?.canonicalStrategyId ?? body?.data?.canonicalStrategyId ?? null,
          );
          if (!canonicalCheck.ok) {
            await this.failAckForCanonical(
              row,
              mapping,
              canonicalCheck,
              'PENDING',
              attempts,
              body?.configVersion ?? body?.data?.configVersion ?? null,
            );
            summary.rejected += 1;
            continue;
          }
          const canonicalStrategyId = canonicalCheck.id;
          const configVersion = body?.configVersion ?? body?.data?.configVersion ?? null;
          await this.db.routeACanonicalPushOutbox.update({
            where: { id: row.id },
            data: {
              status: 'ACK_PENDING',
              ack: 'PENDING',
              reasonCode: body?.reasonCode ?? 'FACTORY_APPROVAL_PENDING',
              reasonMessage: body?.message ?? null,
              canonicalStrategyId,
              configVersion,
              idempotentReplay: Boolean(body?.idempotentReplay ?? body?.data?.idempotentReplay),
              attempts,
              sentAt: finishNow,
              lastError: null,
              lastErrorCode: null,
            },
          });
          if (this.db.routeAStrategyMapping?.update) {
            await this.db.routeAStrategyMapping
              .update({
                where: { strategyId: row.strategyId },
                data: {
                  ...(canonicalStrategyId ? { canonicalStrategyId } : {}),
                  ...(configVersion !== null && configVersion !== undefined ? { configVersion } : {}),
                  lastApprovalStatus: 'PENDING',
                  lastError: null,
                  lastErrorCode: null,
                },
              })
              .catch(() => undefined);
          }
          summary.pendingAck += 1;
          continue;
        }
        // 2xx but ACK REJECTED (or unknown/malformed ack) -> permanent until manually retried.
        const reasonCode = String(
          body?.reasonCode || body?.error?.code || (ack === 'REJECTED' ? 'ACK_REJECTED' : 'ROUTE_A_PUSH_ACK_INVALID'),
        );
        const reasonMessage = String(body?.message || body?.error?.message || 'Kuber Alpha rejected S6 push');
        const mapping = this.db.routeAStrategyMapping?.findUnique
          ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId: row.strategyId } })
          : null;
        const canonicalCheck = this.validateIncomingCanonicalStrategyId(
          mapping,
          body?.canonicalStrategyId ?? body?.data?.canonicalStrategyId ?? null,
        );
        const canonicalStrategyId = canonicalCheck.ok ? canonicalCheck.id : null;
        const configVersion = body?.configVersion ?? body?.data?.configVersion ?? null;
        await this.db.routeACanonicalPushOutbox.update({
          where: { id: row.id },
          data: {
            status: 'ACK_REJECTED',
            ack: ack || 'REJECTED',
            reasonCode,
            reasonMessage,
            canonicalStrategyId,
            configVersion,
            attempts,
            lastError: reasonMessage,
            lastErrorCode: reasonCode,
          },
        });
        if (this.db.routeAStrategyMapping?.update) {
          await this.db.routeAStrategyMapping
            .update({
              where: { strategyId: row.strategyId },
              data: {
                ...(canonicalStrategyId ? { canonicalStrategyId } : {}),
                ...(configVersion !== null && configVersion !== undefined ? { configVersion } : {}),
                lastError: reasonMessage,
              },
            })
            .catch(() => undefined);
        }
        summary.rejected += 1;
        continue;
      }

      const classification = transportError ? 'RETRYABLE' : classifyS6HttpStatus(status);
      if (classification === 'PERMANENT') {
        const reasonCode = transportError ? 'ROUTE_A_TRANSPORT_ERROR' : this.extractErrorCode(body, status);
        const reasonMessage = transportError || this.extractErrorMessage(body, status);
        await this.db.routeACanonicalPushOutbox.update({
          where: { id: row.id },
          data: {
            status: 'ACK_REJECTED',
            ack: 'REJECTED',
            reasonCode,
            reasonMessage,
            attempts,
            lastError: reasonMessage,
            lastErrorCode: reasonCode,
          },
        });
        if (this.db.routeAStrategyMapping?.update) {
          await this.db.routeAStrategyMapping
            .update({
              where: { strategyId: row.strategyId },
              data: { lastError: reasonMessage },
            })
            .catch(() => undefined);
        }
        summary.rejected += 1;
        continue;
      }

      const errorCode = transportError ? 'ROUTE_A_TRANSPORT_ERROR' : this.extractErrorCode(body, status);
      const errorMessage = transportError || this.extractErrorMessage(body, status);
      const deadLetter = attempts >= maxAttempts;
      const nextAttemptAt = deadLetter
        ? finishNow
        : new Date(finishNow.getTime() + routeAPushBackoffSeconds(attempts) * 1000);
      await this.db.routeACanonicalPushOutbox.update({
        where: { id: row.id },
        data: {
          status: deadLetter ? 'DEAD_LETTER' : 'FAILED',
          attempts,
          nextAttemptAt,
          lastError: errorMessage,
          lastErrorCode: errorCode,
        },
      });
      if (deadLetter) summary.deadLetter += 1;
      else summary.failed += 1;
    }
    return summary;
  }

  async refreshStatus(strategyId: string) {
    const config = this.requireEnabled();
    const mapping = await this.db.routeAStrategyMapping.findUnique({ where: { strategyId } });
    if (!mapping) {
      throw new NotFoundException(`Route A mapping for strategy ${strategyId} not found`);
    }
    const path = `/api/v2/strategy-factory/strategies/${encodeURIComponent(mapping.externalStrategyId)}/status`;
    const query = `?ownerSubLogin=${encodeURIComponent(mapping.ownerSubLogin)}`;
    // Sign the canonical path WITHOUT query string (matches Kuber ServiceAuthMiddleware);
    // append the query only when issuing the HTTP GET.
    const signed = await this.signedFetchWithQuery(
      config,
      'GET',
      path,
      query,
      '',
      { 'X-Correlation-Id': `route-a-status-${mapping.externalStrategyId}` },
    );
    if (signed.status < 200 || signed.status >= 300) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_STATUS_REFRESH_FAILED',
        message: `Kuber Alpha status query failed (HTTP ${signed.status}): ${this.extractErrorMessage(signed.body, signed.status)}`,
      });
    }
    const body = signed.body ?? {};
    if (body.success === false) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_STATUS_REFRESH_FAILED',
        message: this.extractErrorMessage(body, signed.status),
      });
    }
    const now = new Date();
    if (body.found === true) {
      const canonicalCheck = this.validateIncomingCanonicalStrategyId(
        mapping,
        body?.canonicalStrategyId ?? body?.data?.canonicalStrategyId ?? null,
      );
      if (!canonicalCheck.ok) {
        throw new ConflictException({
          statusCode: 409,
          error: canonicalCheck.code,
          message: canonicalCheck.message,
        });
      }
      const canonicalStrategyId = canonicalCheck.id;
      const kuberStrategyStatus = body.strategyStatus ?? body.data?.strategyStatus;
      const mapStatus = body.mapStatus ?? body.data?.mapStatus;
      const updated = await this.db.routeAStrategyMapping.update({
        where: { strategyId },
        data: {
          ...(canonicalStrategyId ? { canonicalStrategyId } : {}),
          ...(body.configVersion !== null && body.configVersion !== undefined
            ? { configVersion: body.configVersion }
            : {}),
          ...(kuberStrategyStatus ? { kuberStrategyStatus: String(kuberStrategyStatus) } : {}),
          ...(mapStatus ? { mapStatus: String(mapStatus) } : {}),
          ...(body.fingerprint ? { kuberFingerprint: String(body.fingerprint) } : {}),
          ...(body.externalStrategyVersion ? { lastPushedVersion: String(body.externalStrategyVersion) } : {}),
          lastStatusAt: now,
          lastError: null,
        },
      });
      return { mapping: updated, remoteStatus: body };
    }
    const updated = await this.db.routeAStrategyMapping.update({
      where: { strategyId },
      data: { lastStatusAt: now },
    });
    return { mapping: updated, remoteStatus: body };
  }

  private async signedFetchWithQuery(
    config: RouteAConfig,
    method: string,
    path: string,
    query: string,
    rawBody: string,
    extraHeaders: Record<string, string> = {},
  ): Promise<{ status: number; body: any; text: string }> {
    if (!config.hasServiceSecret) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_SERVICE_SECRET_MISSING',
        message: 'KUBER_ALPHA_SERVICE_SECRET is required for Route A canonical push.',
      });
    }
    const body = rawBody ?? '';
    const headers = buildServiceAuthHeaders({
      method,
      path,
      rawBody: body,
      secret: config.serviceSecret,
      serviceId: config.serviceId,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    timer.unref?.();
    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}${path}${query}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...headers,
          ...extraHeaders,
        },
        signal: controller.signal,
      });
    } catch (error) {
      const message = (error as Error)?.name === 'AbortError'
        ? `Route A request timed out after ${config.timeoutMs}ms`
        : (error as Error)?.message || String(error);
      throw new Error(`ROUTE_A_TRANSPORT_ERROR: ${message}`);
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed, text };
  }

  async checkRemoteHealth() {
    const config = this.requireEnabled();
    const path = '/api/v2/strategy-factory/health';
    const result = await this.signedFetch(config, 'GET', path, '', {
      'X-Correlation-Id': 'route-a-canonical-health',
    });
    return {
      ok: result.status >= 200 && result.status < 300 && result.body?.success !== false,
      httpStatus: result.status,
      body: result.body,
    };
  }

  async reconcileCanonicalStatuses(limit = 50) {
    this.requireEnabled();
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const mappings = await this.db.routeAStrategyMapping.findMany({
      orderBy: { updatedAt: 'desc' },
      take,
      select: { strategyId: true, externalStrategyId: true, ownerSubLogin: true, canonicalStrategyId: true },
    });
    const results: Array<{ strategyId: string; ok: boolean; error?: string }> = [];
    for (const mapping of mappings) {
      try {
        await this.refreshStatus(mapping.strategyId);
        results.push({ strategyId: mapping.strategyId, ok: true });
      } catch (error) {
        results.push({
          strategyId: mapping.strategyId,
          ok: false,
          error: (error as Error)?.message || String(error),
        });
      }
    }
    return {
      checked: results.length,
      succeeded: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      results,
    };
  }
}
