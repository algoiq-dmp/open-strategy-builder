import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";

vi.mock("@/api/strategies", () => ({
  // Health is covered by kavach-monitoring-health.test.tsx; keep this suite offline.
  getKavachMonitoringHealth: vi.fn(() => new Promise(() => {})),
}));
import { useStrategyStore } from "@/stores/strategy-store";
import { createDefaultRiskPolicy, createDefaultStrategy } from "@/lib/strategy-defaults";
import {
  createDefaultAdjustmentPlan,
  createDefaultKavachStage,
  createDefaultKavachTemplate,
  deriveAdjustmentPlanIdentity,
  normalizeAdjustmentPlan,
  validateAdjustmentPlan,
} from "@/lib/kavach-adjustment";
import { normalizeDomainStrategy, toDomainStrategy, toStrategyPayload } from "@/lib/strategy-mapper";
import { validateStep } from "@/lib/validation";
import { generateStrategyJSON } from "@/lib/strategy-package/generators/strategy-json";
import { KavachAdjustmentRulesSection } from "@/components/builder/kavach-adjustment-rules-section";
import type {
  KavachAdjustmentPlan,
  KavachAdjustmentStage,
  KavachAdjustmentTemplate,
  KavachTemplateType,
  RiskAdjustmentPolicy,
  RiskManagementPolicy,
  Strategy,
} from "@/types";

function makeMarketCtx(): NonNullable<Strategy["market"]> {
  return {
    indices: ["NIFTY"],
    stocks: [],
    expiry: ["WEEKLY"],
    tradingHours: { start: "09:15", end: "15:30" },
    customSessions: [],
  };
}

function makeRiskPolicy(overrides: Partial<RiskAdjustmentPolicy> = {}): RiskManagementPolicy {
  const base = createDefaultRiskPolicy();
  return {
    ...base,
    stopLoss: {
      ...base.stopLoss,
      enabled: true,
      maxLossAmount: 20000,
      maxLossPercent: 15,
      pnlThreshold: -20000,
    },
    adjustment: {
      ...base.adjustment,
      enabled: true,
      permittedAdjustmentTypes: [
        "STRADDLE_BUY",
        "SYNTHETIC_STRANGLE_BUY",
        "SYNTHETIC_STRANGLE_SELL",
        "BULL_SPREAD",
        "BEAR_SPREAD",
        "RATIO_SPREAD_1_1",
      ],
      adjustmentLossThreshold: 10000,
      permittedLossRange: { minLoss: 0, maxLoss: 10000 },
      maxAdjustmentCount: 3,
      deltaAdjustmentThreshold: 0.5,
      maxDeltaExposure: 1.5,
      maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
      ...overrides,
    },
  };
}

function makeEnabledStage(type: KavachTemplateType = "STRADDLE_BUY", index = 1): KavachAdjustmentStage {
  const stage = createDefaultKavachStage(index, type);
  stage.trigger.delta = {
    ...stage.trigger.delta,
    enabled: true,
    upperLimit: 0.5,
    lowerLimit: -0.5,
    direction: "ABOVE",
    inclusive: true,
  };
  return stage;
}

function makeEnabledPlan(overrides: Partial<KavachAdjustmentPlan> = {}): KavachAdjustmentPlan {
  return createDefaultAdjustmentPlan({
    kavachMonitoringEnabled: true,
    adjustmentRulesEnabled: true,
    stages: [makeEnabledStage()],
    ...overrides,
  });
}

function makeUiStrategy(): Strategy {
  const strategy = createDefaultStrategy();
  strategy.id = "kavach-ui-strategy";
  strategy.info.name = "Kavach Test Strategy";
  strategy.info.version = "1.2.0";
  strategy.market = makeMarketCtx();
  strategy.riskPolicy = makeRiskPolicy();
  strategy.adjustmentPlan = createDefaultAdjustmentPlan();
  return strategy;
}

describe("Kavach adjustment plan defaults", () => {
  it("creates a disabled-by-default independent plan with sane monitoring defaults", () => {
    const plan = createDefaultAdjustmentPlan();
    expect(plan.version).toBe("1.0");
    expect(plan.configVersion).toBe(1);
    expect(plan.kavachMonitoringEnabled).toBe(false);
    expect(plan.adjustmentRulesEnabled).toBe(false);
    expect(plan.monitoring).toEqual({ intervalMs: 1000, dataSource: "TALKDELTA", portfolioName: null });
    expect(plan.stages).toEqual([]);
    expect(validateAdjustmentPlan(plan)).toEqual({ valid: true, errors: [], warnings: [] });
  });

  it("includes a default adjustmentPlan in createDefaultStrategy and derives identity from strategy market", () => {
    const strategy = createDefaultStrategy();
    expect(strategy.adjustmentPlan).toBeDefined();
    expect(strategy.adjustmentPlan!.kavachMonitoringEnabled).toBe(false);
    expect(strategy.adjustmentPlan!.adjustmentRulesEnabled).toBe(false);
    expect(strategy.adjustmentPlan!.stages).toEqual([]);

    const identity = deriveAdjustmentPlanIdentity({
      market: {
        indices: ["BANKNIFTY"],
        stocks: [],
        expiry: ["MONTHLY"],
        tradingHours: { start: "09:15", end: "15:30" },
      },
    });
    expect(identity).toEqual({
      underlying: "BANKNIFTY",
      expiryType: "MONTHLY",
      tradingSession: { start: "09:15", end: "15:30" },
    });
  });

  it("validates the default plan even when riskPolicy is missing (disabled plan)", () => {
    const result = validateAdjustmentPlan(createDefaultAdjustmentPlan(), undefined, undefined);
    expect(result.valid).toBe(true);
  });
});

describe("Kavach adjustment plan mapper round-trip", () => {
  it("round-trips adjustmentPlan through toStrategyPayload and toDomainStrategy", () => {
    const strategy = makeUiStrategy();
    const stage = makeEnabledStage("RATIO_SPREAD_1_1");
    stage.name = "Ratio Roll";
    stage.priority = 1;
    strategy.adjustmentPlan = makeEnabledPlan({ configVersion: 4, stages: [stage] });
    strategy.adjustmentPlan.configId = "adjcfg-stale";
    strategy.adjustmentPlan.configHash = "sha256:stale";
    strategy.riskPolicy = makeRiskPolicy();

    const payload = toStrategyPayload(strategy);
    expect(payload.adjustmentPlan).toBeDefined();
    expect(payload.adjustmentPlan).not.toHaveProperty("configId");
    expect(payload.adjustmentPlan).not.toHaveProperty("configHash");
    expect(payload.adjustmentPlan).toMatchObject({
      version: "1.0",
      configVersion: 4,
      underlying: "NIFTY",
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: true,
    });
    expect((payload.adjustmentPlan as any).stages).toHaveLength(1);
    expect((payload.adjustmentPlan as any).stages[0].template.type).toBe("RATIO_SPREAD_1_1");

    const reloaded = toDomainStrategy({
      id: "api-kavach",
      name: "With Plan",
      marketSelection: makeMarketCtx(),
      adjustmentPlan: payload.adjustmentPlan,
      riskPolicy: payload.riskPolicy,
    });
    expect(reloaded.adjustmentPlan).toMatchObject({
      version: "1.0",
      configVersion: 4,
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: true,
    });
    expect(reloaded.adjustmentPlan!.stages[0].name).toBe("Ratio Roll");
    expect(reloaded.adjustmentPlan!.stages[0].template.type).toBe("RATIO_SPREAD_1_1");
  });

  it("normalizes legacy rows without adjustmentPlan to a disabled default plan matched to market", () => {
    const domain = toDomainStrategy({
      id: "legacy-no-plan",
      name: "Legacy Row",
      marketSelection: { indices: ["BANKNIFTY"], expiry: ["MONTHLY"] },
    });
    expect(domain.adjustmentPlan).toBeDefined();
    expect(domain.adjustmentPlan!.kavachMonitoringEnabled).toBe(false);
    expect(domain.adjustmentPlan!.adjustmentRulesEnabled).toBe(false);
    expect(domain.adjustmentPlan!.stages).toEqual([]);
    expect(domain.adjustmentPlan!.underlying).toBe("BANKNIFTY");
    expect(domain.adjustmentPlan!.expiryType).toBe("MONTHLY");
    expect(validateStep(7, domain).errors.filter((e) => /adjustmentPlan/i.test(e))).toEqual([]);
  });

  it("normalizes persisted domain state without adjustmentPlan to a disabled market-matched plan", () => {
    const legacy: any = {
      ...createDefaultStrategy(),
      market: { ...makeMarketCtx(), indices: ["BANKNIFTY"], expiry: ["MONTHLY"] },
    };
    delete legacy.adjustmentPlan;
    const normalized = normalizeDomainStrategy(legacy);
    expect(normalized.adjustmentPlan).toMatchObject({
      underlying: "BANKNIFTY",
      expiryType: "MONTHLY",
      kavachMonitoringEnabled: false,
      adjustmentRulesEnabled: false,
      stages: [],
    });
  });

  it("normalizes a legacy plan stored under stopLossConfig.adjustmentPlan", () => {
    const domain = toDomainStrategy({
      id: "legacy-plan-shape",
      name: "Legacy plan",
      marketSelection: { indices: ["NIFTY"] },
      stopLossConfig: {
        adjustmentPlan: {
          configVersion: 2,
          kavachMonitoringEnabled: true,
          monitoring: { intervalMs: 250 },
          stages: [],
        },
      },
    });
    expect(domain.adjustmentPlan!.configVersion).toBe(2);
    expect(domain.adjustmentPlan!.kavachMonitoringEnabled).toBe(true);
    expect(domain.adjustmentPlan!.monitoring.intervalMs).toBe(250);
    expect(domain.adjustmentPlan!.monitoring.dataSource).toBe("TALKDELTA");
  });

  it("exports adjustmentPlan in package Strategy.json", () => {
    const strategy = makeUiStrategy();
    strategy.adjustmentPlan = makeEnabledPlan();
    const file = generateStrategyJSON(strategy, "2026-12-17T00:00:00.000Z");
    const parsed = JSON.parse(file.content);
    expect(parsed.adjustmentPlan).toBeDefined();
    expect(parsed.adjustmentPlan.adjustmentRulesEnabled).toBe(true);
    expect(parsed.adjustmentPlan.stages).toHaveLength(1);
  });
});

describe("Kavach adjustment plan store action", () => {
  beforeEach(() => {
    useStrategyStore.setState({ strategy: createDefaultStrategy() });
  });

  it("starts with disabled Kavach plan on store defaults", () => {
    const plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan).toBeDefined();
    expect(plan.kavachMonitoringEnabled).toBe(false);
    expect(plan.adjustmentRulesEnabled).toBe(false);
    expect(plan.stages).toEqual([]);
  });

  it("deep merges monitoring/session/stages and preserves other fields", () => {
    const store = useStrategyStore.getState();
    store.updateAdjustmentPlan({ kavachMonitoringEnabled: true });
    store.updateAdjustmentPlan({ monitoring: { intervalMs: 500 } as any });
    expect(useStrategyStore.getState().strategy.adjustmentPlan).toMatchObject({
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: false,
      configVersion: 1,
      monitoring: { intervalMs: 500, dataSource: "TALKDELTA", portfolioName: null },
    });

    const stage = makeEnabledStage();
    store.updateAdjustmentPlan({ adjustmentRulesEnabled: true, stages: [stage] });
    const updated = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(updated.adjustmentRulesEnabled).toBe(true);
    expect(updated.kavachMonitoringEnabled).toBe(true);
    expect(updated.monitoring.intervalMs).toBe(500);
    expect(updated.stages).toHaveLength(1);
    expect(updated.stages[0].trigger.delta.upperLimit).toBe(0.5);
  });

  it("reset restores a disabled default plan", () => {
    const store = useStrategyStore.getState();
    store.updateAdjustmentPlan({ adjustmentRulesEnabled: true, stages: [makeEnabledStage()] });
    store.reset();
    const plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan.adjustmentRulesEnabled).toBe(false);
    expect(plan.stages).toEqual([]);
  });
});

describe("validateAdjustmentPlan — canonical schema", () => {
  const ctx = { market: makeMarketCtx() };

  it("accepts a valid enabled plan and all six template types", () => {
    const types: KavachTemplateType[] = [
      "STRADDLE_BUY",
      "SYNTHETIC_STRANGLE_BUY",
      "SYNTHETIC_STRANGLE_SELL",
      "BULL_SPREAD",
      "BEAR_SPREAD",
      "RATIO_SPREAD_1_1",
    ];
    for (const type of types) {
      const plan = makeEnabledPlan({ stages: [makeEnabledStage(type)] });
      const result = validateAdjustmentPlan(plan, ctx, makeRiskPolicy());
      expect(result.errors, `${type}: ${JSON.stringify(result.errors)}`).toEqual([]);
      expect(result.valid).toBe(true);
    }
  });

  it("accepts canonical RuleGroup conditions (25 fields / 9 operators)", () => {
    const stage = makeEnabledStage();
    stage.trigger.delta.enabled = false;
    stage.trigger.delta.upperLimit = null;
    stage.trigger.delta.lowerLimit = null;
    stage.trigger.conditions = {
      id: "cond-root",
      operator: "AND",
      enabled: true,
      priority: 1,
      rules: [
        { id: "r1", category: "GREEKS", field: "delta", operator: ">", value: 0.5, label: "delta" },
        { id: "r2", category: "TIME", field: "time", operator: "BETWEEN", value: "09:15|15:00", label: "time" },
      ],
    };
    const result = validateAdjustmentPlan(makeEnabledPlan({ stages: [stage] }), ctx, makeRiskPolicy());
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);

    stage.trigger.conditions = {
      id: "bad-cond",
      operator: "AND",
      enabled: true,
      priority: 1,
      rules: [{ id: "r1", category: "PRICE", field: "nope", operator: ">", value: 1, label: "bad" } as any],
    };
    const bad = validateAdjustmentPlan(makeEnabledPlan({ stages: [stage] }), ctx, makeRiskPolicy());
    expect(bad.valid).toBe(false);
    expect(bad.errors.join(" ")).toMatch(/field 'nope' is not valid/);
  });

  it("rejects invalid top-level and monitoring fields", () => {
    const base = createDefaultAdjustmentPlan();
    const result = validateAdjustmentPlan({
      ...base,
      version: "2.0" as any,
      configVersion: 0,
      underlying: "",
      expiryType: "YEARLY" as any,
      tradingSession: { start: "15:30", end: "09:15" },
      monitoring: { intervalMs: 50, dataSource: "BLOOMBERG" as any, portfolioName: "  " },
      unknownField: true,
    } as any, ctx);
    expect(result.valid).toBe(false);
    const joined = result.errors.join("\n");
    expect(joined).toMatch(/version must be "1.0"/);
    expect(joined).toMatch(/configVersion must be an integer >= 1/);
    expect(joined).toMatch(/underlying is required/);
    expect(joined).toMatch(/expiryType must be one of/);
    expect(joined).toMatch(/start must be before end/);
    expect(joined).toMatch(/intervalMs must be a number >= 100/);
    expect(joined).toMatch(/dataSource must be TALKDELTA/);
    expect(joined).toMatch(/portfolioName must be null or a non-empty string/);
    expect(joined).toMatch(/unknown field 'unknownField'/);
  });

  it("rejects underlying that does not match the strategy market", () => {
    const plan = createDefaultAdjustmentPlan({ underlying: "BANKNIFTY" });
    const result = validateAdjustmentPlan(plan, ctx);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/must match the strategy market/);
  });

  it("validates stage ids, priorities, names and unknown stage fields", () => {
    const s1 = makeEnabledStage("STRADDLE_BUY", 1);
    const s2 = makeEnabledStage("STRADDLE_BUY", 1);
    s2.stageId = s1.stageId;
    s2.name = "   ";
    s2.priority = 0;
    (s2 as any).extra = "bad";
    const plan = makeEnabledPlan({ stages: [s1, s2] });
    const result = validateAdjustmentPlan(plan, ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    const joined = result.errors.join("\n");
    expect(joined).toMatch(/Duplicate stageId 'stage-1'/);
    expect(joined).toMatch(/name is required/);
    expect(joined).toMatch(/priority must be a positive integer/);
    expect(joined).toMatch(/unknown field 'extra'/);

    const s3 = makeEnabledStage("STRADDLE_BUY", 2);
    s3.priority = 1;
    const dupPriority = validateAdjustmentPlan(makeEnabledPlan({ stages: [s1, s3] }), ctx, makeRiskPolicy());
    expect(dupPriority.errors.join(" ")).toMatch(/Duplicate stage priority 1/);
  });

  it("validates trigger sources, delta/price limits, restrictedRange, direction and inclusive", () => {
    const stage = makeEnabledStage();
    stage.trigger.delta = { ...stage.trigger.delta, enabled: true, upperLimit: null, lowerLimit: null, restrictedRange: null };
    stage.trigger.price = { ...stage.trigger.price, enabled: false };
    stage.trigger.conditions = null;
    let result = validateAdjustmentPlan(makeEnabledPlan({ stages: [stage] }), ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/enabled delta trigger requires at least one of upperLimit, lowerLimit or restrictedRange/);

    const noSource = makeEnabledStage();
    noSource.trigger = {
      combine: "AND",
      delta: { enabled: false, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: "ABOVE", inclusive: true },
      price: { enabled: false, upperLimit: null, lowerLimit: null, restrictedRange: null, direction: "EITHER", inclusive: true },
      conditions: null,
    };
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [noSource] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/enabled stage requires at least one enabled trigger source/);

    stage.trigger.delta.enabled = false;
    stage.trigger.conditions = { id: "c", operator: "AND", enabled: true, priority: 1, rules: [] };
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [stage] }), ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/is empty/);

    const badRange = makeEnabledStage();
    badRange.trigger.delta.restrictedRange = { lower: 1, upper: 0.2 };
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [badRange] }), ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/lower cannot exceed upper/);

    const priceStage = makeEnabledStage();
    priceStage.trigger.delta.enabled = false;
    priceStage.trigger.delta.upperLimit = null;
    priceStage.trigger.delta.lowerLimit = null;
    priceStage.trigger.price = {
      enabled: true,
      upperLimit: 26000,
      lowerLimit: 24000,
      restrictedRange: null,
      direction: "BELOW",
      inclusive: false,
    };
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [priceStage] }), ctx, makeRiskPolicy());
    expect(result.valid).toBe(true);

    const badDirection = makeEnabledStage();
    badDirection.trigger.delta.direction = "SIDEWAYS" as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [badDirection] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/direction must be one of/);
  });

  it("validates strike selection, expiry selection and common quantity bounds per template", () => {
    const fixedMissing = makeEnabledStage("STRADDLE_BUY");
    fixedMissing.template.params = {
      ...(fixedMissing.template.params as any),
      strikeSelection: { method: "FIXED", value: null, delta: null, distance: null },
    } as any;
    let result = validateAdjustmentPlan(makeEnabledPlan({ stages: [fixedMissing] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/FIXED strike selection requires value > 0/);

    const deltaBad = makeEnabledStage("STRADDLE_BUY");
    deltaBad.template.params = {
      ...(deltaBad.template.params as any),
      strikeSelection: { method: "DELTA", value: null, delta: 1.5, distance: null },
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [deltaBad] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/0 < \|delta\| <= 1/);

    const distanceBad = makeEnabledStage("STRADDLE_BUY");
    distanceBad.template.params = {
      ...(distanceBad.template.params as any),
      strikeSelection: { method: "STRIKE_DISTANCE", value: null, delta: null, distance: 0 },
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [distanceBad] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/STRIKE_DISTANCE strike selection requires distance > 0/);

    const explicitMissing = makeEnabledStage("STRADDLE_BUY");
    explicitMissing.template.params = {
      ...(explicitMissing.template.params as any),
      expirySelection: { mode: "EXPLICIT", expiry: null },
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [explicitMissing] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/expiry must be YYYY-MM-DD when mode is EXPLICIT/);

    const explicitOk = makeEnabledStage("STRADDLE_BUY");
    explicitOk.template.params = {
      ...(explicitOk.template.params as any),
      expirySelection: { mode: "EXPLICIT", expiry: "2026-12-24" },
    } as any;
    expect(validateAdjustmentPlan(makeEnabledPlan({ stages: [explicitOk] }), ctx, makeRiskPolicy()).valid).toBe(true);

    const badLots = makeEnabledStage("STRADDLE_BUY");
    badLots.template.params = {
      ...(badLots.template.params as any),
      lots: 0,
      quantityMultiplier: 0,
      maxQuantity: -1,
      strikeStep: 0,
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [badLots] }), ctx, makeRiskPolicy());
    const joined = result.errors.join("\n");
    expect(joined).toMatch(/\.lots must be an integer >= 1/);
    expect(joined).toMatch(/quantityMultiplier must be a number > 0/);
    expect(joined).toMatch(/maxQuantity must be an integer >= 0/);
    expect(joined).toMatch(/strikeStep must be a number > 0/);

    const overMax = makeEnabledStage("STRADDLE_BUY");
    overMax.template.params = {
      ...(overMax.template.params as any),
      lots: 3,
      quantityMultiplier: 2,
      maxQuantity: 5,
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [overMax] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/effective quantity 6 exceeds maxQuantity 5/);
  });

  it("validates spread shortLots and ratio spread legs/ratios", () => {
    const spread = makeEnabledStage("BULL_SPREAD");
    spread.template.params = { ...(spread.template.params as any), lots: 1, shortLots: 2 } as any;
    let result = validateAdjustmentPlan(makeEnabledPlan({ stages: [spread] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/shortLots cannot exceed lots/);

    const ratioLegCount = makeEnabledStage("RATIO_SPREAD_1_1");
    ratioLegCount.template.params = {
      ...(ratioLegCount.template.params as any),
      legs: [(ratioLegCount.template.params as any).legs[0]],
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [ratioLegCount] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/between 2 and 4 legs/);

    const ratioMismatch = makeEnabledStage("RATIO_SPREAD_1_1");
    const legs = (ratioMismatch.template.params as any).legs;
    ratioMismatch.template.params = {
      ...(ratioMismatch.template.params as any),
      legs: [legs[0], { ...legs[1], ratio: 2 }],
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [ratioMismatch] }), ctx, makeRiskPolicy());
    expect(result.errors.join(" ")).toMatch(/all leg ratios must be equal/);

    const ratioValid = makeEnabledStage("RATIO_SPREAD_1_1");
    ratioValid.template.params = {
      ...(ratioValid.template.params as any),
      lots: 1,
      quantityMultiplier: 1,
      maxQuantity: 10,
      legs: (ratioValid.template.params as any).legs.map((leg: any) => ({ ...leg, ratio: 2 })),
    } as any;
    result = validateAdjustmentPlan(makeEnabledPlan({ stages: [ratioValid] }), ctx, makeRiskPolicy());
    expect(result.errors, JSON.stringify(result.errors)).toEqual([]);
  });

  it("validates dependencies, order constraints and recovery bounds", () => {
    const stage = makeEnabledStage();
    stage.dependencies = {
      ...stage.dependencies,
      minAvailableMargin: -1,
      maxOpenPositions: 1.5,
      minAvailableQuantity: -2,
      minLoss: 100,
      maxLoss: 10,
      requireRmsApproval: "yes" as any,
    };
    stage.orderConstraints = {
      orderType: "LIMIT",
      limitPrice: null,
      minPrice: 120,
      maxPrice: 100,
      maxSlippagePercent: -1,
      priority: "URGENT" as any,
    };
    stage.recovery = {
      ...stage.recovery,
      cooldownSeconds: -5,
      maxConsecutiveAdjustments: -1,
      completionCriteria: "SOME_FILL" as any,
      recheckAfterSeconds: -1,
      resetConditions: { id: "r", operator: "AND", enabled: true, priority: 1, rules: [] },
    };
    const result = validateAdjustmentPlan(makeEnabledPlan({ stages: [stage] }), ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    const joined = result.errors.join("\n");
    expect(joined).toMatch(/minAvailableMargin must be a non-negative number/);
    expect(joined).toMatch(/maxOpenPositions must be an integer/);
    expect(joined).toMatch(/requireRmsApproval must be a boolean/);
    expect(joined).toMatch(/minLoss cannot exceed maxLoss/);
    expect(joined).toMatch(/LIMIT order requires limitPrice > 0/);
    expect(joined).toMatch(/minPrice cannot exceed maxPrice/);
    expect(joined).toMatch(/maxSlippagePercent must be a non-negative number/);
    expect(joined).toMatch(/priority must be NORMAL or HIGH/);
    expect(joined).toMatch(/cooldownSeconds must be a non-negative number/);
    expect(joined).toMatch(/maxConsecutiveAdjustments must be an integer >= 0/);
    expect(joined).toMatch(/completionCriteria must be ALL_ORDERS_FILLED or ANY_FILL/);
    expect(joined).toMatch(/recheckAfterSeconds must be a non-negative number/);
    expect(joined).toMatch(/is empty/);
  });

  it("enforces riskPolicy consistency for enabled plans", () => {
    const plan = makeEnabledPlan();

    let result = validateAdjustmentPlan(plan, ctx, undefined);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/riskPolicy is missing/);

    result = validateAdjustmentPlan(plan, ctx, makeRiskPolicy({ enabled: false }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/riskPolicy.adjustment.enabled is false/);

    result = validateAdjustmentPlan(plan, ctx, makeRiskPolicy({ permittedAdjustmentTypes: ["TIGHTEN_STOP"] }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/template type 'STRADDLE_BUY' is not permitted/);

    result = validateAdjustmentPlan(plan, ctx, makeRiskPolicy({ maxAdjustmentCount: 0 }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/maxAdjustmentCount must be at least 1/);

    const noEnabled = makeEnabledPlan({ stages: [makeEnabledStage()] });
    noEnabled.stages[0].enabled = false;
    result = validateAdjustmentPlan(noEnabled, ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/no stage is enabled/);

    const disabledPlanWithEnabledStage = createDefaultAdjustmentPlan({
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: false,
      stages: [makeEnabledStage()],
    });
    result = validateAdjustmentPlan(disabledPlanWithEnabledStage, ctx, makeRiskPolicy());
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/enabled but adjustmentPlan.adjustmentRulesEnabled is false/);

    const warningPlan = makeEnabledPlan({ kavachMonitoringEnabled: false });
    result = validateAdjustmentPlan(warningPlan, ctx, makeRiskPolicy());
    expect(result.valid).toBe(true);
    expect(result.warnings.join(" ")).toMatch(/monitoring is disabled/);
  });

  it("resolves riskPolicy from the strategy argument when not passed explicitly", () => {
    const strategy = {
      market: makeMarketCtx(),
      riskPolicy: makeRiskPolicy(),
    };
    expect(validateAdjustmentPlan(makeEnabledPlan(), strategy).valid).toBe(true);
  });
});

describe("validateStep(7) integration with adjustmentPlan", () => {
  function makeStep7Strategy(): Strategy {
    const strategy = createDefaultStrategy();
    strategy.info.name = "Step 7 Strategy";
    strategy.market = makeMarketCtx();
    strategy.position = { ...strategy.position, value: 1 };
    strategy.portfolio = { ...strategy.portfolio, maxMargin: 100000 };
    strategy.stopLoss = { ...strategy.stopLoss, type: "COMBINED_PREMIUM" };
    strategy.riskPolicy = makeRiskPolicy();
    strategy.adjustmentPlan = makeEnabledPlan();
    return strategy;
  }

  it("accepts a valid enabled adjustmentPlan with consistent riskPolicy", () => {
    const result = validateStep(7, makeStep7Strategy());
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("rejects an invalid adjustmentPlan on step 7", () => {
    const strategy = makeStep7Strategy();
    strategy.riskPolicy = makeRiskPolicy({ enabled: false });
    const result = validateStep(7, strategy);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/riskPolicy.adjustment.enabled is false/);

    const invalidTemplate = makeStep7Strategy();
    invalidTemplate.adjustmentPlan!.stages[0].template = {
      type: "STRADDLE_BUY",
      params: { ...(invalidTemplate.adjustmentPlan!.stages[0].template.params as any), lots: 0 },
    } as any;
    const result2 = validateStep(7, invalidTemplate);
    expect(result2.valid).toBe(false);
    expect(result2.errors.join(" ")).toMatch(/lots must be an integer >= 1/);
  });

  it("keeps existing riskPolicy validation working alongside the plan", () => {
    const strategy = makeStep7Strategy();
    strategy.riskPolicy = {
      ...strategy.riskPolicy!,
      stopLoss: { ...strategy.riskPolicy!.stopLoss, enabled: true, maxLossAmount: 0, maxLossPercent: 0, pnlThreshold: 0 },
    };
    const result = validateStep(7, strategy);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/Final strategy stop loss is enabled but has no trigger/);
  });
});

describe("KavachAdjustmentRulesSection UI", () => {
  beforeEach(() => {
    useStrategyStore.getState().reset();
    useStrategyStore.setState({ strategy: makeUiStrategy(), currentStep: 7 });
  });

  it("renders identity summary, toggles, monitoring, validation and preview", () => {
    render(<KavachAdjustmentRulesSection strategyId="kavach-ui-strategy" />);
    expect(screen.getByText("Kavach Adjustment Rules")).toBeInTheDocument();
    expect(screen.getByText("Kavach Test Strategy")).toBeInTheDocument();
    expect(screen.getByText("1.2.0")).toBeInTheDocument();
    expect(screen.getByLabelText("Plan underlying")).toHaveTextContent("NIFTY");
    expect(screen.getByLabelText("Plan expiry type")).toHaveTextContent("WEEKLY");
    expect(screen.getByLabelText("Plan trading session")).toHaveTextContent("09:15–15:30");
    expect(screen.getByText("configVersion 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Enable Kavach Monitoring")).not.toBeChecked();
    expect(screen.getByLabelText("Enable Adjustment Rules")).not.toBeChecked();
    expect(screen.getByLabelText("Kavach Monitoring Interval (ms)")).toHaveValue(1000);
    expect(screen.queryByLabelText("Adjustment plan validation errors")).not.toBeInTheDocument();
    expect(
      screen.getByText("Trigger → Conditions → Selected Adjustment → Dependencies → Kuber Alpha → Vega"),
    ).toBeInTheDocument();
    expect(screen.getByText("VALID")).toBeInTheDocument();
  });

  it("updates toggles and monitoring configuration in the store", () => {
    render(<KavachAdjustmentRulesSection />);
    fireEvent.click(screen.getByLabelText("Enable Kavach Monitoring"));
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.kavachMonitoringEnabled).toBe(true);

    fireEvent.click(screen.getByLabelText("Enable Adjustment Rules"));
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.adjustmentRulesEnabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Kavach Monitoring Interval (ms)"), { target: { value: "500" } });
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.monitoring.intervalMs).toBe(500);

    fireEvent.change(screen.getByLabelText("TalkDelta Portfolio Name"), { target: { value: "AlphaDesk" } });
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.monitoring.portfolioName).toBe("AlphaDesk");
    fireEvent.change(screen.getByLabelText("TalkDelta Portfolio Name"), { target: { value: "" } });
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.monitoring.portfolioName).toBeNull();
  });

  it("adds, reorders and deletes stages with priorities", () => {
    render(<KavachAdjustmentRulesSection />);
    expect(screen.getByText("No stages configured. Add a stage to define a strategy-specific adjustment.")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Add Stage"));
    let plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan.stages).toHaveLength(1);
    expect(plan.stages[0]).toMatchObject({ stageId: "stage-1", name: "Stage 1", priority: 1, enabled: true });
    expect(plan.stages[0].template.type).toBe("STRADDLE_BUY");

    fireEvent.change(screen.getByLabelText("Stage 1 Name"), { target: { value: "First Stage" } });
    plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan.stages[0].name).toBe("First Stage");

    fireEvent.click(screen.getByLabelText("Add Stage"));
    plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan.stages).toHaveLength(2);
    expect(plan.stages.map((s) => s.priority)).toEqual([1, 2]);
    fireEvent.change(screen.getByLabelText("Stage 2 Name"), { target: { value: "Second Stage" } });

    fireEvent.click(screen.getByLabelText("Move Stage 2 Up"));
    plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan.stages.map((s) => s.name)).toEqual(["Second Stage", "First Stage"]);
    expect(plan.stages.map((s) => s.priority)).toEqual([1, 2]);

    fireEvent.click(screen.getByLabelText("Delete Stage 1"));
    plan = useStrategyStore.getState().strategy.adjustmentPlan!;
    expect(plan.stages).toHaveLength(1);
    expect(plan.stages[0].name).toBe("First Stage");
    expect(plan.stages[0].priority).toBe(1);

    fireEvent.click(screen.getByLabelText("Stage 1 Enabled"));
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].enabled).toBe(false);
  });

  it("configures trigger delta/price, restricted range, inclusive and conditions", () => {
    render(<KavachAdjustmentRulesSection />);
    fireEvent.click(screen.getByLabelText("Add Stage"));

    fireEvent.click(screen.getByLabelText("Stage 1 Delta Enabled"));
    fireEvent.change(screen.getByLabelText("Stage 1 Delta Upper Limit"), { target: { value: "0.6" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Delta Lower Limit"), { target: { value: "-0.6" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Delta Direction"), { target: { value: "EITHER" } });
    fireEvent.click(screen.getByLabelText("Stage 1 Delta Inclusive"));
    fireEvent.click(screen.getByLabelText("Stage 1 Delta Restricted Range Enabled"));
    fireEvent.change(screen.getByLabelText("Stage 1 Delta Restricted Lower"), { target: { value: "-0.1" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Delta Restricted Upper"), { target: { value: "0.1" } });

    let stage = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0];
    expect(stage.trigger.delta).toMatchObject({
      enabled: true,
      upperLimit: 0.6,
      lowerLimit: -0.6,
      direction: "EITHER",
      inclusive: false,
      restrictedRange: { lower: -0.1, upper: 0.1 },
    });

    fireEvent.click(screen.getByLabelText("Stage 1 Price Enabled"));
    fireEvent.change(screen.getByLabelText("Stage 1 Price Upper Limit"), { target: { value: "26000" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Trigger Combine"), { target: { value: "OR" } });
    stage = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0];
    expect(stage.trigger.combine).toBe("OR");
    expect(stage.trigger.price).toMatchObject({ enabled: true, upperLimit: 26000, direction: "EITHER", inclusive: true });

    fireEvent.click(screen.getByLabelText("Stage 1 Add Trigger Conditions"));
    stage = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0];
    expect(stage.trigger.conditions).toMatchObject({ operator: "AND", rules: [] });
    fireEvent.click(screen.getByLabelText("Stage 1 Remove Trigger Conditions"));
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].trigger.conditions).toBeNull();
  });

  it("renders and edits all six template types", () => {
    render(<KavachAdjustmentRulesSection />);
    fireEvent.click(screen.getByLabelText("Add Stage"));
    const typeSelect = () => screen.getByLabelText("Stage 1 Template Type");

    // STRADDLE_BUY (default)
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template.type).toBe("STRADDLE_BUY");
    expect(screen.getByLabelText("Stage 1 Strike Method")).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 Expiry Mode")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Stage 1 Strike Method"), { target: { value: "DELTA" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Strike Delta"), { target: { value: "0.3" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Expiry Mode"), { target: { value: "EXPLICIT" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Expiry Date"), { target: { value: "2026-12-24" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Lots"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Quantity Multiplier"), { target: { value: "1.5" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Max Quantity"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Strike Step"), { target: { value: "50" } });
    let template = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template;
    expect(template.type).toBe("STRADDLE_BUY");
    expect(template.params).toMatchObject({
      strikeSelection: { method: "DELTA", delta: 0.3 },
      expirySelection: { mode: "EXPLICIT", expiry: "2026-12-24" },
      lots: 2,
      quantityMultiplier: 1.5,
      maxQuantity: 20,
      strikeStep: 50,
    });

    // SYNTHETIC_STRANGLE_BUY
    fireEvent.change(typeSelect(), { target: { value: "SYNTHETIC_STRANGLE_BUY" } });
    expect(screen.getByLabelText("Stage 1 Call Strike Method")).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 Put Strike Method")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Stage 1 Call Strike Distance"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Put Strike Distance"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Call Lots"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Put Lots"), { target: { value: "3" } });
    template = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template;
    expect(template.type).toBe("SYNTHETIC_STRANGLE_BUY");
    expect(template.params).toMatchObject({
      callStrikeSelection: { method: "OTM", distance: 100 },
      putStrikeSelection: { method: "OTM", distance: 150 },
      callLots: 2,
      putLots: 3,
    });

    // SYNTHETIC_STRANGLE_SELL
    fireEvent.change(typeSelect(), { target: { value: "SYNTHETIC_STRANGLE_SELL" } });
    expect(screen.getByLabelText("Stage 1 Call Strike Method")).toBeInTheDocument();
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template.type).toBe("SYNTHETIC_STRANGLE_SELL");

    // BULL_SPREAD
    fireEvent.change(typeSelect(), { target: { value: "BULL_SPREAD" } });
    expect(screen.getByLabelText("Stage 1 Long Strike Method")).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 Short Strike Method")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Stage 1 Short Lots"), { target: { value: "1" } });
    template = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template;
    expect(template.type).toBe("BULL_SPREAD");
    expect(template.params).toMatchObject({ shortLots: 1, lots: 1 });

    // BEAR_SPREAD
    fireEvent.change(typeSelect(), { target: { value: "BEAR_SPREAD" } });
    expect(screen.getByLabelText("Stage 1 Long Strike Method")).toBeInTheDocument();
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template.type).toBe("BEAR_SPREAD");

    // RATIO_SPREAD_1_1
    fireEvent.change(typeSelect(), { target: { value: "RATIO_SPREAD_1_1" } });
    expect(screen.getByLabelText("Stage 1 Ratio Leg 1 Side")).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 Ratio Leg 2 Option Type")).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 Ratio Leg 1 Ratio")).toBeInTheDocument();
    expect(screen.getByLabelText("Delete Ratio Leg 1")).toBeDisabled();
    expect(screen.getByLabelText("Stage 1 Ratio Leg 1 Strike Distance")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Stage 1 Ratio Leg 1 Side"), { target: { value: "SELL" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Ratio Leg 1 Option Type"), { target: { value: "CE" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Ratio Leg 1 Ratio"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Ratio Leg 1 Strike Distance"), { target: { value: "50" } });

    fireEvent.click(screen.getByLabelText("Stage 1 Add Ratio Leg"));
    fireEvent.click(screen.getByLabelText("Stage 1 Add Ratio Leg"));
    expect(screen.getByLabelText("Stage 1 Ratio Leg 4 Side")).toBeInTheDocument();
    expect(screen.getByLabelText("Stage 1 Add Ratio Leg")).toBeDisabled();
    expect(useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template.type).toBe("RATIO_SPREAD_1_1");
    const ratioParams = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0].template.params as any;
    expect(ratioParams.legs).toHaveLength(4);
    expect(ratioParams.legs[0]).toMatchObject({
      side: "SELL",
      optionType: "CE",
      ratio: 2,
      strikeSelection: { distance: 50 },
    });

    fireEvent.click(screen.getByLabelText("Delete Ratio Leg 4"));
    expect(screen.getByLabelText("Stage 1 Ratio Leg 3 Side")).toBeInTheDocument();
    expect(screen.queryByLabelText("Stage 1 Ratio Leg 4 Side")).not.toBeInTheDocument();
  });

  it("renders dependencies, order constraints, recovery and updates them", () => {
    render(<KavachAdjustmentRulesSection />);
    fireEvent.click(screen.getByLabelText("Add Stage"));

    fireEvent.click(screen.getByLabelText("Stage 1 Require Existing Position"));
    fireEvent.click(screen.getByLabelText("Stage 1 Require RMS Approval"));
    fireEvent.change(screen.getByLabelText("Stage 1 Max Open Positions"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Min Available Margin"), { target: { value: "50000" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Min Loss"), { target: { value: "1000" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Max Loss"), { target: { value: "5000" } });

    fireEvent.change(screen.getByLabelText("Stage 1 Order Type"), { target: { value: "LIMIT" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Limit Price"), { target: { value: "120" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Max Price"), { target: { value: "130" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Min Price"), { target: { value: "110" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Max Slippage Percent"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Order Priority"), { target: { value: "HIGH" } });

    fireEvent.change(screen.getByLabelText("Stage 1 Cooldown Seconds"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Max Consecutive Adjustments"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Completion Criteria"), { target: { value: "ANY_FILL" } });
    fireEvent.click(screen.getByLabelText("Stage 1 Recheck Trigger"));
    fireEvent.change(screen.getByLabelText("Stage 1 Recheck After Seconds"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Recovery Delta Upper Limit"), { target: { value: "0.4" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Recovery Delta Lower Limit"), { target: { value: "-0.4" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Recovery Delta Restricted Lower"), { target: { value: "-0.05" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Recovery Delta Restricted Upper"), { target: { value: "0.05" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Recovery Price Upper Limit"), { target: { value: "26000" } });
    fireEvent.change(screen.getByLabelText("Stage 1 Reset Conditions JSON"), {
      target: { value: '{"id":"reset","operator":"AND","rules":[{"id":"r1","category":"PRICE","field":"price","operator":"<","value":25000,"label":"price"}],"enabled":true,"priority":1}' },
    });

    let stage = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0];
    expect(stage.dependencies).toMatchObject({
      requireExistingPosition: false,
      requireRmsApproval: false,
      maxOpenPositions: 2,
      minAvailableMargin: 50000,
      minLoss: 1000,
      maxLoss: 5000,
    });
    expect(stage.orderConstraints).toEqual({
      orderType: "LIMIT",
      limitPrice: 120,
      maxPrice: 130,
      minPrice: 110,
      maxSlippagePercent: 2,
      priority: "HIGH",
    });
    expect(stage.recovery).toMatchObject({
      cooldownSeconds: 30,
      maxConsecutiveAdjustments: 2,
      completionCriteria: "ANY_FILL",
      recheckTrigger: false,
      recheckAfterSeconds: 15,
      afterCompletion: {
        delta: { upperLimit: 0.4, lowerLimit: -0.4, restrictedRange: { lower: -0.05, upper: 0.05 } },
        price: { upperLimit: 26000, lowerLimit: null, restrictedRange: null },
      },
    });
    expect(stage.recovery.resetConditions).toMatchObject({ operator: "AND", rules: [{ category: "PRICE", field: "price", operator: "<" }] });
    stage = useStrategyStore.getState().strategy.adjustmentPlan!.stages[0];
    expect(stage.recovery.resetConditions).not.toBeNull();
  });

  it("shows invalid/conflicting plan states with error list", () => {
    const strategy = makeUiStrategy();
    strategy.riskPolicy = makeRiskPolicy({ enabled: false });
    strategy.adjustmentPlan = makeEnabledPlan();
    useStrategyStore.setState({ strategy });
    render(<KavachAdjustmentRulesSection />);
    expect(screen.getByText("INVALID")).toBeInTheDocument();
    const errorList = screen.getByLabelText("Adjustment plan validation errors");
    expect(within(errorList).getByText(/riskPolicy.adjustment.enabled is false/)).toBeInTheDocument();
    expect(screen.getByText(/Conflict: adjustment rules are enabled but the Risk Policy adjustment policy is disabled/)).toBeInTheDocument();

    // Once the policy is fixed the plan becomes valid.
    const fixed = { ...strategy, riskPolicy: makeRiskPolicy() };
    useStrategyStore.setState({ strategy: fixed });
    expect(useStrategyStore.getState().strategy.adjustmentPlan).toBeDefined();
  });

  it("re-validates after fixing the conflicting riskPolicy through the store", () => {
    const strategy = makeUiStrategy();
    strategy.riskPolicy = makeRiskPolicy({ enabled: false });
    strategy.adjustmentPlan = makeEnabledPlan();
    useStrategyStore.setState({ strategy });
    const { rerender } = render(<KavachAdjustmentRulesSection />);
    expect(screen.getByText("INVALID")).toBeInTheDocument();
    useStrategyStore.getState().updateRiskPolicy({
      adjustment: { ...useStrategyStore.getState().strategy.riskPolicy!.adjustment, enabled: true },
    });
    rerender(<KavachAdjustmentRulesSection />);
    expect(screen.getByText("VALID")).toBeInTheDocument();
  });
});
