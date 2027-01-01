import { describe, it, expect } from "vitest";
import { SceRuntime } from "@/lib/strategy-compiler-engine/sce-runtime";
import type { CompilationResult } from "@/lib/strategy-compiler/types";

function makeCompilation(maxDelta: number, stopLossValue = 500): CompilationResult {
  const executionObject: any = {
    metadata: { name: "Runtime test", family: "CUSTOM", version: "v1", compiledAt: "", packageHash: "0x0" },
    config: { id: "rt", status: "DRAFT", riskProfile: "MEDIUM", objective: "", description: "", market: {} },
    legs: [
      { id: "l1", legNumber: 1, action: "BUY", side: "CE", strikeMethod: "ATM", strikeDistance: 0, expiry: "WEEKLY", quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true },
    ],
    rules: {
      entry: { groups: [], maxRules: 50 },
      exit: { type: "TARGET_POINTS", enabled: true, value: 100, percentage: 100, trailingActivation: 0, trailDistance: 0, partialExit: [], timeExit: 0, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
      risk: {
        stopLoss: { type: "COMBINED_PREMIUM", enabled: true, value: stopLossValue, initialStop: stopLossValue, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: { id: "c", operator: "AND", rules: [], enabled: true, priority: 1 }, emergencyStop: 0, parameters: {} },
        portfolio: { maxMargin: 100000, maxCapital: 100000, maxDelta, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: { id: "d", operator: "AND", rules: [], enabled: true, priority: 1 } },
        eligibility: [],
      },
      adjustment: [],
    },
    dna: { hash: "0x0", version: "v1", legCount: 1, strikeMethod: "ATM", signature: "sig" },
    validation: { passed: true, errors: [], warnings: [] },
  };
  return {
    success: true,
    executionObject,
    errors: [],
    warnings: [],
    metadata: { strategyName: "Runtime test", version: "v1", compiledAt: "", packageHash: "0x0", source: "package" },
  } as CompilationResult;
}

describe("SceRuntime", () => {
  it("uses the configured portfolio maxDelta limit (not the removed maxDeltaExposure key)", () => {
    const runtime = new SceRuntime();
    runtime.load(makeCompilation(5));
    runtime.updateLegValue(1, { delta: 10 });
    const alerts = runtime.getState().alerts;
    expect(alerts.some((a) => a.rule === "portfolio" && a.message.includes("limit 5"))).toBe(true);

    const ok = new SceRuntime();
    ok.load(makeCompilation(500));
    ok.updateLegValue(1, { delta: 10 });
    expect(ok.getState().alerts.some((a) => a.rule === "portfolio")).toBe(false);
  });

  it("keeps the stop-loss alert based on configured stop value", () => {
    const runtime = new SceRuntime();
    runtime.load(makeCompilation(500, 500));
    runtime.updateLegValue(1, { pnl: -600 });
    const state = runtime.getState();
    expect(state.alerts.some((a) => a.rule === "stopLoss" && a.severity === "CRITICAL")).toBe(true);
    expect(state.status).toBe("ALERT");
  });
});
