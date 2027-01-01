import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash, createHmac } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  validateAdjustmentPlan,
  withComputedAdjustmentMetadata,
  computeAdjustmentConfigMetadata,
  adjustmentPlanContentEqual,
  ADJUSTMENT_TEMPLATE_TYPES,
} from '../modules/strategies/adjustment-plan.validation';
import { buildCanonicalEnvelope, canonicalJson, sha256Hex } from '../modules/strategies/canonical-strategy';
import { StrategiesService } from '../modules/strategies/strategies.service';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeRiskPolicy(permitted: string[] = [...ADJUSTMENT_TEMPLATE_TYPES], overrides: Record<string, any> = {}) {
  return {
    version: '1.0',
    stopLoss: {
      enabled: true,
      maxLossAmount: 20000,
      maxLossPercent: 15,
      pnlThreshold: -20000,
      priority: 'FINAL',
      exitAllPositions: true,
      requireExitConfirmation: true,
      exitConfirmationTimeoutSeconds: 30,
      exitFailurePolicy: 'RETRY_RECONCILE',
      safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
    },
    adjustment: {
      enabled: true,
      permittedAdjustmentTypes: permitted,
      maxAdjustmentCount: 3,
      deltaAdjustmentThreshold: 0.5,
      ...overrides,
    },
  };
}

function strike(method = 'ATM', overrides: Record<string, any> = {}) {
  return { method, value: null, delta: null, distance: null, ...overrides };
}

function expiry(mode = 'STRATEGY_LEG', expiryValue: string | null = null) {
  return { mode, expiry: expiryValue };
}

function templateParams(type: string): Record<string, any> {
  if (type === 'STRADDLE_BUY') {
    return { strikeSelection: strike('ATM'), expirySelection: expiry(), lots: 1, quantityMultiplier: 1, maxQuantity: 1 };
  }
  if (type === 'SYNTHETIC_STRANGLE_BUY' || type === 'SYNTHETIC_STRANGLE_SELL') {
    return {
      callStrikeSelection: strike('OTM'),
      putStrikeSelection: strike('OTM'),
      expirySelection: expiry(),
      lots: 1,
      quantityMultiplier: 1,
      maxQuantity: 1,
    };
  }
  if (type === 'BULL_SPREAD' || type === 'BEAR_SPREAD') {
    return {
      longStrikeSelection: strike('ATM'),
      shortStrikeSelection: strike('OTM', { distance: 2 }),
      expirySelection: expiry(),
      lots: 1,
      quantityMultiplier: 1,
      maxQuantity: 1,
    };
  }
  return {
    legs: [
      { side: 'BUY', optionType: 'CE', strikeSelection: strike('ATM'), expirySelection: expiry(), ratio: 1 },
      { side: 'SELL', optionType: 'CE', strikeSelection: strike('OTM', { distance: 2 }), expirySelection: expiry(), ratio: 1 },
    ],
    expirySelection: expiry(),
    lots: 1,
    quantityMultiplier: 1,
    maxQuantity: 1,
  };
}

function trigger(overrides: Record<string, any> = {}) {
  return {
    combine: 'AND',
    delta: { enabled: true, upperLimit: 0.5, lowerLimit: null, restrictedRange: null, direction: 'ABOVE', inclusive: true },
    price: { enabled: false, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: 'EITHER', inclusive: true },
    conditions: null,
    ...overrides,
  };
}

function stage(type = 'STRADDLE_BUY', overrides: Record<string, any> = {}) {
  return {
    stageId: 'stage-1',
    name: 'Stage 1',
    priority: 1,
    enabled: true,
    trigger: trigger(),
    template: { type, params: templateParams(type) },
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
    ...overrides,
  };
}

function makePlan(stages: Record<string, any>[], overrides: Record<string, any> = {}) {
  return {
    version: '1.0',
    configVersion: 1,
    underlying: 'NIFTY',
    expiryType: 'WEEKLY',
    tradingSession: { start: '09:15', end: '15:30' },
    kavachMonitoringEnabled: true,
    adjustmentRulesEnabled: true,
    monitoring: { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null },
    stages,
    ...overrides,
  };
}

function validPlan(type = 'STRADDLE_BUY', overrides: Record<string, any> = {}) {
  return makePlan([stage(type)], overrides);
}

function invalidCodes(rawPlan: unknown, riskPolicy: any = makeRiskPolicy(), extraContext: Record<string, any> = {}): string[] {
  const result = validateAdjustmentPlan(rawPlan, { riskPolicy, ...extraContext });
  expect(result.valid).toBe(false);
  return result.errors.map((issue) => issue.code);
}

function fixtureStrategy(overrides: Record<string, any> = {}) {
  return {
    id: '3f1c9f1e-1111-4222-8333-444455556666',
    name: 'NIFTY Short Straddle',
    description: 'Sell ATM CE + PE intraday',
    family: 'SHORT_STRADDLE',
    category: 'INTRADAY',
    version: '1.0.0',
    riskProfile: 'MEDIUM',
    objective: 'INCOME',
    tags: ['NIFTY'],
    status: 'READY',
    creationMode: 'MANUAL',
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
    marketSelection: {
      indices: ['NIFTY'],
      stocks: [],
      expiry: ['WEEKLY'],
      tradingHours: { start: '09:15', end: '15:30' },
      customSessions: [],
    },
    eligibility: [],
    positionSizing: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 5, multiplier: 1, maxPosition: 2, confidenceMultiplier: false },
    entryRules: { groups: [], maxRules: 20 },
    exitConfig: {
      type: 'TARGET_PERCENT', enabled: true, value: 30, percentage: 50,
      trailingActivation: 10, trailDistance: 5, partialExit: [],
      timeExit: 0, target: 'ENTIRE_PORTFOLIO', targetLegIds: [], parameters: {},
    },
    stopLossConfig: {
      type: 'COMBINED_PREMIUM', enabled: true, value: 1500, initialStop: 1500, trailingStop: 0,
      timeBasedStop: 0, adaptiveStop: false, conditionalStop: null, emergencyStop: 2500, parameters: {},
    },
    portfolioRules: {
      maxMargin: 100000, maxCapital: 50000, maxDelta: 250, maxGamma: 0, maxVega: 0, maxTheta: 0,
      maxTrades: 5, maxPositions: 2, maxCorrelation: 0, circuitBreaker: 10, strategyDisableRules: null,
    },
    adjustments: [],
    riskPolicy: makeRiskPolicy(['STRADDLE_BUY']),
    legs: [
      {
        id: 'leg-1', legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0,
        expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
      {
        id: 'leg-2', legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0,
        expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
    ],
    ...overrides,
  };
}

function fixtureTemplate() {
  return {
    templateCode: 'MANUAL-NIFTY-STRADDLE-001',
    riskConfig: { overallStopLoss: 1500, overallTarget: 500, maxLots: 5, maxOpenPositions: 2, maxCapital: 50000 },
  };
}

describe('Kavach adjustmentPlan validation', () => {
  it('accepts a valid plan for each of the six templates and computes deterministic configId/configHash', () => {
    const expectedIds = new Set<string>();
    for (const type of ADJUSTMENT_TEMPLATE_TYPES) {
      const plan = validPlan(type);
      const result = validateAdjustmentPlan(plan, { riskPolicy: makeRiskPolicy(), underlying: 'NIFTY' });
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
      expect(result.normalized!.stages[0].template.type).toBe(type);
      expect(result.configId).toMatch(/^adjcfg-[a-f0-9]{16}$/);
      expect(result.configHash).toMatch(/^sha256:[a-f0-9]{64}$/);
      const content = canonicalJson(result.normalized);
      expect(result.configId).toBe(`adjcfg-${sha256Hex(content).slice(0, 16)}`);
      expect(result.configHash).toBe(`sha256:${sha256Hex(content)}`);
      expectedIds.add(result.configId!);
    }
    expect(expectedIds.size).toBe(ADJUSTMENT_TEMPLATE_TYPES.length);
  });

  it('configId/configHash are deterministic regardless of key insertion order and accept matching stored metadata', () => {
    const a = validPlan('STRADDLE_BUY');
    const reordered = {
      stages: clone(a.stages),
      monitoring: { portfolioName: null, dataSource: 'TALKDELTA', intervalMs: 1000 },
      adjustmentRulesEnabled: true,
      kavachMonitoringEnabled: true,
      tradingSession: { end: '15:30', start: '09:15' },
      expiryType: 'WEEKLY',
      underlying: 'NIFTY',
      configVersion: 1,
      version: '1.0',
    };
    const metaA = computeAdjustmentConfigMetadata(a);
    const metaB = computeAdjustmentConfigMetadata(reordered);
    expect(metaA.configId).toBe(metaB.configId);
    expect(metaA.configHash).toBe(metaB.configHash);
    expect(withComputedAdjustmentMetadata(a)).toEqual({ ...a, configId: metaA.configId, configHash: metaA.configHash });

    const withMeta = { ...a, configId: metaA.configId, configHash: metaA.configHash };
    const ok = validateAdjustmentPlan(withMeta, { riskPolicy: makeRiskPolicy() });
    expect(ok.errors).toEqual([]);
    expect(ok.valid).toBe(true);
    expect(ok.configId).toBe(metaA.configId);
    expect(ok.configHash).toBe(metaA.configHash);

    const badId = validateAdjustmentPlan({ ...withMeta, configId: 'adjcfg-0000000000000000' }, { riskPolicy: makeRiskPolicy() });
    expect(badId.valid).toBe(false);
    expect(badId.errors.map((e) => e.code)).toContain('ADJ_CONFIG_ID_MISMATCH');
    const badHash = validateAdjustmentPlan({ ...withMeta, configHash: `sha256:${'0'.repeat(64)}` }, { riskPolicy: makeRiskPolicy() });
    expect(badHash.errors.map((e) => e.code)).toContain('ADJ_CONFIG_HASH_MISMATCH');
  });

  it('rejects non-object plans, unknown fields, bad top-level fields and invalid monitoring/session', () => {
    expect(validateAdjustmentPlan(null).errors.map((e) => e.code)).toContain('ADJ_PLAN_INVALID');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { unknownField: true }))).toContain('ADJ_UNKNOWN_FIELD');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { version: '2.0' }))).toContain('ADJ_VERSION_INVALID');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { configVersion: 0 }))).toContain('ADJ_INVALID_VALUE');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { underlying: '' }))).toContain('ADJ_INVALID_VALUE');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { expiryType: 'DAILY' }))).toContain('ADJ_INVALID_VALUE');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { tradingSession: { start: '15:30', end: '09:15' } }))).toContain('ADJ_TRADING_SESSION_RANGE');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { tradingSession: { start: '9:15', end: '15:30' } }))).toContain('ADJ_INVALID_TIME');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { monitoring: { intervalMs: 50, dataSource: 'TALKDELTA', portfolioName: null } }))).toContain('ADJ_INVALID_VALUE');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { monitoring: { intervalMs: 1000, dataSource: '' } }))).toContain('ADJ_INVALID_VALUE');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { monitoring: { intervalMs: 1000, dataSource: 'X', extra: 1 } }))).toContain('ADJ_UNKNOWN_FIELD');
    expect(invalidCodes(validPlan('STRADDLE_BUY', { underlying: 'BANKNIFTY' }), makeRiskPolicy(), { underlying: 'NIFTY' })).toContain('ADJ_UNDERLYING_MISMATCH');
  });

  it('rejects stage id/priority duplicates, missing stages for enabled plans, and enabled stages when plan disabled', () => {
    const dupId = makePlan([stage('STRADDLE_BUY'), stage('STRADDLE_BUY', { priority: 2 })]);
    expect(invalidCodes(dupId)).toContain('ADJ_STAGE_ID_DUPLICATE');
    const dupPriority = makePlan([
      stage('STRADDLE_BUY'),
      stage('STRADDLE_BUY', { stageId: 'stage-2' }),
    ]);
    expect(invalidCodes(dupPriority)).toContain('ADJ_STAGE_PRIORITY_DUPLICATE');
    expect(invalidCodes(makePlan([]))).toContain('ADJ_ENABLED_STAGE_REQUIRED');
    expect(invalidCodes(stage('STRADDLE_BUY', { name: '' }) && makePlan([stage('STRADDLE_BUY', { name: '' })]))).toContain('ADJ_INVALID_VALUE');
    expect(
      invalidCodes(makePlan([stage('STRADDLE_BUY', { priority: 0 })])),
    ).toContain('ADJ_INVALID_VALUE');

    const disabledWithStage = makePlan([stage('STRADDLE_BUY')], { adjustmentRulesEnabled: false });
    const disabledCodes = invalidCodes(disabledWithStage);
    expect(disabledCodes).toContain('ADJ_STAGE_ENABLED_WHILE_PLAN_DISABLED');

    const disabledEmpty = makePlan([], { adjustmentRulesEnabled: false });
    const res = validateAdjustmentPlan(disabledEmpty, { riskPolicy: { adjustment: { enabled: false } } });
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
  });

  it('validates trigger sources, direction semantics, inclusive flag, restricted ranges and canonical conditions', () => {
    const noSource = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: { enabled: false, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: 'EITHER', inclusive: true },
      }),
    });
    expect(invalidCodes(makePlan([noSource]))).toContain('ADJ_TRIGGER_SOURCE_REQUIRED');

    const aboveNoUpper = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: { enabled: true, upperLimit: null, lowerLimit: -0.5, restrictedRange: null, direction: 'ABOVE', inclusive: true },
      }),
    });
    expect(invalidCodes(makePlan([aboveNoUpper]))).toContain('ADJ_TRIGGER_UPPER_LIMIT_REQUIRED');

    const belowNoLower = stage('STRADDLE_BUY', {
      trigger: trigger({
        price: { enabled: true, upperLimit: 26000, lowerLimit: null, restrictedRange: null, direction: 'BELOW', inclusive: false },
      }),
    });
    expect(invalidCodes(makePlan([belowNoLower]))).toContain('ADJ_TRIGGER_LOWER_LIMIT_REQUIRED');

    const noThreshold = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: { enabled: true, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: 'EITHER', inclusive: true },
      }),
    });
    expect(invalidCodes(makePlan([noThreshold]))).toContain('ADJ_TRIGGER_THRESHOLD_MISSING');

    const restrictedOk = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: {
          enabled: true, upperLimit: 0.5, lowerLimit: null,
          restrictedRange: { lower: 0.1, upper: 0.2 }, direction: 'ABOVE', inclusive: false,
        },
      }),
    });
    const ok = validateAdjustmentPlan(makePlan([restrictedOk]), { riskPolicy: makeRiskPolicy() });
    expect(ok.errors).toEqual([]);
    expect(ok.normalized!.stages[0].trigger.delta.inclusive).toBe(false);
    expect(ok.normalized!.stages[0].trigger.delta.restrictedRange).toEqual({ lower: 0.1, upper: 0.2 });

    const badRange = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: {
          enabled: true, upperLimit: 0.5, lowerLimit: null,
          restrictedRange: { lower: 0.4, upper: 0.2 }, direction: 'ABOVE', inclusive: true,
        },
      }),
    });
    expect(invalidCodes(makePlan([badRange]))).toContain('ADJ_RANGE_INVALID');

    const priceBelowOk = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: { enabled: false, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: 'EITHER', inclusive: true },
        price: { enabled: true, upperLimit: null, lowerLimit: 24500, restrictedRange: null, direction: 'BELOW', inclusive: false },
      }),
    });
    const priceRes = validateAdjustmentPlan(makePlan([priceBelowOk]), { riskPolicy: makeRiskPolicy() });
    expect(priceRes.errors).toEqual([]);
    expect(priceRes.normalized!.stages[0].trigger.price.lowerLimit).toBe(24500);

    const badCondition = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: { enabled: true, upperLimit: 0.5, lowerLimit: null, restrictedRange: null, direction: 'ABOVE', inclusive: true },
        conditions: { id: 'c1', operator: 'AND', rules: [{ id: 'r1', field: 'rsi', operator: 'XOR', value: 40, category: 'PROBABILITY' }] },
      }),
    });
    const condCodes = invalidCodes(makePlan([badCondition]));
    expect(condCodes).toContain('ADJ_RULE_OPERATOR_INVALID');
    expect(condCodes).toContain('ADJ_RULE_CATEGORY_INVALID');

    const validCondition = stage('STRADDLE_BUY', {
      trigger: trigger({
        delta: { enabled: false, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: 'EITHER', inclusive: true },
        conditions: {
          id: 'c1',
          operator: 'AND',
          rules: [{ id: 'r1', field: 'rsi', operator: '<', value: 42, category: 'INDICATOR', label: 'RSI low' }],
        },
      }),
    });
    const condOk = validateAdjustmentPlan(makePlan([validCondition]), { riskPolicy: makeRiskPolicy() });
    expect(condOk.errors).toEqual([]);
    expect(condOk.normalized!.stages[0].trigger.conditions.rules[0]).toMatchObject({
      id: 'r1', field: 'rsi', operator: '<', value: 42, category: 'INDICATOR',
    });
  });

  it('validates dependencies, orderConstraints and recovery fields', () => {
    const badDeps = stage('STRADDLE_BUY', {
      dependencies: {
        requireExistingPosition: 'yes',
        minAvailableMargin: -1,
        maxOpenPositions: 1.5,
        maxCeExposure: 0,
        maxPeExposure: 0,
        minAvailableQuantity: 0,
        requireExpiryStrikeValid: true,
        requirePreviousStageCompleted: true,
        requireRmsApproval: true,
        requireNoPendingOrders: true,
        minLoss: 100,
        maxLoss: 50,
      },
    });
    const depCodes = invalidCodes(makePlan([badDeps]));
    expect(depCodes).toContain('ADJ_INVALID_TYPE');
    expect(depCodes).toContain('ADJ_INVALID_VALUE');
    expect(depCodes).toContain('ADJ_DEPENDENCY_LOSS_RANGE_INVALID');

    const missingDeps = stage('STRADDLE_BUY', { dependencies: { requireExistingPosition: true } });
    expect(invalidCodes(makePlan([missingDeps]))).toContain('ADJ_FIELD_REQUIRED');

    const limitNoPrice = stage('STRADDLE_BUY', {
      orderConstraints: {
        orderType: 'LIMIT', limitPrice: null, maxPrice: null, minPrice: null, maxSlippagePercent: 0, priority: 'NORMAL',
      },
    });
    expect(invalidCodes(makePlan([limitNoPrice]))).toContain('ADJ_LIMIT_PRICE_REQUIRED');

    const badPriceRange = stage('STRADDLE_BUY', {
      orderConstraints: {
        orderType: 'LIMIT', limitPrice: 100, maxPrice: 90, minPrice: 100, maxSlippagePercent: 1, priority: 'HIGH',
      },
    });
    expect(invalidCodes(makePlan([badPriceRange]))).toContain('ADJ_PRICE_RANGE_INVALID');

    const badRecovery = stage('STRADDLE_BUY', {
      recovery: {
        afterCompletion: {
          delta: { upperLimit: null, lowerLimit: null, restrictedRange: { lower: 5, upper: 1 } },
          price: { upperLimit: null, lowerLimit: null, restrictedRange: null },
        },
        cooldownSeconds: -5,
        maxConsecutiveAdjustments: 1.5,
        completionCriteria: 'SOMETIMES',
        recheckTrigger: 'yes',
        recheckAfterSeconds: -1,
        resetConditions: { id: 'reset', operator: 'AND', rules: [] },
        extra: true,
      },
    });
    const recCodes = invalidCodes(makePlan([badRecovery]));
    expect(recCodes).toEqual(expect.arrayContaining([
      'ADJ_RANGE_INVALID', 'ADJ_INVALID_VALUE', 'ADJ_INVALID_TYPE', 'ADJ_UNKNOWN_FIELD',
    ]));
  });

  it('validates template discriminated schemas and rejects invalid strike/expiry/quantity/ratio configs', () => {
    const unknownType = stage('STRADDLE_BUY', { template: { type: 'SUPER_MAGIC', params: {} } });
    expect(invalidCodes(makePlan([unknownType]))).toContain('ADJ_TEMPLATE_TYPE_INVALID');

    const fixedMissing = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), strikeSelection: strike('FIXED') } },
    });
    expect(invalidCodes(makePlan([fixedMissing]))).toContain('ADJ_STRIKE_FIXED_VALUE_REQUIRED');

    const deltaBad = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), strikeSelection: strike('DELTA', { delta: 1.5 }) } },
    });
    expect(invalidCodes(makePlan([deltaBad]))).toContain('ADJ_STRIKE_DELTA_REQUIRED');

    const strikeDistanceMissing = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), strikeSelection: strike('STRIKE_DISTANCE') } },
    });
    expect(invalidCodes(makePlan([strikeDistanceMissing]))).toContain('ADJ_STRIKE_DISTANCE_REQUIRED');

    const explicitNoDate = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), expirySelection: expiry('EXPLICIT', null) } },
    });
    expect(invalidCodes(makePlan([explicitNoDate]))).toContain('ADJ_EXPIRY_REQUIRED');

    const explicitBadDate = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), expirySelection: expiry('EXPLICIT', '2026-13-40') } },
    });
    expect(invalidCodes(makePlan([explicitBadDate]))).toContain('ADJ_INVALID_DATE');

    const lotsZero = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), lots: 0 } },
    });
    expect(invalidCodes(makePlan([lotsZero]))).toContain('ADJ_INVALID_VALUE');

    const maxQtyExceeded = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), lots: 2, maxQuantity: 1 } },
    });
    expect(invalidCodes(makePlan([maxQtyExceeded]))).toContain('ADJ_MAX_QUANTITY_EXCEEDED');

    const strangleCallLotsExceeded = stage('SYNTHETIC_STRANGLE_SELL', {
      template: {
        type: 'SYNTHETIC_STRANGLE_SELL',
        params: { ...templateParams('SYNTHETIC_STRANGLE_SELL'), callLots: 3, maxQuantity: 2 },
      },
    });
    expect(invalidCodes(makePlan([strangleCallLotsExceeded]))).toContain('ADJ_MAX_QUANTITY_EXCEEDED');

    const shortLotsInvalid = stage('BULL_SPREAD', {
      template: { type: 'BULL_SPREAD', params: { ...templateParams('BULL_SPREAD'), lots: 1, shortLots: 2 } },
    });
    expect(invalidCodes(makePlan([shortLotsInvalid]))).toContain('ADJ_SHORT_LOTS_INVALID');

    const ratioTooFew = stage('RATIO_SPREAD_1_1', {
      template: { type: 'RATIO_SPREAD_1_1', params: { ...templateParams('RATIO_SPREAD_1_1'), legs: [templateParams('RATIO_SPREAD_1_1').legs[0]] } },
    });
    expect(invalidCodes(makePlan([ratioTooFew]))).toContain('ADJ_TEMPLATE_RATIO_LEGS_INVALID');

    const ratioMismatch = stage('RATIO_SPREAD_1_1', {
      template: {
        type: 'RATIO_SPREAD_1_1',
        params: {
          ...templateParams('RATIO_SPREAD_1_1'),
          legs: [
            { ...templateParams('RATIO_SPREAD_1_1').legs[0], ratio: 1 },
            { ...templateParams('RATIO_SPREAD_1_1').legs[1], ratio: 2 },
          ],
          maxQuantity: 4,
        },
      },
    });
    expect(invalidCodes(makePlan([ratioMismatch]))).toContain('ADJ_RATIO_MISMATCH');

    const ratioNoExpiry = stage('RATIO_SPREAD_1_1', {
      template: {
        type: 'RATIO_SPREAD_1_1',
        params: {
          legs: templateParams('RATIO_SPREAD_1_1').legs.map((leg: any) => {
            const { expirySelection: _e, ...rest } = leg;
            return rest;
          }),
          lots: 1,
          quantityMultiplier: 1,
          maxQuantity: 1,
        },
      },
    });
    const ratioNoExpiryCodes = invalidCodes(makePlan([ratioNoExpiry]));
    expect(ratioNoExpiryCodes).toContain('ADJ_EXPIRY_SELECTION_REQUIRED');

    const unknownParam = stage('STRADDLE_BUY', {
      template: { type: 'STRADDLE_BUY', params: { ...templateParams('STRADDLE_BUY'), extraParam: 1 } },
    });
    expect(invalidCodes(makePlan([unknownParam]))).toContain('ADJ_UNKNOWN_FIELD');

    const badSide = stage('RATIO_SPREAD_1_1', {
      template: {
        type: 'RATIO_SPREAD_1_1',
        params: {
          ...templateParams('RATIO_SPREAD_1_1'),
          legs: [
            { ...templateParams('RATIO_SPREAD_1_1').legs[0], side: 'HOLD' },
            templateParams('RATIO_SPREAD_1_1').legs[1],
          ],
        },
      },
    });
    expect(invalidCodes(makePlan([badSide]))).toContain('ADJ_INVALID_VALUE');
  });

  it('enforces riskPolicy consistency: enabled plan requires enabled policy + permitted template types (case-insensitive)', () => {
    const plan = validPlan('STRADDLE_BUY');
    expect(invalidCodes(plan, null)).toContain('ADJ_RISK_POLICY_MISSING');
    expect(invalidCodes(plan, makeRiskPolicy([], { enabled: false }))).toContain('ADJ_RISK_POLICY_ADJUSTMENT_DISABLED');
    expect(invalidCodes(plan, makeRiskPolicy([], { permittedAdjustmentTypes: ['TIGHTEN_STOP'] }))).toContain('ADJ_TEMPLATE_TYPE_NOT_PERMITTED');
    expect(invalidCodes(plan, makeRiskPolicy([], { maxAdjustmentCount: 0 }))).toContain('ADJ_MAX_ADJUSTMENT_COUNT_INVALID');

    const caseInsensitive = validateAdjustmentPlan(plan, {
      riskPolicy: makeRiskPolicy(['TIGHTEN_STOP', 'straddle_buy']),
    });
    expect(caseInsensitive.errors).toEqual([]);
    expect(caseInsensitive.valid).toBe(true);

    const shapeOnly = validateAdjustmentPlan(plan, { enforceRiskPolicy: false });
    expect(shapeOnly.errors).toEqual([]);

    expect(adjustmentPlanContentEqual(plan, { ...clone(plan), configVersion: 9, configId: 'adjcfg-x' })).toBe(true);
    expect(adjustmentPlanContentEqual(plan, { ...clone(plan), configVersion: 1, underlying: 'BANKNIFTY' })).toBe(false);
  });
});

describe('Canonical exporter adjustmentPlan integration', () => {
  it('includes definition.adjustmentPlan with computed configId/configHash, preserves configVersion and changes snapshotHash', () => {
    const plan = validPlan('STRADDLE_BUY', { configVersion: 7 });
    const withoutPlan = buildCanonicalEnvelope({
      strategy: fixtureStrategy() as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
      now: new Date('2026-12-17T00:00:00.000Z'),
    });
    expect(withoutPlan.errors).toEqual([]);
    expect(withoutPlan.envelope!.definition.adjustmentPlan).toBeUndefined();

    const withPlan = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ adjustmentPlan: plan }) as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
      now: new Date('2026-12-17T00:00:00.000Z'),
    });
    expect(withPlan.errors).toEqual([]);
    const exported = withPlan.envelope!.definition.adjustmentPlan;
    expect(exported).toBeDefined();
    expect(exported.version).toBe('1.0');
    expect(exported.configVersion).toBe(7);
    expect(exported.underlying).toBe('NIFTY');
    expect(exported.configId).toMatch(/^adjcfg-[a-f0-9]{16}$/);
    expect(exported.configHash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(withPlan.envelope!.definition.sourceBlobs.adjustmentPlan).toEqual(plan);
    expect(withPlan.envelope!.snapshotHash).not.toBe(withoutPlan.envelope!.snapshotHash);

    const changedPlan = clone(plan);
    changedPlan.stages[0].trigger.delta.upperLimit = 0.6;
    const withChangedPlan = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ adjustmentPlan: changedPlan }) as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
      now: new Date('2026-12-17T00:00:00.000Z'),
    });
    expect(withChangedPlan.errors).toEqual([]);
    expect(withChangedPlan.envelope!.definition.adjustmentPlan.configId).not.toBe(exported.configId);
    expect(withChangedPlan.envelope!.snapshotHash).not.toBe(withPlan.envelope!.snapshotHash);
  });

  it('rejects an invalid adjustmentPlan with prefixed error paths and keeps plan-less strategies backward compatible', () => {
    const invalidPlan = validPlan('STRADDLE_BUY', { unknownField: true });
    const invalid = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ adjustmentPlan: invalidPlan }) as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
    });
    expect(invalid.envelope).toBeNull();
    const issue = invalid.errors.find((e) => e.code === 'ADJ_UNKNOWN_FIELD');
    expect(issue).toBeDefined();
    expect(issue!.path.startsWith('definition.adjustmentPlan')).toBe(true);

    const notPermitted = validPlan('STRADDLE_BUY');
    const policyMismatch = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ adjustmentPlan: notPermitted, riskPolicy: makeRiskPolicy(['TIGHTEN_STOP']) }) as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
    });
    expect(policyMismatch.envelope).toBeNull();
    expect(policyMismatch.errors.map((e) => e.code)).toContain('ADJ_TEMPLATE_TYPE_NOT_PERMITTED');

    const legacy = buildCanonicalEnvelope({
      strategy: fixtureStrategy() as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
    });
    expect(legacy.errors).toEqual([]);
    expect(legacy.envelope).not.toBeNull();
    expect(legacy.envelope!.definition.adjustmentPlan).toBeUndefined();
  });
});

describe('Kavach adjustment status proxy + strategy persistence', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    delete process.env.KUBER_ALPHA_BASE_URL;
    delete process.env.KUBER_ALPHA_USERNAME;
    delete process.env.KUBER_ALPHA_PASSWORD;
    delete process.env.KUBER_ALPHA_SERVICE_SECRET;
    delete process.env.KUBER_ALPHA_SERVICE_ID;
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.unstubAllGlobals();
  });

  function statusPrisma() {
    return {
      strategy: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.id === 'strat-1' ? { id: 'strat-1', version: '1.2.3' } : null,
        ),
      },
    };
  }

  it('returns available:false honestly when Kuber Alpha is unconfigured, unreachable or errors', async () => {
    const service = new StrategiesService(statusPrisma() as any);
    await expect(service.getKavachAdjustmentStatus('missing')).rejects.toBeInstanceOf(NotFoundException);

    expect(await service.getKavachAdjustmentStatus('strat-1')).toEqual({
      available: false,
      reason: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED',
    });

    process.env.KUBER_ALPHA_BASE_URL = 'http://ka.local:5002';
    expect(await service.getKavachAdjustmentStatus('strat-1')).toEqual({
      available: false,
      reason: 'KUBER_ALPHA_AUTH_NOT_CONFIGURED',
    });

    process.env.KUBER_ALPHA_SERVICE_SECRET = 'test-secret';
    process.env.KUBER_ALPHA_SERVICE_ID = 'strategy-factory';
    const failFetch = vi.fn(async () => {
      throw new Error('connect ECONNREFUSED');
    });
    vi.stubGlobal('fetch', failFetch);
    const unreachable = await service.getKavachAdjustmentStatus('strat-1');
    expect(unreachable).toMatchObject({ available: false, reason: 'KUBER_ALPHA_UNREACHABLE' });
    expect(failFetch).toHaveBeenCalledTimes(1);
    const [url, init] = failFetch.mock.calls[0] as unknown as [string, any];
    expect(url).toBe('http://ka.local:5002/api/v1/kavach/adjustment-status?strategyId=strat-1&version=1.2.3');
    expect(init.method).toBe('GET');
    expect(init.headers['X-Service-Id']).toBe('strategy-factory');
    expect(init.headers['X-Service-Signature']).toMatch(/^[a-f0-9]{64}$/);

    const httpErrorFetch = vi.fn(async () => new Response(JSON.stringify({ message: 'boom' }), { status: 503 }));
    vi.stubGlobal('fetch', httpErrorFetch);
    const upstreamError = await service.getKavachAdjustmentStatus('strat-1');
    expect(upstreamError).toMatchObject({ available: false, reason: 'KUBER_ALPHA_HTTP_503' });
  });

  it('passes through upstream JSON, supports login fallback and signs service HMAC requests', async () => {
    const service = new StrategiesService(statusPrisma() as any);
    process.env.KUBER_ALPHA_BASE_URL = 'http://ka.local:5002/';
    process.env.KUBER_ALPHA_USERNAME = 'u';
    process.env.KUBER_ALPHA_PASSWORD = 'p';
    const upstream = {
      strategyId: 'strat-1',
      version: '1.2.3',
      configBinding: { configVersion: 1, configHash: 'sha256:abc' },
      alerts: [],
      executions: [],
    };
    const calls: Array<{ url: string; init: any }> = [];
    const fetchMock = vi.fn(async (url: string, init?: any) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith('/api/auth/login')) {
        return new Response(JSON.stringify({ token: 'jwt-abc' }), { status: 200 });
      }
      return new Response(JSON.stringify(upstream), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const body = await service.getKavachAdjustmentStatus('strat-1');
    expect(body).toEqual(upstream);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('http://ka.local:5002/api/auth/login');
    expect(calls[1].url).toBe('http://ka.local:5002/api/v1/kavach/adjustment-status?strategyId=strat-1&version=1.2.3');
    expect(calls[1].init.headers.Authorization).toBe('Bearer jwt-abc');
  });

  it('validates and persists adjustmentPlan on create/update with configVersion increments on change', async () => {
    const existingPlan = validPlan('STRADDLE_BUY', { configVersion: 3 });
    const tx = {
      strategy: {
        create: vi.fn(async ({ data }: any) => ({ id: 'new-strat', ...data, legs: [] })),
        update: vi.fn(async ({ data }: any) => ({ id: 'strat-1', ...data, legs: [] })),
        findUnique: vi.fn(async () => ({ id: 'strat-1', ...existingPlan, legs: [] })),
      },
      strategyVersion: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }: any) => ({ id: 'ver-1', ...data })),
      },
      $queryRaw: vi.fn(async () => []),
    };
    const prisma: any = {
      strategy: {
        findUnique: vi.fn(async () => ({
          id: 'strat-1',
          name: 'NIFTY Short Straddle',
          ownerId: 'user-1',
          status: 'READY',
          version: '1.0.0',
          riskPolicy: makeRiskPolicy(['STRADDLE_BUY']),
          adjustmentPlan: existingPlan,
          legs: [],
        })),
        create: tx.strategy.create,
        update: tx.strategy.update,
      },
      strategyVersion: tx.strategyVersion,
      $transaction: vi.fn(async (cb: any) => cb(tx)),
      user: { findUnique: vi.fn(async () => ({ id: 'user-1', role: 'admin' })) },
    };
    const service = new StrategiesService(prisma);
    const plan = validPlan('STRADDLE_BUY');

    const created = await service.create({
      name: 'New Plan Strategy',
      riskPolicy: makeRiskPolicy(['STRADDLE_BUY']),
      adjustmentPlan: plan,
    } as any);
    expect(tx.strategy.create).toHaveBeenCalled();
    const createData = tx.strategy.create.mock.calls[0][0].data;
    expect(createData.adjustmentPlan).toBeDefined();
    expect(createData.adjustmentPlan.configVersion).toBe(1);
    expect(created.id).toBe('new-strat');

    const changed = clone(plan);
    changed.stages[0].trigger.delta.upperLimit = 0.75;
    await service.update('strat-1', { adjustmentPlan: changed } as any, 'user-1');
    const updateData = tx.strategy.update.mock.calls[0][0].data;
    expect(updateData.adjustmentPlan.configVersion).toBe(4);

    const same = clone(existingPlan);
    await service.update('strat-1', { adjustmentPlan: same } as any, 'user-1');
    const sameData = tx.strategy.update.mock.calls[1][0].data;
    expect(sameData.adjustmentPlan.configVersion).toBe(3);

    const invalid = validPlan('STRADDLE_BUY', { unknownField: true });
    await expect(
      service.update('strat-1', { adjustmentPlan: invalid } as any, 'user-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Kavach monitoring health proxy', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    delete process.env.KUBER_ALPHA_BASE_URL;
    delete process.env.KUBER_ALPHA_USERNAME;
    delete process.env.KUBER_ALPHA_PASSWORD;
    delete process.env.KUBER_ALPHA_SERVICE_SECRET;
    delete process.env.KUBER_ALPHA_SERVICE_ID;
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.unstubAllGlobals();
  });

  function healthPrisma() {
    return {
      strategy: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.id === 'strat-1' ? { id: 'strat-1', version: '1.2.3' } : null,
        ),
      },
    };
  }

  const upstreamHealth = {
    available: true,
    kavachConfigured: true,
    reachable: true,
    reason: null,
    strategyId: 'strat-1',
    version: '1.2.3',
    binding: { configId: 'adjcfg-1', configVersion: 2, effectiveStatus: 'ACTIVE' },
    monitoringStatus: {
      configs: [
        {
          strategyId: 'strat-1',
          strategyVersion: '1.2.3',
          adjustmentConfigId: 'adjcfg-1',
          configVersion: 2,
          effectiveStatus: 'ACTIVE',
          activeStageId: 'stage-1',
          completedStageIds: [],
          stoppedByStopLoss: false,
          lastValues: { delta: 0.42, price: 25100.5 },
          matchedPortfolioName: 'AlphaDesk',
        },
      ],
      talkDelta: {
        source: 'TALKDELTA',
        mode: 'LIVE',
        isSimulated: false,
        configured: true,
        portfolios: [{ portfolioName: 'AlphaDesk', totalDelta: 0.42, marketRate: 25100.5 }],
        lastFetchAt: '2026-12-18T09:20:00.000Z',
        lastError: null,
      },
      alertCounts: { received: 2 },
      generatedAt: '2026-12-18T09:20:01.000Z',
    },
  };

  it('404s for an unknown strategy and returns available:false when Kuber Alpha is unconfigured', async () => {
    const service = new StrategiesService(healthPrisma() as any);
    await expect(service.getKavachMonitoringHealth('missing')).rejects.toBeInstanceOf(NotFoundException);

    expect(await service.getKavachMonitoringHealth('strat-1')).toEqual({
      available: false,
      reason: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED',
    });

    process.env.KUBER_ALPHA_BASE_URL = 'ftp://not-http';
    expect(await service.getKavachMonitoringHealth('strat-1')).toEqual({
      available: false,
      reason: 'KUBER_ALPHA_BASE_URL_INVALID',
    });

    process.env.KUBER_ALPHA_BASE_URL = 'http://ka.local:5002';
    expect(await service.getKavachMonitoringHealth('strat-1')).toEqual({
      available: false,
      reason: 'KUBER_ALPHA_AUTH_NOT_CONFIGURED',
    });
  });

  it('passes through available health JSON and signs the request path without query string', async () => {
    process.env.KUBER_ALPHA_BASE_URL = 'http://ka.local:5002/';
    process.env.KUBER_ALPHA_SERVICE_SECRET = 'test-secret';
    process.env.KUBER_ALPHA_SERVICE_ID = 'strategy-factory';
    const calls: Array<{ url: string; init: any }> = [];
    const fetchMock = vi.fn(async (url: string, init?: any) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(upstreamHealth), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const service = new StrategiesService(healthPrisma() as any);

    const body = await service.getKavachMonitoringHealth('strat-1');
    expect(body).toEqual(upstreamHealth);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://ka.local:5002/api/v1/kavach/monitoring-status?strategyId=strat-1&version=1.2.3');
    expect(calls[0].init.method).toBe('GET');
    const headers = calls[0].init.headers;
    expect(headers['X-Service-Id']).toBe('strategy-factory');
    expect(headers['X-Service-Signature']).toMatch(/^[a-f0-9]{64}$/);
    const expectedSignature = createHmac('sha256', 'test-secret')
      .update(
        [
          'GET',
          '/api/v1/kavach/monitoring-status',
          createHash('sha256').update('', 'utf8').digest('hex'),
          headers['X-Service-Timestamp'],
          headers['X-Service-Nonce'],
        ].join('\n'),
      )
      .digest('hex');
    expect(headers['X-Service-Signature']).toBe(expectedSignature);
  });

  it('supports JWT login fallback, passes through Kuber Alpha available:false and reports upstream failures honestly', async () => {
    process.env.KUBER_ALPHA_BASE_URL = 'http://ka.local:5002';
    process.env.KUBER_ALPHA_USERNAME = 'u';
    process.env.KUBER_ALPHA_PASSWORD = 'p';
    const service = new StrategiesService(healthPrisma() as any);

    const calls: Array<{ url: string; init: any }> = [];
    const fetchMock = vi.fn(async (url: string, init?: any) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith('/api/auth/login')) {
        return new Response(JSON.stringify({ token: 'jwt-abc' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          available: false,
          kavachConfigured: false,
          reachable: false,
          reason: 'KAVACH_NOT_CONFIGURED',
          strategyId: 'strat-1',
          version: '1.2.3',
          binding: null,
          monitoringStatus: null,
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const unavailable = await service.getKavachMonitoringHealth('strat-1');
    expect(unavailable).toMatchObject({ available: false, reason: 'KAVACH_NOT_CONFIGURED' });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('http://ka.local:5002/api/auth/login');
    expect(calls[1].url).toBe('http://ka.local:5002/api/v1/kavach/monitoring-status?strategyId=strat-1&version=1.2.3');
    expect(calls[1].init.headers.Authorization).toBe('Bearer jwt-abc');

    // Use service HMAC headers for the remaining upstream failure cases.
    delete process.env.KUBER_ALPHA_USERNAME;
    delete process.env.KUBER_ALPHA_PASSWORD;
    process.env.KUBER_ALPHA_SERVICE_SECRET = 'test-secret';
    process.env.KUBER_ALPHA_SERVICE_ID = 'strategy-factory';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('connect ECONNREFUSED');
      }),
    );
    const unreachable = await service.getKavachMonitoringHealth('strat-1');
    expect(unreachable).toMatchObject({ available: false, reason: 'KUBER_ALPHA_UNREACHABLE' });
    expect((unreachable as any).detail).toContain('ECONNREFUSED');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'boom' }), { status: 503 })),
    );
    const upstreamError = await service.getKavachMonitoringHealth('strat-1');
    expect(upstreamError).toMatchObject({ available: false, reason: 'KUBER_ALPHA_HTTP_503', detail: 'boom' });

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([1, 2]), { status: 200 })));
    expect(await service.getKavachMonitoringHealth('strat-1')).toEqual({
      available: false,
      reason: 'KUBER_ALPHA_INVALID_RESPONSE',
    });

    // Login failures surface as LOGIN_FAILED without throwing.
    delete process.env.KUBER_ALPHA_SERVICE_SECRET;
    delete process.env.KUBER_ALPHA_SERVICE_ID;
    process.env.KUBER_ALPHA_USERNAME = 'u';
    process.env.KUBER_ALPHA_PASSWORD = 'p';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'bad creds' }), { status: 401 })),
    );
    const loginFailed = await service.getKavachMonitoringHealth('strat-1');
    expect(loginFailed).toMatchObject({ available: false, reason: 'KUBER_ALPHA_LOGIN_FAILED' });
  });
});
