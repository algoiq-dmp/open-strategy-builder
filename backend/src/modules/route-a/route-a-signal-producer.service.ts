import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { canonicalJson, sha256Hex } from '../../common/canonical-strategy/canonical-strategy';
import {
  assertRouteAConfigOrThrow,
  loadRouteAConfig,
  normalizeOwnerSubLogin,
} from './route-a.config';
import {
  validateRouteASignalRequest,
  type RouteASourceType,
  type RouteASignalType,
} from './route-a-signal.contract';
import {
  RouteASignalEligibilityService,
  type RouteASignalEligibilityResult,
} from './route-a-signal-eligibility.service';

export interface RouteAProducerInput {
  strategyId: string;
  sourceId: string;
  sourceType: RouteASourceType | string;
  ownerSubLogin?: string;
  externalStrategyId?: string;
  canonicalStrategyId?: string;
  externalStrategyVersion?: string;
  configVersion?: number;
  signalId?: string;
  idempotencyKey?: string;
  correlationId?: string;
  generatedAtUtc?: string;
  sourceEventId?: string;
  signal: Record<string, any>;
  strategyContext?: {
    strategyName?: string;
    signalReason?: string;
    ruleReference?: string;
  };
}

export interface RouteAEvaluationExecutionFields {
  side: 'BUY' | 'SELL';
  exchange: 'NSE' | 'BSE';
  segment: 'FO' | 'CM' | 'CD' | 'MCX';
  symbol: string;
  token: string | number;
  quantity: number;
  orderType: 'LIMIT' | 'MARKET' | 'SL' | 'SL-M';
  product: 'NRML' | 'MIS' | 'CNC';
  validity: 'DAY' | 'IOC';
  price?: number;
  triggerPrice?: number;
  legId?: string;
}

export interface RouteAEvaluationLike {
  verdict: string;
  entryMatched: boolean | null;
  stopTriggered: boolean | null;
  exitTriggered: boolean | null;
  summary?: string;
  evaluationId?: string | null;
}

export interface RouteAEvaluationProducerInput {
  strategyId: string;
  sourceId: string;
  sourceType: RouteASourceType | string;
  ownerSubLogin?: string;
  signalId?: string;
  idempotencyKey?: string;
  correlationId?: string;
  generatedAtUtc?: string;
  sourceEventId?: string;
  signalReason?: string;
  ruleReference?: string;
  signalTypeOverride?: RouteASignalType;
  evaluation: RouteAEvaluationLike;
  execution: RouteAEvaluationExecutionFields;
}

export interface RouteATestSourceInput extends Omit<RouteAProducerInput, 'sourceId' | 'sourceType' | 'strategyContext'> {
  sourceId?: string;
  sourceType?: RouteASourceType | string;
  signalReason?: string;
  ruleReference?: string;
  strategyName?: string;
}

export function signalTypeFromEvaluation(evaluation: RouteAEvaluationLike): RouteASignalType | null {
  const verdict = String(evaluation.verdict ?? '').toUpperCase();
  if (verdict === 'ENTRY' && evaluation.entryMatched === true) return 'ENTRY';
  if (evaluation.stopTriggered === true || evaluation.exitTriggered === true || verdict === 'EXIT') return 'EXIT';
  return null;
}

/**
 * Route A signal producer (Sprint 2). Builds strict Route A signal requests
 * from normalized source input or an observe-only rule evaluation, enforces the
 * local eligibility gate, and persists the signal outbox row before any send.
 *
 * This service never performs network I/O, never calls Middleware/Vega/broker
 * and never executes orders. Main Kuber Alpha delivery is Sprint 3.
 */
@Injectable()
export class RouteASignalProducerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibility: RouteASignalEligibilityService,
  ) {}

  private get db(): any {
    return this.prisma as any;
  }

  private requireEnabled() {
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

  private resolveIdempotencyKey(input: {
    idempotencyKey?: string;
    sourceEventId?: string;
    sourceId?: string;
  }, generatedSignalId: string): string {
    const supplied = String(input.idempotencyKey ?? '').trim();
    if (supplied) return supplied.slice(0, 160);
    const sourceEventId = String(input.sourceEventId ?? '').trim();
    if (sourceEventId) {
      return `route-a:${String(input.sourceId ?? '').trim()}:${sourceEventId}`.slice(0, 160);
    }
    return generatedSignalId;
  }

  private buildValidationError(result: { code: string; errors: string[] }): BadRequestException {
    return new BadRequestException({
      statusCode: 400,
      error: result.code,
      message: 'Route A signal request validation failed',
      details: result.errors,
    });
  }

  async enqueueFromSource(input: RouteAProducerInput) {
    const config = this.requireEnabled();
    const strategyId = String(input?.strategyId ?? '').trim();
    if (!strategyId) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_STRATEGY_REQUIRED',
        message: 'strategyId is required',
      });
    }
    const signalId = String(input.signalId ?? '').trim() || `SF-SIG-${randomUUID()}`;
    const idempotencyKey = this.resolveIdempotencyKey(
      {
        idempotencyKey: input.idempotencyKey,
        sourceEventId: input.sourceEventId,
        sourceId: input.sourceId,
      },
      signalId,
    );

    if (this.db.routeASignalOutbox?.findUnique) {
      const existing = await this.db.routeASignalOutbox.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.strategyId !== strategyId) {
          throw new ConflictException({
            statusCode: 409,
            error: 'ROUTE_A_IDEMPOTENCY_CONFLICT',
            message: 'idempotencyKey is already used by another strategy signal.',
          });
        }
        return existing;
      }
    }

    const eligibility: RouteASignalEligibilityResult = await this.eligibility.resolve({
      strategyId,
      sourceId: input.sourceId,
      sourceType: input.sourceType,
      ownerSubLogin: input.ownerSubLogin,
      externalStrategyId: input.externalStrategyId,
      canonicalStrategyId: input.canonicalStrategyId,
      externalStrategyVersion: input.externalStrategyVersion,
      configVersion: input.configVersion,
    });
    if (!eligibility.eligible) {
      throw new ConflictException({
        statusCode: 409,
        error: eligibility.reasonCode,
        message: eligibility.reasonMessage,
      });
    }

    const signalReason = String(input.strategyContext?.signalReason ?? '').trim();
    if (!signalReason) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_SIGNAL_REASON_REQUIRED',
        message: 'strategyContext.signalReason is required',
      });
    }
    const ownerSubLogin = eligibility.ownerSubLogin;
    const correlationId = String(input.correlationId ?? '').trim() || randomUUID();
    const generatedAtUtc = String(input.generatedAtUtc ?? '').trim() || new Date().toISOString();

    const candidate = {
      schemaVersion: '1.0',
      signalId,
      idempotencyKey,
      correlationId,
      externalStrategyId: eligibility.externalStrategyId,
      canonicalStrategyId: eligibility.canonicalStrategyId,
      externalStrategyVersion: eligibility.externalStrategyVersion,
      configVersion: eligibility.configVersion,
      ownerSubLogin,
      sourceId: eligibility.sourceId,
      sourceType: String(input.sourceType ?? '').trim().toUpperCase(),
      generatedAtUtc,
      signal: input.signal,
      strategyContext: {
        strategyName: String(input.strategyContext?.strategyName ?? '').trim() || eligibility.strategyName,
        signalReason,
        ...(String(input.strategyContext?.ruleReference ?? '').trim()
          ? { ruleReference: String(input.strategyContext?.ruleReference).trim() }
          : {}),
      },
    };
    const validated = validateRouteASignalRequest(candidate);
    if (!validated.ok) {
      throw this.buildValidationError(validated);
    }
    const request = validated.value;
    const requestHash = sha256Hex(canonicalJson(request));

    try {
      return await this.db.routeASignalOutbox.create({
        data: {
          signalId: request.signalId,
          idempotencyKey: request.idempotencyKey,
          correlationId: request.correlationId,
          strategyId,
          externalStrategyId: request.externalStrategyId,
          canonicalStrategyId: request.canonicalStrategyId,
          externalStrategyVersion: request.externalStrategyVersion,
          configVersion: request.configVersion,
          ownerSubLogin: request.ownerSubLogin,
          sourceId: request.sourceId,
          sourceType: request.sourceType,
          signalType: request.signal.signalType,
          requestPayload: request,
          requestHash,
          payloadBytes: validated.bytes,
          status: 'PENDING',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      });
    } catch (error) {
      const code = (error as any)?.code;
      if (code === 'P2002' && this.db.routeASignalOutbox?.findUnique) {
        const existing = await this.db.routeASignalOutbox.findUnique({ where: { idempotencyKey } });
        if (existing) {
          if (existing.strategyId !== strategyId) {
            throw new ConflictException({
              statusCode: 409,
              error: 'ROUTE_A_IDEMPOTENCY_CONFLICT',
              message: 'idempotencyKey is already used by another strategy signal.',
            });
          }
          return existing;
        }
      }
      throw error;
    }
  }

  async enqueueFromEvaluation(input: RouteAEvaluationProducerInput) {
    const signalType = input.signalTypeOverride ?? signalTypeFromEvaluation(input.evaluation);
    if (!signalType) {
      throw new ConflictException({
        statusCode: 409,
        error: 'ROUTE_A_NO_SIGNAL_VERDICT',
        message: `Observe-only evaluation verdict ${input.evaluation?.verdict ?? 'UNKNOWN'} does not emit a Route A signal.`,
      });
    }
    const execution = input.execution;
    if (!execution || typeof execution !== 'object') {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_EXECUTION_FIELDS_REQUIRED',
        message: 'execution fields (exchange/segment/symbol/token/quantity/orderType/product/validity/side) are required',
      });
    }
    const signal: Record<string, any> = {
      signalType,
      side: execution.side,
      exchange: execution.exchange,
      segment: execution.segment,
      symbol: execution.symbol,
      token: execution.token,
      quantity: execution.quantity,
      orderType: execution.orderType,
      product: execution.product,
      validity: execution.validity,
      ...(execution.price !== undefined ? { price: execution.price } : {}),
      ...(execution.triggerPrice !== undefined ? { triggerPrice: execution.triggerPrice } : {}),
      ...(execution.legId ? { legId: execution.legId } : {}),
    };
    const signalReason =
      String(input.signalReason ?? '').trim() ||
      `Rule evaluation ${String(input.evaluation.verdict ?? '').toUpperCase()} (${String(input.evaluation.summary ?? 'observe-only').slice(0, 400)})`;
    const ruleReference =
      String(input.ruleReference ?? '').trim() ||
      `rule-evaluator:${String(input.evaluation.verdict ?? '').toUpperCase()}:${input.evaluation.evaluationId ?? 'unsaved'}`;
    return this.enqueueFromSource({
      strategyId: input.strategyId,
      sourceId: input.sourceId,
      sourceType: input.sourceType,
      ownerSubLogin: input.ownerSubLogin,
      signalId: input.signalId,
      idempotencyKey: input.idempotencyKey,
      correlationId: input.correlationId,
      generatedAtUtc: input.generatedAtUtc,
      sourceEventId: input.sourceEventId,
      signal,
      strategyContext: {
        signalReason,
        ruleReference: ruleReference.slice(0, 500),
      },
    });
  }

  private async isStrategyAllowlisted(config: ReturnType<typeof loadRouteAConfig>, strategyId: string): Promise<boolean> {
    if (config.paperStrategyAllowlist.length === 0) return false;
    if (config.paperStrategyAllowlist.includes(strategyId)) return true;
    const mapping = this.db.routeAStrategyMapping?.findUnique
      ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId } })
      : null;
    if (!mapping) return false;
    return (
      config.paperStrategyAllowlist.includes(String(mapping.externalStrategyId)) ||
      (mapping.canonicalStrategyId
        ? config.paperStrategyAllowlist.includes(String(mapping.canonicalStrategyId))
        : false)
    );
  }

  /**
   * Explicit PAPER test source path. Produces a signal through the same
   * eligibility/outbox pipeline but is labelled TEST-ONLY in the request and
   * requires a non-empty PAPER strategy allowlist. It is not a real connector.
   */
  async enqueueTestSource(input: RouteATestSourceInput) {
    const config = this.requireEnabled();
    const strategyId = String(input?.strategyId ?? '').trim();
    if (!strategyId) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROUTE_A_STRATEGY_REQUIRED',
        message: 'strategyId is required',
      });
    }
    if (!(await this.isStrategyAllowlisted(config, strategyId))) {
      throw new ConflictException({
        statusCode: 409,
        error: config.paperStrategyAllowlist.length === 0 ? 'ROUTE_A_TEST_SOURCE_ALLOWLIST_REQUIRED' : 'ROUTE_A_STRATEGY_NOT_ALLOWLISTED',
        message: 'PAPER test source requires the strategy in ROUTE_A_PAPER_STRATEGY_ALLOWLIST.',
      });
    }
    const sourceId = String(input.sourceId ?? 'PAPER_TEST_SOURCE').trim() || 'PAPER_TEST_SOURCE';
    const sourceType = String(input.sourceType ?? 'MANUAL').trim().toUpperCase();
    const signalReason = String(input.signalReason ?? '').trim();
    const outbox = await this.enqueueFromSource({
      strategyId,
      sourceId,
      sourceType,
      ownerSubLogin: input.ownerSubLogin,
      signalId: input.signalId,
      idempotencyKey: input.idempotencyKey,
      correlationId: input.correlationId,
      generatedAtUtc: input.generatedAtUtc,
      sourceEventId: input.sourceEventId,
      signal: input.signal,
      strategyContext: {
        strategyName: input.strategyName,
        signalReason: signalReason || 'PAPER TEST SOURCE signal (test-only, not a real connector)',
        ruleReference: String(input.ruleReference ?? 'PAPER_TEST_SOURCE').trim() || 'PAPER_TEST_SOURCE',
      },
    });
    return {
      testOnly: true,
      disclaimer:
        'PAPER test source only. This validates the Route A pipeline and is not counted as a real source connector or execution.',
      outbox,
    };
  }

  async listSignals(limit = 100, filters: { status?: string; strategyId?: string } = {}) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const where: Record<string, any> = {};
    if (filters.status) where.status = String(filters.status).trim().toUpperCase();
    if (filters.strategyId) where.strategyId = String(filters.strategyId).trim();
    const signals = this.db.routeASignalOutbox?.findMany
      ? await this.db.routeASignalOutbox.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take,
          include: { strategy: { select: { id: true, name: true, version: true, status: true } } },
        })
      : [];
    const counts = {
      pending: 0,
      processing: 0,
      accepted: 0,
      pendingMain: 0,
      rejected: 0,
      failed: 0,
      deadLetter: 0,
      unknown: 0,
    };
    for (const row of signals as any[]) {
      const key = String(row?.status ?? '').toUpperCase();
      if (key === 'PENDING') counts.pending += 1;
      else if (key === 'PROCESSING') counts.processing += 1;
      else if (key === 'ACCEPTED') counts.accepted += 1;
      else if (key === 'PENDING_MAIN') counts.pendingMain += 1;
      else if (key === 'REJECTED') counts.rejected += 1;
      else if (key === 'FAILED') counts.failed += 1;
      else if (key === 'DEAD_LETTER') counts.deadLetter += 1;
      else if (key === 'UNKNOWN') counts.unknown += 1;
    }
    return { generatedAt: new Date().toISOString(), count: signals.length, counts, signals };
  }

  async getSignal(idOrSignalId: string) {
    const key = String(idOrSignalId ?? '').trim();
    if (!key) throw new NotFoundException('Route A signal not found');
    const row = this.db.routeASignalOutbox?.findFirst
      ? await this.db.routeASignalOutbox.findFirst({
          where: { OR: [{ id: key }, { signalId: key }] },
          include: { strategy: { select: { id: true, name: true, version: true, status: true } } },
        })
      : null;
    if (!row) throw new NotFoundException(`Route A signal ${key} not found`);
    return row;
  }

  /** Builds/validates an owner-normalised request without persisting (useful for tests/ops). */
  normalizeOwner(owner: string): string {
    return normalizeOwnerSubLogin(owner);
  }
}
