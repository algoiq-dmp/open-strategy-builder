import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import type { Strategy } from "@/types";
import { validateStep } from "@/lib/validation";
import { toDomainStrategy, toStrategyPayload } from "@/lib/strategy-mapper";

const N20_DIR = path.resolve(process.cwd(), "..", "docs", "historical-failure-intelligence", "strategies");
const MST_DIR = path.resolve(process.cwd(), "..", "docs", "master-testing", "strategies");
const DEMO_DIR = path.resolve(process.cwd(), "..", "backend", "prisma", "demo-strategies");

interface StrategyArtifact {
  source: "n20" | "mst" | "demo";
  file: string;
  strategy: Strategy;
}

function loadArtifacts(dir: string, source: StrategyArtifact["source"]): StrategyArtifact[] {
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".strategy.json"))
    .sort()
    .map((file) => ({
      source,
      file,
      strategy: JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as Strategy,
    }));
}

/**
 * Simulates the API row shape the builder receives (flat columns + JSON blobs +
 * persisted legs), so the test exercises the same `toDomainStrategy` path the
 * builder uses when opening a saved strategy.
 */
function toSavedRow(strategy: Strategy): Record<string, any> {
  const payload = toStrategyPayload(strategy, { includeStatus: true });
  return {
    id: strategy.id,
    ...payload,
    status: strategy.status,
    createdAt: strategy.createdAt,
    updatedAt: strategy.updatedAt,
    legs: payload.legs,
  };
}

const missingStrategyDirs = [N20_DIR, MST_DIR, DEMO_DIR].filter((dir) => !fs.existsSync(dir));
const hasAllStrategyArtifacts = missingStrategyDirs.length === 0;
if (!hasAllStrategyArtifacts) {
  // N20/MST strategy artifacts are untracked local fixtures in this repo; skip
  // clearly in a clean checkout instead of failing on absent local evidence.
  console.warn(
    `[fixture] skipping all-strategies audit regression tests: missing local strategy fixture dir(s): ${missingStrategyDirs.map((dir) => path.basename(dir)).join(', ')}.`,
  );
}
const ARTIFACTS = hasAllStrategyArtifacts
  ? [
      ...loadArtifacts(N20_DIR, "n20"),
      ...loadArtifacts(MST_DIR, "mst"),
      ...loadArtifacts(DEMO_DIR, "demo"),
    ]
  : [];
const allStrategiesAuditSuite = hasAllStrategyArtifacts ? describe : describe.skip;

allStrategiesAuditSuite("all saved strategies audit regression (N20 + MST + demo)", () => {
  it("covers every saved strategy artifact (20 N20 + 5 MST + 2 demo = 27)", () => {
    expect(ARTIFACTS.filter((a) => a.source === "n20")).toHaveLength(20);
    expect(ARTIFACTS.filter((a) => a.source === "mst")).toHaveLength(5);
    expect(ARTIFACTS.filter((a) => a.source === "demo")).toHaveLength(2);
    expect(ARTIFACTS).toHaveLength(27);
  });

  it("passes builder validation steps 1-10 for every saved strategy and none is ACTIVE", () => {
    for (const { file, strategy } of ARTIFACTS) {
      expect(strategy.status, `${file} must not be ACTIVE`).not.toBe("ACTIVE");
      const domain = toDomainStrategy(toSavedRow(strategy));
      for (let step = 1; step <= 10; step += 1) {
        const result = validateStep(step, domain);
        expect(result.errors, `${file} step ${step}: ${JSON.stringify(result.errors)}`).toEqual([]);
        expect(result.valid, `${file} step ${step}`).toBe(true);
      }
    }
  });

  it("supports FUT legs (N20-18 Protective Put) and BETWEEN on INDICATOR.rsi (N20-03 Iron Condor)", () => {
    const protectivePut = ARTIFACTS.find((a) => a.file.startsWith("n20-18-"));
    const ironCondor = ARTIFACTS.find((a) => a.file.startsWith("n20-03-"));
    expect(protectivePut, "N20-18 artifact present").toBeTruthy();
    expect(ironCondor, "N20-03 artifact present").toBeTruthy();

    const putDomain = toDomainStrategy(toSavedRow(protectivePut!.strategy));
    expect(putDomain.legs.some((leg) => leg.side === "FUT")).toBe(true);
    expect(validateStep(2, putDomain).valid).toBe(true);

    const condorDomain = toDomainStrategy(toSavedRow(ironCondor!.strategy));
    const rsiRule = condorDomain.entryRules.groups
      .flatMap((group) => group.rules)
      .find((rule: any) => rule.category === "INDICATOR" && rule.field === "rsi");
    expect(rsiRule).toMatchObject({ operator: "BETWEEN", value: "40|60" });
    expect(validateStep(3, condorDomain).valid).toBe(true);
  });

  it("all 27 artifacts carry a populated D-U11 riskPolicy derived from existing limits and adjustments", () => {
    const SUPPORTED = new Set(["EXIT_ALL", "CLOSE_ALL", "SQUAREOFF", "TIGHTEN_STOP"]);
    for (const { file, strategy } of ARTIFACTS) {
      const policy = strategy.riskPolicy;
      expect(policy, `${file} riskPolicy present`).toBeTruthy();
      expect(policy!.version).toBe("1.0");
      expect(policy!.stopLoss.enabled).toBe(true);
      expect(policy!.stopLoss.maxLossAmount).toBeGreaterThan(0);
      expect(policy!.stopLoss.maxLossPercent).toBeGreaterThan(0);
      expect(policy!.stopLoss.maxLossPercent).toBeLessThanOrEqual(100);
      expect(policy!.stopLoss.pnlThreshold).toBe(-policy!.stopLoss.maxLossAmount);
      expect(policy!.stopLoss.priority).toBe("FINAL");
      expect(policy!.stopLoss.exitAllPositions).toBe(true);

      const planTemplateTypes = (strategy.adjustmentPlan?.stages || [])
        .filter((stage: any) => stage && stage.enabled !== false)
        .map((stage: any) => String(stage.template?.type || "").trim().toUpperCase())
        .filter((type: string) => type.length > 0);
      const expectedPermitted = Array.from(new Set([
        ...(strategy.adjustments || [])
          .filter((adj: any) => adj && adj.enabled !== false)
          .map((adj: any) => String(adj.action || "").trim().toUpperCase())
          .filter((action: string) => SUPPORTED.has(action)),
        ...planTemplateTypes,
      ]));
      expect(policy!.adjustment.permittedAdjustmentTypes, `${file} permitted adjustment types`).toEqual(expectedPermitted);
      if (expectedPermitted.length > 0) {
        expect(policy!.adjustment.enabled, `${file} adjustments enabled`).toBe(true);
        expect(policy!.adjustment.maxAdjustmentCount).toBeGreaterThanOrEqual(1);
        expect(policy!.adjustment.adjustmentLossThreshold).toBeGreaterThan(0);
        expect(policy!.adjustment.adjustmentLossThreshold).toBeLessThan(policy!.stopLoss.maxLossAmount);
        expect(policy!.adjustment.permittedLossRange).toEqual({
          minLoss: 0,
          maxLoss: policy!.adjustment.adjustmentLossThreshold,
        });
        expect(policy!.adjustment.maxExposureAfterAdjustment.maxNotional).toBeGreaterThan(0);
      } else {
        expect(policy!.adjustment.enabled, `${file} adjustments disabled when no runtime-supported action exists`).toBe(false);
        expect(policy!.adjustment.maxAdjustmentCount).toBe(0);
      }
    }

    const mst05 = ARTIFACTS.find((a) => a.file.startsWith("mst-05-"));
    expect(mst05!.strategy.riskPolicy!.stopLoss.triggerConditions).toBeTruthy();
  });

  it("normalises legacy demo row shapes on load (entry rules, strike, stop, exit, risk profile)", () => {
    const legacyRow = {
      id: "legacy-demo",
      name: "Legacy Demo Short Straddle",
      description: "Legacy shape fixture",
      family: "SHORT_STRADDLE",
      riskProfile: "MODERATE",
      objective: "Theta decay capture with defined risk",
      status: "ACTIVE",
      marketSelection: { indices: ["NIFTY"], sectors: [], type: "INDEX" },
      entryRules: {
        rules: [
          { field: "IV", operator: "ABOVE", value: "18" },
          { field: "DAYS_TO_EXPIRY", operator: "BETWEEN", value: "1,7" },
        ],
      },
      strikeConfig: { method: "ATM", offset: 0 },
      stopLossConfig: { type: "PERCENTAGE", value: 200, unit: "POINTS" },
      exitConfig: { type: "TARGET", value: 50, unit: "PERCENT" },
      legs: [
        {
          id: "legacy-leg-1",
          legNumber: 1,
          action: "SELL",
          side: "CE",
          strikeMethod: "ATM",
          strikeDistance: 0,
          expiry: "WEEKLY",
          quantity: 1,
          lotRatio: 1,
          enabled: true,
        },
      ],
    };

    const domain = toDomainStrategy(legacyRow);
    expect(domain.info.riskProfile).toBe("MEDIUM");
    expect(domain.market.expiry).toEqual(["WEEKLY"]);
    expect(domain.entryRules.groups).toHaveLength(1);
    const rules: any[] = domain.entryRules.groups[0].rules;
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({ category: "VOLATILITY", field: "iv", operator: ">", value: "18" });
    expect(rules[1]).toMatchObject({ category: "TIME", field: "days_to_expiry", operator: "BETWEEN", value: "1|7" });
    expect(domain.strike.type).toBe("ATM");
    expect(domain.stopLoss).toMatchObject({ type: "COMBINED_PREMIUM", enabled: true, value: 200, emergencyStop: 300 });
    expect(domain.exit).toMatchObject({ type: "TARGET_PERCENT", enabled: true, value: 50 });

    expect(validateStep(1, domain).valid).toBe(true);
    expect(validateStep(2, domain).valid).toBe(true);
    expect(validateStep(3, domain).valid).toBe(true);
    expect(validateStep(4, domain).valid).toBe(true);
    expect(validateStep(5, domain).valid).toBe(true);
    expect(validateStep(6, domain).valid).toBe(true);
    expect(validateStep(8, domain).valid).toBe(true);
  });
});
