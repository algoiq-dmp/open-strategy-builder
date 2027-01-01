import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { LakshmiLiveService } from '../market-data/lakshmi-live.service';
import {
  buildLiveObservationFromSnapshot,
  defaultUnderlyingFromStrategy,
  type LiveObservationRequest,
} from './live-observation';
import { evaluateExit, evaluateStopLoss, evaluateDisableRule } from './exit-stop.evaluator';
import {
  RULE_FIELDS,
  isPlainObject,
  resolveAsOf,
  resolveObservationMetrics,
  resolvePositionContext,
} from './observation';
import { evaluateEntryRules, RULE_CAPABILITIES } from './rule-tree.evaluator';
import {
  ConditionCheckTrace,
  EvaluationResult,
  EvaluationVerdict,
  MarketObservationInput,
  RuleField,
} from './rule-evaluator.types';

/**
 * Observe-only Strategy Rule Evaluation Service (BUG-01 / master-testing condition 1).
 *
 * Reads a saved strategy's rule blobs, evaluates them against a market
 * observation and writes a signal-log row. There is intentionally NO import of
 * the execution handoff, strategy instances, trade-reference service or orders:
 * this service cannot place, forward or create anything. `executed` is always
 * `false`.
 */

export interface EvaluateOptions {
  userId?: string | null;
  source?: string;
  persist?: boolean;
}

const MAX_LIST = 200;

@Injectable()
export class RuleEvaluationService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly liveMarketData?: LakshmiLiveService,
  ) {}

  /**
   * Observe-only live evaluation: builds the observation from the current
   * Lakshmi Algo WebSocket snapshot (quote + optional live option quote) and
   * evaluates the saved strategy rules. Fails closed when the feed is
   * disconnected, the requested underlying quote is missing, or the quote is
   * stale (unless allowStale is explicitly requested for diagnostics).
   */
  async evaluateStrategyLive(
    strategyId: string,
    request: LiveObservationRequest & { persist?: boolean } = {},
    options: EvaluateOptions = {},
  ) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      select: { id: true, name: true, marketSelection: true },
    });
    if (!strategy) throw new NotFoundException(`strategy ${strategyId} not found`);
    if (!this.liveMarketData) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'LIVE_MARKET_DATA_UNAVAILABLE',
        message: 'Live market-data connector is not available in this runtime.',
      });
    }
    const snapshot = this.liveMarketData.getSnapshot() as any;
    const underlying = request.underlying || defaultUnderlyingFromStrategy(strategy);
    const built = buildLiveObservationFromSnapshot(snapshot, { ...request, underlying });
    if (!built.ok) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: built.code,
        message: built.message,
      });
    }
    const result = await this.evaluateStrategy(strategyId, built.observation, {
      userId: options.userId,
      source: 'LIVE_OBSERVE_ONLY',
      persist: request.persist,
    });
    return {
      ...result,
      live: built.meta,
      disclaimer:
        'Observe-only live evaluation from the read-only Lakshmi Algo feed. Nothing was executed, no strategy instance/order was created. Greeks/IV and indicator history not present in the feed remain missing.',
    };
  }

  async evaluateStrategy(
    strategyId: string,
    observationInput: unknown,
    options: EvaluateOptions = {},
  ): Promise<EvaluationResult> {
    if (observationInput !== undefined && observationInput !== null && !isPlainObject(observationInput)) {
      throw new BadRequestException('observation must be a JSON object');
    }
    const observation = (observationInput ?? {}) as Record<string, unknown>;

    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      select: {
        id: true,
        name: true,
        version: true,
        status: true,
        entryRules: true,
        stopLossConfig: true,
        exitConfig: true,
        portfolioRules: true,
      },
    });
    if (!strategy) throw new NotFoundException(`strategy ${strategyId} not found`);

    const now = new Date();
    const metrics = resolveObservationMetrics(observation as MarketObservationInput, now);
    const position = resolvePositionContext(observation);

    const entry = evaluateEntryRules(strategy.entryRules, metrics);
    const stopLoss = evaluateStopLoss(strategy.stopLossConfig, metrics, position);
    const exit = evaluateExit(strategy.exitConfig, metrics, position);
    const disable = evaluateDisableRule(strategy.portfolioRules, metrics);

    // Position state decides which question is being answered: with position
    // inputs supplied, EXIT/stop conditions take precedence (an open position
    // must be exited); without them the evaluation is an entry decision and
    // stop/exit results stay advisory flags on the result.
    const hasPositionState =
      position.positionPnl !== undefined ||
      position.positionPnlPct !== undefined ||
      position.highestPnl !== undefined ||
      position.elapsedMinutes !== undefined;

    const verdict = decideVerdict(
      entry.matched,
      stopLoss.triggered,
      exit.triggered,
      disable.triggered,
      hasPositionState,
    );
    const missingInputs = unique([
      ...entry.missing,
      ...disable.missing,
      ...(hasPositionState ? [...stopLoss.missing, ...exit.missing] : []),
    ]);
    const summary = buildSummary(
      verdict,
      stopLoss.checks,
      exit.checks,
      disable.checks,
      missingInputs,
      hasPositionState,
    );
    const asOf = resolveAsOf(observation, now);

    let evaluationId: string | null = null;
    if (options.persist !== false) {
      const created = await this.prisma.strategyEvaluationLog.create({
        data: {
          strategyId: strategy.id,
          strategyName: strategy.name,
          strategyVersion: strategy.version ?? null,
          mode: 'OBSERVE_ONLY',
          verdict,
          entryMatched: entry.matched,
          stopTriggered: stopLoss.triggered,
          exitTriggered: exit.triggered,
          observation: observation as Prisma.InputJsonValue,
          metrics: {
            values: metrics.values,
            sources: metrics.sources,
            previous: metrics.previous,
            missing: metrics.missing,
          } as Prisma.InputJsonValue,
          trace: {
            entry,
            stopLoss,
            exit,
            disable,
          } as unknown as Prisma.InputJsonValue,
          missingInputs: missingInputs as Prisma.InputJsonValue,
          summary,
          source: options.source ?? 'API',
          asOf,
          createdById: options.userId ?? null,
        },
        select: { id: true },
      });
      evaluationId = created.id;
    }

    return {
      evaluationId,
      strategyId: strategy.id,
      strategyName: strategy.name,
      strategyVersion: strategy.version ?? null,
      mode: 'OBSERVE_ONLY',
      executed: false,
      verdict,
      entryMatched: entry.matched,
      stopTriggered: stopLoss.triggered,
      exitTriggered: exit.triggered,
      disableRuleMatched: disable.triggered,
      entry,
      stopLoss,
      exit,
      disable,
      metrics,
      missingInputs,
      asOf: asOf.toISOString(),
      evaluatedAt: now.toISOString(),
      summary,
    };
  }

  async listEvaluations(strategyId: string, limit = 25) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      select: { id: true },
    });
    if (!strategy) throw new NotFoundException(`strategy ${strategyId} not found`);

    const take = Math.min(Math.max(Math.floor(Number(limit) || 25), 1), MAX_LIST);
    const rows = await this.prisma.strategyEvaluationLog.findMany({
      where: { strategyId },
      orderBy: { evaluatedAt: 'desc' },
      take,
      select: {
        id: true,
        strategyId: true,
        strategyVersion: true,
        mode: true,
        verdict: true,
        entryMatched: true,
        stopTriggered: true,
        exitTriggered: true,
        summary: true,
        missingInputs: true,
        source: true,
        asOf: true,
        evaluatedAt: true,
        createdById: true,
      },
    });
    return rows.map((row) => ({ ...row, executed: false as const }));
  }

  async getEvaluation(id: string) {
    const row = await this.prisma.strategyEvaluationLog.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`evaluation ${id} not found`);
    return { ...row, executed: false as const };
  }

  /** Describes the supported fields, operators, indicator defaults and semantics. */
  capabilities() {
    return {
      mode: 'OBSERVE_ONLY',
      executed: false,
      description:
        'Evaluates a saved strategy\u2019s entry rules, stop-loss and exit conditions against a market observation and logs the would-be signal. It never places orders, creates strategy instances or calls an execution transport.',
      fields: RULE_FIELDS as RuleField[],
      fieldOperators: RULE_CAPABILITIES,
      operators: {
        comparison: ['>', '<', '>=', '<=', '==', '!='],
        range: ['BETWEEN'],
        crossing: ['CROSSES_ABOVE', 'CROSSES_BELOW'],
      },
      semantics: {
        BETWEEN: 'inclusive range; value "from|to"; HH:MM bounds when field is time',
        CROSSES_ABOVE: 'previous <= target AND current > target (target may be a field name)',
        CROSSES_BELOW: 'previous >= target AND current < target (target may be a field name)',
        NOT: 'negation of the AND of the group\u2019s children',
        groups: 'entry rules: any enabled top-level group matching is an entry',
        unknown: 'a missing input evaluates to unknown (null), never false',
        verdict:
          'with position inputs (positionPnl / positionPnlPct / highestPnl / elapsedMinutes) supplied, a triggered stop/exit yields EXIT; otherwise the verdict is the entry decision: ENTRY, DISABLED (strategy disable rule), INSUFFICIENT_DATA, or HOLD. Stop/exit flags are always reported on the result',
        stopLoss: 'positionPnl <= -initialStop/value, <= -emergencyStop, drawdown >= trailingStop, elapsedMinutes >= timeBasedStop, conditionalStop rule group',
        exit:
          'positionPnl >= value, positionPnlPct >= percentage, elapsedMinutes >= timeExit, trailing drawdown after activation, indicatorExit / oppositeSignalExit rules, endOfDaySquareOff time; partialExit tranches are advisory only',
      },
      indicatorDefaults: {
        smaPeriod: 20,
        emaPeriod: 20,
        rsiPeriod: 14,
        macd: { fast: 12, slow: 26, signal: 9 },
        bollinger: { period: 20, stdDev: 2 },
        atrPeriod: 14,
        hvPeriod: 20,
        tradingDaysPerYear: 252,
      },
      positionInputs: ['positionPnl', 'positionPnlPct', 'highestPnl', 'elapsedMinutes'],
      liveObservation: {
        endpoint: 'POST /api/rule-evaluator/strategies/:strategyId/evaluate-live',
        feed: 'LAKSHMI_WS (read-only)',
        fieldsProvided: ['price', 'open', 'high', 'low', 'close', 'volume', 'previous (prevClose)', 'option_premium', 'days_to_expiry'],
        fieldsNotProvided: ['delta', 'gamma', 'theta', 'vega', 'iv', 'hv', 'iv_percentile', 'candles/indicators (provided only via explicit overrides/candles)'],
        failClosed: 'disconnected feed, missing underlying quote or stale quote (unless allowStale=true diagnostics override) -> HTTP 503, executed=false',
      },
    };
  }
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function decideVerdict(
  entryMatched: true | false | null,
  stopTriggered: true | false | null,
  exitTriggered: true | false | null,
  disableTriggered: true | false | null,
  evaluatingPosition: boolean,
): EvaluationVerdict {
  // Evaluating an open position: an exit/stop takes precedence — that is the action.
  if (evaluatingPosition && (stopTriggered === true || exitTriggered === true)) return 'EXIT';
  if (disableTriggered === true) return 'DISABLED';
  if (entryMatched === true) return disableTriggered === null ? 'INSUFFICIENT_DATA' : 'ENTRY';
  if (entryMatched === null) return 'INSUFFICIENT_DATA';
  return 'HOLD';
}

function buildSummary(
  verdict: EvaluationVerdict,
  stopChecks: ConditionCheckTrace[],
  exitChecks: ConditionCheckTrace[],
  disableChecks: ConditionCheckTrace[],
  missingInputs: string[],
  evaluatingPosition: boolean,
): string {
  const triggeredLabels = [...stopChecks, ...exitChecks, ...disableChecks]
    .filter((c) => c.advisory !== true && c.result === true)
    .map((c) => c.label);
  const exitLabels = [...stopChecks, ...exitChecks]
    .filter((c) => c.advisory !== true && c.result === true)
    .map((c) => c.label);
  switch (verdict) {
    case 'EXIT':
      return `Would signal EXIT (observe only, nothing executed): ${triggeredLabels.join('; ') || 'exit condition met'}.`;
    case 'ENTRY':
      return 'Would signal ENTRY (observe only, nothing executed): all enabled entry rules matched.';
    case 'DISABLED':
      return `Entry blocked by the strategy disable rule (observe only, nothing executed): ${triggeredLabels.join('; ') || 'disable rule matched'}.`;
    case 'INSUFFICIENT_DATA':
      return `No decision — required input(s) missing: ${missingInputs.join(', ') || 'unknown'}.`;
    default:
      return !evaluatingPosition && exitLabels.length > 0
        ? `No entry signal — entry conditions not met. For an open position the exit/stop conditions would trigger: ${exitLabels.join('; ')} (observe only, nothing executed).`
        : 'No signal — entry conditions not met (observe only, nothing executed).';
  }
}
