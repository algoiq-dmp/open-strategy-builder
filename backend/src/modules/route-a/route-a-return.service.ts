import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { buildServiceAuthSignature } from '../../common/service-auth/service-auth';
import { sha256Hex } from '../../common/canonical-strategy/canonical-strategy';
import {
  assertRouteAConfigOrThrow,
  loadRouteAConfig,
  type RouteAConfig,
} from './route-a.config';
import {
  validateRouteAReturnEvent,
  type RouteAReturnEnvelope,
} from './route-a-return.contract';
import { RouteASignalDispatchService } from './route-a-signal-dispatch.service';
import { sanitizeSourcePayload } from './route-a-source-intake.service';

export const RETURN_CALLBACK_PATH = '/api/integration/kuber-alpha/route-a/return-events';
const RETURN_NONCE_SCOPE = 'route-a-return-nonce';

function getHeader(headers: Record<string, unknown>, name: string): string | null {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() !== wanted) continue;
    const raw = Array.isArray(value) ? value[0] : value;
    return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
  }
  return null;
}

export interface RouteAReturnAck {
  accepted: true;
  applied: boolean;
  duplicate: boolean;
  processingStatus: string;
  eventId: string;
  signalId?: string;
  outboxId?: string;
  eventType?: string;
  sequence?: number;
  rejectionReason?: string;
}

/**
 * Route A return-flow consumer (Sprint 5).
 *
 * Signed callbacks from Kuber Alpha/Main Kuber Alpha are verified over the
 * exact raw body, nonce-replay protected, stored sanitized in RouteAReturnEvent,
 * deduped by eventId, sequence-checked per signal/order, and applied only as
 * read-only signal/strategy/source feedback. No trading/order/position actions
 * exist in this service.
 */
@Injectable()
export class RouteAReturnService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RouteAReturnService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatch: RouteASignalDispatchService,
  ) {}

  private get db(): any {
    return this.prisma as any;
  }

  onModuleInit() {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.reconciliationEnabled) return;
    if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
    if (process.env.ROUTE_A_WORKER_DISABLED === 'true') return;
    this.timer = setInterval(() => {
      void this.reconcileSafe();
    }, config.reconcileIntervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async reconcileSafe() {
    if (this.running) return;
    this.running = true;
    try {
      await this.reconcileNow();
    } catch (error) {
      this.logger.warn(`Route A return reconciliation tick failed: ${(error as Error)?.message || error}`);
    } finally {
      this.running = false;
    }
  }

  private requireCallbackEnabled(): RouteAConfig {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.returnCallbackEnabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_RETURN_CALLBACK_DISABLED',
        message: 'Route A return callback is disabled (ROUTE_A_RETURN_CALLBACK_ENABLED=false).',
      });
    }
    return config;
  }

  private requireReconciliationEnabled(): RouteAConfig {
    const config = assertRouteAConfigOrThrow(process.env);
    if (!config.reconciliationEnabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_RECONCILIATION_DISABLED',
        message: 'Route A reconciliation is disabled (ROUTE_A_RECONCILIATION_ENABLED=false).',
      });
    }
    return config;
  }

  private verifyCallbackAuth(config: RouteAConfig, rawBody: Buffer, headers: Record<string, unknown>): void {
    const serviceId = getHeader(headers, 'x-service-id');
    if (!serviceId || serviceId.toLowerCase() !== 'kuber-alpha') {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'AUTH_FAILED',
        message: 'X-Service-Id must be kuber-alpha for Route A return events.',
      });
    }
    const timestamp = getHeader(headers, 'x-service-timestamp');
    const nonce = getHeader(headers, 'x-service-nonce');
    const signature = getHeader(headers, 'x-service-signature');
    if (!timestamp || !nonce || !signature) {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'AUTH_FAILED',
        message: 'x-service-timestamp, x-service-nonce and x-service-signature are required.',
      });
    }
    if (nonce.length > 120) {
      throw new UnauthorizedException({ statusCode: 401, error: 'AUTH_FAILED', message: 'x-service-nonce is too long.' });
    }
    const tsNumber = Number(timestamp);
    if (!Number.isFinite(tsNumber)) {
      throw new UnauthorizedException({ statusCode: 401, error: 'TIMESTAMP_INVALID', message: 'x-service-timestamp must be a unix timestamp.' });
    }
    const nowMs = Date.now();
    const tsSeconds = tsNumber > 1e12 ? Math.floor(tsNumber / 1000) : tsNumber;
    if (Math.abs(Math.floor(nowMs / 1000) - tsSeconds) > config.callbackToleranceSeconds) {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'TIMESTAMP_INVALID',
        message: `x-service-timestamp is outside the ${config.callbackToleranceSeconds}s tolerance window.`,
      });
    }
    const receivedHex = signature.toLowerCase().replace(/^sha256=/, '');
    if (!/^[0-9a-f]{64}$/.test(receivedHex)) {
      throw new UnauthorizedException({ statusCode: 401, error: 'SIGNATURE_INVALID', message: 'x-service-signature must be 64 hex characters.' });
    }
    // Dedicated callback secret takes precedence when configured; shared service
    // secret is used only as the documented PAPER fallback when no dedicated
    // callback secret is set (do not accept both simultaneously).
    const secrets = (config.returnCallbackSecret.trim()
      ? [config.returnCallbackSecret]
      : [config.serviceSecret]
    ).filter((s) => s && s.trim().length > 0);
    if (secrets.length === 0) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'ROUTE_A_RETURN_CALLBACK_SECRET_MISSING',
        message: 'No return callback/service secret is configured.',
      });
    }
    const receivedBytes = Buffer.from(receivedHex, 'hex');
    const matched = secrets.some((secret) => {
      const expected = buildServiceAuthSignature({
        method: 'POST',
        path: RETURN_CALLBACK_PATH,
        rawBody,
        timestamp,
        nonce,
        secret,
      });
      return timingSafeEqual(Buffer.from(expected, 'hex'), receivedBytes);
    });
    if (!matched) {
      throw new UnauthorizedException({ statusCode: 401, error: 'SIGNATURE_INVALID', message: 'x-service-signature does not match the request.' });
    }
  }

  private async consumeNonce(config: RouteAConfig, rawBody: Buffer, nonce: string): Promise<void> {
    const now = Date.now();
    try {
      await this.db.idempotencyRecord.create({
        data: {
          scope: RETURN_NONCE_SCOPE,
          key: nonce,
          requestHash: sha256Hex(rawBody.toString('utf8')),
          status: 'COMPLETED',
          expiresAt: new Date(now + config.callbackToleranceSeconds * 1000),
        },
      });
    } catch (error) {
      if ((error as any)?.code === 'P2002') {
        throw new UnauthorizedException({
          statusCode: 401,
          error: 'NONCE_REPLAY',
          message: 'x-service-nonce has already been used.',
        });
      }
      throw error;
    }
  }

  private eventCreateData(
    value: RouteAReturnEnvelope,
    rawParsed: unknown,
    outboxId: string | null,
    processingStatus: string,
    rejectionReason: string | null,
  ) {
    return {
      eventId: value.eventId,
      eventType: value.eventType,
      sequence: value.sequence,
      occurredAtUtc: new Date(value.occurredAtUtc),
      correlationId: value.correlationId ?? null,
      signalId: value.signalId,
      signalOutboxId: outboxId,
      routeARequestId: value.routeARequestId ?? null,
      externalStrategyId: value.externalStrategyId ?? null,
      canonicalStrategyId: value.canonicalStrategyId ?? null,
      ownerSubLogin: value.ownerSubLogin ?? null,
      sourceId: value.sourceId ?? null,
      clientOrderId: value.clientOrderId ?? null,
      vegaOrderId: value.vegaOrderId ?? null,
      tradeId: value.tradeId ?? null,
      status: value.status ?? null,
      filledQuantity: value.filledQuantity ?? null,
      averagePrice: value.averagePrice ?? null,
      reasonCode: value.reasonCode ?? null,
      reasonMessage: value.reasonMessage ?? null,
      position: (value.position ?? null) as any,
      sanitizedPayload: sanitizeSourcePayload(rawParsed) as any,
      processingStatus,
      rejectionReason,
      receivedAt: new Date(),
    };
  }

  private async storeEvent(data: any): Promise<{ event: any; raceDuplicate: boolean }> {
    try {
      const event = await this.db.routeAReturnEvent.create({ data });
      return { event, raceDuplicate: false };
    } catch (error) {
      if ((error as any)?.code === 'P2002' && this.db.routeAReturnEvent?.findUnique) {
        const existing = await this.db.routeAReturnEvent.findUnique({ where: { eventId: data.eventId } });
        if (existing) return { event: existing, raceDuplicate: true };
      }
      throw error;
    }
  }

  private deadLetterAck(event: any): RouteAReturnAck {
    return {
      accepted: true,
      applied: false,
      duplicate: false,
      processingStatus: event.processingStatus,
      eventId: event.eventId,
      signalId: event.signalId,
      eventType: event.eventType,
      sequence: event.sequence,
      rejectionReason: event.rejectionReason ?? undefined,
    };
  }

  async handleReturnEvent(rawBodyInput: string | Buffer, headers: Record<string, unknown> = {}): Promise<RouteAReturnAck> {
    const config = this.requireCallbackEnabled();
    const rawBody = Buffer.isBuffer(rawBodyInput) ? rawBodyInput : Buffer.from(rawBodyInput ?? '', 'utf8');
    this.verifyCallbackAuth(config, rawBody, headers);
    const nonce = getHeader(headers, 'x-service-nonce') as string;
    await this.consumeNonce(config, rawBody, nonce);

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_RETURN_INVALID_JSON',
        message: 'Return event body must be valid JSON.',
      });
    }
    const validated = validateRouteAReturnEvent(parsed);
    if (!validated.ok) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_RETURN_CONTRACT_INVALID',
        message: 'Return event contract validation failed',
        details: validated.errors,
      });
    }
    const value = validated.value;
    const headerEventId = getHeader(headers, 'x-service-event-id');
    if (headerEventId && headerEventId !== value.eventId) {
      throw new BadRequestException({ statusCode: 400, error: 'ROUTE_A_RETURN_HEADER_MISMATCH', message: 'X-Service-Event-Id does not match eventId.' });
    }
    const headerEventType = getHeader(headers, 'x-service-event-type');
    if (headerEventType && headerEventType.toUpperCase() !== value.eventType) {
      throw new BadRequestException({ statusCode: 400, error: 'ROUTE_A_RETURN_HEADER_MISMATCH', message: 'X-Service-Event-Type does not match eventType.' });
    }

    const existing = await this.db.routeAReturnEvent.findUnique({ where: { eventId: value.eventId } });
    if (existing) {
      return {
        accepted: true,
        applied: false,
        duplicate: true,
        processingStatus: existing.processingStatus,
        eventId: existing.eventId,
        signalId: existing.signalId,
        eventType: existing.eventType,
        sequence: existing.sequence,
      };
    }

    const outbox = this.db.routeASignalOutbox?.findUnique
      ? await this.db.routeASignalOutbox.findUnique({ where: { signalId: value.signalId } })
      : null;
    if (!outbox) {
      const { event } = await this.storeEvent(
        this.eventCreateData(value, parsed, null, 'DEAD_LETTER', 'ROUTE_A_RETURN_SIGNAL_NOT_FOUND'),
      );
      return this.deadLetterAck(event);
    }

    const mismatches: string[] = [];
    if (value.externalStrategyId && value.externalStrategyId !== outbox.externalStrategyId) mismatches.push('externalStrategyId');
    if (value.canonicalStrategyId && value.canonicalStrategyId !== outbox.canonicalStrategyId) mismatches.push('canonicalStrategyId');
    if (value.ownerSubLogin && value.ownerSubLogin.toUpperCase() !== String(outbox.ownerSubLogin || '').toUpperCase()) mismatches.push('ownerSubLogin');
    if (value.sourceId && value.sourceId !== outbox.sourceId) mismatches.push('sourceId');
    if (value.routeARequestId && outbox.routeARequestId && value.routeARequestId !== outbox.routeARequestId) mismatches.push('routeARequestId');
    if (mismatches.length > 0) {
      const rejectionReason = `ROUTE_A_RETURN_SIGNAL_MISMATCH:${mismatches.join(',')}`;
      const { event } = await this.storeEvent(
        this.eventCreateData(value, parsed, outbox.id, 'DEAD_LETTER', rejectionReason),
      );
      return this.deadLetterAck(event);
    }

    const clientOrderId = value.clientOrderId ?? null;
    // Only APPLIED events advance the sequence watermark. A previously recorded
    // GAP must not poison later sequence handling: the missing lower sequence
    // may still arrive (and then the gap event can be retried/applied with a new
    // eventId or resolved through reconciliation).
    const previous = this.db.routeAReturnEvent?.findFirst
      ? await this.db.routeAReturnEvent.findFirst({
          where: {
            signalId: value.signalId,
            clientOrderId,
            processingStatus: 'APPLIED',
          },
          orderBy: { sequence: 'desc' },
        })
      : null;
    const lastSequence = Number(previous?.sequence ?? 0);
    if (value.sequence <= lastSequence) {
      const rejectionReason = `ROUTE_A_RETURN_STALE_SEQUENCE:last=${lastSequence}`;
      const { event, raceDuplicate } = await this.storeEvent(
        this.eventCreateData(value, parsed, outbox.id, 'STALE', rejectionReason),
      );
      if (raceDuplicate) {
        return { accepted: true, applied: false, duplicate: true, processingStatus: event.processingStatus, eventId: event.eventId, signalId: event.signalId, eventType: event.eventType, sequence: event.sequence };
      }
      return this.deadLetterAck(event);
    }
    if (value.sequence > lastSequence + 1) {
      const rejectionReason = `ROUTE_A_RETURN_SEQUENCE_GAP:expected=${lastSequence + 1}`;
      const { event, raceDuplicate } = await this.storeEvent(
        this.eventCreateData(value, parsed, outbox.id, 'GAP', rejectionReason),
      );
      if (raceDuplicate) {
        return { accepted: true, applied: false, duplicate: true, processingStatus: event.processingStatus, eventId: event.eventId, signalId: event.signalId, eventType: event.eventType, sequence: event.sequence };
      }
      return this.deadLetterAck(event);
    }

    const now = new Date();
    const occurred = new Date(value.occurredAtUtc);
    const eventStatus = value.status || value.eventType;
    const feedback: Record<string, any> = {
      eventId: value.eventId,
      eventType: value.eventType,
      sequence: value.sequence,
      occurredAtUtc: value.occurredAtUtc,
      status: eventStatus,
      ...(value.clientOrderId ? { clientOrderId: value.clientOrderId } : {}),
      ...(value.vegaOrderId ? { vegaOrderId: value.vegaOrderId } : {}),
      ...(value.tradeId ? { tradeId: value.tradeId } : {}),
      ...(value.filledQuantity !== undefined ? { filledQuantity: value.filledQuantity } : {}),
      ...(value.averagePrice !== undefined ? { averagePrice: value.averagePrice } : {}),
      ...(value.reasonCode ? { reasonCode: value.reasonCode } : {}),
      ...(value.reasonMessage ? { reasonMessage: value.reasonMessage } : {}),
      ...(value.position ? { position: value.position } : {}),
    };
    const outboxUpdate: Record<string, any> = {
      lastReturnSequence: Math.max(Number(outbox.lastReturnSequence || 0), value.sequence),
      latestReturnStatus: eventStatus,
      latestReturnAt: occurred,
      returnFeedback: feedback,
      ...(value.filledQuantity !== undefined ? { filledQuantity: value.filledQuantity } : {}),
      ...(value.averagePrice !== undefined ? { averagePrice: value.averagePrice } : {}),
    };
    if (value.eventType === 'SIGNAL_ACCEPTED') {
      outboxUpdate.status = 'ACCEPTED';
      outboxUpdate.mainStatus = 'ACCEPTED';
      outboxUpdate.acceptedAt = outbox.acceptedAt ?? now;
      if (value.routeARequestId) outboxUpdate.routeARequestId = value.routeARequestId;
      outboxUpdate.lastError = null;
      outboxUpdate.lastErrorCode = null;
    } else if (value.eventType === 'SIGNAL_REJECTED') {
      outboxUpdate.status = 'REJECTED';
      outboxUpdate.mainStatus = 'REJECTED';
      outboxUpdate.reasonCode = value.reasonCode || 'REJECTED';
      outboxUpdate.reasonMessage = value.reasonMessage || 'Rejected via Route A return event';
      outboxUpdate.lastError = value.reasonMessage || 'Rejected via Route A return event';
      outboxUpdate.lastErrorCode = value.reasonCode || 'REJECTED';
    }

    const eventData = this.eventCreateData(value, parsed, outbox.id, 'APPLIED', null);
    const run = async (tx: any) => {
      const created = await tx.routeAReturnEvent.create({ data: eventData });
      const updatedOutbox = tx.routeASignalOutbox?.update
        ? await tx.routeASignalOutbox.update({ where: { id: outbox.id }, data: outboxUpdate })
        : outbox;
      return { created, updatedOutbox };
    };
    let result: { created: any; updatedOutbox: any };
    try {
      result = this.db.$transaction ? await this.db.$transaction((tx: any) => run(tx)) : await run(this.db);
    } catch (error) {
      if ((error as any)?.code === 'P2002' && this.db.routeAReturnEvent?.findUnique) {
        const raced = await this.db.routeAReturnEvent.findUnique({ where: { eventId: value.eventId } });
        if (raced) {
          return { accepted: true, applied: false, duplicate: true, processingStatus: raced.processingStatus, eventId: raced.eventId, signalId: raced.signalId, eventType: raced.eventType, sequence: raced.sequence };
        }
      }
      throw error;
    }
    return {
      accepted: true,
      applied: true,
      duplicate: false,
      processingStatus: 'APPLIED',
      eventId: result.created.eventId,
      signalId: value.signalId,
      outboxId: outbox.id,
      eventType: value.eventType,
      sequence: value.sequence,
    };
  }

  async listReturnEvents(
    limit = 100,
    filters: { signalId?: string; eventType?: string; processingStatus?: string } = {},
  ) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const where: Record<string, any> = {};
    if (filters.signalId) where.signalId = String(filters.signalId).trim();
    if (filters.eventType) where.eventType = String(filters.eventType).trim().toUpperCase();
    if (filters.processingStatus) where.processingStatus = String(filters.processingStatus).trim().toUpperCase();
    const events = this.db.routeAReturnEvent?.findMany
      ? await this.db.routeAReturnEvent.findMany({
          where,
          orderBy: { receivedAt: 'desc' },
          take,
          select: {
            id: true,
            eventId: true,
            eventType: true,
            sequence: true,
            occurredAtUtc: true,
            receivedAt: true,
            correlationId: true,
            signalId: true,
            signalOutboxId: true,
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
            createdAt: true,
            updatedAt: true,
          },
        })
      : [];
    return { generatedAt: new Date().toISOString(), count: events.length, events };
  }

  async getReturnEvent(idOrEventId: string) {
    const key = String(idOrEventId ?? '').trim();
    if (!key) throw new NotFoundException('Route A return event not found');
    const event = this.db.routeAReturnEvent?.findFirst
      ? await this.db.routeAReturnEvent.findFirst({
          where: { OR: [{ id: key }, { eventId: key }] },
        })
      : null;
    if (!event) throw new NotFoundException(`Route A return event ${key} not found`);
    return event;
  }

  async reconcileNow(limit = 50) {
    this.requireReconciliationEnabled();
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const result = await this.dispatch.reconcileSignals(take);
    return { generatedAt: new Date().toISOString(), ...result };
  }
}
