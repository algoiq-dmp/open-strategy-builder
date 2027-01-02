import { describe, it, expect, beforeEach } from "vitest";
import { useStrategyStore } from "@/stores/strategy-store";
import { createDefaultStrategy } from "@/lib/strategy-defaults";

describe("strategy store riskPolicy (D-U11)", () => {
  beforeEach(() => {
    useStrategyStore.setState({ strategy: createDefaultStrategy() });
  });

  it("starts with an independent disabled policy (no universal adjustment)", () => {
    const policy = useStrategyStore.getState().strategy.riskPolicy;
    expect(policy).toBeDefined();
    expect(policy!.stopLoss.enabled).toBe(false);
    expect(policy!.adjustment.enabled).toBe(false);
    expect(policy!.stopLoss.priority).toBe("FINAL");
    expect(policy!.stopLoss.exitAllPositions).toBe(true);
  });

  it("merges nested stop-loss and adjustment updates without dropping other fields", () => {
    const store = useStrategyStore.getState();
    store.updateRiskPolicy({
      stopLoss: {
        ...store.strategy.riskPolicy!.stopLoss,
        enabled: true,
        maxLossAmount: 20000,
        maxLossPercent: 15,
      },
    });
    store.updateRiskPolicy({
      adjustment: {
        ...store.strategy.riskPolicy!.adjustment,
        enabled: true,
        permittedAdjustmentTypes: ["TIGHTEN_STOP"],
        adjustmentLossThreshold: 10000,
        maxAdjustmentCount: 3,
      },
    });
    const updated = useStrategyStore.getState().strategy.riskPolicy!;
    expect(updated.stopLoss.enabled).toBe(true);
    expect(updated.stopLoss.maxLossAmount).toBe(20000);
    expect(updated.stopLoss.exitAllPositions).toBe(true);
    expect(updated.adjustment.enabled).toBe(true);
    expect(updated.adjustment.permittedAdjustmentTypes).toEqual(["TIGHTEN_STOP"]);
    expect(updated.adjustment.adjustmentLossThreshold).toBe(10000);
    expect(updated.adjustment.maxAdjustmentCount).toBe(3);
    expect(updated.adjustment.adjustmentLossThreshold).toBeLessThan(updated.stopLoss.maxLossAmount);
  });
});
