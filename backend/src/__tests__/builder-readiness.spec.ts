import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  computeBuilderReadinessScore,
  evaluateBuilderReadiness,
  extractBuilderReadinessFacts,
  type BuilderReadinessFacts,
} from '../modules/strategy-testing/builder-readiness';
import { computeReadinessMetrics } from '../modules/strategy-testing/readiness-summary';
import { StrategyTestingService } from '../modules/strategy-testing/strategy-testing.service';
import { MonitoringController } from '../modules/enterprise/monitoring.controller';

interface ReadinessVector {
  id: string;
  facts: BuilderReadinessFacts;
  expected: {
    score: number;
    rawScore: number;
    scoreBand: string;
    scoreLabel: string;
    scoreBreakdown: Record<string, number>;
    capped: boolean;
    capReasonCode: string | null;
    runtimeEvidenceStatus: string;
    blockerCodes: string[];
  };
}

const vectorsPath = path.resolve(__dirname, '..', '..', '..', 'docs', 'contract-parity', 'builder-readiness-vectors.json');
const fixture = JSON.parse(fs.readFileSync(vectorsPath, 'utf8')) as {
  schemaVersion: string;
  specVersion: string;
  vectors: ReadinessVector[];
};

function defaultStage() {
  return {
    stageId: 'stage-1',
    name: 'Stage 1',
    priority: 1,
    enabled: true,
    trigger: {
      combine: 'AND',
      delta: {
        enabled: true,
        upperLimit: 0.5,
        lowerLimit: -0.5,
        restrictedRange: null,
        direction: 'ABOVE',
        inclusive: true,
      },
      price: {
        enabled: false,
        upperLimit: null,
        lowerLimit: null,
        restrictedRange: null,
        direction: 'EITHER',
        inclusive: true,
      },
      conditions: null,
    },
    template: {
      type: 'STRADDLE_BUY',
      params: {
        strikeSelection: { method: 'ATM', value: null, delta: null, distance: null },
        expirySelection: { mode: 'STRATEGY_LEG', expiry: null },
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 2,
      },
    },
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
      cooldownSeconds: 30,
      maxConsecutiveAdjustments: 3,
      completionCriteria: 'ALL_ORDERS_FILLED',
      recheckTrigger: true,
      recheckAfterSeconds: 60,
      resetConditions: null,
    },
  };
}

function completeRow(overrides: Record<string, any> = {}) {
  return {
    id: 'phase3-strategy-1',
    name: 'Phase 3 Complete Strategy',
    family: 'CUSTOM',
    version: '1.2.0',
    marketSelection: {
      indices: ['NIFTY'],
      stocks: [],
      expiry: ['WEEKLY'],
      tradingHours: { start: '09:15', end: '15:30' },
      customSessions: [],
    },
    entryRules: {
      groups: [
        {
          id: 'g1',
          operator: 'AND',
          enabled: true,
          priority: 1,
          rules: [
            { id: 'r1', category: 'PRICE', field: 'price', operator: '>', value: 25000, label: 'Above 25000' },
          ],
        },
      ],
      maxRules: 50,
    },
    exitConfig: { enabled: true, type: 'TARGET_POINTS', value: 100 },
    stopLossConfig: { enabled: true, type: 'COMBINED_PREMIUM', value: 1500 },
    positionSizing: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 10, multiplier: 1, maxPosition: 2 },
    portfolioRules: { maxCapital: 50000, maxMargin: 100000, maxPositions: 2 },
    riskPolicy: {
      version: '1.0',
      stopLoss: {
        enabled: true,
        maxLossAmount: 20000,
        maxLossPercent: 15,
        pnlThreshold: -20000,
        triggerConditions: null,
        priority: 'FINAL',
        exitAllPositions: true,
        requireExitConfirmation: true,
        exitConfirmationTimeoutSeconds: 30,
        exitFailurePolicy: 'RETRY_RECONCILE',
        safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
      },
      adjustment: {
        enabled: true,
        permittedAdjustmentTypes: ['STRADDLE_BUY'],
        activationConditions: null,
        prohibitedConditions: null,
        adjustmentLossThreshold: 10000,
        permittedLossRange: { minLoss: 0, maxLoss: 10000 },
        maxAdjustmentCount: 3,
        deltaAdjustmentThreshold: 0.5,
        maxDeltaExposure: 1.5,
        maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
        postAdjustmentRiskValidation: true,
      },
    },
    adjustmentPlan: {
      version: '1.0',
      configVersion: 2,
      underlying: 'NIFTY',
      expiryType: 'WEEKLY',
      tradingSession: { start: '09:15', end: '15:30' },
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: true,
      monitoring: { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null },
      stages: [defaultStage()],
    },
    adjustments: [],
    legs: [
      {
        id: 'leg-1',
        strategyId: 'phase3-strategy-1',
        legNumber: 1,
        action: 'SELL',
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
      },
    ],
    ...overrides,
  };
}

describe('Phase 3 backend Strategy Builder readiness mirror', () => {
  it('matches every shared conformance vector exactly', () => {
    expect(fixture.schemaVersion).toBe('1.0');
    expect(fixture.specVersion).toBe('strategy-builder-readiness-v1');
    expect(fixture.vectors).toHaveLength(12);
    for (const vector of fixture.vectors) {
      const result = computeBuilderReadinessScore(vector.facts);
      expect(result.score, vector.id).toBe(vector.expected.score);
      expect(result.rawScore, vector.id).toBe(vector.expected.rawScore);
      expect(result.scoreBand, vector.id).toBe(vector.expected.scoreBand);
      expect(result.scoreLabel, vector.id).toBe(vector.expected.scoreLabel);
      expect(result.scoreBreakdown, vector.id).toEqual(vector.expected.scoreBreakdown);
      expect(result.capped, vector.id).toBe(vector.expected.capped);
      expect(result.capReasonCode, vector.id).toBe(vector.expected.capReasonCode);
      expect(result.runtimeEvidenceStatus, vector.id).toBe(vector.expected.runtimeEvidenceStatus);
      expect(result.blockerCodes, vector.id).toEqual(vector.expected.blockerCodes);
    }
  });

  it('extracts complete persisted-row facts and scores config-only 80 with runtime evidence unavailable', () => {
    const evaluation = evaluateBuilderReadiness(completeRow());
    expect(evaluation.facts.core).toEqual({
      hasName: true,
      hasFamily: true,
      hasMarket: true,
      enabledLegCount: 1,
      allEnabledLegsValid: true,
    });
    expect(evaluation.facts.risk).toEqual({
      hasEntryRules: true,
      hasExitRules: true,
      hasStopLoss: true,
      hasRiskPolicyStop: true,
      hasPositionOrPortfolioLimit: true,
    });
    expect(evaluation.facts.kavach).toEqual({
      planPresent: true,
      planValid: true,
      monitoringConfigValid: true,
      identityValid: true,
      hasEnabledStageTrigger: true,
      riskPolicyConsistent: true,
      adjustmentRulesEnabled: true,
      enabledStageCount: 1,
    });
    expect(evaluation.facts.adjustments).toEqual({
      hasEnabledStages: true,
      allEnabledStagesHaveTrigger: true,
      stageConstraintsValid: true,
      legacyAdjustmentsValid: true,
      adjustmentLimitsConfigured: true,
    });
    expect(evaluation.result.score).toBe(80);
    expect(evaluation.result.rawScore).toBe(85);
    expect(evaluation.result.capped).toBe(true);
    expect(evaluation.result.capReasonCode).toBe('CAP_RUNTIME_EVIDENCE_UNVERIFIED');
    expect(evaluation.result.runtimeEvidenceStatus).toBe('UNAVAILABLE');
    expect(evaluation.result.blockerCodes).toEqual(['RUNTIME_EVIDENCE_UNAVAILABLE']);
  });

  it('can score READY when runtime facts are explicitly supplied and matches 100/ready', () => {
    const readyFacts = fixture.vectors.find((v) => v.id === 'ready-complete-trade-evidence')!.facts.runtime;
    const evaluation = evaluateBuilderReadiness(completeRow(), { runtime: readyFacts });
    expect(evaluation.result.score).toBe(100);
    expect(evaluation.result.scoreBand).toBe('ready');
    expect(evaluation.result.capped).toBe(false);
    expect(evaluation.result.blockerCodes).toEqual([]);
  });

  it('handles missing/invalid/disabled Kavach plans and legacy adjustments fail-closed', () => {
    const missing = completeRow();
    (missing as any).adjustmentPlan = null;
    const missingEval = evaluateBuilderReadiness(missing);
    expect(missingEval.facts.kavach.planPresent).toBe(false);
    expect(missingEval.result.blockerCodes).toContain('KAVACH_PLAN_MISSING');

    const invalid = completeRow();
    invalid.adjustmentPlan = {
      ...invalid.adjustmentPlan,
      monitoring: { ...invalid.adjustmentPlan.monitoring, intervalMs: 50 },
    };
    const invalidEval = evaluateBuilderReadiness(invalid);
    expect(invalidEval.facts.kavach.planValid).toBe(false);
    expect(invalidEval.facts.kavach.monitoringConfigValid).toBe(false);
    expect(invalidEval.result.capReasonCode).toBe('CAP_KAVACH_PLAN_INVALID');

    const disabled = completeRow();
    disabled.adjustmentPlan = {
      ...disabled.adjustmentPlan,
      adjustmentRulesEnabled: false,
      stages: [],
    };
    const disabledEval = evaluateBuilderReadiness(disabled);
    expect(disabledEval.facts.kavach.planValid).toBe(true);
    expect(disabledEval.facts.kavach.adjustmentRulesEnabled).toBe(false);
    expect(disabledEval.result.blockerCodes).toContain('KAVACH_RULES_DISABLED');

    const invalidLegacy = completeRow({
      adjustments: [{ id: 'adj-1', type: 'UNKNOWN', action: '' }],
    });
    expect(extractBuilderReadinessFacts(invalidLegacy).adjustments.legacyAdjustmentsValid).toBe(false);
  });

  it('computeReadinessMetrics includes Builder/Kavach/adjustment config metrics without external calls', async () => {
    const prisma: any = {
      strategy: { findMany: vi.fn().mockResolvedValue([completeRow()]) },
      strategyTestingSafetyConfig: { findMany: vi.fn().mockResolvedValue([]) },
      strategyTestingRun: { findMany: vi.fn().mockResolvedValue([]) },
      strategyReleaseApproval: { findMany: vi.fn().mockResolvedValue([]) },
      strategyDailyHealthCheck: { findMany: vi.fn().mockResolvedValue([]) },
      strategyTestingBug: { findMany: vi.fn().mockResolvedValue([]) },
      strategySyncOutbox: { findMany: vi.fn().mockResolvedValue([]) },
      strategyImportLink: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const summary = await computeReadinessMetrics(prisma);
    expect(summary.total).toBe(1);
    expect(summary.builderAverage).toBe(80);
    expect(summary.builderMin).toBe(80);
    expect(summary.builderMax).toBe(80);
    expect(summary.builderCapped).toBe(1);
    expect(summary.kavachAverage).toBe(25);
    expect(summary.adjustmentAverage).toBe(20);
    expect(summary.runtimeEvidenceUnavailable).toBe(1);
  });

  it('getOverview exposes per-strategy builderReadiness and bank summary without external calls', async () => {
    const emptyList = vi.fn().mockResolvedValue([]);
    const prisma: any = {
      strategy: { findMany: vi.fn().mockResolvedValue([completeRow()]) },
      $queryRaw: vi.fn().mockResolvedValue([]),
      strategyTestingSafetyConfig: { findMany: emptyList },
      strategyTestingRun: { findMany: emptyList },
      strategyDailyHealthCheck: { findMany: emptyList },
      strategyReleaseApproval: { findMany: emptyList },
      strategyTestingBug: { findMany: emptyList },
      strategyTestReport: { findMany: emptyList },
    };
    const service = new StrategyTestingService(prisma);
    const overview = await service.getOverview();
    expect(overview.strategies).toHaveLength(1);
    expect(overview.strategies[0].builderReadiness).toMatchObject({
      score: 80,
      rawScore: 85,
      scoreBand: 'almost_ready',
      runtimeEvidenceStatus: 'UNAVAILABLE',
      capped: true,
    });
    expect(overview.strategies[0].builderReadiness.scoreBreakdown).toEqual({
      core: 20,
      risk: 20,
      kavach: 25,
      adjustments: 20,
      runtime: 0,
    });
    expect(overview.builderReadinessSummary).toMatchObject({
      average: 80,
      min: 80,
      max: 80,
      kavachAverage: 25,
      adjustmentAverage: 20,
      runtimeEvidenceUnavailable: 1,
      runtimeEvidenceNote: 'READ_ONLY_KUBER_EVIDENCE_FETCHED_ON_DEMAND_NOT_SERVER_METRICS',
    });
    expect(overview.builderReadinessSummary?.byBand.almost_ready).toBe(1);
  });

  it('Prometheus endpoint emits Builder/Kavach/adjustment metrics and failure NaN values', async () => {
    const count = vi.fn().mockResolvedValue(0);
    const emptyList = vi.fn().mockResolvedValue([]);
    const basePrisma: any = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
      refreshToken: { findMany: emptyList },
      auditLog: { count },
      strategy: { count, findMany: emptyList },
      strategyTestingRun: { count, findMany: emptyList },
      strategyDailyHealthCheck: { count, findMany: emptyList },
      strategyTestingBug: { count, findMany: emptyList },
      strategyReleaseApproval: { findMany: emptyList, count },
      strategyTestReport: { findMany: emptyList },
      strategyTestingRunMetric: { findMany: emptyList },
      strategySyncOutbox: { count, findMany: emptyList },
      strategyImportLink: { count, findMany: emptyList },
      strategyTestingSafetyConfig: { findMany: emptyList },
    };
    const metrics: any = {
      snapshot: () => ({
        requests: 4,
        errors: 1,
        errorRate: 25,
        avgResponseTimeMs: 12.5,
        eventLoopLagMs: { p50: 0, p95: 1, p99: 2, max: 3 },
        cpuUsage: 1.5,
      }),
    };
    const instrumentMaster: any = { cacheStats: () => ({ hitRate: 0, entries: 0, hits: 0, misses: 0 }) };
    const makeRes = () => ({
      setHeader: vi.fn(),
      status: vi.fn(() => ({ end: vi.fn() })),
      json: vi.fn(),
      send: vi.fn(),
    }) as any;

    const healthy = new MonitoringController(basePrisma, metrics, instrumentMaster);
    const res = makeRes();
    await healthy.prometheusMetrics({ headers: {} } as any, res);
    const text = String(res.send.mock.calls[0][0]);
    expect(text).toContain('kuber_strategy_builder_readiness_average 0');
    expect(text).toContain('kuber_strategy_builder_readiness_min 0');
    expect(text).toContain('kuber_strategy_builder_readiness_max 0');
    expect(text).toContain('kuber_strategy_builder_readiness_capped_strategies 0');
    expect(text).toContain('kuber_strategy_kavach_readiness_average 0');
    expect(text).toContain('kuber_strategy_adjustment_readiness_average 0');
    expect(text).toContain('kuber_strategy_adjustment_evidence_unavailable_total 0');

    const failingPrisma: any = {
      ...basePrisma,
      $queryRawUnsafe: vi.fn().mockRejectedValue(new Error('db down')),
      strategy: { count, findMany: vi.fn().mockRejectedValue(new Error('db down')) },
    };
    const failing = new MonitoringController(failingPrisma, metrics, instrumentMaster);
    const failRes = makeRes();
    await failing.prometheusMetrics({ headers: {} } as any, failRes);
    const failText = String(failRes.send.mock.calls[0][0]);
    expect(failText).toContain('kuber_strategy_builder_readiness_average NaN');
    expect(failText).toContain('kuber_strategy_builder_readiness_min NaN');
    expect(failText).toContain('kuber_strategy_builder_readiness_max NaN');
    expect(failText).toContain('kuber_strategy_kavach_readiness_average NaN');
    expect(failText).toContain('kuber_strategy_adjustment_readiness_average NaN');
  });
});
