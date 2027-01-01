import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import path from 'path';
import { validateAdjustmentPlan } from '../modules/strategies/adjustment-plan.validation';

const requireFromHere = createRequire(__filename);
const lib = requireFromHere(path.resolve(__dirname, '..', '..', 'scripts', 'kavach-calibration-lib.cjs'));

function makeCandles(dateStr: string, startClock: string, count: number, pathFn: (i: number) => number) {
  const start = Date.parse(`${dateStr}T${startClock}:00+05:30`);
  const candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const close = Number(pathFn(i).toFixed(4));
    const open = Number(pathFn(Math.max(0, i - 1)).toFixed(4));
    const high = Number((Math.max(open, close) + 0.4).toFixed(4));
    const low = Number((Math.min(open, close) - 0.4).toFixed(4));
    candles.push({
      timestamp: start + i * 60_000,
      open: i === 0 ? Number(pathFn(0).toFixed(4)) : open,
      high,
      low,
      close: i === 0 ? Number(pathFn(0).toFixed(4)) : close,
    });
  }
  return candles;
}

function makeSessions(): any[] {
  const dates = ['2026-12-14', '2026-12-15', '2026-12-16'];
  return dates.map((date, s) => ({
    date,
    candles: makeCandles(date, '09:15', 90, (i) => 100 + s * 0.5 + 2.5 * Math.sin(i / 3.1) + i * 0.002),
  }));
}

function strikeSelection(method: string, overrides: Record<string, any> = {}): any {
  return { method, value: null, delta: null, distance: null, ...overrides };
}

function expiry(): any {
  return { mode: 'STRATEGY_LEG', expiry: null };
}

function baseTemplate(type = 'STRADDLE_BUY'): any {
  if (type === 'RATIO_SPREAD_1_1') {
    return {
      type,
      params: {
        legs: [
          {
            side: 'SELL',
            optionType: 'CE',
            strikeSelection: strikeSelection('ATM'),
            expirySelection: expiry(),
            ratio: 1,
          },
          {
            side: 'BUY',
            optionType: 'CE',
            strikeSelection: strikeSelection('STRIKE_DISTANCE', { distance: null }),
            expirySelection: expiry(),
            ratio: 1,
          },
        ],
        expirySelection: expiry(),
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 1,
      },
    };
  }
  return {
    type,
    params: {
      strikeSelection: strikeSelection('OTM'),
      expirySelection: expiry(),
      lots: 1,
      quantityMultiplier: 1,
      maxQuantity: 1,
    },
  };
}

function basePlan(
  priceOverrides: Record<string, any> = {},
  deltaOverrides: Record<string, any> = {},
  templateType = 'STRADDLE_BUY',
): any {
  return {
    version: '1.0',
    configVersion: 1,
    underlying: 'NIFTY',
    expiryType: 'WEEKLY',
    tradingSession: { start: '09:15', end: '15:30' },
    kavachMonitoringEnabled: true,
    adjustmentRulesEnabled: true,
    monitoring: { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null },
    stages: [
      {
        stageId: 'stage-1',
        name: 'Stage 1',
        priority: 1,
        enabled: true,
        trigger: {
          combine: 'AND',
          delta: {
            enabled: false,
            upperLimit: null,
            lowerLimit: null,
            restrictedRange: null,
            direction: 'EITHER',
            inclusive: true,
          },
          price: {
            enabled: true,
            upperLimit: 101,
            lowerLimit: null,
            restrictedRange: null,
            direction: 'ABOVE',
            inclusive: true,
            ...priceOverrides,
          },
          conditions: null,
        },
        template: baseTemplate(templateType),
        dependencies: {
          requireExistingPosition: true,
          minAvailableMargin: 0,
          maxOpenPositions: 0,
          maxCeExposure: 0,
          maxPeExposure: 0,
          minAvailableQuantity: 0,
          requireExpiryStrikeValid: true,
          requirePreviousStageCompleted: true,
          requireRmsApproval: true,
          requireNoPendingOrders: true,
          minLoss: 0,
          maxLoss: 0,
        },
        orderConstraints: {
          orderType: 'MARKET',
          limitPrice: null,
          maxPrice: null,
          minPrice: null,
          maxSlippagePercent: 0,
          priority: 'NORMAL',
        },
        recovery: {
          afterCompletion: {
            delta: { upperLimit: null, lowerLimit: null, restrictedRange: null },
            price: { upperLimit: null, lowerLimit: null, restrictedRange: null },
          },
          cooldownSeconds: 60,
          maxConsecutiveAdjustments: 1,
          completionCriteria: 'ALL_ORDERS_FILLED',
          recheckTrigger: true,
          recheckAfterSeconds: 0,
          resetConditions: null,
        },
      },
    ],
  };
}

const RISK_POLICY = {
  version: '1.0',
  stopLoss: {
    enabled: true,
    maxLossAmount: 1000,
    priority: 'FINAL',
    exitAllPositions: true,
  },
  adjustment: {
    enabled: true,
    permittedAdjustmentTypes: ['STRADDLE_BUY', 'RATIO_SPREAD_1_1'],
    maxAdjustmentCount: 2,
    deltaAdjustmentThreshold: 0.5,
  },
};

describe('Kavach calibration library (pure)', () => {
  it('computes Wilder ATR14 / ATR known values and percentiles', () => {
    const atrCandles = [
      { timestamp: 1, open: 100, high: 110, low: 100, close: 105 }, // TR 10
      { timestamp: 2, open: 105, high: 120, low: 105, close: 115 }, // TR max(15,15,0)=15
      { timestamp: 3, open: 115, high: 118, low: 100, close: 102 }, // TR max(18,3,15)=18
    ];
    // period 2: seed mean(10,15)=12.5 -> next (12.5*1 + 18)/2 = 15.25
    expect(lib.computeAtr(atrCandles, 2)).toBe(15.25);
    // fewer candles than period -> simple average
    expect(lib.computeAtr(atrCandles, 5)).toBeCloseTo((10 + 15 + 18) / 3, 8);
    // constant 10-point range
    const flat = Array.from({ length: 30 }, (_, i) => ({
      timestamp: i,
      open: 100,
      high: 105,
      low: 95,
      close: 100,
    }));
    expect(lib.computeAtr(flat, 14)).toBe(10);
    expect(lib.computeAtr([], 14)).toBe(0);

    expect(lib.percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(lib.percentile([10, 20, 30, 40], 25)).toBe(17.5);
    expect(lib.percentile([], 50)).toBeNull();
    expect(lib.computePercentiles([1, 2, 3, 4], [50])).toEqual({ p50: 2.5 });
  });

  it('computes per-session stats (ATR14, range, VWAP, first/last close) grouped by IST date', () => {
    const sessions = makeSessions();
    const stats = lib.computeSessionStats(sessions);
    expect(stats).toHaveLength(3);
    expect(stats.map((s: any) => s.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
    for (const s of stats) {
      expect(s.candleCount).toBe(90);
      expect(s.atr14).toBeGreaterThan(0);
      expect(s.dailyRange).toBeGreaterThan(0);
      expect(s.dailyRange).toBeCloseTo(s.high - s.low, 8);
      expect(s.firstClose).toBeDefined();
      expect(s.lastClose).toBe(s.close);
      expect(s.vwap).toBeGreaterThan(95);
      expect(s.realizedVolatilityPercent).toBeGreaterThan(0);
      expect(s.closePercentiles.p50).toBeGreaterThan(95);
    }
    // flat candles grouped from a flat array
    const flat = makeCandles('2026-12-14', '09:15', 20, () => 100).concat(
      makeCandles('2026-12-15', '09:15', 20, () => 101),
    );
    const flatStats = lib.computeSessionStats(flat);
    expect(flatStats.map((s: any) => s.date)).toEqual(['2026-12-14', '2026-12-15']);
    expect(flatStats[0].vwap).toBe(100);
    expect(flatStats[1].open).toBe(101);
  });

  it('selects deterministic candidates stable across input order and exposes evidence', () => {
    const sessions = makeSessions();
    const a = lib.calibratePriceThreshold({
      sessions,
      direction: 'ABOVE',
      currentThreshold: 101,
      referenceSpot: 100.25,
      tick: 0.05,
      strikeStep: 50,
    });
    const b = lib.calibratePriceThreshold({
      sessions: [...sessions].reverse(),
      direction: 'ABOVE',
      currentThreshold: 101,
      referenceSpot: 100.25,
      tick: 0.05,
      strikeStep: 50,
    });
    expect(a.status).toBe('OK');
    expect(a.selected).not.toBeNull();
    expect(a.candidates.length).toBe(lib.DEFAULT_OFFSET_GRID.length);
    expect(a.selected).toEqual(b.selected);
    expect(a.levels).toEqual(b.levels);
    expect(a.candidates).toEqual(b.candidates);
    // selected candidate is the one with maximum score (deterministic tie-break)
    const maxScore = Math.max(...a.candidates.map((c: any) => c.score));
    expect(a.selected.score).toBe(maxScore);
    expect(a.candidates.filter((c: any) => c.selected)).toHaveLength(1);
    // evidence statistics present
    expect(a.selected.triggers).toBeGreaterThanOrEqual(0);
    expect(a.selected.triggersPerDay).toBeCloseTo(a.selected.triggers / 3, 6);
    expect(a.selected.avgAbsForwardMove).toBeGreaterThanOrEqual(0);
    expect(a.selected.avgAdverseMove).toBeGreaterThanOrEqual(0);
    expect(a.selected.whipsawCount).toBeLessThanOrEqual(a.selected.triggers);
    expect(a.selected.offsetRounded).toBe(lib.roundToTick(a.selected.offsetRaw, 0.05));
    expect(a.atrMean).toBeGreaterThan(0);
    expect(a.sessionStats).toHaveLength(3);

    // Every candidate has the documented scoring components
    for (const c of a.candidates) {
      expect(c.freqScore).toBeGreaterThanOrEqual(0);
      expect(c.moveScore).toBeGreaterThanOrEqual(0);
      expect(c.moveScore).toBeLessThanOrEqual(1);
      expect(c.whipsawPenalty).toBeGreaterThanOrEqual(0.5);
      expect(c.whipsawPenalty).toBeLessThanOrEqual(1);
      expect(c.score).toBeCloseTo(c.freqScore * (0.5 + 0.5 * c.moveScore) * c.whipsawPenalty, 10);
    }
  });

  it('handles ABOVE, BELOW and EITHER directions and preserves trigger semantics', () => {
    const sessions = makeSessions();
    const above = lib.calibratePriceThreshold({
      sessions,
      direction: 'ABOVE',
      currentThreshold: 101,
      referenceSpot: 100.25,
      tick: 0.05,
    });
    expect(above.levels.upperLimit).toBeGreaterThan(100.25);
    expect(above.levels.lowerLimit).toBeNull();

    const below = lib.calibratePriceThreshold({
      sessions,
      direction: 'BELOW',
      currentThreshold: 99,
      referenceSpot: 100.25,
      tick: 0.05,
    });
    expect(below.levels.lowerLimit).toBeLessThan(100.25);
    expect(below.levels.upperLimit).toBeNull();

    const either = lib.calibratePriceThreshold({
      sessions,
      direction: 'EITHER',
      currentThreshold: 101,
      referenceSpot: 100.25,
      tick: 0.05,
    });
    expect(either.levels.upperLimit).toBeGreaterThan(100.25);
    expect(either.levels.lowerLimit).toBeLessThan(100.25);
    // symmetric around the reference within tick rounding tolerance
    expect(either.levels.upperLimit - 100.25).toBeCloseTo(100.25 - either.levels.lowerLimit, 6);

    // Apply to plan triggers: direction/inclusive/restrictedRange/conditions preserved
    const planAbove = basePlan({ inclusive: false, restrictedRange: { lower: 90, upper: 110 } });
    planAbove.stages[0].trigger.conditions = {
      id: 'stage-1-conditions',
      operator: 'AND',
      rules: [{ id: 'r1', field: 'time', operator: '>=', value: '14:00', category: 'TIME' }],
    };
    const before = JSON.parse(JSON.stringify(planAbove));
    const resultAbove = lib.calibrateAdjustmentPlan({
      plan: planAbove,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
      strikeStep: 50,
    });
    expect(planAbove).toEqual(before); // input not mutated
    expect(resultAbove.changed).toBe(true);
    const stageAbove = resultAbove.plan.stages[0];
    expect(stageAbove.trigger.price.direction).toBe('ABOVE');
    expect(stageAbove.trigger.price.inclusive).toBe(false);
    expect(stageAbove.trigger.price.restrictedRange).toEqual({ lower: 90, upper: 110 });
    expect(stageAbove.trigger.conditions).toEqual(planAbove.stages[0].trigger.conditions);
    expect(stageAbove.trigger.price.upperLimit).toBeGreaterThan(100.25);
    expect(stageAbove.trigger.price.lowerLimit).toBeNull();
    expect(stageAbove.recovery.afterCompletion.price.upperLimit).toBeGreaterThan(stageAbove.trigger.price.upperLimit);
    expect(stageAbove.recovery.afterCompletion.price.lowerLimit).toBeLessThan(100.25);
    expect(stageAbove.recovery.afterCompletion.price.lowerLimit).toBeLessThan(
      stageAbove.recovery.afterCompletion.price.upperLimit,
    );
    // Validator (schema + riskPolicy) accepts the calibrated plan unchanged riskPolicy
    const validation = validateAdjustmentPlan(resultAbove.plan, {
      riskPolicy: RISK_POLICY,
      underlying: 'NIFTY',
      enforceRiskPolicy: true,
    });
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);

    const planBelow = basePlan({ upperLimit: null, lowerLimit: 99, direction: 'BELOW' });
    const resultBelow = lib.calibrateAdjustmentPlan({
      plan: planBelow,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
    });
    const stageBelow = resultBelow.plan.stages[0];
    expect(stageBelow.trigger.price.direction).toBe('BELOW');
    expect(stageBelow.trigger.price.lowerLimit).toBeLessThan(100.25);
    expect(stageBelow.trigger.price.upperLimit).toBeNull();
    expect(stageBelow.recovery.afterCompletion.price.lowerLimit).toBeLessThan(stageBelow.trigger.price.lowerLimit);
    expect(stageBelow.recovery.afterCompletion.price.upperLimit).toBeGreaterThan(100.25);

    const planEither = basePlan({ upperLimit: 101, lowerLimit: 99, direction: 'EITHER' });
    const resultEither = lib.calibrateAdjustmentPlan({
      plan: planEither,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
    });
    const priceEither = resultEither.plan.stages[0].trigger.price;
    expect(priceEither.direction).toBe('EITHER');
    expect(priceEither.upperLimit).toBeGreaterThan(100.25);
    expect(priceEither.lowerLimit).toBeLessThan(100.25);
    expect(priceEither.upperLimit).toBeCloseTo(2 * 100.25 - priceEither.lowerLimit, 6);
  });

  it('rounds levels to tick and derives conservative recovery bounds', () => {
    expect(lib.roundToTick(25660.25 + 13, 0.05)).toBe(25673.25);
    expect(lib.roundToTick(101.23, 0.05)).toBe(101.25);
    expect(lib.roundToTick(101.26, 50)).toBe(100);
    expect(lib.roundToTick(101.26, 0.05)).toBe(101.25);

    const sessions = makeSessions();
    const tick = 0.05;
    const result = lib.calibratePriceThreshold({ sessions, direction: 'ABOVE', referenceSpot: 100.25, tick });
    expect(result.levels.upperLimit).toBe(lib.roundToTick(result.levels.upperLimit, tick));
    expect(result.selected.offsetRounded).toBe(lib.roundToTick(result.selected.offsetRaw, tick));
    expect(result.selected.offsetRounded).toBeGreaterThanOrEqual(tick);
    expect(result.referenceSource).toBe('PROVIDED_REFERENCE');

    const bounds = lib.deriveRecoveryPriceBounds({
      stagePrice: { upperLimit: 101, lowerLimit: null, direction: 'ABOVE' },
      referenceSpot: 100.25,
      atr: 2,
      tick: 0.05,
    });
    expect(bounds.upperLimit).toBe(102);
    expect(bounds.lowerLimit).toBe(99.25);
    expect(bounds.restrictedRange).toBeNull();
    const withRange = lib.deriveRecoveryPriceBounds({
      stagePrice: { upperLimit: 99, lowerLimit: 95 },
      referenceSpot: 97,
      atr: 2,
      tick: 0.05,
      restrictedRange: { lower: 96, upper: 98 },
    });
    expect(withRange.restrictedRange).toEqual({ lower: 96, upper: 98 });
    // no reference given -> last historical close fallback
    const fallbackRef = lib.calibratePriceThreshold({ sessions, direction: 'ABOVE', tick: 0.05 });
    const lastClose = sessions[sessions.length - 1].candles[sessions[0].candles.length - 1].close;
    expect(fallbackRef.referenceSource).toBe('LAST_HISTORICAL_CLOSE');
    expect(fallbackRef.referenceSpot).toBe(lastClose);
  });

  it('derives template strike distance only for OTM/ITM/STRIKE_DISTANCE with null/0 distance', () => {
    expect(lib.deriveStrikeDistance(6.4, 50)).toBe(50); // 9.6 -> rounds to 0 steps -> min 1 step
    expect(lib.deriveStrikeDistance(100, 50)).toBe(150); // 150 -> 3 steps
    expect(lib.deriveStrikeDistance(33, 50)).toBe(50);
    expect(lib.deriveStrikeDistance(0, 50)).toBe(50);
    expect(lib.deriveStrikeDistance(100, 0)).toBe(150); // fallback default strike step 50

    const template = {
      type: 'SYNTHETIC_STRANGLE_SELL',
      params: {
        callStrikeSelection: strikeSelection('OTM', { distance: null }),
        putStrikeSelection: strikeSelection('ITM', { distance: 0 }),
        expirySelection: expiry(),
        lots: 2,
        quantityMultiplier: 1,
        maxQuantity: 2,
      },
    };
    const tplBefore = JSON.parse(JSON.stringify(template));
    const result = lib.calibrateTemplateStrikeSelections(template, { atr: 100, strikeStep: 50 });
    expect(template).toEqual(tplBefore); // pure
    expect(result.changes).toHaveLength(2);
    expect(result.template.params.callStrikeSelection.distance).toBe(150);
    expect(result.template.params.putStrikeSelection.distance).toBe(150);
    // untouched fields
    expect(result.template.type).toBe(template.type);
    expect(result.template.params.lots).toBe(2);
    expect(result.template.params.maxQuantity).toBe(2);
    expect(result.template.params.expirySelection).toEqual(expiry());

    // ATM / FIXED / DELTA and existing non-zero distances untouched
    const mixed = {
      type: 'BULL_SPREAD',
      params: {
        longStrikeSelection: strikeSelection('ATM'),
        shortStrikeSelection: strikeSelection('DELTA', { delta: 0.3, distance: null }),
        expirySelection: expiry(),
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 1,
      },
    };
    const mixedResult = lib.calibrateTemplateStrikeSelections(mixed, { atr: 100, strikeStep: 50 });
    expect(mixedResult.changes).toHaveLength(0);
    expect(mixedResult.template).toEqual(mixed);

    const existing = {
      type: 'STRADDLE_BUY',
      params: {
        strikeSelection: strikeSelection('OTM', { distance: 2 }),
        expirySelection: expiry(),
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 1,
      },
    };
    expect(lib.calibrateTemplateStrikeSelections(existing, { atr: 100, strikeStep: 50 }).changes).toHaveLength(0);

    // RATIO_SPREAD_1_1 leg strike selection derivation
    const ratioTemplate = baseTemplate('RATIO_SPREAD_1_1');
    const ratioResult = lib.calibrateTemplateStrikeSelections(ratioTemplate, { atr: 100, strikeStep: 50 });
    expect(ratioResult.changes).toHaveLength(1);
    expect(ratioResult.changes[0].path).toBe('params.legs[1].strikeSelection');
    expect(ratioResult.template.params.legs[1].strikeSelection.distance).toBe(150);
    expect(ratioResult.template.params.legs[0].strikeSelection.method).toBe('ATM');
    expect(ratioResult.template.params.legs[0].strikeSelection.distance).toBeNull();
  });

  it('leaves delta thresholds and conditions-only stages unchanged and records delta status', () => {
    const sessions = makeSessions();
    const plan = basePlan();
    plan.stages[0].trigger.delta = {
      enabled: true,
      upperLimit: 0.7,
      lowerLimit: null,
      restrictedRange: null,
      direction: 'ABOVE',
      inclusive: true,
    };
    const deltaBefore = JSON.parse(JSON.stringify(plan.stages[0].trigger.delta));
    const result = lib.calibrateAdjustmentPlan({
      plan,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
    });
    expect(result.delta).toBe('UNAVAILABLE_HISTORICAL_OPTION_GREEKS_RETAINED');
    expect(result.deltaStatus).toBe(lib.DELTA_CALIBRATION_STATUS);
    expect(result.plan.stages[0].trigger.delta).toEqual(deltaBefore);
    // riskPolicy is not part of plan and never added/modified by lib
    expect(result.plan.riskPolicy).toBeUndefined();

    // Conditions-only stage: no price/delta trigger -> plan unchanged
    const conditionsPlan = basePlan();
    conditionsPlan.stages[0].trigger.price = {
      enabled: false,
      upperLimit: null,
      lowerLimit: null,
      restrictedRange: null,
      direction: 'EITHER',
      inclusive: true,
    };
    conditionsPlan.stages[0].trigger.conditions = {
      id: 'stage-1-conditions',
      operator: 'AND',
      rules: [{ id: 'r1', field: 'time', operator: '>=', value: '14:00', category: 'TIME' }],
    };
    // use template with no null distance selection so nothing changes
    conditionsPlan.stages[0].template.params.strikeSelection.distance = 50;
    const conditionsResult = lib.calibrateAdjustmentPlan({
      plan: conditionsPlan,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
      strikeStep: 50,
    });
    expect(conditionsResult.changed).toBe(false);
    expect(conditionsResult.plan).toEqual(conditionsPlan);
    expect(conditionsResult.stageChanges).toHaveLength(0);
    expect(conditionsResult.delta).toBe(lib.DELTA_CALIBRATION_STATUS);
  });

  it('returns honest NO_DATA status and unchanged plan when no sessions are available', () => {
    const noPrice = lib.calibratePriceThreshold({ sessions: [], direction: 'ABOVE', referenceSpot: 100 });
    expect(noPrice.status).toBe('NO_DATA');
    expect(noPrice.selected).toBeNull();
    expect(noPrice.selectedLevel).toBeNull();
    expect(noPrice.levels).toEqual({ upperLimit: null, lowerLimit: null });
    expect(noPrice.candidates).toEqual([]);

    const plan = basePlan();
    const original = JSON.parse(JSON.stringify(plan));
    const noPlan = lib.calibrateAdjustmentPlan({
      plan,
      sessions: [],
      referenceSpot: 100.25,
    });
    expect(noPlan.status).toBe('NO_DATA');
    expect(noPlan.changed).toBe(false);
    expect(noPlan.plan).toEqual(original);
    expect(noPlan.stageChanges).toEqual([]);
    expect(noPlan.templateChanges).toEqual([]);
    expect(noPlan.delta).toBe('UNAVAILABLE_HISTORICAL_OPTION_GREEKS_RETAINED');

    // Empty/invalid candles also NO_DATA
    const emptyCandles = lib.calibratePriceThreshold({
      sessions: [{ date: '2026-12-14', candles: [] }],
      direction: 'BELOW',
      referenceSpot: 100,
    });
    expect(emptyCandles.status).toBe('NO_DATA');
    expect(() => lib.calibratePriceThreshold({ sessions: [], direction: 'SIDEWAYS' })).toThrow();
  });

  it('calibrates both template strike distance and price/recovery in one pure plan pass', () => {
    const sessions = makeSessions();
    const plan = basePlan({ upperLimit: 101, lowerLimit: null, direction: 'ABOVE' });
    const result = lib.calibrateAdjustmentPlan({
      plan,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
      strikeStep: 50,
    });
    expect(result.status).toBe('OK');
    expect(result.changed).toBe(true);
    expect(result.stageChanges).toHaveLength(1);
    expect(result.templateChanges).toHaveLength(1);
    expect(result.templateChanges[0].path).toBe('params.strikeSelection');
    expect(result.plan.stages[0].template.params.strikeSelection.distance).toBeGreaterThanOrEqual(50);
    expect(result.plan.stages[0].template.params.strikeSelection.distance % 50).toBe(0);
    expect(result.plan.stages[0].template.type).toBe('STRADDLE_BUY');
    // Validate calibrated plan against the canonical schema + riskPolicy
    const validation = validateAdjustmentPlan(result.plan, {
      riskPolicy: RISK_POLICY,
      underlying: 'NIFTY',
      enforceRiskPolicy: true,
    });
    expect(validation.valid).toBe(true);
    // second pass on already calibrated plan is idempotent (same reference)
    const second = lib.calibrateAdjustmentPlan({
      plan: result.plan,
      sessions,
      referenceSpot: 100.25,
      tick: 0.05,
      strikeStep: 50,
    });
    expect(second.changed).toBe(false);
    expect(second.plan).toEqual(result.plan);
  });
});
