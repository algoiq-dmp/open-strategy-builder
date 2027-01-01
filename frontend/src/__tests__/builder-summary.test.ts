// @vitest-environment node
import { describe, it, expect } from "vitest";
import { buildBuilderSummary } from "@/lib/builder-summary";
import { createDefaultStrategy } from "@/lib/strategy-defaults";
// Note: rule count includes nested AND/OR groups (leaf nodes only).

function makeStrategy() {
  return createDefaultStrategy();
}

describe("buildBuilderSummary (P1 Builder context panel)", () => {
  it("reports a fresh draft as incomplete with actionable details", () => {
    const summary = buildBuilderSummary(makeStrategy());
    expect(summary.totalChecks).toBe(7);
    expect(summary.completedChecks).toBeLessThan(7);
    const saved = summary.checks.find((c) => c.key === "saved");
    expect(saved?.passed).toBe(false);
    expect(summary.checks.find((c) => c.key === "identity")?.passed).toBe(false);
  });

  it("counts enabled legs, entry rule leaves and adjustments", () => {
    const strategy = makeStrategy();
    strategy.info.name = "NIFTY Iron Condor";
    strategy.info.family = "IRON_CONDOR";
    strategy.market.indices = ["NIFTY"];
    const baseLeg = {
      id: "",
      legNumber: 1,
      action: "SELL" as const,
      side: "CE" as const,
      strikeMethod: "ATM" as const,
      strikeDistance: 0,
      expiry: "WEEKLY" as const,
      quantity: 1,
      lotRatio: 1,
      hedgeEnabled: false,
      adjustmentAllowed: true,
      independentStop: false,
      independentExit: false,
      enabled: true,
    };
    strategy.legs = [
      { ...baseLeg, id: "l1", enabled: true },
      { ...baseLeg, id: "l2", legNumber: 2, enabled: true },
      { ...baseLeg, id: "l3", legNumber: 3, enabled: false },
    ];
    strategy.entryRules.groups = [
      {
        id: "g1",
        operator: "AND",
        enabled: true,
        priority: 1,
        rules: [
          { id: "r1", category: "PRICE", field: "price", operator: ">", value: "100", label: "Price > 100" },
          {
            id: "g2",
            operator: "OR",
            enabled: true,
            priority: 2,
            rules: [
              {
                id: "r2",
                category: "VOLATILITY",
                field: "iv_percentile",
                operator: ">",
                value: "70",
                label: "IV percentile > 70",
              },
            ],
          },
        ],
      },
    ];
    strategy.adjustments = [{ id: "adj-1" } as never];
    const summary = buildBuilderSummary(strategy, { saved: true });
    expect(summary.name).toBe("NIFTY Iron Condor");
    expect(summary.family).toBe("IRON_CONDOR");
    expect(summary.market).toBe("NIFTY");
    expect(summary.legCount).toBe(2);
    expect(summary.ruleCount).toBe(2);
    expect(summary.adjustmentCount).toBe(1);
    expect(summary.checks.find((c) => c.key === "saved")?.passed).toBe(true);
  });
});
