import { describe, it, expect } from 'vitest';
import { PDFParse } from 'pdf-parse';
import {
  DEFAULT_MARKET_CLOCK_MS,
  buildMatchingObservation,
  calculateStrategyOrderQuantity,
  computeHealthScore,
  computeStrategyTestingHash,
  determineAffectedModules,
  evaluateEntryForStrategy,
  evaluateReleaseEligibility,
  runStrategyTestSuite,
} from '../modules/strategy-testing/testing-engine';
import {
  StrategySafetyEngine,
  computeOrderIdempotencyKey,
  prioritizeSignals,
  type SafetyEngineSnapshot,
} from '../modules/strategy-testing/safety-engine';
import {
  computeSafetyCalibration,
  deriveDefaultSafetyConfig,
  normalizeSafetyConfig,
  validateSafetyConfig,
} from '../modules/strategy-testing/safety-config';
import { evaluateDailyChecklist, strategyCheckDateIst } from '../modules/strategy-testing/daily-checklist';
import { buildMarkdownReport, buildMinimalPdf, buildPdfReport, REPORT_SECTIONS } from '../modules/strategy-testing/report-generator';
import type { DailyCheckProbes, SafetyConfigData, TestCaseResult } from '../modules/strategy-testing/strategy-testing.types';

const BASE = DEFAULT_MARKET_CLOCK_MS;

function safety(overrides: Partial<SafetyConfigData> = {}): SafetyConfigData {
  return {
    strategyId: 'strat-test',
    maxOpenPositions: 1,
    maxEntries: 1,
    maxOrdersPerDay: 5,
    maxQuantity: 10,
    maxLossAmount: 1000,
    maxRetries: 1,
    cooldownSeconds: 60,
    entryWindowStart: '09:20',
    entryWindowEnd: '15:00',
    exitDeadline: '15:15',
    reentryRule: { enabled: false, maxReentries: 0, requiresCooldown: true },
    duplicateProtection: true,
    maxDataAgeSeconds: 10,
    maxOrderFrequencyPerMinute: 5,
    circuitBreakerThreshold: 3,
    emergencyStopped: false,
    ...overrides,
  };
}

function engine(cfg: SafetyConfigData = safety(), nowMs = BASE) {
  const e = new StrategySafetyEngine(cfg, { strategyId: cfg.strategyId ?? 'strat-test', nowMs });
  e.setMarketData(true, nowMs, nowMs);
  return e;
}

function validStrategy(overrides: Record<string, any> = {}) {
  return {
    id: 'STR-ENGINE-1',
    name: 'Engine Test Iron Condor',
    family: 'IRON_CONDOR',
    version: '1.0.0',
    description: 'Synthetic deterministic strategy for framework tests',
    objective: 'INCOME',
    riskProfile: 'MEDIUM',
    creationMode: 'MANUAL',
    marketSelection: { indices: ['NIFTY'], stocks: [], expiry: ['WEEKLY'], tradingHours: { start: '09:15', end: '15:30' } },
    entryRules: {
      groups: [{
        id: 'g1', operator: 'AND', enabled: true,
        rules: [
          { id: 'r1', field: 'price', operator: '>=', value: 24500, category: 'PRICE' },
          { id: 'r2', field: 'rsi', operator: '<=', value: 60, category: 'INDICATOR' },
          { id: 'r3', field: 'time', operator: 'BETWEEN', value: '09:30|14:30', category: 'TIME' },
        ],
      }],
      maxRules: 20,
    },
    exitConfig: { type: 'TARGET_POINTS', enabled: true, value: 1000, percentage: 50, timeExit: 120, parameters: {} },
    stopLossConfig: { type: 'COMBINED_PREMIUM', enabled: true, value: 800, initialStop: 800 },
    riskPolicy: { stopLoss: { enabled: true, pnlThreshold: -800, maxLossAmount: 800, exitAllPositions: true }, adjustment: { enabled: false } },
    adjustmentPlan: { enabled: false, configVersion: 1 },
    positionSizing: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 2, maxPosition: 1 },
    portfolioRules: { maxPositions: 1, maxCapital: 100000 },
    reentryConditions: { enabled: false, maxReentry: 0 },
    legs: [
      { legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1, expiry: 'WEEKLY', quantity: 1, enabled: true },
      { legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1, expiry: 'WEEKLY', quantity: 1, enabled: true },
      { legNumber: 3, action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'WEEKLY', quantity: 1, enabled: true },
      { legNumber: 4, action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'WEEKLY', quantity: 1, enabled: true },
    ],
    ...overrides,
  };
}

describe('Infinite Loop Prevention Engine (Stage 4)', () => {
  it('Scenario A: repeated entry signal for 100 ticks places only the permitted entry', () => {
    const e = engine(safety({ cooldownSeconds: 0, maxEntries: 3, maxOpenPositions: 1 }));
    let orders = 0;
    const reasons: Record<string, number> = {};
    for (let i = 0; i < 100; i++) {
      const t = BASE + i * 1000;
      e.setMarketData(true, t, t);
      const d = e.acceptSignal({ key: i === 0 ? 'ENTRY-CONDITION' : `TICK-${i}`, type: 'ENTRY', quantity: 1 }, t);
      if (d.allowed && d.order) {
        const sub = e.submitOrder(d.order.idempotencyKey, 'FILLED', t);
        if (sub.ok) orders++;
      } else {
        reasons[d.reason] = (reasons[d.reason] ?? 0) + 1;
      }
    }
    expect(orders).toBe(1); // maxOpenPositions=1; not 100 and not 3
    expect((reasons.MAX_OPEN_POSITIONS ?? 0) + (reasons.ENTRY_LOCK_ACTIVE ?? 0)).toBeGreaterThan(0);
    expect(e.getStatus(BASE + 99_000).positionUnits).toBe(1);
  });

  it('Scenario A2: distinct entry keys obey maxEntries even with zero cooldown (not timer-only)', () => {
    const e = engine(safety({ cooldownSeconds: 0, maxEntries: 2, maxOpenPositions: 2, maxOrdersPerDay: 10, maxOrderFrequencyPerMinute: 10, reentryRule: { enabled: true, maxReentries: 10, requiresCooldown: true } }));
    let orders = 0;
    for (let cycle = 0; cycle < 5; cycle++) {
      const t = BASE + cycle * 5000;
      e.setMarketData(true, t, t);
      const d = e.acceptSignal({ key: `CYCLE-${cycle}`, type: 'ENTRY', quantity: 1 }, t);
      if (d.allowed && d.order) {
        orders++;
        e.submitOrder(d.order.idempotencyKey, 'FILLED', t);
        const x = e.acceptSignal({ key: `CYCLE-EXIT-${cycle}`, type: 'EXIT' }, t + 1000);
        if (x.order) e.submitOrder(x.order.idempotencyKey, 'FILLED', t + 1000);
      }
    }
    expect(orders).toBe(2);
    expect(e.getStatus().entryCount).toBe(2);
  });

  it('Scenario B: broker API timeout leaves UNKNOWN; no blind resubmit; reconciliation enables safe retry only', () => {
    const e = engine(safety({ maxRetries: 1, cooldownSeconds: 0, maxOrdersPerDay: 5 }));
    const d = e.acceptSignal({ key: 'TIMEOUT-1', type: 'ENTRY', quantity: 1 }, BASE);
    expect(d.allowed).toBe(true);
    const submitted = e.submitOrder(d.order!.idempotencyKey, 'TIMEOUT', BASE);
    expect(submitted.order?.status).toBe('UNKNOWN');
    expect(e.getStatus().ordersSubmittedToday).toBe(1);
    // Blind retry / second signal / second submit must be blocked.
    const retry = e.retryOrder(d.order!.idempotencyKey, 'FILLED', BASE + 1000);
    expect(retry.ok).toBe(false);
    expect(retry.reason).toBe('ORDER_STATUS_NOT_SAFE_TO_RETRY');
    expect(e.submitOrder(d.order!.idempotencyKey, 'FILLED', BASE + 1000).ok).toBe(false);
    const second = e.acceptSignal({ key: 'TIMEOUT-2', type: 'ENTRY', quantity: 1 }, BASE + 1000);
    expect(second.allowed).toBe(false);
    expect(e.getStatus().ordersSubmittedToday).toBe(1);
    // Reconcile original order as not accepted -> safe same-idempotency-key retry.
    const reconciled = e.reconcileOrder(d.order!.idempotencyKey, 'NOT_ACCEPTED', BASE + 2000);
    expect(reconciled.ok).toBe(true);
    const retry2 = e.retryOrder(d.order!.idempotencyKey, 'FILLED', BASE + 3000);
    expect(retry2.ok).toBe(true);
    expect(e.getStatus().positionUnits).toBe(1);
    expect(e.getStatus().openPositions).toBe(1);
    expect(e.getStatus().ordersSubmittedToday).toBe(2);
    // More retries than maxRetries=1 blocked.
    expect(e.retryOrder(d.order!.idempotencyKey, 'FILLED', BASE + 4000).ok).toBe(false);
  });

  it('Scenario C: repeated exit signal for 50 ticks creates only one exit order and reconciles flat', () => {
    const e = engine(safety({ cooldownSeconds: 0 }));
    const entry = e.acceptSignal({ key: 'C-ENTRY', type: 'ENTRY', quantity: 1 }, BASE);
    e.submitOrder(entry.order!.idempotencyKey, 'FILLED', BASE);
    const exit = e.acceptSignal({ key: 'C-EXIT-0', type: 'EXIT' }, BASE + 1000);
    e.submitOrder(exit.order!.idempotencyKey, 'FILLED', BASE + 1000);
    let extra = 0;
    for (let i = 0; i < 50; i++) {
      const t = BASE + 2000 + i * 1000;
      e.setMarketData(true, t, t);
      const d = e.acceptSignal({ key: `C-EXIT-${i + 1}`, type: 'EXIT' }, t);
      if (d.allowed) extra++;
      else expect(['NO_OPEN_POSITION', 'EXIT_LOCK_ACTIVE', 'DUPLICATE_SIGNAL']).toContain(d.reason);
    }
    expect(extra).toBe(0);
    expect(e.getStatus().positionUnits).toBe(0);
    expect(e.getStatus().openPositions).toBe(0);
    expect(e.getStatus().ordersSubmittedToday).toBe(2);
  });

  it('Scenario D: restart with pending order restores state, blocks duplicates, reconciles once', () => {
    const e = engine(safety({ cooldownSeconds: 0 }));
    const d = e.acceptSignal({ key: 'D-ENTRY', type: 'ENTRY', quantity: 1 }, BASE);
    e.submitOrder(d.order!.idempotencyKey, 'PENDING', BASE);
    const snapshot = JSON.parse(JSON.stringify(e.snapshot(BASE + 500))) as SafetyEngineSnapshot;
    const restored = new StrategySafetyEngine(safety({ cooldownSeconds: 0 }), { strategyId: 'strat-test', nowMs: BASE + 1000, snapshot });
    restored.setMarketData(true, BASE + 1000, BASE + 1000);
    expect(restored.acceptSignal({ key: 'D-ENTRY', type: 'ENTRY', quantity: 1 }, BASE + 1000).reason).toBe('DUPLICATE_SIGNAL');
    expect(restored.retryOrder(d.order!.idempotencyKey, 'FILLED', BASE + 1000).reason).toBe('ORDER_STATUS_NOT_SAFE_TO_RETRY');
    expect(restored.getStatus().ordersSubmittedToday).toBe(1);
    const first = restored.reconcileOrder(d.order!.idempotencyKey, 'FILLED', BASE + 2000);
    const second = restored.reconcileOrder(d.order!.idempotencyKey, 'FILLED', BASE + 2500);
    expect(first.ok).toBe(true);
    expect(second.reason).toBe('ALREADY_FILLED_IDEMPOTENT');
    expect(restored.getStatus().positionUnits).toBe(1);
    expect(restored.getStatus().openPositions).toBe(1);
    expect(restored.getStatus().ordersSubmittedToday).toBe(1);
  });

  it('Scenario E: simultaneous signals are deterministically prioritised (EXIT > ENTRY) and one order only', () => {
    const open = (order: 'a' | 'b') => {
      const e = engine(safety({ cooldownSeconds: 0 }));
      const en = e.acceptSignal({ key: 'E-OPEN', type: 'ENTRY', quantity: 1 }, BASE);
      e.submitOrder(en.order!.idempotencyKey, 'FILLED', BASE);
      const signals = order === 'a'
        ? [{ key: 'E-ENTRY', type: 'ENTRY' as const, quantity: 1 }, { key: 'E-EXIT', type: 'EXIT' as const }, { key: 'E-PARTIAL', type: 'PARTIAL_EXIT' as const, quantity: 1 }]
        : [{ key: 'E-PARTIAL', type: 'PARTIAL_EXIT' as const, quantity: 1 }, { key: 'E-EXIT', type: 'EXIT' as const }, { key: 'E-ENTRY', type: 'ENTRY' as const, quantity: 1 }];
      const decisions = e.processSimultaneousSignals(signals, BASE + 1000);
      return { decisions, accepted: decisions.filter((d) => d.allowed) };
    };
    const a = open('a');
    const b = open('b');
    expect(a.accepted).toHaveLength(1);
    expect(b.accepted).toHaveLength(1);
    expect(a.accepted[0].type).toBe('EXIT');
    expect(b.accepted[0].type).toBe('EXIT');
    expect(a.accepted[0].signalKey).toBe(b.accepted[0].signalKey);
    expect(a.decisions.filter((d) => !d.allowed).every((d) => d.reason === 'LOWER_PRIORITY_OR_CONFLICTING_SIGNAL')).toBe(true);
    expect(prioritizeSignals([{ type: 'ENTRY' }, { type: 'STOP_LOSS' }, { type: 'EXIT' }])[0].type).toBe('STOP_LOSS');
    expect(computeOrderIdempotencyKey('s1', 'k1', 'ENTRY', 3)).toBe('s1:ENTRY:k1:3');
  });

  it('enforces max loss, exit deadline and re-entry rules; partial fills open one position', () => {
    const maxLossEngine = engine(safety({ maxLossAmount: 500, cooldownSeconds: 0 }));
    const open = maxLossEngine.acceptSignal({ key: 'ML-OPEN', type: 'ENTRY', quantity: 1 }, BASE);
    maxLossEngine.submitOrder(open.order!.idempotencyKey, 'FILLED', BASE);
    expect(maxLossEngine.updatePnl({ unrealizedPnl: -501 }).maxLossBreached).toBe(true);
    const blocked = maxLossEngine.acceptSignal({ key: 'ML-ENTRY', type: 'ENTRY', quantity: 1 }, BASE + 1000);
    maxLossEngine.setMarketData(true, BASE + 1000, BASE + 1000);
    expect(blocked.reason).toBe('MAX_LOSS_EXCEEDED');
    expect(maxLossEngine.acceptSignal({ key: 'ML-EXIT', type: 'STOP_LOSS' }, BASE + 1000).allowed).toBe(true);

    const deadlineMs = BASE + (15 * 60 + 10 - 10 * 60) * 60_000;
    const deadlineEngine = engine(safety({ entryWindowStart: '09:20', entryWindowEnd: '15:10', exitDeadline: '15:10', cooldownSeconds: 0 }), deadlineMs);
    deadlineEngine.setMarketData(true, deadlineMs, deadlineMs);
    expect(deadlineEngine.acceptSignal({ key: 'DL-ENTRY', type: 'ENTRY', quantity: 1 }, deadlineMs).reason).toBe('EXIT_DEADLINE_PASSED');

    const noReentry = engine(safety({ maxEntries: 5, maxOpenPositions: 5, maxOrdersPerDay: 10, cooldownSeconds: 0, reentryRule: { enabled: false, maxReentries: 0 } }));
    const e1 = noReentry.acceptSignal({ key: 'NR-1', type: 'ENTRY', quantity: 1 }, BASE);
    noReentry.submitOrder(e1.order!.idempotencyKey, 'FILLED', BASE);
    const x1 = noReentry.acceptSignal({ key: 'NR-X1', type: 'EXIT' }, BASE + 1000);
    noReentry.submitOrder(x1.order!.idempotencyKey, 'FILLED', BASE + 1000);
    noReentry.setMarketData(true, BASE + 2000, BASE + 2000);
    expect(noReentry.acceptSignal({ key: 'NR-2', type: 'ENTRY', quantity: 1 }, BASE + 2000).reason).toBe('REENTRY_NOT_ALLOWED');

    // Partial fill entry opens one position only; completion keeps openPositions=1.
    const pf = engine(safety({ maxQuantity: 5, maxOrdersPerDay: 5, cooldownSeconds: 0 }));
    const d = pf.acceptSignal({ key: 'PF-ENTRY', type: 'ENTRY', quantity: 4 }, BASE);
    const partial = pf.submitOrder(d.order!.idempotencyKey, 'PARTIAL_FILL', BASE, { filledQty: 2 });
    expect(partial.state.positionUnits).toBe(2);
    expect(partial.state.openPositions).toBe(1);
    const complete = pf.reconcileBrokerFill(d.order!.idempotencyKey, 2, BASE + 1000);
    expect(complete.state.positionUnits).toBe(4);
    expect(complete.state.openPositions).toBe(1);
  });

  it('blocks stale data, disconnected data, stopped/disabled strategy, and position mismatch', () => {
    const stale = engine();
    const staleAt = BASE + 20_000;
    stale.setMarketData(true, BASE, staleAt);
    expect(stale.acceptSignal({ key: 'STALE', type: 'ENTRY', quantity: 1 }, staleAt).reason).toBe('STALE_DATA');

    const disconnected = engine();
    disconnected.setMarketData(false, BASE, BASE);
    expect(disconnected.acceptSignal({ key: 'DISC', type: 'ENTRY', quantity: 1 }, BASE).reason).toBe('DATA_DISCONNECTED');

    const stopped = engine();
    stopped.stopStrategy('operator stop');
    expect(stopped.acceptSignal({ key: 'STOP', type: 'ENTRY', quantity: 1 }, BASE).reason).toBe('STRATEGY_STOPPED');

    const disabled = engine();
    disabled.setStrategyEnabled(false);
    expect(disabled.acceptSignal({ key: 'DISABLED', type: 'ENTRY', quantity: 1 }, BASE).reason).toBe('STRATEGY_DISABLED');

    const mismatch = engine(safety({ cooldownSeconds: 0 }));
    const en = mismatch.acceptSignal({ key: 'MISMATCH-ENTRY', type: 'ENTRY', quantity: 1 }, BASE);
    mismatch.submitOrder(en.order!.idempotencyKey, 'FILLED', BASE);
    expect(mismatch.reconcilePositions(1, 3).mismatch).toBe(true);
    expect(mismatch.acceptSignal({ key: 'MISMATCH-EXIT', type: 'EXIT' }, BASE + 1000).reason).toBe('POSITION_MISMATCH');
    mismatch.resolvePositionMismatch(3);
    expect(mismatch.reconcilePositions(3, 3).mismatch).toBe(false);
  });

  it('enforces quantity validation, cooldown, frequency, daily order limit and circuit breaker', () => {
    const e = engine(safety({ maxQuantity: 5 }));
    expect(e.acceptSignal({ key: 'Q0', type: 'ENTRY', quantity: 0 }, BASE).reason).toBe('QUANTITY_INVALID');
    expect(e.acceptSignal({ key: 'Q-OVER', type: 'ENTRY', quantity: 6 }, BASE).reason).toBe('MAX_QUANTITY_EXCEEDED');
    expect(e.acceptSignal({ key: 'Q-FRAC', type: 'ENTRY', quantity: 1.5 }, BASE).reason).toBe('QUANTITY_INVALID');

    const cd = engine(safety({ cooldownSeconds: 60, maxEntries: 3, maxOpenPositions: 3, maxOrdersPerDay: 10, maxOrderFrequencyPerMinute: 10 }));
    const c1 = cd.acceptSignal({ key: 'CD1', type: 'ENTRY', quantity: 1 }, BASE);
    cd.submitOrder(c1.order!.idempotencyKey, 'FILLED', BASE);
    const earlyAt = BASE + 30_000;
    cd.setMarketData(true, earlyAt, earlyAt);
    expect(cd.acceptSignal({ key: 'CD2', type: 'ENTRY', quantity: 1 }, earlyAt).reason).toBe('COOLDOWN_ACTIVE');
    cd.setMarketData(true, BASE + 61_000, BASE + 61_000);
    expect(cd.acceptSignal({ key: 'CD3', type: 'ENTRY', quantity: 1 }, BASE + 61_000).allowed).toBe(true);

    const freq = engine(safety({ cooldownSeconds: 0, maxOrderFrequencyPerMinute: 1, maxOrdersPerDay: 10, maxEntries: 5, maxOpenPositions: 5 }));
    const f1 = freq.acceptSignal({ key: 'F1', type: 'ENTRY', quantity: 1 }, BASE);
    freq.submitOrder(f1.order!.idempotencyKey, 'FILLED', BASE);
    expect(freq.acceptSignal({ key: 'F2', type: 'ENTRY', quantity: 1 }, BASE + 1000).reason).toBe('MAX_ORDER_FREQUENCY');

    const daily = engine(safety({ cooldownSeconds: 0, maxOrdersPerDay: 2, maxEntries: 5, maxOpenPositions: 5, maxOrderFrequencyPerMinute: 10 }));
    let submitted = 0;
    let reason = '';
    for (let i = 0; i < 4; i++) {
      const d = daily.acceptSignal({ key: `DAY-${i}`, type: 'ENTRY', quantity: 1 }, BASE + i * 1000);
      if (d.allowed && d.order) { daily.submitOrder(d.order.idempotencyKey, 'FILLED', BASE + i * 1000); submitted++; }
      else { reason = d.reason; break; }
    }
    expect(submitted).toBe(2);
    expect(reason).toBe('MAX_ORDERS_PER_DAY');

    const cb = engine(safety({ cooldownSeconds: 0, maxRetries: 0, circuitBreakerThreshold: 2, maxEntries: 10, maxOpenPositions: 10, maxOrdersPerDay: 20, maxOrderFrequencyPerMinute: 20 }));
    for (let i = 0; i < 2; i++) {
      const d = cb.acceptSignal({ key: `CB-${i}`, type: 'ENTRY', quantity: 1 }, BASE + i * 1000);
      cb.submitOrder(d.order!.idempotencyKey, 'REJECTED', BASE + i * 1000);
    }
    expect(cb.getStatus().circuitBreakerFrozen).toBe(true);
    expect(cb.acceptSignal({ key: 'CB-AFTER', type: 'ENTRY', quantity: 1 }, BASE + 5000).reason).toBe('CIRCUIT_BREAKER_FROZEN');
    cb.resetCircuitBreaker();
    expect(cb.acceptSignal({ key: 'CB-RESET', type: 'ENTRY', quantity: 1 }, BASE + 6000).allowed).toBe(true);
  });
});

describe('Configuration validation & rule evaluation (Stages 1–3)', () => {
  it('default safety config is individual, valid, and clamps entry window before exit deadline', () => {
    const strategy = validStrategy();
    const cfg = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
    expect(cfg.strategyId).toBe(strategy.id);
    expect(cfg.duplicateProtection).toBe(true);
    expect(validateSafetyConfig(cfg)).toEqual([]);
    expect(cfg.entryWindowEnd <= cfg.exitDeadline).toBe(true);
    expect(cfg.maxOpenPositions).toBe(1);
    expect(calculateStrategyOrderQuantity(strategy, strategy.legs, cfg)).toBeGreaterThan(0);
    expect(calculateStrategyOrderQuantity(strategy, strategy.legs, cfg)).toBeLessThanOrEqual(cfg.maxQuantity);
    const normalized = normalizeSafetyConfig({ maxOrdersPerDay: 7, duplicateProtection: false }, cfg, strategy.id);
    expect(normalized.maxOrdersPerDay).toBe(7);
    expect(validateSafetyConfig(normalized)).toContain('duplicateProtection must be enabled');
    // Generic safety updates must not clear or set the emergency-stop state.
    const stopped = normalizeSafetyConfig(
      { emergencyStopped: false, emergencyReason: 'forged', maxOrdersPerDay: 7 },
      { ...cfg, emergencyStopped: true, emergencyReason: 'OPERATOR_STOP', emergencyBy: 'ops' },
      strategy.id,
    );
    expect(stopped.emergencyStopped).toBe(true);
    expect(stopped.emergencyReason).toBe('OPERATOR_STOP');
    expect(stopped.emergencyBy).toBe('ops');
  });

  it('constructs matching observation and executes the real rule evaluator', () => {
    const strategy = validStrategy();
    const obs = buildMatchingObservation(strategy.entryRules);
    const { evaluation } = evaluateEntryForStrategy(strategy.entryRules, obs);
    expect(evaluation.matched).toBe(true);
    // Missing observation fails closed (not true, unknown/false).
    const missing = evaluateEntryForStrategy(strategy.entryRules, {});
    expect(missing.evaluation.matched).not.toBe(true);
  });

  it('runStrategyTestSuite executes all six stages with deterministic counts and health score', () => {
    const strategy = validStrategy();
    const cfg = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
    const suite = runStrategyTestSuite({ strategy, legs: strategy.legs, safety: cfg, siblingNames: ['Other'], now: new Date(BASE) });
    const modules = new Set(suite.testCases.map((c) => c.module));
    expect(modules).toEqual(new Set(['CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION', 'DOCUMENTATION']));
    expect(suite.counts.total).toBeGreaterThanOrEqual(60);
    expect(suite.counts.failed).toBe(0);
    expect(suite.counts.pending).toBe(0);
    expect(suite.criticalFailures).toBe(0);
    expect(suite.health.healthScore).toBe(100);
    expect(suite.safetyResult.loopPreventionPassed).toBe(true);
    expect(suite.safetyResult.duplicateOrderPreventionPassed).toBe(true);
    expect(suite.safetyResult.repeatedEntryControlled).toBe(true);
    expect(suite.safetyResult.brokerTimeoutReconciled).toBe(true);
    expect(suite.safetyResult.restartRecoveryPassed).toBe(true);
    expect(suite.safetyResult.simultaneousSignalsControlled).toBe(true);
    expect(suite.safetyResult.staleDataBlocked).toBe(true);
    expect(suite.safetyResult.stoppedStrategyBlocked).toBe(true);
    expect(suite.safetyResult.positionMismatchBlocked).toBe(true);
    expect(suite.metrics.executionLatencyMs.p99).toBeGreaterThan(0);
    // Repeatable.
    const suite2 = runStrategyTestSuite({ strategy, legs: strategy.legs, safety: cfg, siblingNames: ['Other'], now: new Date(BASE) });
    expect(suite2.counts).toEqual(suite.counts);
    expect(suite2.health.healthScore).toBe(suite.health.healthScore);
  });

  it('fails configuration/safety tests and caps health below 70 on critical failures', () => {
    const strategy = validStrategy({ entryRules: { groups: [] }, legs: [] });
    const cfg = safety({ duplicateProtection: false, maxEntries: 0 } as any);
    const suite = runStrategyTestSuite({ strategy, legs: [], safety: cfg, siblingNames: [], now: new Date(BASE) });
    expect(suite.criticalFailures).toBeGreaterThan(0);
    expect(suite.health.criticalOverride).toBe(true);
    expect(suite.health.healthScore).toBeLessThan(70);
    expect(suite.health.rawScore).not.toBe(0);
    const criticalIds = suite.testCases.filter((c) => c.status === 'FAIL' && c.severity === 'CRITICAL').map((c) => c.testCaseId);
    expect(criticalIds).toEqual(expect.arrayContaining(['CFG-013', 'LOOP-002']));
  });

  it('detects duplicate strategy name', () => {
    const strategy = validStrategy();
    const cfg = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
    const suite = runStrategyTestSuite({ strategy, legs: strategy.legs, safety: cfg, siblingNames: [strategy.name], now: new Date(BASE) });
    expect(suite.testCases.find((c) => c.testCaseId === 'CFG-002')?.status).toBe('FAIL');
  });

  it('health score weights total 100 and critical safety override caps score', () => {
    const cases: TestCaseResult[] = [
      { testCaseId: 'CFG-1', module: 'CONFIGURATION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'FUNC-1', module: 'FUNCTIONAL', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'SCN-1', module: 'SCENARIO', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'LOOP-1', module: 'LOOP_PREVENTION', title: 'x', scenario: 'x', severity: 'CRITICAL', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-003', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-004', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-005', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-006', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-007', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-008', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-014', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-001', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-002', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-012', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'STR-013', module: 'STRESS_REGRESSION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
      { testCaseId: 'DOC-1', module: 'DOCUMENTATION', title: 'x', scenario: 'x', severity: 'HIGH', status: 'PASS', initialState: {}, inputData: {}, expectedBehavior: '', actualBehavior: '', errorDetails: null, executionLog: {}, developer: 'AI Developer', testedAt: new Date().toISOString() },
    ];
    const allSafetyTrue: any = {
      loopPreventionPassed: true, duplicateOrderPreventionPassed: true, repeatedEntryControlled: true, repeatedExitControlled: true,
      reentryControlled: true, brokerTimeoutReconciled: true, restartRecoveryPassed: true, simultaneousSignalsControlled: true,
      staleDataBlocked: true, disconnectedDataBlocked: true, stoppedStrategyBlocked: true, disabledStrategyBlocked: true,
      positionMismatchBlocked: true, quantityValidationPassed: true, maxOrdersEnforced: true, cooldownEnforced: true,
      circuitBreakerPassed: true, maxLossEnforced: true, exitDeadlineEnforced: true, reentryRuleEnforced: true, details: {},
    };
    const latency = { avg: 0.1, p50: 0.1, p95: 0.2, p99: 0.5, max: 1, samples: 300 };
    const perfect = computeHealthScore(cases, allSafetyTrue, latency, true);
    expect(perfect.rawScore).toBe(100);
    expect(perfect.healthScore).toBe(100);
    expect(perfect.breakdown.reduce((s, b) => s + b.weight, 0)).toBe(100);

    const failedLoop: TestCaseResult[] = cases.map((c) => c.testCaseId === 'LOOP-1' ? { ...c, status: 'FAIL' as const } : c);
    const broken = computeHealthScore(failedLoop, { ...allSafetyTrue, loopPreventionPassed: false }, latency, true);
    expect(broken.criticalOverride).toBe(true);
    expect(broken.healthScore).toBeLessThan(70);
  });

  it('maps changed fields to affected regression suites (critical safety => full safety suite)', () => {
    expect(determineAffectedModules(['description'])).toEqual(['CONFIGURATION', 'DOCUMENTATION']);
    expect(determineAffectedModules(['entryRules'])).toEqual(['CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION']);
    expect(determineAffectedModules(['duplicateProtection', 'maxOrdersPerDay'])).toEqual(['CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION']);
    const s = validStrategy();
    const cfg = deriveDefaultSafetyConfig(s, s.legs, s.id);
    const h1 = computeStrategyTestingHash(s, s.legs, cfg);
    const h2 = computeStrategyTestingHash(s, s.legs, { ...cfg, maxOrdersPerDay: cfg.maxOrdersPerDay + 1 });
    const h3 = computeStrategyTestingHash({ ...s, entryRules: { ...s.entryRules, maxRules: 21 } }, s.legs, cfg);
    expect(h1).not.toBe(h2);
    expect(h1).not.toBe(h3);
    expect(computeStrategyTestingHash(s, s.legs, cfg)).toBe(h1);
  });
});

describe('Daily Morning Health Check (20 mandatory items)', () => {
  const strategy = validStrategy();
  const cfg = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
  const allGoodProbes = (nowMs: number): DailyCheckProbes => ({
    strategyConfigLoaded: true, strategyIdVersionVerified: true, marketDataConnected: true, marketDataTimestampMs: nowMs - 1000,
    brokerApiConnected: true, kuberAlphaConnected: true, vegaProcessorConnected: true, openPositionsReconciled: true,
    pendingOrdersReconciled: true, previousDayChecked: true, quantityLotValidated: true, riskLimitsLoaded: true,
    entryExitConditionsValidated: true, duplicateProtectionActive: true, loopPreventionSelfTestPassed: true,
    tradingTimeRestrictionsValidated: true, emergencyStopOperational: true, logsAndAlertsOperational: true,
    unresolvedCriticalBugs: 0, approvalStatusVerified: true, approvalDetail: 'PAPER_APPROVED', nowMs,
  });

  it('has 20 items and passes only when all checks pass', () => {
    const now = BASE;
    const outcome = evaluateDailyChecklist(strategy, cfg, allGoodProbes(now));
    expect(outcome.totalCount).toBe(20);
    expect(outcome.items).toHaveLength(20);
    expect(outcome.passedCount).toBe(20);
    expect(outcome.status).toBe('PASSED');
    expect(outcome.activationAllowed).toBe(true);
    expect(outcome.score).toBe(100);
    expect(outcome.checkDate).toBe(strategyCheckDateIst(now));
    for (const item of outcome.items) {
      expect(item).toHaveProperty('key');
      expect(item).toHaveProperty('label');
      expect(item).toHaveProperty('critical');
      expect(item).toHaveProperty('detail');
      expect(item).toHaveProperty('correctiveAction');
      expect(item).toHaveProperty('responsibleRole');
    }
  });

  it('fails closed with reasons, error logs and corrective actions when critical checks fail', () => {
    const now = BASE;
    const probes = {
      ...allGoodProbes(now),
      marketDataTimestampMs: now - 60_000,
      brokerApiConnected: false,
      unresolvedCriticalBugs: 2,
      emergencyStopOperational: false,
      approvalStatusVerified: false,
    };
    const outcome = evaluateDailyChecklist(strategy, cfg, probes);
    expect(outcome.status).toBe('FAILED');
    expect(outcome.activationAllowed).toBe(false);
    expect(outcome.criticalFailedCount).toBeGreaterThanOrEqual(4);
    expect(outcome.passedCount).toBeLessThan(20);
    const stale = outcome.items.find((i) => i.key === 'market_data_timestamp')!;
    expect(stale.passed).toBe(false);
    expect(stale.detail).toContain('stale');
    expect(stale.errorLog).toBe('MARKET_DATA_STALE_OR_MISSING_TIMESTAMP');
    expect(stale.correctiveAction).toContain('fresh market timestamp');
    expect(stale.responsibleRole).toBe('Market Data Ops');
    const bugs = outcome.items.find((i) => i.key === 'no_unresolved_critical_bugs')!;
    expect(bugs.passed).toBe(false);
    expect(bugs.detail).toContain('2 unresolved');
    const approval = outcome.items.find((i) => i.key === 'approval_status_verified')!;
    expect(approval.passed).toBe(false);
  });
});

describe('Reports & release approval gates (Stage 6)', () => {
  const strategy = validStrategy();
  const cfg = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
  const suite = runStrategyTestSuite({ strategy, legs: strategy.legs, safety: cfg, siblingNames: [], now: new Date(BASE) });

  it('generates Markdown and PDF with all 24 mandatory sections', async () => {
    const facts: any = {
      strategy, legs: strategy.legs, safety: cfg,
      run: { id: 'run-1', configHash: computeStrategyTestingHash(strategy, strategy.legs, cfg), trigger: 'INITIAL', scope: 'ALL' },
      testCases: suite.testCases, safetyResult: suite.safetyResult, health: suite.health, metrics: suite.metrics,
      bugs: [], approval: null, dailyCheck: null, environment: { developer: 'AI Developer' },
      generatedAt: new Date(BASE).toISOString(), reportVersion: 'v1', versionHistory: [],
    };
    const md = buildMarkdownReport(facts);
    for (let i = 0; i < REPORT_SECTIONS.length; i++) {
      expect(md).toContain(`## ${i + 1}. ${REPORT_SECTIONS[i]}`);
    }
    expect(md).toContain('Strategy ID');
    expect(md).toContain('Loop Prevention');
    expect(md).toContain('Developer Declaration');
    expect(md).toContain('Final Release Recommendation');
    const pdf = buildPdfReport(facts);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.subarray(-6).toString('latin1')).toContain('%%EOF');
    expect(pdf.length).toBeGreaterThan(1000);
    const pdfText = pdf.toString('latin1');
    // Rich vector PDF: executive dashboard, charts, bold headings + page footers.
    expect(pdfText).toContain('Strategy First-Time Test Report');
    expect(pdfText).toContain('Health Score Components');
    expect(pdfText).toContain('Test Outcomes');
    expect(pdfText).toContain('Module Pass Rates');
    expect(pdfText).toContain('Execution Latency Overview');
    expect(pdfText).toContain('/F2');
    expect(pdfText).toContain('Page 1 of');
    expect(pdfText).toContain('Release Summary');
    expect(pdfText).toContain('1. Strategy Name and Strategy ID');
    expect(md).toContain('## 1. Strategy Name and Strategy ID');
    const tiny = buildMinimalPdf('Tiny', ['hello (world) \\ test']);
    expect(tiny.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Independent parser confirms the rich PDF is structurally valid and its
    // dashboard/chart/narrative text can be extracted.
    const parser = new PDFParse({ data: pdf });
    const parsed: any = await parser.getText();
    const extracted = String(parsed?.text ?? parsed ?? '');
    expect(extracted).toContain('Strategy First-Time Test Report');
    expect(extracted).toContain('Health Score Components');
    expect(extracted).toContain('Test Outcomes');
    expect(extracted).toContain('Execution Latency Overview');
    expect(extracted).toContain('1. Strategy Name and Strategy ID');
    expect(extracted).toContain('24. Testing Date and Report Version');
    if (typeof parser.destroy === 'function') await parser.destroy();
  });

  const baseEligibility = () => ({
    run: {
      counts: { total: 73, passed: 73, failed: 0, pending: 0 }, criticalFailures: 0, highFailures: 0,
      healthScore: 98, criticalSafetyOverride: false, safetyResult: suite.safetyResult, scope: 'ALL',
    },
    approval: {
      releaseStatus: 'TESTING', developerSignoffBy: 'dev@test.local', qaApprovedBy: 'qa@test.local',
      paperTradingVerifiedAt: new Date().toISOString(), paperTradingVerifiedBy: 'ops@test.local',
      releaseApprovedBy: 'admin@test.local',
    } as any,
    openCriticalBugs: 0, openHighBugs: 0, reportsGenerated: { pdf: true, md: true }, dailyCheckPassed: true, dailyCheckFailed: false,
  });

  it('enforces release statuses: BLOCKED, TESTING, PAPER_APPROVED, LIVE_APPROVED', () => {
    const ok = baseEligibility();
    expect(evaluateReleaseEligibility(ok).status).toBe('LIVE_APPROVED');

    // Missing developer/QA signoff -> TESTING.
    expect(evaluateReleaseEligibility({ ...ok, approval: { ...ok.approval, qaApprovedBy: null } }).status).toBe('TESTING');
    // QA same as developer -> blocked.
    const sameQa = evaluateReleaseEligibility({ ...ok, approval: { ...ok.approval, qaApprovedBy: 'dev@test.local' } });
    expect(sameQa.status).toBe('TESTING');
    expect(sameQa.blockers.join(' ')).toMatch(/independent/i);
    // Missing reports / daily check / high bug -> TESTING.
    expect(evaluateReleaseEligibility({ ...ok, reportsGenerated: { pdf: true, md: false } }).status).toBe('TESTING');
    const dailyMissing = evaluateReleaseEligibility({ ...ok, dailyCheckPassed: false });
    expect(dailyMissing.status).toBe('PAPER_APPROVED');
    expect(dailyMissing.blockers.join(' ')).toMatch(/Daily morning health check/i);
    const dailyFailed = evaluateReleaseEligibility({ ...ok, dailyCheckPassed: false, dailyCheckFailed: true });
    expect(dailyFailed.status).toBe('BLOCKED');
    expect(dailyFailed.blockers.join(' ')).toMatch(/Daily morning health check FAILED/i);
    expect(evaluateReleaseEligibility({ ...ok, openHighBugs: 1 }).status).toBe('TESTING');
    // Critical failure / critical safety override / low health -> BLOCKED.
    const crit = evaluateReleaseEligibility({ ...ok, run: { ...ok.run, criticalFailures: 1, healthScore: 98 } });
    expect(crit.status).toBe('BLOCKED');
    const override = evaluateReleaseEligibility({ ...ok, run: { ...ok.run, criticalSafetyOverride: true, criticalFailures: 0 } });
    expect(override.status).toBe('BLOCKED');
    const low = evaluateReleaseEligibility({ ...ok, run: { ...ok.run, healthScore: 69 } });
    expect(low.status).toBe('BLOCKED');
    // Paper approved when all automated/signoff gates pass; live requires paper verification + release approval.
    const paper = evaluateReleaseEligibility({ ...ok, approval: { ...ok.approval, releaseApprovedBy: null, releaseApprovedAt: null } });
    expect(paper.status).toBe('PAPER_APPROVED');
    const paperPending = evaluateReleaseEligibility({ ...ok, approval: { ...ok.approval, releaseApprovedBy: null, paperTradingVerifiedAt: null, paperTradingVerifiedBy: null } });
    expect(paperPending.status).toBe('PAPER_APPROVED');
    const liveNoPaper = evaluateReleaseEligibility({ ...ok, approval: { ...ok.approval, paperTradingVerifiedAt: null, paperTradingVerifiedBy: null, releaseApprovedBy: 'admin@test.local' } });
    expect(liveNoPaper.status).toBe('PAPER_APPROVED');
    expect(liveNoPaper.blockers.join(' ')).toMatch(/Paper\/controlled/i);
    // Partial run scope cannot grant approval.
    const partial = evaluateReleaseEligibility({ ...ok, run: { ...ok.run, scope: 'AFFECTED' } });
    expect(partial.status).toBe('TESTING');
    // Critical failed loop safety test override example: score 98 cannot be live-approved if safety flag false.
    const loopFail = evaluateReleaseEligibility({ ...ok, run: { ...ok.run, safetyResult: { ...suite.safetyResult, loopPreventionPassed: false }, healthScore: 98, criticalSafetyOverride: true } });
    expect(loopFail.status).toBe('BLOCKED');
  });
});

describe('Risk-aware safety configuration tuning and calibration', () => {
  it('tunes controls by risk profile and derives capacity from legs and sizing unit', () => {
    const high = deriveDefaultSafetyConfig(
      validStrategy({ riskProfile: 'HIGH', positionSizing: { unit: 'LOTS', value: 1, maxLots: 1, maxPosition: 1 } }),
      validStrategy().legs as any[],
      'high',
    );
    const medium = deriveDefaultSafetyConfig(
      validStrategy({ riskProfile: 'MEDIUM', positionSizing: { unit: 'CAPITAL', value: 5, maxLots: 3, maxPosition: 2 } }),
      validStrategy().legs as any[],
      'medium',
    );
    const low = deriveDefaultSafetyConfig(
      validStrategy({ riskProfile: 'DEFINED', positionSizing: { unit: 'MARGIN', value: 10, maxLots: 2, maxPosition: 1 } }),
      validStrategy().legs as any[],
      'low',
    );
    // Sprint 3 strict conservative profile is uniform across risk tiers.
    for (const cfg of [high, medium, low]) {
      expect(cfg.cooldownSeconds).toBe(120);
      expect(cfg.maxRetries).toBe(0);
      expect(cfg.circuitBreakerThreshold).toBe(2);
      expect(cfg.maxDataAgeSeconds).toBe(5);
      expect(cfg.maxOrderFrequencyPerMinute).toBe(2);
    }
    expect(medium.maxQuantity).toBe(12); // 3 max lots x 4 enabled leg lots, capital value is not lots
    expect(low.maxQuantity).toBe(8); // 2 max lots x 4 enabled leg lots, margin value is not lots
    expect(high.maxOrdersPerDay).toBe(8); // 1 entry cycle x 4 legs x entry+exit
  });

  it('calibrates safety scores from actual configuration content and differentiates profiles', () => {
    const legs = validStrategy().legs as any[];
    const highStrategy = validStrategy({
      riskProfile: 'HIGH',
      riskPolicy: { stopLoss: { enabled: true, pnlThreshold: -2500, maxLossAmount: 2500 } },
      portfolioRules: { maxPositions: 1, maxCapital: 400000 },
      positionSizing: { unit: 'LOTS', value: 1, maxLots: 1, maxPosition: 1 },
    });
    const definedStrategy = validStrategy({
      riskProfile: 'DEFINED',
      riskPolicy: { stopLoss: { enabled: true, pnlThreshold: -900, maxLossAmount: 900 } },
      portfolioRules: { maxPositions: 1, maxCapital: 500000 },
      positionSizing: { unit: 'LOTS', value: 1, maxLots: 1, maxPosition: 1 },
    });
    const highCfg = deriveDefaultSafetyConfig(highStrategy, legs, 'high');
    const definedCfg = deriveDefaultSafetyConfig(definedStrategy, legs, 'defined');
    const highCal = computeSafetyCalibration(highStrategy, legs, highCfg, { loopPreventionPassed: true, openCriticalBugs: 0, emergencyStopped: false });
    const definedCal = computeSafetyCalibration(definedStrategy, legs, definedCfg, { loopPreventionPassed: true, openCriticalBugs: 0, emergencyStopped: false });
    expect(highCal.breakdown.reduce((sum, b) => sum + b.weight, 0)).toBe(100);
    expect(highCal.breakdown.find((b) => b.key === 'controlStrength')?.percent).toBe(100);
    expect(definedCal.breakdown.find((b) => b.key === 'controlStrength')?.percent).toBe(100);
    expect(highCal.points).toBeGreaterThanOrEqual(0);
    expect(highCal.points).toBeLessThanOrEqual(15);
    expect(definedCal.points).toBeGreaterThanOrEqual(0);
    expect(highCal.score).not.toBe(definedCal.score);
    // Missing protective controls must zero the protective component.
    const unprotected = computeSafetyCalibration(definedStrategy, legs, definedCfg, { loopPreventionPassed: false, openCriticalBugs: 0, emergencyStopped: false });
    expect(unprotected.breakdown.find((b) => b.key === 'protectiveControls')?.percent).toBe(0);
    expect(unprotected.score).toBeLessThan(definedCal.score);
  });
});
