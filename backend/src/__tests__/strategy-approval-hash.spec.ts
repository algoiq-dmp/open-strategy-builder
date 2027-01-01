import { describe, it, expect } from 'vitest';
import {
  STRATEGY_EXECUTABLE_CONFIG_FIELDS,
  STRATEGY_TESTING_HASH_VERSION,
  computeStrategyTestingHash,
  determineAffectedModules,
  isStrategyRegressionField,
} from '../modules/strategy-testing/testing-engine';
import type { SafetyConfigData } from '../modules/strategy-testing/strategy-testing.types';

const safety: SafetyConfigData = {
  strategyId: 'strat-hash-1',
  maxOpenPositions: 2,
  maxEntries: 2,
  maxOrdersPerDay: 8,
  maxQuantity: 4,
  maxLossAmount: 5000,
  maxRetries: 0,
  cooldownSeconds: 120,
  entryWindowStart: '09:20',
  entryWindowEnd: '15:00',
  exitDeadline: '15:15',
  reentryRule: { enabled: true, maxReentries: 1, requiresCooldown: true },
  duplicateProtection: true,
  maxDataAgeSeconds: 5,
  maxOrderFrequencyPerMinute: 2,
  circuitBreakerThreshold: 2,
  emergencyStopped: false,
};

const baseStrategy = (): Record<string, any> => ({
  id: 'strat-hash-1',
  version: '1.0.0',
  family: 'CUSTOM',
  riskProfile: 'MEDIUM',
  name: 'Hash test strategy',
  description: 'unchanged metadata',
  status: 'DRAFT',
  ownerId: 'owner-1',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  marketSelection: { underlying: 'NIFTY' },
  eligibility: [],
  entryRules: { groups: [] },
  strikeConfig: {},
  hedgeConfig: {},
  positionSizing: { unit: 'LOTS', value: 1 },
  adjustments: [],
  stopLossConfig: {},
  riskPolicy: {},
  riskGovernance: {},
  adjustmentPlan: null,
  exitConfig: {},
  portfolioRules: {},
  reentryConditions: {},
  journalConfig: {},
  legRelationship: {},
  widthConfig: {},
});

const baseLegs = (): Array<Record<string, any>> => [
  {
    id: 'leg-1',
    strategyId: 'strat-hash-1',
    legNumber: 1,
    action: 'SELL',
    side: 'CE',
    strikeMethod: 'ATM',
    strikeDistance: 0,
    expiry: 'WEEKLY',
    quantity: 1,
    lotRatio: 1,
    enabled: true,
    strikeConfig: { delta: 0.3 },
    stopType: 'PERCENT',
    stopValue: 20,
    exitType: 'TARGET_PERCENT',
    exitValue: 30,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  },
];

const hashOf = (strategy: Record<string, any> = baseStrategy(), legs: Array<Record<string, any>> = baseLegs(), cfg = safety) =>
  computeStrategyTestingHash(strategy, legs, cfg);

describe('testing approval hash integrity (PC-08-01 / P0-01)', () => {
  it('hashes deterministically and includes the hash schema version', () => {
    expect(STRATEGY_TESTING_HASH_VERSION).toBe(2);
    const h1 = hashOf();
    expect(hashOf()).toBe(h1);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
  });

  it('changes hash for every executable strategy config field previously omitted or included', () => {
    const base = baseStrategy();
    const baseline = hashOf(base);
    for (const field of STRATEGY_EXECUTABLE_CONFIG_FIELDS) {
      const changed = baseStrategy();
      changed[field] =
        field === 'family' || field === 'riskProfile'
          ? 'CHANGED_VALUE'
          : { __changedField: field, nested: { value: 1 } };
      const nextHash = hashOf(changed);
      expect(nextHash, `field ${field} must change approval hash`).not.toBe(baseline);
    }
    expect(baseline).toBe(hashOf(base));
  });

  it('changes hash for all executable leg fields (beyond the old reduced projection)', () => {
    const baseline = hashOf();
    const legChanges: Array<Record<string, any>> = [
      { delta: 0.55 },
      { premium: 150 },
      { probability: 60 },
      { expectedMove: 250 },
      { aiEnabled: true },
      { fixedPrice: 24800 },
      { targetCredit: 25 },
      { exitPercentage: 35 },
      { timeExit: 30 },
      { trailingStop: 10 },
      { emergencyStop: 40 },
      { independentStop: true },
      { independentExit: true },
      { adjustmentAllowed: false },
      { hedgeEnabled: true },
      { stopValue: 99 },
      { exitValue: 77 },
    ];
    for (const change of legChanges) {
      const legs = baseLegs();
      Object.assign(legs[0], change);
      const key = Object.keys(change)[0];
      expect(hashOf(baseStrategy(), legs), `leg field ${key} must change approval hash`).not.toBe(baseline);
    }
  });

  it('ignores non-executable metadata and DB bookkeeping', () => {
    const baseline = hashOf();
    const metadataChanged = baseStrategy();
    metadataChanged.name = 'Renamed strategy';
    metadataChanged.description = 'New description';
    metadataChanged.status = 'READY';
    metadataChanged.ownerId = 'owner-2';
    metadataChanged.tags = ['x'];
    metadataChanged.updatedAt = new Date('2026-12-31T00:00:00Z');
    expect(hashOf(metadataChanged)).toBe(baseline);

    const legsWithBookkeeping = baseLegs();
    legsWithBookkeeping[0].strategyId = 'another-strategy';
    legsWithBookkeeping[0].createdAt = new Date('2026-01-01T00:00:00Z');
    legsWithBookkeeping[0].updatedAt = new Date('2026-01-02T00:00:00Z');
    expect(hashOf(baseStrategy(), legsWithBookkeeping)).toBe(baseline);

    // Leg order is normalized so DB reload/original ordering cannot flip the hash.
    const secondLeg = { ...baseLegs()[0], id: 'leg-2', legNumber: 2 };
    const ordered = [...baseLegs(), secondLeg];
    const reversed = [secondLeg, ...baseLegs()];
    expect(hashOf(baseStrategy(), reversed)).toBe(hashOf(baseStrategy(), ordered));
  });

  it('triggers regression suites for all newly covered logic fields', () => {
    const fullSuite = ['CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION'];
    for (const field of [
      'hedgeConfig',
      'strikeConfig',
      'adjustments',
      'widthConfig',
      'legRelationship',
      'journalConfig',
      'marketSelection',
      'riskGovernance',
      'riskProfile',
    ]) {
      expect(isStrategyRegressionField(field), `${field} must be a regression field`).toBe(true);
      expect(determineAffectedModules([field])).toEqual(fullSuite);
    }
    expect(isStrategyRegressionField('description')).toBe(false);
    expect(determineAffectedModules(['description'])).toEqual(['CONFIGURATION', 'DOCUMENTATION']);
    expect(isStrategyRegressionField('maxQuantity')).toBe(true);
    expect(isStrategyRegressionField('safetyConfig')).toBe(true);
  });
});
