import { describe, it, expect } from "vitest";
import { toDomainStrategy, toStrategyPayload } from "@/lib/strategy-mapper";
import { createDefaultStrategy } from "@/lib/strategy-defaults";

function sampleStrategy() {
  const strategy = createDefaultStrategy();
  strategy.info.name = "NIFTY Short Straddle";
  strategy.info.family = "SHORT_STRADDLE";
  strategy.info.objective = "INCOME";
  strategy.market.indices = ["NIFTY"];
  strategy.legs = [
    {
      id: "leg-1",
      legNumber: 1,
      action: "SELL",
      side: "CE",
      strikeMethod: "ATM",
      strikeDistance: 0,
      expiry: "WEEKLY",
      quantity: 2,
      lotRatio: 1,
      hedgeEnabled: false,
      adjustmentAllowed: true,
      independentStop: false,
      independentExit: false,
      enabled: true,
    },
  ];
  strategy.adjustments = [
    {
      id: "adj-1",
      name: "Roll on delta",
      type: "DELTA_NEUTRAL",
      enabled: true,
      trigger: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
      conditions: { id: "c", operator: "AND", rules: [], enabled: true, priority: 1 },
      action: "SHIFT_ATM",
      actionParameters: {},
      priority: 1,
      maxExecutions: 2,
      coolingPeriod: 30,
      dependencies: [],
      executionOrder: 1,
      description: "",
      target: "ENTIRE_PORTFOLIO",
      targetLegIds: [],
    },
  ];
  return strategy;
}

describe("toStrategyPayload", () => {
  it("maps the nested builder model onto the flat API contract", () => {
    const payload = toStrategyPayload(sampleStrategy());

    expect(payload.name).toBe("NIFTY Short Straddle");
    expect(payload.family).toBe("SHORT_STRADDLE");
    expect(payload.marketSelection).toEqual(expect.objectContaining({ indices: ["NIFTY"] }));
    expect(payload.strikeConfig).toEqual(expect.objectContaining({ type: "ATM" }));
    expect(payload.hedgeConfig).toEqual(expect.objectContaining({ type: "NONE" }));
    expect(payload.positionSizing).toEqual(expect.objectContaining({ value: 1 }));
    expect(payload.stopLossConfig).toBeDefined();
    expect(payload.exitConfig).toEqual(expect.objectContaining({ enabled: true }));
    expect(payload.portfolioRules).toBeDefined();
    expect(payload.journalConfig).toBeDefined();
  });

  it("keeps array sections as arrays", () => {
    const payload = toStrategyPayload(sampleStrategy());
    expect(Array.isArray(payload.adjustments)).toBe(true);
    expect(payload.adjustments).toHaveLength(1);
    expect(Array.isArray(payload.eligibility)).toBe(true);
  });

  it("drops fields the backend whitelist rejects", () => {
    const payload = toStrategyPayload(sampleStrategy()) as unknown as Record<string, unknown>;
    expect(payload).not.toHaveProperty("id");
    expect(payload).not.toHaveProperty("info");
    expect(payload).not.toHaveProperty("market");
    expect(payload).not.toHaveProperty("strike");
    expect(payload).not.toHaveProperty("createdAt");
    expect(payload).not.toHaveProperty("updatedAt");
    expect(payload).not.toHaveProperty("version");
    expect(payload).not.toHaveProperty("status");

    expect(payload.legs).toBeDefined();
    // Leg id is sent so targeting references (targetLegIds/primaryLegId/
    // referenceLegId) stay valid across save/reload (BUG-04).
    expect((payload.legs as Record<string, unknown>[])[0]).toHaveProperty("id", "leg-1");
    expect((payload.legs as Record<string, unknown>[])[0]).not.toHaveProperty("strategyId");
  });

  it("only includes status when explicitly requested", () => {
    const payload = toStrategyPayload(sampleStrategy(), { includeStatus: true });
    expect(payload.status).toBe("DRAFT");
  });

  it("round-trips strategy-specific riskPolicy (D-U11) through the API payload", () => {
    const strategy = sampleStrategy();
    strategy.riskPolicy!.stopLoss = {
      ...strategy.riskPolicy!.stopLoss,
      enabled: true,
      maxLossAmount: 20000,
      maxLossPercent: 15,
      pnlThreshold: -20000,
    };
    strategy.riskPolicy!.adjustment = {
      ...strategy.riskPolicy!.adjustment,
      enabled: true,
      permittedAdjustmentTypes: ["TIGHTEN_STOP", "EXIT_ALL"],
      adjustmentLossThreshold: 10000,
      permittedLossRange: { minLoss: 0, maxLoss: 10000 },
      maxAdjustmentCount: 3,
      deltaAdjustmentThreshold: 0.5,
      maxDeltaExposure: 1.5,
      maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
    };

    const payload = toStrategyPayload(strategy);
    expect(payload.riskPolicy).toBeDefined();
    expect(payload.riskPolicy).toMatchObject({
      version: "1.0",
      stopLoss: { enabled: true, maxLossAmount: 20000, priority: "FINAL", exitAllPositions: true },
      adjustment: {
        enabled: true,
        permittedAdjustmentTypes: ["TIGHTEN_STOP", "EXIT_ALL"],
        adjustmentLossThreshold: 10000,
        maxAdjustmentCount: 3,
      },
    });

    const reloaded = toDomainStrategy({ id: "api-risk", name: "With Policy", riskPolicy: payload.riskPolicy });
    expect(reloaded.riskPolicy).toMatchObject({
      stopLoss: {
        enabled: true,
        maxLossAmount: 20000,
        maxLossPercent: 15,
        pnlThreshold: -20000,
        exitAllPositions: true,
        priority: "FINAL",
      },
      adjustment: {
        enabled: true,
        permittedAdjustmentTypes: ["TIGHTEN_STOP", "EXIT_ALL"],
        adjustmentLossThreshold: 10000,
        maxAdjustmentCount: 3,
        permittedLossRange: { minLoss: 0, maxLoss: 10000 },
        maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
      },
    });
  });

  it("falls back to a disabled independent riskPolicy for legacy rows without one", () => {
    const domain = toDomainStrategy({ id: "legacy", name: "Legacy Row" });
    expect(domain.riskPolicy).toBeDefined();
    expect(domain.riskPolicy!.stopLoss.enabled).toBe(false);
    expect(domain.riskPolicy!.adjustment.enabled).toBe(false);
    expect(domain.riskPolicy!.stopLoss.priority).toBe("FINAL");
    expect(domain.riskPolicy!.stopLoss.exitAllPositions).toBe(true);
  });
});

describe("toDomainStrategy", () => {
  it("maps an API row back into the builder model", () => {
    const strategy = toDomainStrategy({
      id: "api-1",
      name: "Loaded Strategy",
      description: "desc",
      family: "LONG_STRADDLE",
      riskProfile: "HIGH",
      objective: "GROWTH",
      tags: ["nifty"],
      marketSelection: { indices: ["BANKNIFTY"], expiry: ["MONTHLY"] },
      strikeConfig: { type: "OTM", offset: 2 },
      exitConfig: { type: "TRAILING", enabled: false },
      legs: [
        { id: "l1", legNumber: 1, action: "BUY", side: "PE", strikeMethod: "OTM", strikeDistance: 2 },
      ],
    });

    expect(strategy.id).toBe("api-1");
    expect(strategy.info.name).toBe("Loaded Strategy");
    expect(strategy.info.family).toBe("LONG_STRADDLE");
    expect(strategy.info.riskProfile).toBe("HIGH");
    expect(strategy.market.indices).toEqual(["BANKNIFTY"]);
    expect(strategy.strike).toEqual(expect.objectContaining({ type: "OTM", offset: 2 }));
    expect(strategy.exit).toEqual(expect.objectContaining({ type: "TRAILING", enabled: false }));
    expect(strategy.legs).toHaveLength(1);
    expect(strategy.legs[0]).toEqual(expect.objectContaining({ action: "BUY", side: "PE", quantity: 1 }));
  });

  it("normalizes a legacy risk policy stored under stopLossConfig.riskPolicy", () => {
    const domain = toDomainStrategy({
      id: "legacy-policy",
      name: "Legacy policy",
      stopLossConfig: {
        riskPolicy: {
          stopLoss: { enabled: true, maxLossAmount: 12000 },
          adjustment: { enabled: false, adjustmentLossThreshold: 5000 },
        },
      },
    });
    expect(domain.riskPolicy?.stopLoss.enabled).toBe(true);
    expect(domain.riskPolicy?.stopLoss.maxLossAmount).toBe(12000);
    expect(domain.riskPolicy?.stopLoss.requireExitConfirmation).toBe(true);
    expect(domain.riskPolicy?.adjustment.enabled).toBe(false);
    expect(domain.riskPolicy?.adjustment.adjustmentLossThreshold).toBe(5000);
  });

  it("fills defaults for a sparse row so every step can render", () => {
    const strategy = toDomainStrategy({ id: "sparse", name: "Sparse" });
    expect(strategy.market).toBeDefined();
    expect(Array.isArray(strategy.market.indices)).toBe(true);
    expect(strategy.entryRules.groups).toEqual([]);
    expect(strategy.portfolio).toBeDefined();
    expect(strategy.journal).toBeDefined();
    expect(strategy.legs).toEqual([]);
  });
});
