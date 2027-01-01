import { describe, it, expect } from 'vitest';
import { StrategySafetyEngine, isRiskReducingSafetyAction } from '../modules/strategy-testing/safety-engine';
import { DEFAULT_MARKET_CLOCK_MS } from '../modules/strategy-testing/testing-engine';
import type { SafetyConfigData } from '../modules/strategy-testing/strategy-testing.types';

const BASE = DEFAULT_MARKET_CLOCK_MS;
const cfg = (overrides: Partial<SafetyConfigData> = {}): SafetyConfigData => ({
  strategyId: 'strat-safety-exit',
  maxOpenPositions: 3,
  maxEntries: 3,
  maxOrdersPerDay: 20,
  maxQuantity: 3,
  maxLossAmount: 1000,
  maxRetries: 0,
  cooldownSeconds: 0,
  entryWindowStart: '09:20',
  entryWindowEnd: '15:00',
  exitDeadline: '15:15',
  reentryRule: { enabled: true, maxReentries: 2, requiresCooldown: false },
  duplicateProtection: true,
  maxDataAgeSeconds: 5,
  maxOrderFrequencyPerMinute: 10,
  circuitBreakerThreshold: 2,
  emergencyStopped: false,
  ...overrides,
});

function openPosition(overrides: Partial<SafetyConfigData> = {}, quantity = 3): StrategySafetyEngine {
  const engine = new StrategySafetyEngine(cfg(overrides), { strategyId: 'strat-safety-exit', nowMs: BASE });
  engine.setMarketData(true, BASE, BASE);
  const entry = engine.acceptSignal({ key: 'OPEN-ENTRY', type: 'ENTRY', quantity }, BASE);
  expect(entry.allowed).toBe(true);
  const submitted = engine.submitOrder(entry.order!.idempotencyKey, 'FILLED', BASE);
  expect(submitted.ok).toBe(true);
  return engine;
}

describe('safety engine risk-reducing exit policy (PC-06-01 / P1-03)', () => {
  it('classifies exit-like actions as risk-reducing', () => {
    expect(isRiskReducingSafetyAction('STOP_LOSS')).toBe(true);
    expect(isRiskReducingSafetyAction('EMERGENCY_EXIT')).toBe(true);
    expect(isRiskReducingSafetyAction('EXIT')).toBe(true);
    expect(isRiskReducingSafetyAction('PARTIAL_EXIT')).toBe(true);
    expect(isRiskReducingSafetyAction('ENTRY')).toBe(false);
    expect(isRiskReducingSafetyAction('ADJUSTMENT')).toBe(false);
  });

  it('allows a full exit/stop-loss even when position units exceed maxQuantity', () => {
    // Open with maxQuantity=3, then simulate a restored position under a tighter cap of 1.
    const seeded = openPosition({ maxQuantity: 3 }, 3);
    const snapshot = seeded.snapshot(BASE + 1000);
    const restricted = new StrategySafetyEngine(cfg({ maxQuantity: 1 }), {
      strategyId: 'strat-safety-exit',
      nowMs: BASE + 1000,
      snapshot,
    });
    restricted.setMarketData(true, BASE, BASE + 1000);

    expect(restricted.acceptSignal({ key: 'BLOCKED-ENTRY', type: 'ENTRY', quantity: 2 }, BASE + 1500).reason)
      .toBe('MAX_QUANTITY_EXCEEDED');
    const stop = restricted.acceptSignal({ key: 'BIG-STOP', type: 'STOP_LOSS' }, BASE + 2000);
    expect(stop.allowed).toBe(true);
    expect(stop.order?.quantity).toBe(3);
    expect(stop.reason).toBe('ACCEPTED');

    // A second engine checks full EXIT against the same oversized restored position (one active exit order at a time).
    const restrictedForExit = new StrategySafetyEngine(cfg({ maxQuantity: 1 }), {
      strategyId: 'strat-safety-exit',
      nowMs: BASE + 1000,
      snapshot,
    });
    restrictedForExit.setMarketData(true, BASE, BASE + 1000);
    const fullExit = restrictedForExit.acceptSignal({ key: 'BIG-EXIT', type: 'EXIT' }, BASE + 2500);
    expect(fullExit.allowed).toBe(true);
    expect(fullExit.order?.quantity).toBe(3);
  });

  it('allows risk-reducing exits under stale/disconnected data, stop/disable, emergency stop and circuit breaker', () => {
    // Stale data blocks new entries but not exits/stop-loss.
    const stale = openPosition();
    const staleAt = BASE + 20_000;
    stale.setMarketData(true, BASE, staleAt);
    expect(stale.acceptSignal({ key: 'STALE-ENTRY', type: 'ENTRY', quantity: 1 }, staleAt).reason).toBe('STALE_DATA');
    expect(stale.acceptSignal({ key: 'STALE-STOP', type: 'STOP_LOSS' }, staleAt).allowed).toBe(true);

    // Disconnected data.
    const disc = openPosition();
    disc.setMarketData(false, BASE, BASE + 1000);
    expect(disc.acceptSignal({ key: 'DISC-ENTRY', type: 'ENTRY', quantity: 1 }, BASE + 1000).reason).toBe('DATA_DISCONNECTED');
    expect(disc.acceptSignal({ key: 'DISC-EXIT', type: 'EXIT' }, BASE + 1000).allowed).toBe(true);

    // Operator stop / disabled / circuit breaker still allow risk-reducing exits.
    for (const mutate of [
      (e: StrategySafetyEngine) => e.stopStrategy('operator stop'),
      (e: StrategySafetyEngine) => e.setStrategyEnabled(false),
      (e: StrategySafetyEngine) => e.triggerCircuitBreaker('manual'),
    ]) {
      const engine = openPosition();
      mutate(engine);
      expect(engine.acceptSignal({ key: 'NEW-RISK', type: 'ENTRY', quantity: 1 }, BASE + 1000).allowed).toBe(false);
      expect(engine.acceptSignal({ key: 'RISK-EXIT', type: 'STOP_LOSS' }, BASE + 2000).allowed).toBe(true);
    }

    // Emergency stop blocks new entries/adjustments but keeps exits/stop-loss/emergency exit available
    // (one exit-like order at a time: each action checked on its own engine because accepting sets exitLock).
    const emergency = openPosition();
    emergency.emergencyStop('operator emergency');
    expect(emergency.acceptSignal({ key: 'ES-ENTRY', type: 'ENTRY', quantity: 1 }, BASE + 1000).reason).toBe('EMERGENCY_STOPPED');
    expect(emergency.acceptSignal({ key: 'ES-ADJ', type: 'ADJUSTMENT', quantity: 1 }, BASE + 1500).reason).toBe('EMERGENCY_STOPPED');
    expect(emergency.acceptSignal({ key: 'ES-STOP', type: 'STOP_LOSS' }, BASE + 2000).allowed).toBe(true);
    for (const type of ['EMERGENCY_EXIT', 'EXIT'] as const) {
      const caseEngine = openPosition();
      caseEngine.emergencyStop('operator emergency');
      expect(caseEngine.acceptSignal({ key: `ES-${type}`, type }, BASE + 2000).allowed).toBe(true);
    }
  });

  it('allows all risk-reducing exits during cooldown while entries remain blocked', () => {
    const cooldown = { cooldownSeconds: 60, maxQuantity: 3 };
    // Entry at BASE sets lastActionAtMs=BASE; 1s later cooldown is active for new risk.
    for (const type of ['STOP_LOSS', 'EMERGENCY_EXIT', 'EXIT', 'PARTIAL_EXIT'] as const) {
      const engine = openPosition(cooldown, 2);
      const during = BASE + 1000;
      engine.setMarketData(true, BASE, during);
      expect(engine.acceptSignal({ key: 'CD-ENTRY', type: 'ENTRY', quantity: 1 }, during).reason).toBe('COOLDOWN_ACTIVE');
      const decision = engine.acceptSignal(
        { key: `CD-${type}`, type, ...(type === 'PARTIAL_EXIT' ? { quantity: 1 } : {}) },
        during,
      );
      expect(decision.allowed, `${type} should bypass cooldown`).toBe(true);
    }
  });

  it('retains position-mismatch blocking for exits until the mismatch is reconciled', () => {
    const mismatch = openPosition();
    expect(mismatch.reconcilePositions(3, 5).mismatch).toBe(true);
    expect(mismatch.acceptSignal({ key: 'MISMATCH-STOP', type: 'STOP_LOSS' }, BASE + 1000).reason).toBe('POSITION_MISMATCH');
    mismatch.resolvePositionMismatch(5);
    expect(mismatch.reconcilePositions(5, 5).mismatch).toBe(false);
    expect(mismatch.acceptSignal({ key: 'RECONCILED-EXIT', type: 'EXIT' }, BASE + 2000).allowed).toBe(true);
  });
});
