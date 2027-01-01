import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import {
  assertRouteAConfigOrThrow,
  loadRouteAConfig,
  type RouteAConfig,
} from './route-a.config';
import { RouteASignalClient, type RouteASignalHttpOutcome } from './route-a-signal.client';

export const ROUTE_A_SIGNAL_MAX_ATTEMPTS = 5;
export const ROUTE_A_SIGNAL_MAX_BACKOFF_SECONDS = 300;

export interface RouteASignalDispatchSummary {
  processed: number;
  sent: number;
  accepted: number;
  pendingMain: number;
  rejected: number;
  failed: number;
  deadLetter: number;
  unknown: number;
  reconciled: number;
  notFound: number;
  skipped: number;
}

export type SignalHttpClassification = 'SUCCESS' | 'UNKNOWN' | 'RETRYABLE' | 'PERMANENT';

export function signalDispatchBackoffSeconds(attempts: number): number {
  const n = Math.max(0, Math.floor(Number(attempts) || 0));
  return Math.min(ROUTE_A_SIGNAL_MAX_BACKOFF_SECONDS, Math.pow(2, n));
}

export function classifySignalHttpStatus(status: number): SignalHttpClassification {
  if (status >= 200 && status < 300) return 'SUCCESS';
  if (status === 503 || status === 504) return 'UNKNOWN';
  if (status === 408 || status === 425 || status === 429 || status >= 500) return 'RETRYABLE';
  return 'PERMANENT';
}

export function unwrapRouteABody(body: any): any {
  if (body && typeof body === 'object' && body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
    return body.data;
  }
  return body && typeof body === 'object' ? body : {};
}

export function extractRouteAError(body: any, httpStatus: number | null): { code: string; message: string } {
  const errorObj = body && typeof body === 'object' ? body.error : null;
  const code =
    (errorObj && typeof errorObj === 'object' && (errorObj.code || errorObj.reasonCode)) ||
    (body && typeof body === 'object' && (body.reasonCode || body.code || body.errorCode)) ||
    (body && typeof body === 'object' && errorObj && typeof errorObj === 'string' ? errorObj : null) ||
    `HTTP_${httpStatus ?? 0}`;
  const message =
    (errorObj && typeof errorObj === 'object' && errorObj.message) ||
    (body && typeof body === 'object' && body.message) ||
    (typeof errorObj === 'string' ? errorObj : null) ||
    `Route A signal request failed with HTTP ${httpStatus ?? 0}`;
  return { code: String(code).slice(0, 200), message: String(message).slice(0, 1000) };
}

export interface RouteASignalAck {
  status: 'ACCEPTED' | 'PENDING' | 'REJECTED' | null;
  rawStatus: string | null;
  routeARequestId: string | null;
  idempotentReplay: boolean;
  reasonCode: string | null;
  reasonMessage: string | null;
}

export function parseRouteASignalAck(body: any): RouteASignalAck {
  const data = unwrapRouteABody(body);
  const rawStatusRaw = data?.status ?? data?.mainStatus ?? body?.status ?? null;
  const rawStatus = rawStatusRaw === null || rawStatusRaw === undefined ? null : String(rawStatusRaw).toUpperCase();
  let status: RouteASignalAck['status'] = null;
  if (rawStatus === 'ACCEPTED') status = 'ACCEPTED';
  else if (rawStatus === 'PENDING' || rawStatus === 'QUEUED') status = 'PENDING';
  else if (rawStatus === 'REJECTED' || rawStatus === 'DENIED') status = 'REJECTED';
  const reasonCode =
    data?.reasonCode ?? body?.reasonCode ?? body?.error?.code ?? body?.error?.reasonCode ?? data?.error?.code ?? null;
  const reasonMessage =
    data?.reasonMessage ?? data?.message ?? body?.reasonMessage ?? body?.message ?? body?.error?.message ?? null;
  return {
    status,
    rawStatus,
    routeARequestId: String(data?.routeARequestId ?? body?.requestId ?? data?.requestId ?? '').trim() || null,
    idempotentReplay: Boolean(data?.idempotentReplay ?? body?.idempotentReplay),
    reasonCode: reasonCode ? String(reasonCode).slice(0, 200) : null,
    reasonMessage: reasonMessage ? String(reasonMessage).slice(0, 1000) : null,
  };
}

export interface RouteARemoteStatus {
  found: boolean;
  status: 'ACCEPTED' | 'PENDING_MAIN' | 'REJECTED' | null;
  rawStatus: string | null;
  routeARequestId: string | null;
  reasonCode: string | null;
  reasonMessage: string | null;
}

export function parseRemoteSignalStatus(body: any): RouteARemoteStatus {
  const data = unwrapRouteABody(body);
  const rawStatusRaw = data?.status ?? data?.mainStatus ?? body?.status ?? null;
  const rawStatus = rawStatusRaw === null || rawStatusRaw === undefined ? null : String(rawStatusRaw).toUpperCase();
  let status: RouteARemoteStatus['status'] = null;
  // Main Kuber Alpha GetStatusAsync maps the authority state to ACCEPTED /
  // PENDING / REJECTED / FILLED / PARTIALLY_FILLED / CANCELLED /
  // UNKNOWN_RECONCILIATION_REQUIRED. All progressing accepted states map to
  // SF outbox ACCEPTED while rawStatus preserves the authoritative detail;
  // UNKNOWN_RECONCILIATION_REQUIRED is terminal-reject upstream with reason.
  if (rawStatus === 'ACCEPTED' || rawStatus === 'FILLED' || rawStatus === 'PARTIALLY_FILLED' || rawStatus === 'CANCELLED') {
    status = 'ACCEPTED';
  } else if (rawStatus === 'PENDING' || rawStatus === 'QUEUED' || rawStatus === 'RECEIVED' || rawStatus === 'VALIDATED') {
    status = 'PENDING_MAIN';
  } else if (
    rawStatus === 'REJECTED' ||
    rawStatus === 'DENIED' ||
    rawStatus === 'FAILED' ||
    rawStatus === 'UNKNOWN_RECONCILIATION_REQUIRED'
  ) {
    status = 'REJECTED';
  }
  const reasonCode =
    data?.reasonCode ?? body?.reasonCode ?? body?.error?.code ?? body?.error?.reasonCode ?? null;
  const reasonMessage =
    data?.reasonMessage ?? data?.message ?? body?.reasonMessage ?? body?.message ?? body?.error?.message ?? null;
  const found =
    data?.found === false ? false : Boolean(status) || data?.found === true;
  return {
    found,
    status,
    rawStatus,
    routeARequestId: String(data?.routeARequestId ?? body?.requestId ?? data?.requestId ?? '').trim() || null,
    reasonCode: reasonCode ? String(reasonCode).slice(0, 200) : null,
    reasonMessage: reasonMessage ? String(reasonMessage).slice(0, 1000) : null,
  };
}

function isSignalNotFound(outcome: RouteASignalHttpOutcome): boolean {
  if (outcome.httpStatus === 404) return true;
  const err = extractRouteAError(outcome.body, outcome.httpStatus);
  if (err.code === 'SIGNAL_NOT_FOUND') return true;
  if (outcome.httpStatus && outcome.httpStatus >= 200 && outcome.httpStatus < 300) {
    const data = unwrapRouteABody(outcome.body);
    if (data?.found === false) return true;
  }
  return false;
}

/**
 * Route A signal dispatch worker + status reconciliation (Sprint 3).
 *
 * Sends persisted `RouteASignalOutbox` requests only to Main Kuber Alpha's
 * configured Route A signal path with service HMAC + stable Idempotency-Key.
 * Never calls Middleware/Vega/broker; never creates a new signalId/key on
 * retry; unknown outcomes (503/504/timeout) are resolved by status query
 * before any resend.
 */
@Injectable()
export class RouteASignalDispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RouteASignalDispatchService.name);
  private readonly client = new RouteASignalClient();
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  onModuleInit() {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.signalFeedEnabled) return;
    if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
    if (process.env.ROUTE_A_WORKER_DISABLED === 'true') return;
    this.timer = setInterval(() => {
      void this.processPendingSafe();
    }, config.signalIntervalMs);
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
      this.logger.warn(`Route A signal dispatch worker tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.running = false;
    }
  }

  private requireEnabled(): RouteAConfig {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.signalFeedEnabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_SIGNAL_FEED_DISABLED',
        message: 'Route A signal feed is disabled (ROUTE_A_SIGNAL_FEED_ENABLED=false).',
      });
    }
    return config;
  }

  private maxAttempts(): number {
    const raw = Number(process.env.ROUTE_A_SIGNAL_MAX_ATTEMPTS ?? ROUTE_A_SIGNAL_MAX_ATTEMPTS);
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : ROUTE_A_SIGNAL_MAX_ATTEMPTS;
  }

  async processPending(limit = 20): Promise<RouteASignalDispatchSummary> {
    const config = this.requireEnabled();
    const summary: RouteASignalDispatchSummary = {
      processed: 0,
      sent: 0,
      accepted: 0,
      pendingMain: 0,
      rejected: 0,
      failed: 0,
      deadLetter: 0,
      unknown: 0,
      reconciled: 0,
      notFound: 0,
      skipped: 0,
    };
    const maxAttempts = this.maxAttempts();
    const now = new Date();
    const leaseEmptyRaw = Number(process.env.ROUTE_A_SIGNAL_PROCESSING_TIMEOUT_MS ?? 120000);
    const leaseTimeoutMs =
      Number.isFinite(leaseEmptyRaw) && leaseEmptyRaw > 0 ? Math.min(leaseEmptyRaw, 3600000) : 120000;
    const staleBefore = new Date(now.getTime() - leaseTimeoutMs);

    const candidates = await this.db.routeASignalOutbox.findMany({
      where: {
        OR: [
          { status: 'PENDING', nextAttemptAt: { lte: now } },
          { status: 'FAILED', nextAttemptAt: { lte: now } },
          { status: 'UNKNOWN', nextAttemptAt: { lte: now } },
          { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
        ],
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: Math.min(Math.max(Number(limit) || 20, 1), 200),
    });

    for (const row of candidates) {
      const previousStatus = String(row.status || '').toUpperCase();
      const claimWhere =
        previousStatus === 'PROCESSING'
          ? { id: row.id, status: 'PROCESSING', updatedAt: { lt: staleBefore } }
          : { id: row.id, status: row.status };
      const claimed = await this.db.routeASignalOutbox.updateMany({
        where: claimWhere,
        data: { status: 'PROCESSING', updatedAt: new Date() },
      });
      if (claimed.count === 0) {
        summary.skipped += 1;
        continue;
      }
      summary.processed += 1;
      if (previousStatus === 'UNKNOWN' || previousStatus === 'PROCESSING') {
        await this.resolveUnknownRow(row, config, summary, maxAttempts);
      } else {
        await this.sendRow(row, config, summary, maxAttempts);
      }
    }
    return summary;
  }

  private async sendRow(
    row: any,
    config: RouteAConfig,
    summary: RouteASignalDispatchSummary,
    maxAttempts: number,
  ) {
    const attempts = Number(row.attempts || 0) + 1;
    const outcome = await this.client.submitSignal(row, config);
    const finishNow = new Date();
    summary.sent += 1;

    const markRetryable = async (status: 'FAILED' | 'DEAD_LETTER' | 'UNKNOWN', code: string, message: string) => {
      const deadLetter = attempts >= maxAttempts;
      const nextAttemptAt = deadLetter
        ? finishNow
        : new Date(finishNow.getTime() + signalDispatchBackoffSeconds(attempts) * 1000);
      const finalStatus = deadLetter ? 'DEAD_LETTER' : status;
      await this.db.routeASignalOutbox.update({
        where: { id: row.id },
        data: {
          status: finalStatus,
          attempts,
          nextAttemptAt,
          lastError: message,
          lastErrorCode: code,
          ...(status === 'UNKNOWN' ? { sentAt: row.sentAt ?? finishNow } : {}),
        },
      });
      if (deadLetter) summary.deadLetter += 1;
      else if (status === 'UNKNOWN') summary.unknown += 1;
      else summary.failed += 1;
      return finalStatus;
    };

    if (outcome.timedOut) {
      await markRetryable('UNKNOWN', 'ROUTE_A_TIMEOUT', outcome.networkError || 'Route A signal request timed out');
      return;
    }
    if (outcome.networkError) {
      await markRetryable('FAILED', 'ROUTE_A_TRANSPORT_ERROR', outcome.networkError);
      return;
    }
    const status = outcome.httpStatus ?? 0;
    if (status === 503 || status === 504) {
      const err = extractRouteAError(outcome.body, status);
      await markRetryable('UNKNOWN', `HTTP_${status}`, err.message);
      return;
    }
    if (status >= 200 && status < 300) {
      if (outcome.body && typeof outcome.body === 'object' && outcome.body.success === false) {
        const err = extractRouteAError(outcome.body, status);
        await this.db.routeASignalOutbox.update({
          where: { id: row.id },
          data: {
            status: 'REJECTED',
            mainStatus: 'REJECTED',
            attempts,
            routeARequestId: String(outcome.body?.requestId ?? '').trim() || row.routeARequestId || null,
            reasonCode: err.code,
            reasonMessage: err.message,
            lastError: err.message,
            lastErrorCode: err.code,
            sentAt: row.sentAt ?? finishNow,
            latestStatus: 'REJECTED',
            latestStatusAt: finishNow,
          },
        });
        summary.rejected += 1;
        return;
      }
      const ack = parseRouteASignalAck(outcome.body);
      if (!ack.status) {
        await markRetryable('UNKNOWN', 'ROUTE_A_SIGNAL_ACK_INVALID', `HTTP ${status} response did not contain a valid Route A signal status`);
        return;
      }
      if (ack.status === 'REJECTED') {
        const err = extractRouteAError(outcome.body, status);
        const reasonCode = ack.reasonCode || err.code;
        const reasonMessage = ack.reasonMessage || err.message;
        await this.db.routeASignalOutbox.update({
          where: { id: row.id },
          data: {
            status: 'REJECTED',
            mainStatus: 'REJECTED',
            attempts,
            routeARequestId: ack.routeARequestId ?? row.routeARequestId ?? null,
            reasonCode,
            reasonMessage,
            lastError: reasonMessage,
            lastErrorCode: reasonCode,
            sentAt: row.sentAt ?? finishNow,
            latestStatus: 'REJECTED',
            latestStatusAt: finishNow,
          },
        });
        summary.rejected += 1;
        return;
      }
      const mappedStatus = ack.status === 'ACCEPTED' ? 'ACCEPTED' : 'PENDING_MAIN';
      await this.db.routeASignalOutbox.update({
        where: { id: row.id },
        data: {
          status: mappedStatus,
          mainStatus: ack.status,
          routeARequestId: ack.routeARequestId ?? row.routeARequestId ?? null,
          idempotentReplay: ack.idempotentReplay,
          attempts,
          sentAt: row.sentAt ?? finishNow,
          acceptedAt: ack.status === 'ACCEPTED' ? finishNow : row.acceptedAt ?? null,
          lastError: null,
          lastErrorCode: null,
          latestStatus: ack.status,
          latestStatusAt: finishNow,
        },
      });
      if (mappedStatus === 'ACCEPTED') summary.accepted += 1;
      else summary.pendingMain += 1;
      return;
    }

    const classification = classifySignalHttpStatus(status);
    if (classification === 'PERMANENT') {
      const err = extractRouteAError(outcome.body, status);
      await this.db.routeASignalOutbox.update({
        where: { id: row.id },
        data: {
          status: 'REJECTED',
          mainStatus: 'REJECTED',
          attempts,
          reasonCode: err.code,
          reasonMessage: err.message,
          lastError: err.message,
          lastErrorCode: err.code,
          sentAt: row.sentAt ?? finishNow,
          latestStatus: 'REJECTED',
          latestStatusAt: finishNow,
        },
      });
      summary.rejected += 1;
      return;
    }
    // RETRYABLE (408/425/429/5xx other than 503/504)
    const err = extractRouteAError(outcome.body, status);
    const code = status === 429 ? err.code || 'RATE_LIMITED' : err.code;
    await markRetryable('FAILED', code, err.message);
  }

  private async resolveUnknownRow(
    row: any,
    config: RouteAConfig,
    summary: RouteASignalDispatchSummary,
    maxAttempts: number,
  ) {
    const outcome = await this.client.getSignalStatus(row.signalId, config);
    if (isSignalNotFound(outcome)) {
      // Main has no record of this signal: safe to retry the SAME outbox row,
      // SAME signalId and SAME idempotencyKey; never create a new signal.
      const finishNow = new Date();
      const attempts = Number(row.attempts || 1);
      const nextAttemptAt = new Date(finishNow.getTime() + signalDispatchBackoffSeconds(attempts) * 1000);
      await this.db.routeASignalOutbox.update({
        where: { id: row.id },
        data: {
          status: 'FAILED',
          attempts,
          nextAttemptAt,
          lastError: 'Main Kuber Alpha has no record of the signal; retry uses the same idempotency key.',
          lastErrorCode: 'ROUTE_A_STATUS_NOT_FOUND',
        },
      });
      summary.notFound += 1;
      return;
    }
    if (outcome.timedOut || outcome.networkError || !outcome.httpStatus || outcome.httpStatus < 200 || outcome.httpStatus >= 300) {
      const err = extractRouteAError(outcome.body, outcome.httpStatus);
      const attempts = Number(row.attempts || 0) + 1;
      const finishNow = new Date();
      const deadLetter = attempts >= maxAttempts;
      const nextAttemptAt = deadLetter
        ? finishNow
        : new Date(finishNow.getTime() + signalDispatchBackoffSeconds(attempts) * 1000);
      await this.db.routeASignalOutbox.update({
        where: { id: row.id },
        data: {
          status: deadLetter ? 'DEAD_LETTER' : 'UNKNOWN',
          attempts,
          nextAttemptAt,
          lastError: outcome.networkError || err.message,
          lastErrorCode: outcome.timedOut ? 'ROUTE_A_STATUS_TIMEOUT' : err.code,
        },
      });
      if (deadLetter) summary.deadLetter += 1;
      else summary.failed += 1;
      return;
    }
    const remote = parseRemoteSignalStatus(outcome.body);
    if (!remote.status) {
      const attempts = Number(row.attempts || 0) + 1;
      const finishNow = new Date();
      const deadLetter = attempts >= maxAttempts;
      await this.db.routeASignalOutbox.update({
        where: { id: row.id },
        data: {
          status: deadLetter ? 'DEAD_LETTER' : 'UNKNOWN',
          attempts,
          nextAttemptAt: deadLetter ? finishNow : new Date(finishNow.getTime() + signalDispatchBackoffSeconds(attempts) * 1000),
          lastError: 'Route A status response did not contain a known status.',
          lastErrorCode: 'ROUTE_A_STATUS_INVALID',
        },
      });
      if (deadLetter) summary.deadLetter += 1;
      else summary.failed += 1;
      return;
    }
    const finishNow = new Date();
    await this.db.routeASignalOutbox.update({
      where: { id: row.id },
      data: {
        status: remote.status,
        mainStatus: remote.rawStatus ?? remote.status,
        routeARequestId: remote.routeARequestId ?? row.routeARequestId ?? null,
        ...(remote.status === 'REJECTED'
          ? {
              reasonCode: remote.reasonCode ?? 'REJECTED',
              reasonMessage: remote.reasonMessage ?? 'Main Kuber Alpha rejected the signal.',
              lastError: remote.reasonMessage ?? 'Main Kuber Alpha rejected the signal.',
              lastErrorCode: remote.reasonCode ?? 'REJECTED',
            }
          : { lastError: null, lastErrorCode: null }),
        acceptedAt: remote.status === 'ACCEPTED' ? finishNow : row.acceptedAt ?? null,
        sentAt: row.sentAt ?? finishNow,
        latestStatus: remote.rawStatus ?? remote.status,
        latestStatusAt: finishNow,
      },
    });
    if (remote.status === 'ACCEPTED') summary.accepted += 1;
    else if (remote.status === 'PENDING_MAIN') summary.pendingMain += 1;
    else summary.rejected += 1;
    summary.reconciled += 1;
  }

  async retrySignal(idOrSignalId: string) {
    this.requireEnabled();
    const row = await this.findRow(idOrSignalId);
    if (!row) throw new NotFoundException('Route A signal not found');
    return this.db.routeASignalOutbox.update({
      where: { id: row.id },
      data: {
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
        lastErrorCode: null,
        mainStatus: null,
        routeARequestId: null,
        reasonCode: null,
        reasonMessage: null,
        sentAt: null,
        acceptedAt: null,
        latestStatus: null,
        latestStatusAt: null,
      },
    });
  }

  private async findRow(idOrSignalId: string): Promise<any | null> {
    const key = String(idOrSignalId ?? '').trim();
    if (!key) return null;
    if (this.db.routeASignalOutbox?.findFirst) {
      return this.db.routeASignalOutbox.findFirst({
        where: { OR: [{ id: key }, { signalId: key }] },
      });
    }
    return null;
  }

  private async applyRemoteStatusForReconcile(row: any, config: RouteAConfig) {
    const outcome = await this.client.getSignalStatus(row.signalId, config);
    const finishNow = new Date();
    if (isSignalNotFound(outcome)) {
      const mismatch = ['ACCEPTED', 'PENDING_MAIN'].includes(String(row.status || '').toUpperCase());
      return {
        outboxId: row.id,
        signalId: row.signalId,
        ok: true,
        remoteFound: false,
        remoteStatus: null,
        mappedStatus: null,
        mismatch,
        outbox: row,
      };
    }
    if (outcome.timedOut || outcome.networkError || !outcome.httpStatus || outcome.httpStatus < 200 || outcome.httpStatus >= 300) {
      const err = extractRouteAError(outcome.body, outcome.httpStatus);
      return {
        outboxId: row.id,
        signalId: row.signalId,
        ok: false,
        remoteFound: false,
        remoteStatus: null,
        mappedStatus: null,
        mismatch: false,
        error: { code: outcome.timedOut ? 'ROUTE_A_STATUS_TIMEOUT' : err.code, message: outcome.networkError || err.message },
        outbox: row,
      };
    }
    const remote = parseRemoteSignalStatus(outcome.body);
    if (!remote.status) {
      return {
        outboxId: row.id,
        signalId: row.signalId,
        ok: false,
        remoteFound: false,
        remoteStatus: remote.rawStatus,
        mappedStatus: null,
        mismatch: false,
        error: { code: 'ROUTE_A_STATUS_INVALID', message: 'Route A status response did not contain a known status.' },
        outbox: row,
      };
    }
    const previousStatus = String(row.status || '').toUpperCase();
    const updated = await this.db.routeASignalOutbox.update({
      where: { id: row.id },
      data: {
        status: remote.status,
        mainStatus: remote.rawStatus ?? remote.status,
        routeARequestId: remote.routeARequestId ?? row.routeARequestId ?? null,
        ...(remote.status === 'REJECTED'
          ? {
              reasonCode: remote.reasonCode ?? 'REJECTED',
              reasonMessage: remote.reasonMessage ?? 'Main Kuber Alpha rejected the signal.',
              lastError: remote.reasonMessage ?? 'Main Kuber Alpha rejected the signal.',
              lastErrorCode: remote.reasonCode ?? 'REJECTED',
            }
          : { lastError: null, lastErrorCode: null }),
        acceptedAt: remote.status === 'ACCEPTED' ? finishNow : row.acceptedAt ?? null,
        sentAt: row.sentAt ?? finishNow,
        latestStatus: remote.rawStatus ?? remote.status,
        latestStatusAt: finishNow,
      },
    });
    return {
      outboxId: row.id,
      signalId: row.signalId,
      ok: true,
      remoteFound: true,
      remoteStatus: remote.rawStatus,
      mappedStatus: remote.status,
      mismatch: previousStatus !== remote.status && previousStatus !== 'UNKNOWN' && previousStatus !== 'PROCESSING',
      outbox: updated,
    };
  }

  async reconcileSignal(idOrSignalId: string) {
    const config = this.requireEnabled();
    const row = await this.findRow(idOrSignalId);
    if (!row) throw new NotFoundException('Route A signal not found');
    return this.applyRemoteStatusForReconcile(row, config);
  }

  async reconcileSignals(limit = 50) {
    const config = this.requireEnabled();
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const rows = this.db.routeASignalOutbox?.findMany
      ? await this.db.routeASignalOutbox.findMany({
          where: { status: { in: ['ACCEPTED', 'PENDING_MAIN', 'UNKNOWN', 'PROCESSING', 'FAILED', 'DEAD_LETTER', 'REJECTED'] } },
          orderBy: { createdAt: 'desc' },
          take,
        })
      : [];
    const results: any[] = [];
    for (const row of rows) {
      try {
        results.push(await this.applyRemoteStatusForReconcile(row, config));
      } catch (error) {
        results.push({
          outboxId: row.id,
          signalId: row.signalId,
          ok: false,
          remoteFound: false,
          mismatch: false,
          error: { code: 'ROUTE_A_RECONCILE_ERROR', message: (error as Error)?.message || String(error) },
          outbox: row,
        });
      }
    }
    return {
      checked: results.length,
      ok: results.filter((r) => r.ok).length,
      found: results.filter((r) => r.remoteFound).length,
      notFound: results.filter((r) => r.ok && !r.remoteFound).length,
      mismatches: results.filter((r) => r.mismatch).length,
      errors: results.filter((r) => !r.ok).length,
      results,
    };
  }
}
