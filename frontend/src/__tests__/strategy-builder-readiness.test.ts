// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import {
  classifyKavachAdjustmentEvidence,
  computeBuilderReadinessScore,
  evaluateBuilderReadiness,
  extractBuilderReadinessFacts,
  type BuilderReadinessFacts,
} from "@/lib/strategy-builder-readiness";
import { buildBuilderSummary } from "@/lib/builder-summary";
import { createDefaultRiskPolicy, createDefaultStrategy } from "@/lib/strategy-defaults";
import {
  createDefaultAdjustmentPlan,
  createDefaultKavachStage,
} from "@/lib/kavach-adjustment";
import type { KavachAdjustmentStatusResponse } from "@/api/strategies";
import type { Strategy } from "@/types";

const vectorsPath = path.resolve(
  process.cwd(),
  "..",
  "docs",
  "contract-parity",
  "builder-readiness-vectors.json",
);

interface ReadinessVector {
  id: string;
  description: string;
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

const fixture = JSON.parse(fs.readFileSync(vectorsPath, "utf8")) as {
  schemaVersion: string;
  specVersion: string;
  weights: Record<string, number>;
  vectors: ReadinessVector[];
};

function makeCompleteStrategy(): Strategy {
  const strategy = createDefaultStrategy();
  strategy.id = "readiness-phase1-strategy";
  strategy.info.name = "Readiness Phase 1 Strategy";
  strategy.info.family = "CUSTOM";
  strategy.info.version = "1.2.0";
  strategy.market.indices = ["NIFTY"];
  strategy.market.expiry = ["WEEKLY"];
  strategy.market.tradingHours = { start: "09:15", end: "15:30" };
  strategy.legs = [
    {
      id: "leg-1",
      legNumber: 1,
      action: "SELL",
      side: "CE",
      strikeMethod: "ATM",
      strikeDistance: 0,
      expiry: "WEEKLY",
      quantity: 1,
      lotRatio: 1,
      hedgeEnabled: false,
      adjustmentAllowed: true,
      independentStop: false,
      independentExit: false,
      enabled: true,
    },
  ];
  strategy.entryRules.groups = [
    {
      id: "g1",
      operator: "AND",
      enabled: true,
      priority: 1,
      rules: [
        { id: "r1", category: "PRICE", field: "price", operator: ">", value: 25000, label: "Above 25000" },
      ],
    },
  ];
  strategy.exit.enabled = true;
  strategy.stopLoss.enabled = true;
  strategy.stopLoss.type = "COMBINED_PREMIUM";
  strategy.stopLoss.value = 1500;
  strategy.portfolio.maxCapital = 50000;
  strategy.portfolio.maxMargin = 100000;
  strategy.position.maxPosition = 2;

  const riskPolicy = createDefaultRiskPolicy();
  riskPolicy.stopLoss = {
    ...riskPolicy.stopLoss,
    enabled: true,
    maxLossAmount: 20000,
    maxLossPercent: 15,
    pnlThreshold: -20000,
  };
  riskPolicy.adjustment = {
    ...riskPolicy.adjustment,
    enabled: true,
    permittedAdjustmentTypes: ["STRADDLE_BUY"],
    adjustmentLossThreshold: 10000,
    permittedLossRange: { minLoss: 0, maxLoss: 10000 },
    maxAdjustmentCount: 3,
    deltaAdjustmentThreshold: 0.5,
    maxDeltaExposure: 1.5,
    maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
  };
  strategy.riskPolicy = riskPolicy;

  const stage = createDefaultKavachStage(1, "STRADDLE_BUY");
  stage.trigger.delta = {
    ...stage.trigger.delta,
    enabled: true,
    upperLimit: 0.5,
    lowerLimit: -0.5,
    direction: "ABOVE",
    inclusive: true,
  };
  strategy.adjustmentPlan = createDefaultAdjustmentPlan({
    underlying: "NIFTY",
    expiryType: "WEEKLY",
    tradingSession: { start: "09:15", end: "15:30" },
    kavachMonitoringEnabled: true,
    adjustmentRulesEnabled: true,
    stages: [stage],
    configVersion: 2,
  });
  strategy.adjustmentPlan.configHash = "sha256:planhash";
  strategy.adjustments = [];
  return strategy;
}

function readyStatus(overrides: Partial<KavachAdjustmentStatusResponse> = {}): KavachAdjustmentStatusResponse {
  return {
    strategyId: "readiness-phase1-strategy",
    version: "1.2.0",
    binding: {
      strategyId: "readiness-phase1-strategy",
      strategyVersion: "1.2.0",
      configId: "cfg-1",
      configVersion: 2,
      configHash: "sha256:planhash",
      effectiveStatus: "ACTIVE",
      syncStatus: "SYNCED",
      lastError: null,
    },
    configs: [
      {
        configId: "cfg-1",
        strategyId: "readiness-phase1-strategy",
        strategyVersion: "1.2.0",
        configVersion: 2,
        configHash: "sha256:planhash",
        effectiveStatus: "ACTIVE",
      },
    ],
    alerts: [],
    executions: [
      {
        executionId: "exec-1",
        stageId: "stage-1",
        templateType: "STRADDLE_BUY",
        status: "COMPLETED",
        rejectionReason: null,
      },
    ],
    ...overrides,
  };
}

describe("Strategy Builder readiness — shared conformance vectors", () => {
  it("loads the frozen v1 fixture with weights and 12 vectors", () => {
    expect(fixture.schemaVersion).toBe("1.0");
    expect(fixture.specVersion).toBe("strategy-builder-readiness-v1");
    expect(fixture.weights).toEqual({ core: 20, risk: 20, kavach: 25, adjustments: 20, runtime: 15 });
    expect(fixture.vectors).toHaveLength(12);
  });

  for (const vector of fixture.vectors) {
    it(`matches vector: ${vector.id}`, () => {
      const result = computeBuilderReadinessScore(vector.facts);
      expect(result.score).toBe(vector.expected.score);
      expect(result.rawScore).toBe(vector.expected.rawScore);
      expect(result.scoreBand).toBe(vector.expected.scoreBand);
      expect(result.scoreLabel).toBe(vector.expected.scoreLabel);
      expect(result.scoreBreakdown).toEqual(vector.expected.scoreBreakdown);
      expect(result.capped).toBe(vector.expected.capped);
      expect(result.capReasonCode).toBe(vector.expected.capReasonCode);
      expect(result.runtimeEvidenceStatus).toBe(vector.expected.runtimeEvidenceStatus);
      expect(result.blockerCodes).toEqual(vector.expected.blockerCodes);
    });
  }

  it("does not mutate the facts input and is deterministic", () => {
    const vector = fixture.vectors[0];
    const snapshot = JSON.stringify(vector.facts);
    const first = computeBuilderReadinessScore(vector.facts);
    const second = computeBuilderReadinessScore(vector.facts);
    expect(JSON.stringify(vector.facts)).toBe(snapshot);
    expect(first).toEqual(second);
  });
});

describe("Strategy Builder readiness — facts extraction", () => {
  it("extracts complete facts for a fully configured strategy and scores 100 with ready trade evidence", () => {
    const strategy = makeCompleteStrategy();
    const evaluation = evaluateBuilderReadiness(strategy, { runtimeStatus: readyStatus() });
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
    expect(evaluation.facts.runtime).toEqual({
      evidenceStatus: "READY",
      bindingValid: true,
      successfulExecutionCount: 1,
      failedExecutionCount: 0,
      pendingExecutionCount: 0,
      openFailedAlertCount: 0,
      stoppedByStopLoss: false,
    });
    expect(evaluation.result.score).toBe(100);
    expect(evaluation.result.scoreBand).toBe("ready");
    expect(evaluation.result.capped).toBe(false);
    expect(evaluation.result.blockerCodes).toEqual([]);
  });

  it("treats missing runtime evidence as unavailable and config-only (capped at 80)", () => {
    const strategy = makeCompleteStrategy();
    const evaluation = evaluateBuilderReadiness(strategy);
    expect(evaluation.facts.runtime.evidenceStatus).toBe("UNAVAILABLE");
    expect(evaluation.runtimeEvidence.sourceAvailable).toBe(false);
    expect(evaluation.result.score).toBe(80);
    expect(evaluation.result.rawScore).toBe(85);
    expect(evaluation.result.capped).toBe(true);
    expect(evaluation.result.capReasonCode).toBe("CAP_RUNTIME_EVIDENCE_UNVERIFIED");
    expect(evaluation.result.blockerCodes).toContain("RUNTIME_EVIDENCE_UNAVAILABLE");
  });

  it("reports default draft facts honestly (no legs/name/market, Kavach disabled by default)", () => {
    const strategy = createDefaultStrategy();
    const facts = extractBuilderReadinessFacts(strategy);
    expect(facts.core.hasName).toBe(false);
    expect(facts.core.hasMarket).toBe(false);
    expect(facts.core.enabledLegCount).toBe(0);
    expect(facts.core.allEnabledLegsValid).toBe(false);
    expect(facts.kavach.planPresent).toBe(true);
    expect(facts.kavach.planValid).toBe(true);
    expect(facts.kavach.adjustmentRulesEnabled).toBe(false);
    expect(facts.kavach.enabledStageCount).toBe(0);
    expect(facts.adjustments.hasEnabledStages).toBe(false);
    expect(facts.runtime.evidenceStatus).toBe("UNAVAILABLE");
  });

  it("flags missing and invalid Kavach plans fail-closed", () => {
    const missing = makeCompleteStrategy();
    delete (missing as any).adjustmentPlan;
    const missingFacts = extractBuilderReadinessFacts(missing);
    expect(missingFacts.kavach.planPresent).toBe(false);
    expect(missingFacts.kavach.planValid).toBe(false);
    const missingResult = computeBuilderReadinessScore(missingFacts);
    expect(missingResult.blockerCodes).toContain("KAVACH_PLAN_MISSING");

    const invalid = makeCompleteStrategy();
    invalid.adjustmentPlan!.monitoring.intervalMs = 50;
    const invalidFacts = extractBuilderReadinessFacts(invalid);
    expect(invalidFacts.kavach.planPresent).toBe(true);
    expect(invalidFacts.kavach.planValid).toBe(false);
    expect(invalidFacts.kavach.monitoringConfigValid).toBe(false);
    const invalidResult = computeBuilderReadinessScore(invalidFacts);
    expect(invalidResult.blockerCodes).toContain("KAVACH_PLAN_INVALID");
    expect(invalidResult.capReasonCode).toBe("CAP_KAVACH_PLAN_INVALID");
  });

  it("flags identity mismatch and riskPolicy inconsistency", () => {
    const identityMismatch = makeCompleteStrategy();
    identityMismatch.adjustmentPlan!.underlying = "BANKNIFTY";
    const identityFacts = extractBuilderReadinessFacts(identityMismatch);
    expect(identityFacts.kavach.identityValid).toBe(false);
    expect(identityFacts.kavach.planValid).toBe(false);

    const policyMismatch = makeCompleteStrategy();
    policyMismatch.riskPolicy!.adjustment.permittedAdjustmentTypes = ["BULL_SPREAD"];
    const policyFacts = extractBuilderReadinessFacts(policyMismatch);
    expect(policyFacts.kavach.riskPolicyConsistent).toBe(false);
    expect(policyFacts.kavach.planValid).toBe(false);
  });

  it("flags adjustmentRulesEnabled with no enabled stages and explicit disabled plan", () => {
    const noStages = makeCompleteStrategy();
    noStages.adjustmentPlan = createDefaultAdjustmentPlan({
      underlying: "NIFTY",
      expiryType: "WEEKLY",
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: true,
      stages: [],
    });
    const noStagesFacts = extractBuilderReadinessFacts(noStages);
    expect(noStagesFacts.kavach.planValid).toBe(false);

    const disabled = makeCompleteStrategy();
    disabled.adjustmentPlan = createDefaultAdjustmentPlan({
      underlying: "NIFTY",
      expiryType: "WEEKLY",
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: false,
      stages: [],
    });
    const disabledFacts = extractBuilderReadinessFacts(disabled);
    expect(disabledFacts.kavach.planValid).toBe(true);
    expect(disabledFacts.kavach.adjustmentRulesEnabled).toBe(false);
    const disabledResult = computeBuilderReadinessScore(disabledFacts);
    expect(disabledResult.blockerCodes).toContain("KAVACH_RULES_DISABLED");
  });

  it("validates legacy adjustments and adjustment limits", () => {
    const invalidLegacy = makeCompleteStrategy();
    invalidLegacy.adjustments = [{ id: "adj-1", type: "UNKNOWN" as any, action: "" } as any];
    expect(extractBuilderReadinessFacts(invalidLegacy).adjustments.legacyAdjustmentsValid).toBe(false);

    const validLegacy = makeCompleteStrategy();
    validLegacy.adjustments = [
      {
        ...validLegacy.adjustments[0],
        id: "adj-1",
        name: "Legacy roll",
        type: "PRICE",
        action: "ROLL_SHORT_LEG",
        actionParameters: {},
        dependencies: [],
      } as any,
    ];
    expect(extractBuilderReadinessFacts(validLegacy).adjustments.legacyAdjustmentsValid).toBe(true);

    const noLimits = makeCompleteStrategy();
    noLimits.riskPolicy!.adjustment.adjustmentLossThreshold = 0;
    expect(extractBuilderReadinessFacts(noLimits).adjustments.adjustmentLimitsConfigured).toBe(false);
  });
});

describe("Strategy Builder readiness — read-only Kavach adjustment evidence classifier", () => {
  it("returns UNAVAILABLE for null or available:false payloads without fabricating counts", () => {
    const none = classifyKavachAdjustmentEvidence(null);
    expect(none.sourceAvailable).toBe(false);
    expect(none.facts.evidenceStatus).toBe("UNAVAILABLE");
    expect(none.facts.successfulExecutionCount).toBe(0);

    const unavailable = classifyKavachAdjustmentEvidence({
      available: false,
      reason: "KUBER_ALPHA_UNREACHABLE",
    });
    expect(unavailable.sourceAvailable).toBe(false);
    expect(unavailable.facts.evidenceStatus).toBe("UNAVAILABLE");
    expect(unavailable.reason).toBe("KUBER_ALPHA_UNREACHABLE");
  });

  it("classifies READY only with matching active binding + successful execution and no failures/pending", () => {
    const ready = classifyKavachAdjustmentEvidence(readyStatus(), {
      strategyVersion: "1.2.0",
      planConfigHash: "sha256:planhash",
    });
    expect(ready.facts).toMatchObject({
      evidenceStatus: "READY",
      bindingValid: true,
      successfulExecutionCount: 1,
      failedExecutionCount: 0,
      pendingExecutionCount: 0,
      openFailedAlertCount: 0,
      stoppedByStopLoss: false,
    });
  });

  it("classifies NOT_EXERCISED when available/binding-valid with zero executions", () => {
    const result = classifyKavachAdjustmentEvidence(
      readyStatus({ executions: [], alerts: [] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(result.facts.evidenceStatus).toBe("NOT_EXERCISED");
    expect(result.facts.bindingValid).toBe(true);
    expect(result.executionCount).toBe(0);
  });

  it("classifies FAILED for failed/partial executions or failed alerts", () => {
    const failedExec = classifyKavachAdjustmentEvidence(
      readyStatus({ executions: [{ executionId: "e1", status: "REJECTED" }] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(failedExec.facts.evidenceStatus).toBe("FAILED");
    expect(failedExec.facts.failedExecutionCount).toBe(1);

    const partial = classifyKavachAdjustmentEvidence(
      readyStatus({ executions: [{ executionId: "e2", status: "PARTIAL", partialFill: true }] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(partial.facts.evidenceStatus).toBe("FAILED");

    const failedAlert = classifyKavachAdjustmentEvidence(
      readyStatus({ alerts: [{ alertId: "a1", processingStatus: "FAILED" }] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(failedAlert.facts.evidenceStatus).toBe("FAILED");
    expect(failedAlert.facts.openFailedAlertCount).toBe(1);
  });

  it("classifies ATTENTION for pending executions/alerts, missing or stale binding, or no successful execution", () => {
    const pendingExec = classifyKavachAdjustmentEvidence(
      readyStatus({ executions: [{ executionId: "e1", status: "PROCESSING" }] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(pendingExec.facts.evidenceStatus).toBe("ATTENTION");
    expect(pendingExec.facts.pendingExecutionCount).toBe(1);

    const pendingAlert = classifyKavachAdjustmentEvidence(
      readyStatus({ alerts: [{ alertId: "a1", processingStatus: "ACCEPTED" }] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(pendingAlert.facts.evidenceStatus).toBe("ATTENTION");
    expect(pendingAlert.pendingAlertCount).toBe(1);

    const disabledBinding = classifyKavachAdjustmentEvidence(
      readyStatus({
        binding: { ...readyStatus().binding, effectiveStatus: "DISABLED" },
      }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(disabledBinding.facts.bindingValid).toBe(false);
    expect(disabledBinding.facts.evidenceStatus).toBe("ATTENTION");

    const wrongVersion = classifyKavachAdjustmentEvidence(readyStatus(), {
      strategyVersion: "9.9.9",
      planConfigHash: "sha256:planhash",
    });
    expect(wrongVersion.facts.bindingValid).toBe(false);
    expect(wrongVersion.facts.evidenceStatus).toBe("ATTENTION");

    const hashMismatch = classifyKavachAdjustmentEvidence(readyStatus(), {
      strategyVersion: "1.2.0",
      planConfigHash: "sha256:different",
    });
    expect(hashMismatch.facts.bindingValid).toBe(false);
    expect(hashMismatch.facts.evidenceStatus).toBe("ATTENTION");

    const failedBindingWithError = classifyKavachAdjustmentEvidence(
      readyStatus({ binding: { ...readyStatus().binding, lastError: "sync error" } }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(failedBindingWithError.facts.bindingValid).toBe(false);
  });

  it("treats stop-loss stopped executions as neutral/informational (never adjustment success)", () => {
    const stopped = classifyKavachAdjustmentEvidence(
      readyStatus({ executions: [{ executionId: "e1", status: "STOPPED_BY_STOP_LOSS" }] }),
      { strategyVersion: "1.2.0", planConfigHash: "sha256:planhash" },
    );
    expect(stopped.facts.stoppedByStopLoss).toBe(true);
    expect(stopped.facts.failedExecutionCount).toBe(0);
    expect(stopped.facts.successfulExecutionCount).toBe(0);
    expect(stopped.facts.evidenceStatus).toBe("ATTENTION");
  });
});

describe("buildBuilderSummary exposes Builder readiness", () => {
  it("includes readiness in the existing summary without changing the 7 configuration checks", () => {
    const strategy = makeCompleteStrategy();
    const summary = buildBuilderSummary(strategy, {
      saved: true,
      runtimeStatus: readyStatus(),
    });
    expect(summary.totalChecks).toBe(7);
    expect(summary.completedChecks).toBeGreaterThanOrEqual(6);
    expect(summary.readiness.score).toBe(100);
    expect(summary.readiness.scoreBand).toBe("ready");
    expect(summary.readiness.runtimeEvidenceStatus).toBe("READY");
  });

  it("defaults to config-only readiness when no runtime status is supplied", () => {
    const strategy = makeCompleteStrategy();
    const summary = buildBuilderSummary(strategy, { saved: true });
    expect(summary.readiness.runtimeEvidenceStatus).toBe("UNAVAILABLE");
    expect(summary.readiness.score).toBe(80);
    expect(summary.readiness.capped).toBe(true);
  });
});
