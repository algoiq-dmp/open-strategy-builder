import { describe, it, expect, vi } from 'vitest';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  buildCanonicalEnvelope,
  canonicalJson,
  canonicalSnapshotHash,
  CANONICAL_DOCUMENT_TYPE,
  CANONICAL_SCHEMA_VERSION,
} from '../modules/strategies/canonical-strategy';
import { CanonicalStrategyExporter } from '../modules/strategies/canonical-strategy.exporter';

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
    tags: ['NIFTY', 'MASTER'],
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
    eligibility: [{ id: 'el-1', condition: 'TRENDING', enabled: true, mandatory: true, priority: 1, confidence: 80, parameters: {} }],
    positionSizing: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 5, multiplier: 1, maxPosition: 2, confidenceMultiplier: false },
    entryRules: {
      groups: [
        {
          id: 'g-1',
          operator: 'AND',
          enabled: true,
          priority: 1,
          rules: [
            { id: 'r-1', field: 'price', operator: '>', value: 25000, category: 'PRICE', label: 'Above 25000' },
            { id: 'g-2', operator: 'OR', rules: [{ id: 'r-2', field: 'rsi', operator: '<', value: 40, category: 'INDICATOR' }] },
          ],
        },
      ],
      maxRules: 20,
    },
    exitConfig: {
      type: 'TARGET_PERCENT', enabled: true, value: 30, percentage: 50,
      trailingActivation: 10, trailDistance: 5, partialExit: [{ percentage: 50, target: 25 }],
      timeExit: 0, target: 'ENTIRE_PORTFOLIO', targetLegIds: [], parameters: {},
    },
    stopLossConfig: {
      type: 'COMBINED_PREMIUM', enabled: true, value: 1500, initialStop: 1500, trailingStop: 0,
      timeBasedStop: 0, adaptiveStop: false,
      conditionalStop: null,
      emergencyStop: 2500, parameters: {},
    },
    portfolioRules: {
      maxMargin: 100000, maxCapital: 50000, maxDelta: 250, maxGamma: 0, maxVega: 0, maxTheta: 0,
      maxTrades: 5, maxPositions: 2, maxCorrelation: 0, circuitBreaker: 10,
      strategyDisableRules: null,
    },
    adjustments: [
      {
        id: 'adj-1', name: 'Shift on breach', type: 'PRICE', enabled: true, action: 'ROLL_SHORT_LEG',
        actionParameters: { shift: 100 }, priority: 1, maxExecutions: 2, coolingPeriod: 30,
        dependencies: [], executionOrder: 1, description: 'Roll leg',
        target: 'ENTIRE_PORTFOLIO', targetLegIds: [],
      },
    ],
    legs: [
      {
        id: 'leg-1', legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0,
        expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
        delta: null, premium: null, probability: null, expectedMove: false, aiEnabled: false,
        fixedPrice: null, targetCredit: null, exitType: null, exitValue: null, exitPercentage: null,
        timeExit: null, stopType: null, stopValue: null, emergencyStop: null, trailingStop: null,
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

function fixtureTemplate(riskConfig: Record<string, any> = {}) {
  return {
    templateCode: 'MANUAL-NIFTY-STRADDLE-001',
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

describe('Canonical Strategy Definition exporter', () => {
  it('builds a v1.0 envelope preserving definition, legs, rules, adjustments and deterministic hash', () => {
    const withTemplate = fixtureTemplate();
    const result = buildCanonicalEnvelope({
      strategy: fixtureStrategy() as any,
      legs: fixtureStrategy().legs,
      template: withTemplate,
      exportedBy: 'user-1',
      now: new Date('2026-12-16T12:00:00.000Z'),
    });

    expect(result.errors).toEqual([]);
    const env = result.envelope!;
    expect(env.schemaVersion).toBe(CANONICAL_SCHEMA_VERSION);
    expect(env.documentType).toBe(CANONICAL_DOCUMENT_TYPE);
    expect(env.snapshotHash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(env.snapshotHash).toBe(canonicalSnapshotHash(env.definition));

    expect(env.definition.strategyId).toBe('3f1c9f1e-1111-4222-8333-444455556666');
    expect(env.definition.strategyFactoryId).toBe(env.definition.strategyId);
    expect(env.definition.strategyName).toBe('NIFTY Short Straddle');
    expect(env.definition.strategyVersion).toBe('1.0.0');
    expect(env.definition.instrument).toEqual({
      underlying: 'NIFTY',
      exchange: 'NSE',
      segment: 'FO',
      expiryConfiguration: { expiryType: 'WEEKLY', expiryDate: null, rollRule: null },
    });
    expect(env.definition.legs).toHaveLength(2);
    expect(env.definition.legs[0].strikeParameters.expectedMove).toBe(false);
    expect(env.definition.entryConditions.groups[0].rules).toHaveLength(2);
    expect(env.definition.entryConditions.groups[0].rules[1].rules[0].id).toBe('r-2');
    expect(env.definition.adjustmentRules[0].action).toBe('ROLL_SHORT_LEG');
    expect(env.definition.stopLoss.conditionalStop).toBeNull();
    expect(env.definition.target.enabled).toBe(true);
    expect(env.definition.trailingStopLoss.enabled).toBe(true);
    expect(env.definition.source).toEqual({
      system: 'STRATEGY_FACTORY',
      creationMode: 'MANUAL',
      sourceTemplateCode: 'MANUAL-NIFTY-STRADDLE-001',
      exportedAt: '2026-12-16T00:00:00.000Z',
    });
    expect(env.definition.userConfigurableParameters.map((p: any) => p.key)).toEqual([
      'quantityMultiplier', 'capitalAllocation', 'maxLots', 'maxOpenPositions', 'maxDailyLoss', 'strategyStopLoss',
    ]);
    expect(env.runtimeConfig).toEqual({
      quantityMultiplier: 1,
      maxLots: 5,
      maxOpenPositions: 2,
      maxCapital: 50000,
      strategyStopLoss: 1500,
      overallTarget: 500,
      allowedInstruments: ['NIFTY'],
    });
    expect(env.definition.executionParameters.defaultOrderType).toBe('MARKET');
  });

  it('produces a deterministic snapshot hash regardless of export time or exporting user', () => {
    const first = buildCanonicalEnvelope({
      strategy: fixtureStrategy() as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
      exportedBy: 'user-1',
      now: new Date('2026-12-16T12:00:00.000Z'),
    });
    const second = buildCanonicalEnvelope({
      strategy: fixtureStrategy() as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
      exportedBy: 'another-operator',
      now: new Date('2026-12-20T18:30:00.000Z'),
    });
    expect(first.envelope).not.toBeNull();
    expect(second.envelope).not.toBeNull();
    expect(second.envelope!.snapshotHash).toBe(first.envelope!.snapshotHash);
    expect(second.envelope!.definition).toEqual(first.envelope!.definition);
    expect((first.envelope!.definition.source as any).exportedBy).toBeUndefined();
  });

  it('exports strategy-specific riskPolicy independently and changes the snapshot hash', () => {
    const withoutPolicy = buildCanonicalEnvelope({
      strategy: fixtureStrategy() as any,
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
      exportedBy: 'user-1',
      now: new Date('2026-12-16T12:00:00.000Z'),
    });
    const strategyWithPolicy = fixtureStrategy({
      riskPolicy: {
        version: '1.0',
        stopLoss: {
          enabled: true,
          maxLossAmount: 20000,
          maxLossPercent: 15,
          pnlThreshold: -20000,
          priority: 'FINAL',
          exitAllPositions: true,
          requireExitConfirmation: true,
          exitConfirmationTimeoutSeconds: 45,
          exitFailurePolicy: 'RETRY_RECONCILE',
          safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
          triggerConditions: { id: 'sl-trigger', operator: 'AND', rules: [{ id: 'r-sl', field: 'price', operator: '<', value: 24000, category: 'PRICE' }] },
        },
        adjustment: {
          enabled: true,
          permittedAdjustmentTypes: ['TIGHTEN_STOP', 'EXIT_ALL'],
          activationConditions: { id: 'act', operator: 'AND', rules: [{ id: 'r-act', field: 'delta', operator: '>', value: 0.5, category: 'GREEKS' }] },
          prohibitedConditions: { id: 'proh', operator: 'AND', rules: [{ id: 'r-proh', field: 'time', operator: '>', value: '15:00', category: 'TIME' }] },
          adjustmentLossThreshold: 10000,
          permittedLossRange: { minLoss: 0, maxLoss: 10000 },
          maxAdjustmentCount: 3,
          deltaAdjustmentThreshold: 0.5,
          maxDeltaExposure: 1.5,
          maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
          postAdjustmentRiskValidation: true,
        },
      },
    });
    const withPolicy = buildCanonicalEnvelope({
      strategy: strategyWithPolicy as any,
      legs: strategyWithPolicy.legs,
      template: fixtureTemplate(),
      exportedBy: 'user-1',
      now: new Date('2026-12-16T12:00:00.000Z'),
    });

    expect(withPolicy.errors).toEqual([]);
    expect(withPolicy.envelope).not.toBeNull();
    expect(withPolicy.envelope!.definition.riskPolicy).toEqual({
      version: '1.0',
      stopLoss: {
        enabled: true,
        maxLossAmount: 20000,
        maxLossPercent: 15,
        pnlThreshold: -20000,
        priority: 'FINAL',
        exitAllPositions: true,
        requireExitConfirmation: true,
        exitConfirmationTimeoutSeconds: 45,
        exitFailurePolicy: 'RETRY_RECONCILE',
        safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
        triggerConditions: { id: 'sl-trigger', operator: 'AND', rules: [{ id: 'r-sl', field: 'price', operator: '<', value: 24000, category: 'PRICE' }] },
      },
      adjustment: {
        enabled: true,
        permittedAdjustmentTypes: ['TIGHTEN_STOP', 'EXIT_ALL'],
        activationConditions: { id: 'act', operator: 'AND', rules: [{ id: 'r-act', field: 'delta', operator: '>', value: 0.5, category: 'GREEKS' }] },
        prohibitedConditions: { id: 'proh', operator: 'AND', rules: [{ id: 'r-proh', field: 'time', operator: '>', value: '15:00', category: 'TIME' }] },
        adjustmentLossThreshold: 10000,
        permittedLossRange: { minLoss: 0, maxLoss: 10000 },
        maxAdjustmentCount: 3,
        deltaAdjustmentThreshold: 0.5,
        maxDeltaExposure: 1.5,
        maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
        postAdjustmentRiskValidation: true,
      },
    });
    expect(withoutPolicy.envelope!.definition.riskPolicy).toBeUndefined();
    expect(withPolicy.envelope!.snapshotHash).not.toBe(withoutPolicy.envelope!.snapshotHash);
    expect(withPolicy.envelope!.definition.sourceBlobs.riskPolicy).toEqual((strategyWithPolicy as any).riskPolicy);
  });

  it('treats zero-valued optional riskPolicy bounds as unset in the canonical envelope', () => {
    const strategy = fixtureStrategy({
      riskPolicy: {
        version: '1.0',
        stopLoss: {
          enabled: true,
          maxLossAmount: 1200,
          maxLossPercent: 10,
          pnlThreshold: 0,
          priority: 'FINAL',
          exitAllPositions: true,
          requireExitConfirmation: true,
          exitConfirmationTimeoutSeconds: 30,
          exitFailurePolicy: 'RETRY_RECONCILE',
          safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
          triggerConditions: null,
        },
        adjustment: {
          enabled: true,
          permittedAdjustmentTypes: ['TIGHTEN_STOP'],
          activationConditions: null,
          prohibitedConditions: null,
          adjustmentLossThreshold: 600,
          permittedLossRange: { minLoss: 0, maxLoss: 600 },
          maxAdjustmentCount: 1,
          deltaAdjustmentThreshold: 0,
          maxDeltaExposure: 0,
          maxExposureAfterAdjustment: { maxDeltaExposure: 0, maxNotional: 0 },
          postAdjustmentRiskValidation: true,
        },
      },
    });
    const result = buildCanonicalEnvelope({
      strategy: strategy as any,
      legs: strategy.legs,
      template: fixtureTemplate(),
      exportedBy: 'user-1',
      now: new Date('2026-12-16T12:00:00.000Z'),
    });
    expect(result.errors).toEqual([]);
    const policy = result.envelope!.definition.riskPolicy;
    expect(policy.stopLoss.maxLossAmount).toBe(1200);
    expect(policy.stopLoss.maxLossPercent).toBe(10);
    expect(policy.stopLoss.pnlThreshold).toBeUndefined();
    expect(policy.adjustment.adjustmentLossThreshold).toBe(600);
    expect(policy.adjustment.deltaAdjustmentThreshold).toBeUndefined();
    expect(policy.adjustment.maxDeltaExposure).toBeUndefined();
    expect(policy.adjustment.maxExposureAfterAdjustment).toBeUndefined();
    expect(policy.adjustment.permittedLossRange).toEqual({ minLoss: 0, maxLoss: 600 });
  });

  it('hash is stable regardless of object key insertion order and changes when content changes', () => {
    const a = { b: 2, a: { y: 1, x: [3, { d: 4, c: 5 }] }, n: 0.5 };
    const b = { n: 0.5, a: { x: [3, { c: 5, d: 4 }], y: 1 }, b: 2 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalSnapshotHash(a)).toBe(canonicalSnapshotHash(b));
    const changed = { ...a, n: 0.6 };
    expect(canonicalSnapshotHash(changed)).not.toBe(canonicalSnapshotHash(a));
  });

  it('rejects missing or ambiguous instrument instead of inventing NIFTY', () => {
    const missing = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ marketSelection: { indices: [], stocks: [], expiry: ['WEEKLY'] } }),
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
    });
    expect(missing.envelope).toBeNull();
    expect(missing.errors.map((e) => e.code)).toContain('INSTRUMENT_MISSING_OR_AMBIGUOUS');

    const ambiguous = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ marketSelection: { indices: ['NIFTY', 'BANKNIFTY'], stocks: [], expiry: ['WEEKLY'] } }),
      legs: fixtureStrategy().legs,
      template: fixtureTemplate(),
    });
    expect(ambiguous.envelope).toBeNull();
    expect(ambiguous.errors.map((e) => e.code)).toContain('INSTRUMENT_MISSING_OR_AMBIGUOUS');
  });

  it('rejects no legs, duplicate leg numbers, disabled-only legs and missing risk control', () => {
    const baseStrategy = fixtureStrategy({
      stopLossConfig: { type: 'COMBINED_PREMIUM', enabled: false, value: 0, parameters: {} },
      exitConfig: { type: 'TARGET_POINTS', enabled: false, value: 0, percentage: 100, partialExit: [], target: 'ENTIRE_PORTFOLIO', targetLegIds: [], parameters: {} },
      portfolioRules: { maxMargin: 0, maxCapital: 0, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: null },
    });

    const noLegs = buildCanonicalEnvelope({ strategy: baseStrategy, legs: [], template: { templateCode: 'T', riskConfig: {} } });
    const noLegCodes = noLegs.errors.map((e) => e.code);
    expect(noLegCodes).toEqual(expect.arrayContaining(['STRATEGY_LEGS_REQUIRED', 'STRATEGY_RISK_CONTROL_REQUIRED']));

    const dupLegs = fixtureStrategy().legs.map((leg: any) => ({ ...leg, legNumber: 1, enabled: false }));
    const dup = buildCanonicalEnvelope({ strategy: fixtureStrategy(), legs: dupLegs, template: fixtureTemplate() });
    expect(dup.errors.map((e) => e.code)).toEqual(expect.arrayContaining(['DUPLICATE_LEG_NUMBER', 'STRATEGY_ENABLED_LEG_REQUIRED']));
  });

  it('adds runtimeConfig only when template risk config has valid keys and accepts it as risk control', () => {
    const noDefinitionRisk = fixtureStrategy({
      stopLossConfig: { type: 'COMBINED_PREMIUM', enabled: false, value: 0, parameters: {} },
      exitConfig: { type: 'TARGET_POINTS', enabled: false, value: 0, percentage: 100, partialExit: [], target: 'ENTIRE_PORTFOLIO', targetLegIds: [], parameters: {} },
      portfolioRules: { maxMargin: 0, maxCapital: 0, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: null },
    });
    const withRuntimeRisk = buildCanonicalEnvelope({
      strategy: noDefinitionRisk,
      legs: fixtureStrategy().legs,
      template: { templateCode: 'T', riskConfig: { maxDailyLoss: 5000, allowedInstruments: ['NIFTY'], tradingWindow: { start: '09:16', end: '15:20', days: ['Mon'] } } },
    });
    expect(withRuntimeRisk.errors).toEqual([]);
    expect(withRuntimeRisk.envelope!.runtimeConfig).toEqual({
      maxDailyLoss: 5000,
      allowedInstruments: ['NIFTY'],
      tradingWindow: { start: '09:16', end: '15:20', days: ['Mon'] },
    });

    const noRuntime = buildCanonicalEnvelope({
      strategy: noDefinitionRisk,
      legs: fixtureStrategy().legs,
      template: { templateCode: 'T', riskConfig: { unknownKey: 5 } },
    });
    expect(noRuntime.envelope).toBeNull();
    expect(noRuntime.errors.map((e) => e.code)).toContain('STRATEGY_RISK_CONTROL_REQUIRED');
    expect(noRuntime.errors).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ code: 'INVALID_RISK_CONFIG' })]),
    );
  });

  it('rejects invalid rule/side/enum values with paths', () => {
    const badStrategy = fixtureStrategy();
    const badLegs = badStrategy.legs.map((leg: any, i: number) =>
      i === 0 ? { ...leg, action: 'HOLD', side: 'XX', strikeMethod: 'MAGIC', quantity: 0 } : leg,
    );
    const badRules = {
      groups: [{ id: 'g', operator: 'XOR', rules: [{ id: '', field: '', operator: '', value: {}, category: 'NOPE' }] }],
      maxRules: 5,
    };
    const res = buildCanonicalEnvelope({
      strategy: { ...badStrategy, entryRules: badRules, family: 'UNKNOWN_FAMILY', exitConfig: { ...badStrategy.exitConfig, type: 'NOPE' } },
      legs: badLegs,
      template: fixtureTemplate(),
    });
    expect(res.envelope).toBeNull();
    const codes = res.errors.map((e) => e.code);
    expect(codes).toEqual(expect.arrayContaining([
      'INVALID_FAMILY', 'INVALID_EXIT_TYPE', 'INVALID_LEG_ACTION', 'INVALID_LEG_SIDE',
      'INVALID_STRIKE_METHOD', 'INVALID_RULE_OPERATOR', 'RULE_ID_MISSING', 'RULE_FIELD_MISSING',
      'INVALID_RULE_CATEGORY',
    ]));
    expect(res.errors.every((e) => typeof e.path === 'string' && e.path.length > 0)).toBe(true);
  });

  it('exporter service loads strategy + latest template and maps errors to 422 / 404', async () => {
    const prisma: any = {
      strategy: { findUnique: vi.fn() },
      strategyRuleTemplate: { findFirst: vi.fn() },
    };
    const exporter = new CanonicalStrategyExporter(prisma);

    prisma.strategy.findUnique.mockResolvedValueOnce(null);
    await expect(exporter.export('missing')).rejects.toBeInstanceOf(NotFoundException);

    const strategy = fixtureStrategy();
    prisma.strategy.findUnique.mockResolvedValueOnce({ ...strategy, legs: strategy.legs });
    prisma.strategyRuleTemplate.findFirst.mockResolvedValueOnce({ templateCode: 'MANUAL-X-001', riskConfig: { maxLots: 5, overallStopLoss: 100 } });
    const env = await exporter.export(strategy.id, 'user-9');
    expect(env.definition.strategyId).toBe(strategy.id);
    expect(env.runtimeConfig).toEqual({ maxLots: 5, strategyStopLoss: 100 });
    expect(prisma.strategy.findUnique).toHaveBeenCalledWith({
      where: { id: strategy.id },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    expect(prisma.strategyRuleTemplate.findFirst).toHaveBeenCalledWith({
      where: { baseStrategyId: strategy.id },
      orderBy: { configVersion: 'desc' },
      select: { templateCode: true, riskConfig: true },
    });

    prisma.strategy.findUnique.mockResolvedValueOnce({ ...strategy, marketSelection: null, legs: strategy.legs });
    await expect(exporter.export(strategy.id)).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('publishes the Master Risk Governance seven-field contract in definition.riskGovernance and includes it in the snapshot hash', () => {
    const riskGovernance = {
      schemaVersion: '1.0',
      riskConfigId: 'RG-1234567890ABCDEF',
      riskConfigVersion: 1,
      ownerUserId: 'user-1',
      clientId: 'CLIENT-1',
      standardRiskPercent: 1,
      capitalBasis: 1000000,
      standardRiskAmount: 10000,
      maximumLoss: 10000,
      maximumCapital: 1000000,
      maximumStrategies: 10,
      aggregateRisk: { maxAggregateRiskAmount: 200000, maxAggregateRiskPercent: 2, policyReference: 'MASTER:1' },
      exceptionCeiling: {
        standardRiskPercent: 1, requestedExceptionRiskPercent: 0, maxApprovedExceptionPercent: 0,
        maxExceptionLossAmount: 0, justification: '', requestedBy: '', authorizedApprover: '',
        authorizedApproverRole: '', approvedAt: null, effectiveDate: null, expiryDate: null, status: 'NONE',
      },
      policyReference: { policyId: 'MASTER', policyVersion: 1, masterPolicyVersion: 1, policyHash: 'sha256:abc' },
      approvalStatus: 'APPROVED', approvedBy: 'approver-1', approvedAt: '2026-12-21T09:00:00.000Z',
      effectiveDate: '2026-12-21T09:00:00.000Z', lastUpdatedAt: '2026-12-21T09:00:00.000Z',
    };
    const without = buildCanonicalEnvelope({ strategy: fixtureStrategy() as any, legs: fixtureStrategy().legs });
    const withGov = buildCanonicalEnvelope({
      strategy: fixtureStrategy({ riskGovernance } as any) as any,
      legs: fixtureStrategy().legs,
    });
    expect(withGov.errors).toEqual([]);
    expect(withGov.envelope!.definition.riskGovernance).toEqual(riskGovernance);
    expect(withGov.envelope!.definition.sourceBlobs.riskGovernance).toEqual(riskGovernance);
    expect(withGov.envelope!.snapshotHash).not.toBe(without.envelope!.snapshotHash);
  });
});
