import { isPlainObject, parseTimeMinutes, PositionContext } from './observation';
import { evaluateRuleGroup, evaluateRuleNode, collectGroupMissing } from './rule-tree.evaluator';
import {
  CheckKind,
  ConditionCheckTrace,
  ConditionEvaluation,
  ResolvedMetrics,
  Tri,
  UnknownReason,
} from './rule-evaluator.types';

/**
 * Stop-loss / target / exit evaluation — observe-only.
 *
 * Uses the canonical builder config shapes stored in
 * `Strategy.stopLossConfig`, `Strategy.exitConfig` and `Strategy.portfolioRules`.
 * Only checks that can be decided from the supplied observation are evaluated;
 * a check whose input is missing returns `null` (unknown), never `false`.
 *
 * `positionPnl` is the open position's mark-to-market P&L in rupees (negative is
 * a loss). `positionPnlPct` is P&L as a percentage of capital at risk.
 * `highestPnl` is the peak P&L reached since entry (for trailing checks).
 * `elapsedMinutes` is minutes since entry (for time-based checks).
 */

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function check(
  kind: CheckKind,
  label: string,
  result: Tri,
  extra: Partial<ConditionCheckTrace> = {},
): ConditionCheckTrace {
  return { kind, label, result, ...extra };
}

function summarise(triggered: Tri): ConditionEvaluation['triggered'] {
  return triggered;
}

function aggregate(checks: ConditionCheckTrace[]): { triggered: Tri; missing: string[] } {
  const core = checks.filter((c) => c.advisory !== true);
  if (core.length === 0) return { triggered: false, missing: [] };
  const missing = unique(core.flatMap((c) => (c.result === null ? c.missing ?? [] : [])));
  if (core.some((c) => c.result === true)) return { triggered: true, missing };
  if (core.some((c) => c.result === null)) return { triggered: null, missing };
  return { triggered: false, missing };
}

/**
 * portfolioRules.strategyDisableRules — a hard gate that blocks new entries
 * (e.g. "disable at/after 15:15" or "disable outside price range").
 */
export function evaluateDisableRule(
  portfolioRules: unknown,
  metrics: ResolvedMetrics,
): ConditionEvaluation {
  if (!isPlainObject(portfolioRules)) {
    return { triggered: false, checks: [], advisory: [], missing: [] };
  }
  const rule = portfolioRules.strategyDisableRules;
  if (!isPlainObject(rule) || rule.enabled === false) {
    return { triggered: false, checks: [], advisory: [], missing: [] };
  }

  const trace = evaluateRuleGroup(rule, metrics);
  if (trace.result === null && trace.reason === 'NO_RULES') {
    // Enabled but empty disable-rule group: not configured, never DISABLED/unknown.
    return { triggered: false, checks: [], advisory: [], missing: [] };
  }
  const missing = trace.result === null ? collectGroupMissing(trace) : [];
  const entry = check(
    'DISABLE_RULE',
    typeof rule.label === 'string' && rule.label ? `Disable rule: ${rule.label}` : 'Strategy disable rule',
    trace.result,
    { rule: trace, ...(missing.length ? { missing } : {}) },
  );
  return { triggered: trace.result, checks: [entry], advisory: [], missing };
}

/** stopLossConfig: rupee stop, emergency stop, trailing stop, time stop, conditional rule group. */
export function evaluateStopLoss(
  stopLossConfig: unknown,
  metrics: ResolvedMetrics,
  position: PositionContext,
): ConditionEvaluation {
  if (!isPlainObject(stopLossConfig) || stopLossConfig.enabled === false) {
    return { triggered: false, checks: [], advisory: [], missing: [] };
  }

  const checks: ConditionCheckTrace[] = [];
  const pnl = position.positionPnl;

  // Primary stop: initialStop (fallback `value` when initialStop is 0/absent).
  const rawInitial = num(stopLossConfig.initialStop);
  const initial =
    rawInitial !== null && rawInitial > 0 ? rawInitial : num(stopLossConfig.value);
  if (initial !== null && initial > 0) {
    const threshold = -Math.abs(initial);
    if (pnl === undefined) {
      checks.push(
        check('STOP', `Stop loss: position P&L ≤ ${threshold}`, null, {
          expected: threshold,
          reason: 'MISSING_INPUT',
          missing: ['positionPnl'],
        }),
      );
    } else {
      checks.push(
        check('STOP', `Stop loss: position P&L ≤ ${threshold}`, pnl <= threshold, {
          actual: pnl,
          expected: threshold,
        }),
      );
    }
  }

  // Emergency stop (harder floor).
  const emergency = num(stopLossConfig.emergencyStop);
  if (emergency !== null && emergency > 0) {
    const threshold = -Math.abs(emergency);
    if (pnl === undefined) {
      checks.push(
        check('EMERGENCY_STOP', `Emergency stop: position P&L ≤ ${threshold}`, null, {
          expected: threshold,
          reason: 'MISSING_INPUT',
          missing: ['positionPnl'],
        }),
      );
    } else {
      checks.push(
        check('EMERGENCY_STOP', `Emergency stop: position P&L ≤ ${threshold}`, pnl <= threshold, {
          actual: pnl,
          expected: threshold,
        }),
      );
    }
  }

  // Trailing stop: drawdown from peak P&L reaches trailingStop.
  const trailing = num(stopLossConfig.trailingStop);
  if (trailing !== null && trailing > 0) {
    const highest = position.highestPnl;
    const missing: string[] = [];
    if (pnl === undefined) missing.push('positionPnl');
    if (highest === undefined) missing.push('highestPnl');
    if (missing.length > 0) {
      checks.push(
        check('TRAILING_STOP', `Trailing stop: drawdown from peak ≥ ${trailing}`, null, {
          expected: trailing,
          reason: 'MISSING_INPUT',
          missing,
        }),
      );
    } else {
      const drawdown = (highest as number) - (pnl as number);
      checks.push(
        check('TRAILING_STOP', `Trailing stop: drawdown from peak ≥ ${trailing}`, drawdown >= trailing, {
          actual: drawdown,
          expected: trailing,
        }),
      );
    }
  }

  // Time-based stop: elapsed minutes since entry reaches timeBasedStop.
  const timeStop = num(stopLossConfig.timeBasedStop);
  if (timeStop !== null && timeStop > 0) {
    const elapsed = position.elapsedMinutes;
    if (elapsed === undefined) {
      checks.push(
        check('TIME_STOP', `Time stop: elapsed minutes ≥ ${timeStop}`, null, {
          expected: timeStop,
          reason: 'MISSING_INPUT',
          missing: ['elapsedMinutes'],
        }),
      );
    } else {
      checks.push(
        check(
          'TIME_STOP',
          `Time stop: elapsed minutes ≥ ${timeStop}`,
          elapsed >= timeStop,
          { actual: elapsed, expected: timeStop },
        ),
      );
    }
  }

  // Conditional stop: a normal rule group evaluated against the observation.
  const conditional = stopLossConfig.conditionalStop;
  if (isPlainObject(conditional) && conditional.enabled !== false) {
    const trace = evaluateRuleGroup(conditional, metrics);
    if (!(trace.result === null && trace.reason === 'NO_RULES')) {
      const missing = trace.result === null ? collectGroupMissing(trace) : [];
      checks.push(
        check(
          'CONDITIONAL_STOP',
          typeof conditional.label === 'string' && conditional.label
            ? `Conditional stop: ${conditional.label}`
            : 'Conditional stop rule group',
          trace.result,
          { rule: trace, ...(missing.length ? { missing } : {}) },
        ),
      );
    }
  }

  const { triggered, missing } = aggregate(checks);
  return { triggered: summarise(triggered), checks, advisory: [], missing };
}

/** exitConfig: target (rupee / percent), time exit, trailing exit, indicator rules, EOD square-off, partial targets. */
export function evaluateExit(
  exitConfig: unknown,
  metrics: ResolvedMetrics,
  position: PositionContext,
): ConditionEvaluation {
  if (!isPlainObject(exitConfig) || exitConfig.enabled === false) {
    return { triggered: false, checks: [], advisory: [], missing: [] };
  }

  const checks: ConditionCheckTrace[] = [];
  const advisory: ConditionCheckTrace[] = [];
  const pnl = position.positionPnl;
  const pnlPct = position.positionPnlPct;
  const elapsed = position.elapsedMinutes;

  // Rupee target.
  const target = num(exitConfig.value);
  if (target !== null && target > 0) {
    if (pnl === undefined) {
      checks.push(
        check('TARGET', `Target: position P&L ≥ ${target}`, null, {
          expected: target,
          reason: 'MISSING_INPUT',
          missing: ['positionPnl'],
        }),
      );
    } else {
      checks.push(
        check('TARGET', `Target: position P&L ≥ ${target}`, pnl >= target, {
          actual: pnl,
          expected: target,
        }),
      );
    }
  }

  // Percentage target.
  const percentage = num(exitConfig.percentage);
  if (percentage !== null && percentage > 0) {
    if (pnlPct === undefined) {
      checks.push(
        check('TARGET_PERCENT', `Target: position P&L ≥ ${percentage}%`, null, {
          expected: percentage,
          reason: 'MISSING_INPUT',
          missing: ['positionPnlPct'],
        }),
      );
    } else {
      checks.push(
        check('TARGET_PERCENT', `Target: position P&L ≥ ${percentage}%`, pnlPct >= percentage, {
          actual: pnlPct,
          expected: percentage,
        }),
      );
    }
  }

  // Time exit (minutes since entry).
  const timeExit = num(exitConfig.timeExit);
  if (timeExit !== null && timeExit > 0) {
    if (elapsed === undefined) {
      checks.push(
        check('TIME_EXIT', `Time exit: elapsed minutes ≥ ${timeExit}`, null, {
          expected: timeExit,
          reason: 'MISSING_INPUT',
          missing: ['elapsedMinutes'],
        }),
      );
    } else {
      checks.push(
        check('TIME_EXIT', `Time exit: elapsed minutes ≥ ${timeExit}`, elapsed >= timeExit, {
          actual: elapsed,
          expected: timeExit,
        }),
      );
    }
  }

  const parameters = isPlainObject(exitConfig.parameters) ? exitConfig.parameters : {};

  // Trailing exit: after activation peak, a drawdown of trailDistance exits.
  const rawTrailDistance = num(exitConfig.trailDistance);
  const trailDistance =
    rawTrailDistance !== null && rawTrailDistance > 0
      ? rawTrailDistance
      : num(parameters.trailDistance);
  const trailingEnabled = parameters.trailingStopLoss === true;
  if (trailingEnabled && trailDistance !== null && trailDistance > 0) {
    const activation = num(exitConfig.trailingActivation) ?? 0;
    const highest = position.highestPnl;
    const missing: string[] = [];
    if (pnl === undefined) missing.push('positionPnl');
    if (highest === undefined) missing.push('highestPnl');
    if (missing.length > 0) {
      checks.push(
        check('TRAILING_EXIT', `Trailing exit: drawdown from peak ≥ ${trailDistance}`, null, {
          expected: trailDistance,
          reason: 'MISSING_INPUT',
          missing,
        }),
      );
    } else {
      const maxPnl = highest as number;
      const drawdown = maxPnl - (pnl as number);
      const active = maxPnl >= activation;
      checks.push(
        check(
          'TRAILING_EXIT',
          `Trailing exit: peak ≥ ${activation} and drawdown ≥ ${trailDistance}`,
          active && drawdown >= trailDistance,
          { actual: drawdown, expected: trailDistance },
        ),
      );
    }
  }

  // Indicator exit / opposite-signal exit: single rule nodes from exit parameters.
  const indicatorExit = parameters.indicatorExit;
  if (isPlainObject(indicatorExit)) {
    const trace = evaluateRuleNode(indicatorExit, metrics);
    checks.push(
      check(
        'INDICATOR_EXIT',
        `Indicator exit: ${trace.field} ${trace.operator} ${String(trace.expected)}`,
        trace.result,
        {
          rule: trace,
          ...(trace.result === null
            ? { reason: trace.reason, ...(trace.missing?.length ? { missing: trace.missing } : {}) }
            : {}),
        },
      ),
    );
  }

  // Additional exit conditions (AI strategy builder stores its exitConditions
  // array here). Each condition is OR-ed; any true triggers, unknown if none
  // true and at least one undecidable.
  if (Array.isArray(parameters.conditions)) {
    parameters.conditions.forEach((condition, index) => {
      if (!isPlainObject(condition)) return;
      const trace = evaluateRuleNode(condition, metrics);
      checks.push(
        check(
          'INDICATOR_EXIT',
          typeof condition.label === 'string' && condition.label
            ? `Exit condition: ${condition.label}`
            : `Exit condition ${index + 1}: ${trace.field} ${trace.operator} ${String(trace.expected)}`,
          trace.result,
          {
            rule: trace,
            ...(trace.result === null
              ? { reason: trace.reason, ...(trace.missing?.length ? { missing: trace.missing } : {}) }
              : {}),
          },
        ),
      );
    });
  }

  const oppositeExit = parameters.oppositeSignalExit;
  if (isPlainObject(oppositeExit)) {
    const trace = evaluateRuleNode(oppositeExit, metrics);
    checks.push(
      check(
        'OPPOSITE_SIGNAL_EXIT',
        `Opposite-signal exit: ${trace.field} ${trace.operator} ${String(trace.expected)}`,
        trace.result,
        {
          rule: trace,
          ...(trace.result === null
            ? { reason: trace.reason, ...(trace.missing?.length ? { missing: trace.missing } : {}) }
            : {}),
        },
      ),
    );
  }

  // End-of-day square-off time ("HH:MM").
  const squareOffRaw = parameters.endOfDaySquareOff;
  if (squareOffRaw !== undefined && squareOffRaw !== null && squareOffRaw !== '') {
    const squareOffMinutes = parseTimeMinutes(squareOffRaw);
    if (squareOffMinutes === null) {
      checks.push(
        check('SQUARE_OFF', `Square-off time ${String(squareOffRaw)} is invalid`, null, {
          reason: 'INVALID_VALUE',
          expected: String(squareOffRaw),
        }),
      );
    } else {
      const timeValue = metrics.values.time;
      const nowMinutes = parseTimeMinutes(timeValue);
      if (nowMinutes === null) {
        checks.push(
          check('SQUARE_OFF', `Square-off at ${String(squareOffRaw)}`, null, {
            expected: String(squareOffRaw),
            reason: 'MISSING_INPUT',
            missing: ['time'],
          }),
        );
      } else {
        checks.push(
          check(
            'SQUARE_OFF',
            `Square-off at ${String(squareOffRaw)}`,
            nowMinutes >= squareOffMinutes,
            { actual: timeValue, expected: String(squareOffRaw) },
          ),
        );
      }
    }
  }

  // Partial-exit tranches are informational only — they never trigger a full EXIT.
  if (Array.isArray(exitConfig.partialExit)) {
    exitConfig.partialExit.forEach((tranche, index) => {
      if (!isPlainObject(tranche)) return;
      const trancheTarget = num(tranche.target);
      const tranchePct = num(tranche.percentage);
      const missing: string[] = [];
      const results: boolean[] = [];
      if (trancheTarget !== null && trancheTarget > 0) {
        if (pnl === undefined) missing.push('positionPnl');
        else results.push(pnl >= trancheTarget);
      }
      if (tranchePct !== null && tranchePct > 0) {
        if (pnlPct === undefined) missing.push('positionPnlPct');
        else results.push(pnlPct >= tranchePct);
      }
      if (results.length === 0 && missing.length === 0) return;
      const reached: Tri =
        results.length > 0 ? results.some(Boolean) : null;
      advisory.push(
        check(
          'PARTIAL_TARGET',
          `Partial exit tranche ${index + 1}` +
            (trancheTarget !== null ? `: target ₹${trancheTarget}` : '') +
            (tranchePct !== null ? ` / ${tranchePct}%` : ''),
          reached,
          {
            advisory: true,
            ...(reached === null ? { reason: 'MISSING_INPUT' as UnknownReason, missing } : {}),
          },
        ),
      );
    });
  }

  const { triggered, missing } = aggregate(checks);
  return { triggered: summarise(triggered), checks, advisory, missing };
}
