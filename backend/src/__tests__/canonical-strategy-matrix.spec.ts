import { describe, it, expect } from 'vitest';
import {
  buildCanonicalEnvelope,
  type CanonicalEnvelope,
} from '../modules/strategies/canonical-strategy';
import {
  assertDistinctStrategyHashes,
  validateCanonicalCompatibility,
} from '../modules/kuber-alpha-compat';
import {
  canonicalStrategyIdMatchesOwner,
  isValidCanonicalStrategyId,
} from '../modules/route-a/route-a.config';

/**
 * Strategy Factory -> Kuber Alpha canonical strategy compatibility matrix.
 *
 * Producer-side conformance tests for the capability matrix requested by the
 * completion prompt. Each test builds a real canonical envelope through the
 * Strategy Factory exporter and runs the shared Kuber Alpha static compatibility
 * validator. These are static/unit checks only: no runtime, PAPER or live
 * execution is claimed (Kuber Alpha runtime verification is separate).
 */

const FIXED_TIME = new Date('2026-12-16T00:00:00.000Z');

// Self-contained static knowledgebase fixture: matrix conformance does not
// depend on the untracked generated historical-failure knowledgebase file, so
// a clean checkout can run the suite without extra local artifacts. The
// knowledgebase itself is validated separately in kuber-alpha-compat.spec.ts.
const MATRIX_KB: any = {
  name: 'KUBER_ALPHA_FAILURE_KNOWLEDGEBASE',
  version: 'matrix-static-fixture',
  preventiveChecks: [],
  entries: [],
};

function validateMatrixCompatibility(envelope: unknown) {
  return validateCanonicalCompatibility(envelope, { knowledgebase: MATRIX_KB });
}

function leg(overrides: Record<string, any> = {}) {
  return {
    id: 'leg-1',
    legNumber: 1,
    action: 'BUY',
    side: 'CE',
    strikeMethod: 'ATM',
    strikeDistance: 0,
    expiry: 'WEEKLY',
    quantity: 1,
    lotRatio: 1,
    hedgeEnabled: false,
    adjustmentAllowed: true,
    independentStop: false,
    independentExit: false,
    enabled: true,
    delta: null,
    premium: null,
    probability: null,
    expectedMove: false,
    aiEnabled: false,
    fixedPrice: null,
    targetCredit: null,
    exitType: null,
    exitValue: null,
    exitPercentage: null,
    timeExit: null,
    stopType: null,
    stopValue: null,
    emergencyStop: null,
    trailingStop: null,
    ...overrides,
  };
}

function legs(...rows: Array<Record<string, any>>) {
  return rows.map((row, index) => leg({ id: `leg-${index + 1}`, legNumber: index + 1, ...row }));
}

function strategy(overrides: Record<string, any> = {}) {
  return {
    id: 'matrix-strategy-1',
    name: 'Matrix Strategy',
    description: 'Canonical compatibility matrix fixture',
    family: 'CUSTOM',
    category: 'INTRADAY',
    version: '1.0.0',
    riskProfile: 'DEFINED',
    objective: 'TEST',
    tags: ['MATRIX', 'NIFTY'],
    status: 'READY',
    creationMode: 'MANUAL',
    createdAt: FIXED_TIME,
    updatedAt: FIXED_TIME,
    marketSelection: {
      indices: ['NIFTY'],
      stocks: [],
      expiry: ['WEEKLY'],
      tradingHours: { start: '09:15', end: '15:30' },
      customSessions: [],
    },
    eligibility: [],
    positionSizing: {
      unit: 'LOTS',
      value: 1,
      minLots: 1,
      maxLots: 5,
      multiplier: 1,
      maxPosition: 2,
      confidenceMultiplier: false,
    },
    entryRules: {
      groups: [
        {
          id: 'g-1',
          operator: 'AND',
          enabled: true,
          priority: 1,
          rules: [
            { id: 'r-1', field: 'price', operator: '>', value: 25000, category: 'PRICE', label: 'Above 25000' },
          ],
        },
      ],
      maxRules: 20,
    },
    exitConfig: {
      type: 'TARGET_PERCENT',
      enabled: true,
      value: 30,
      percentage: 50,
      trailingActivation: 0,
      trailDistance: 0,
      partialExit: [],
      timeExit: 0,
      target: 'ENTIRE_PORTFOLIO',
      targetLegIds: [],
      parameters: {},
    },
    stopLossConfig: {
      type: 'COMBINED_PREMIUM',
      enabled: true,
      value: 1500,
      initialStop: 1500,
      trailingStop: 0,
      timeBasedStop: 0,
      adaptiveStop: false,
      conditionalStop: null,
      emergencyStop: 2500,
      parameters: {},
    },
    portfolioRules: {
      maxMargin: 100000,
      maxCapital: 50000,
      maxDelta: 0,
      maxGamma: 0,
      maxVega: 0,
      maxTheta: 0,
      maxTrades: 5,
      maxPositions: 2,
      maxCorrelation: 0,
      circuitBreaker: 10,
      strategyDisableRules: null,
    },
    adjustments: [],
    ...overrides,
  };
}

function template(riskConfig: Record<string, any> = {}) {
  return {
    templateCode: 'MATRIX-COMPAT-001',
    riskConfig: {
      overallStopLoss: 1500,
      overallTarget: 500,
      maxLots: 5,
      maxOpenPositions: 2,
      maxCapital: 50000,
      quantityMultiplier: 1,
      allowedInstruments: ['NIFTY'],
      executionPolicy: { defaultOrderType: 'MARKET' },
      ...riskConfig,
    },
  };
}

function buildMatrixEnvelope(
  overrides: Record<string, any> = {},
  strategyLegs: Array<Record<string, any>> | null = null,
  riskConfig: Record<string, any> = {},
) {
  const built = buildCanonicalEnvelope({
    strategy: strategy(overrides) as any,
    legs: (strategyLegs ?? legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' })) as any,
    template: template(riskConfig),
    exportedBy: 'matrix-user',
    now: new Date('2027-01-01T00:00:00.000Z'),
  });
  return built;
}

function expectCompatible(envelope: CanonicalEnvelope | null) {
  expect(envelope).not.toBeNull();
  const compatibility = validateMatrixCompatibility(envelope);
  expect(compatibility.errors).toEqual([]);
  expect(compatibility.ok).toBe(true);
  return compatibility;
}

describe('Canonical Strategy Definition compatibility matrix (producer side)', () => {
  it('single-leg options: builds and passes static Kuber compatibility', () => {
    const built = buildMatrixEnvelope(
      { id: 'matrix-single', name: 'Single Leg CE', family: 'CUSTOM' },
      legs({ action: 'BUY', side: 'CE', strikeMethod: 'ATM' }),
    );
    expect(built.errors).toEqual([]);
    const env = built.envelope!;
    expect(env.definition.legs).toHaveLength(1);
    expect(env.definition.legs[0]).toMatchObject({ action: 'BUY', side: 'CE', strikeMethod: 'ATM' });
    expectCompatible(env);
  });

  it('multi-leg options: generic 3-leg definition preserves order and passes static compatibility', () => {
    const built = buildMatrixEnvelope(
      { id: 'matrix-multi', name: 'Multi Leg 3', family: 'CUSTOM_MULTI_LEG' },
      legs(
        { action: 'BUY', side: 'CE', strikeMethod: 'ATM' },
        { action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
      ),
    );
    expect(built.errors).toEqual([]);
    const env = built.envelope!;
    expect(env.definition.legs.map((l: any) => l.legNumber)).toEqual([1, 2, 3]);
    expect(env.definition.legs.map((l: any) => `${l.action}:${l.side}`)).toEqual(['BUY:CE', 'SELL:CE', 'SELL:PE']);
    expectCompatible(env);
  });

  it('ratio spread: preserves lotRatio/quantity and passes static compatibility within RMS caps', () => {
    const built = buildMatrixEnvelope(
      { id: 'matrix-ratio', name: 'Ratio Spread 1:2', family: 'RATIO_SPREAD' },
      legs(
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM', quantity: 1, lotRatio: 1 },
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2, quantity: 1, lotRatio: 2 },
      ),
    );
    expect(built.errors).toEqual([]);
    const env = built.envelope!;
    expect(env.definition.legs[0]).toMatchObject({ quantity: 1, lotRatio: 1 });
    expect(env.definition.legs[1]).toMatchObject({ quantity: 1, lotRatio: 2 });
    expectCompatible(env);
  });

  it('iron condor, iron fly and butterfly fixtures build and pass static compatibility', () => {
    const condor = buildMatrixEnvelope(
      { id: 'matrix-condor', name: 'Iron Condor', family: 'IRON_CONDOR' },
      legs(
        { action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 2 },
        { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2 },
      ),
    );
    expect(condor.errors).toEqual([]);
    expect(condor.envelope!.definition.legs).toHaveLength(4);
    expectCompatible(condor.envelope);

    const ironFly = buildMatrixEnvelope(
      { id: 'matrix-ironfly', name: 'Iron Fly', family: 'IRON_FLY' },
      legs(
        { action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'SELL', side: 'PE', strikeMethod: 'ATM' },
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM' },
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
      ),
    );
    expect(ironFly.errors).toEqual([]);
    expect(ironFly.envelope!.definition.legs).toHaveLength(4);
    expectCompatible(ironFly.envelope);

    const butterfly = buildMatrixEnvelope(
      { id: 'matrix-butterfly', name: 'Call Butterfly', family: 'BUTTERFLY' },
      legs(
        { action: 'BUY', side: 'CE', strikeMethod: 'ITM', strikeDistance: 1 },
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM', lotRatio: 2 },
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
      ),
    );
    expect(butterfly.errors).toEqual([]);
    expect(butterfly.envelope!.definition.legs).toHaveLength(3);
    expectCompatible(butterfly.envelope);
  });

  it('straddle and strangle fixtures build and pass static compatibility', () => {
    const straddle = buildMatrixEnvelope(
      { id: 'matrix-straddle', name: 'Short Straddle', family: 'SHORT_STRADDLE' },
      legs(
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM' },
        { action: 'SELL', side: 'PE', strikeMethod: 'ATM' },
      ),
    );
    expect(straddle.errors).toEqual([]);
    expectCompatible(straddle.envelope);

    const strangle = buildMatrixEnvelope(
      { id: 'matrix-strangle', name: 'Short Strangle', family: 'SHORT_STRANGLE' },
      legs(
        { action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
      ),
    );
    expect(strangle.errors).toEqual([]);
    expectCompatible(strangle.envelope);
  });

  it('calendar and diagonal fixtures preserve leg expiry and pass static schema compatibility', () => {
    const calendar = buildMatrixEnvelope(
      { id: 'matrix-calendar', name: 'Calendar CE', family: 'CALENDAR' },
      legs(
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY' },
        { action: 'BUY', side: 'CE', strikeMethod: 'ATM', expiry: 'MONTHLY' },
      ),
    );
    expect(calendar.errors).toEqual([]);
    expect(calendar.envelope!.definition.legs.map((l: any) => l.expiry)).toEqual(['WEEKLY', 'MONTHLY']);
    expectCompatible(calendar.envelope);

    const diagonal = buildMatrixEnvelope(
      { id: 'matrix-diagonal', name: 'Diagonal CE', family: 'DIAGONAL' },
      legs(
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY' },
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'MONTHLY' },
      ),
    );
    expect(diagonal.errors).toEqual([]);
    expect(diagonal.envelope!.definition.legs.map((l: any) => `${l.expiry}:${l.strikeMethod}`)).toEqual([
      'WEEKLY:ATM',
      'MONTHLY:OTM',
    ]);
    expectCompatible(diagonal.envelope);
  });

  it('dynamic strike selection: ATM/ITM/OTM compatible; advanced methods export but need Kuber/Vega runtime capability', () => {
    const relative = buildMatrixEnvelope(
      { id: 'matrix-dynamic-relative', name: 'Relative strikes', family: 'CUSTOM' },
      legs(
        { action: 'SELL', side: 'CE', strikeMethod: 'ATM' },
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'BUY', side: 'PE', strikeMethod: 'ITM', strikeDistance: 1 },
      ),
    );
    expect(relative.errors).toEqual([]);
    expectCompatible(relative.envelope);

    for (const method of ['DELTA', 'PREMIUM', 'EXPECTED_MOVE', 'PROBABILITY', 'FIXED_PRICE', 'TARGET_CREDIT']) {
      const built = buildMatrixEnvelope(
        { id: `matrix-dynamic-${method.toLowerCase()}`, name: `Dynamic ${method}`, family: 'CUSTOM' },
        legs({
          action: 'SELL',
          side: 'CE',
          strikeMethod: method,
          delta: 0.3,
          premium: 150,
          probability: 65,
          expectedMove: true,
          fixedPrice: 24800,
          targetCredit: 25,
        }),
      );
      expect(built.errors, method).toEqual([]);
      expect(built.envelope!.definition.legs[0].strikeMethod).toBe(method);
      const compatibility = validateMatrixCompatibility(built.envelope);
      if (method === 'FIXED_PRICE') {
        // A fixed-price leg carries its explicit strike target, so canonical
        // export can populate strikePrice without inventing a value.
        expect(built.envelope!.definition.legs[0].strikePrice).toBe(24800);
        expect(compatibility.ok, `${method}: ${compatibility.errors.join(' | ')}`).toBe(true);
        continue;
      }
      // Other dynamic methods still export the authored parameters without inventing a strike price.
      expect(built.envelope!.definition.legs[0].strikePrice).toBeNull();
      // Kuber Alpha static compatibility rejects relative resolution without explicit strikePrice
      // (documented PARTIAL: requires Kuber/Middleware/Vega capability or explicit strike support).
      expect(compatibility.ok, method).toBe(false);
      expect(
        compatibility.errors.some(
          (e) => e.includes('CANONICAL_RUNTIME_SUPPORT') && e.includes('requires an explicit strikePrice'),
        ),
        `${method}: ${compatibility.errors.join(' | ')}`,
      ).toBe(true);
    }
  });

  it('conditional entry/exit and conditional stop rules are preserved and statically compatible', () => {
    const built = buildMatrixEnvelope(
      {
        id: 'matrix-conditional',
        name: 'Conditional Rules',
        family: 'CUSTOM',
        entryRules: {
          groups: [
            {
              id: 'g-1',
              operator: 'AND',
              enabled: true,
              rules: [
                { id: 'r-1', field: 'price', operator: '>', value: 25000, category: 'PRICE' },
                {
                  id: 'g-2',
                  operator: 'OR',
                  rules: [
                    { id: 'r-2', field: 'rsi', operator: 'BETWEEN', value: '40|60', category: 'INDICATOR' },
                    { id: 'r-3', field: 'delta', operator: '>=', value: 0.3, category: 'GREEKS' },
                    { id: 'r-4', field: 'days_to_expiry', operator: '<=', value: 3, category: 'TIME' },
                  ],
                },
              ],
            },
          ],
          maxRules: 20,
        },
        stopLossConfig: {
          type: 'COMBINED_PREMIUM',
          enabled: true,
          value: 1500,
          initialStop: 1500,
          trailingStop: 20,
          timeBasedStop: 0,
          adaptiveStop: false,
          conditionalStop: {
            id: 'cs-1',
            operator: 'AND',
            rules: [
              { id: 'cs-r1', field: 'price', operator: '<', value: 24000, category: 'PRICE' },
            ],
          },
          emergencyStop: 2500,
          parameters: {},
        },
        exitConfig: {
          type: 'TARGET_PERCENT',
          enabled: true,
          value: 30,
          percentage: 50,
          trailingActivation: 10,
          trailDistance: 5,
          partialExit: [{ percentage: 50, target: 25 }],
          timeExit: 30,
          target: 'ENTIRE_PORTFOLIO',
          targetLegIds: [],
          parameters: {},
        },
      },
      legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }),
    );
    expect(built.errors).toEqual([]);
    const env = built.envelope!;
    expect(env.definition.entryConditions.groups[0].rules[1].operator).toBe('OR');
    expect(env.definition.entryConditions.groups[0].rules[1].rules[0]).toMatchObject({
      field: 'rsi',
      operator: 'BETWEEN',
      value: '40|60',
    });
    expect(env.definition.stopLoss.conditionalStop.rules[0]).toMatchObject({ field: 'price', operator: '<' });
    expect(env.definition.exitConditions.partialExit).toEqual([{ percentage: 50, target: 25 }]);
    expect(env.definition.trailingStopLoss.enabled).toBe(true);
    expectCompatible(env);
  });

  it('adjustment capability gap is explicit: supported action passes, unsupported SF action is flagged by Kuber compatibility', () => {
    const supported = buildMatrixEnvelope(
      {
        id: 'matrix-adjust-supported',
        name: 'Supported Adjustment',
        adjustments: [
          {
            id: 'adj-1',
            name: 'Tighten Stop',
            type: 'PRICE',
            enabled: true,
            action: 'TIGHTEN_STOP',
            actionParameters: { tightenBy: 100 },
            priority: 1,
            maxExecutions: 1,
            coolingPeriod: 30,
            dependencies: [],
            executionOrder: 1,
            target: 'ENTIRE_PORTFOLIO',
            targetLegIds: [],
            trigger: {
              id: 'trig-1',
              operator: 'AND',
              rules: [{ id: 'tr-1', field: 'price', operator: '<', value: 24500, category: 'PRICE' }],
            },
          },
        ],
      },
      legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }),
    );
    expect(supported.errors).toEqual([]);
    expectCompatible(supported.envelope);

    const unsupported = buildMatrixEnvelope(
      {
        id: 'matrix-adjust-unsupported',
        name: 'Roll Adjustment',
        adjustments: [
          {
            id: 'adj-1',
            name: 'Roll Short Leg',
            type: 'PRICE',
            enabled: true,
            action: 'ROLL_SHORT_LEG',
            actionParameters: { shift: 100 },
            priority: 1,
            maxExecutions: 2,
            coolingPeriod: 30,
            dependencies: [],
            executionOrder: 1,
            target: 'ENTIRE_PORTFOLIO',
            targetLegIds: [],
            trigger: {
              id: 'trig-1',
              operator: 'AND',
              rules: [{ id: 'tr-1', field: 'price', operator: '<', value: 24500, category: 'PRICE' }],
            },
          },
        ],
      },
      legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }),
    );
    expect(unsupported.errors).toEqual([]);
    const compatibility = validateMatrixCompatibility(unsupported.envelope);
    expect(compatibility.ok).toBe(false);
    expect(
      compatibility.errors.some(
        (e) => e.includes('CANONICAL_RUNTIME_SUPPORT') && e.includes('ROLL_SHORT_LEG'),
      ),
    ).toBe(true);
  });

  it('parallel strategies: distinct strategy IDs produce distinct canonical hashes (duplicate detection works)', () => {
    const first = buildMatrixEnvelope(
      { id: 'matrix-parallel-a', name: 'Parallel Strategy A' },
      legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }),
    );
    const second = buildMatrixEnvelope(
      { id: 'matrix-parallel-b', name: 'Parallel Strategy B' },
      legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }),
    );
    expect(first.errors).toEqual([]);
    expect(second.errors).toEqual([]);
    expect(first.envelope!.snapshotHash).not.toBe(second.envelope!.snapshotHash);
    expect(assertDistinctStrategyHashes([first.envelope, second.envelope])).toEqual({ ok: true, duplicates: [] });
    // Identical canonical hash across two entries is detected as a duplicate.
    expect(assertDistinctStrategyHashes([first.envelope, first.envelope]).ok).toBe(false);
    expectCompatible(first.envelope);
    expectCompatible(second.envelope);
  });

  it('dynamic parameters: runtimeConfig keys are preserved and pass the Kuber allowlist; over-cap lots fail closed', () => {
    const built = buildMatrixEnvelope(
      { id: 'matrix-params', name: 'Dynamic Parameters' },
      legs({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }),
      {
        parameterValues: { lookback: 20, threshold: 1.5 },
        tradingWindow: { start: '09:15', end: '15:15', days: ['MONDAY', 'TUESDAY'] },
        maxDailyLoss: 5000,
        trailingStopLoss: 100,
        capitalAllocation: 25000,
      },
    );
    expect(built.errors).toEqual([]);
    const env = built.envelope!;
    expect(env.runtimeConfig).toMatchObject({
      parameterValues: { lookback: 20, threshold: 1.5 },
      tradingWindow: { start: '09:15', end: '15:15', days: ['MONDAY', 'TUESDAY'] },
      maxDailyLoss: 5000,
      trailingStopLoss: 100,
      capitalAllocation: 25000,
      maxLots: 5,
    });
    expectCompatible(env);

    const overCap = buildMatrixEnvelope({
      id: 'matrix-params-overcap',
      name: 'Over Cap Lots',
      positionSizing: {
        unit: 'LOTS',
        value: 1,
        minLots: 1,
        maxLots: 25,
        multiplier: 1,
        maxPosition: 2,
        confidenceMultiplier: false,
      },
    });
    expect(overCap.errors).toEqual([]);
    const compatibility = validateMatrixCompatibility(overCap.envelope);
    expect(compatibility.ok).toBe(false);
    expect(compatibility.errors.some((e) => e.includes('QUANTITY_HARD_CAP'))).toBe(true);
  });

  it('versioning/hash: same version is deterministic; version or content changes change the snapshot hash', () => {
    const v1a = buildMatrixEnvelope({ id: 'matrix-version', version: '1.0.0' });
    const v1b = buildMatrixEnvelope({ id: 'matrix-version', version: '1.0.0' });
    const v2 = buildMatrixEnvelope({ id: 'matrix-version', version: '1.1.0' });
    const changedLeg = buildMatrixEnvelope(
      { id: 'matrix-version', version: '1.0.0' },
      legs({ action: 'BUY', side: 'CE', strikeMethod: 'ATM' }),
    );
    expect(v1a.errors).toEqual([]);
    expect(v2.errors).toEqual([]);
    expect(v1a.envelope!.snapshotHash).toBe(v1b.envelope!.snapshotHash);
    expect(v2.envelope!.snapshotHash).not.toBe(v1a.envelope!.snapshotHash);
    expect(changedLeg.envelope!.snapshotHash).not.toBe(v1a.envelope!.snapshotHash);
    expectCompatible(v1a.envelope);
    expectCompatible(v2.envelope);
  });

  it('customer-wise isolation: canonical STR- id format is owner-bound and rejects cross-owner suffixes', () => {
    expect(isValidCanonicalStrategyId('STR-000001-K01-01')).toBe(true);
    expect(isValidCanonicalStrategyId('STR-ABC123-K12-34')).toBe(true);
    expect(isValidCanonicalStrategyId('SF-STRAT-1')).toBe(false);
    expect(isValidCanonicalStrategyId('STR-000001-K01-99')).toBe(true);
    expect(isValidCanonicalStrategyId('STR-000001-K1-01')).toBe(false);
    expect(canonicalStrategyIdMatchesOwner('STR-000001-K01-01', 'K01-01')).toBe(true);
    expect(canonicalStrategyIdMatchesOwner('STR-000001-K01-01', 'k01-01')).toBe(true);
    expect(canonicalStrategyIdMatchesOwner('STR-000001-K01-01', 'K02-02')).toBe(false);
    expect(canonicalStrategyIdMatchesOwner('STR-000001-K01-01', '')).toBe(false);

    // Distinct customer strategies still export distinct canonical identities/hashes.
    const ownerA = buildMatrixEnvelope({ id: 'matrix-owner-a', name: 'Owner A Strategy' });
    const ownerB = buildMatrixEnvelope({ id: 'matrix-owner-b', name: 'Owner B Strategy' });
    expect(ownerA.errors).toEqual([]);
    expect(ownerB.errors).toEqual([]);
    expect(ownerA.envelope!.snapshotHash).not.toBe(ownerB.envelope!.snapshotHash);
    expect(assertDistinctStrategyHashes([ownerA.envelope, ownerB.envelope])).toEqual({ ok: true, duplicates: [] });
  });
});
