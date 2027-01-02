import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import type { Strategy, RuleGroup, RuleNode } from "@/types";
import { validateStep } from "@/lib/validation";
import { strategyPackageGenerator } from "@/lib/strategy-package/package-generator";
import { compileStrategy, validatePackage } from "@/lib/strategy-compiler";
import { toStrategyPayload, toDomainStrategy } from "@/lib/strategy-mapper";

const STRATEGIES_DIR = path.resolve(process.cwd(), "..", "docs", "master-testing", "strategies");
const FILES = [
  "mst-01-nifty-momentum-breakout.strategy.json",
  "mst-02-nifty-bull-call-spread.strategy.json",
  "mst-03-nifty-bear-put-spread.strategy.json",
  "mst-04-nifty-iron-condor.strategy.json",
  "mst-05-nifty-volatility-premium.strategy.json",
];

function load(id: string): Strategy {
  return JSON.parse(fs.readFileSync(path.join(STRATEGIES_DIR, id), "utf8")) as Strategy;
}

function flattenRules(group: RuleGroup): RuleNode[] {
  const out: RuleNode[] = [];
  for (const r of group.rules || []) {
    if ("rules" in r) out.push(...flattenRules(r as RuleGroup));
    else out.push(r as RuleNode);
  }
  return out;
}

const missingMasterFixtures = FILES.filter((f) => !fs.existsSync(path.join(STRATEGIES_DIR, f)));
const hasMasterFixtures = missingMasterFixtures.length === 0;
if (!hasMasterFixtures) {
  // The five master-testing strategy JSON files are untracked local fixtures in
  // this repo; skip clearly in a clean checkout instead of failing module load.
  console.warn(
    `[fixture] skipping Master Testing Project strategy tests: missing local untracked fixture file(s): ${missingMasterFixtures.join(', ')}.`,
  );
}
const masterStrategiesSuite = hasMasterFixtures ? describe : describe.skip;

masterStrategiesSuite("Master Testing Project v1.0 - five NIFTY strategies (canonical Strategy Factory pipeline)", () => {
  const strategies = hasMasterFixtures ? FILES.map((f) => ({ file: f, strategy: load(f) })) : [];

  it("all five strategy files exist and parse as canonical Strategy objects", () => {
    expect(strategies).toHaveLength(5);
    for (const { strategy } of strategies) {
      expect(strategy.id).toMatch(/^mst-0[1-5]-/);
      expect(strategy.info.name).toMatch(/^MST-0[1-5] /);
      expect(strategy.info.family).toBeTruthy();
      expect(strategy.market.indices).toContain("NIFTY");
      expect(strategy.legs.length).toBeGreaterThanOrEqual(1);
      expect(strategy.entryRules.groups.length).toBeGreaterThanOrEqual(1);
      expect(strategy.status).toBe("READY");
      expect(strategy.stopLoss.type).toBeTruthy();
      expect(strategy.exit.type).toBeTruthy();
      expect(strategy.portfolio.maxMargin).toBeGreaterThan(0);
    }
  });

  it("passes every builder step validation (steps 1-10)", () => {
    for (const { strategy } of strategies) {
      for (let step = 1; step <= 10; step += 1) {
        const result = validateStep(step, strategy);
        expect(result.errors, `${strategy.id} step ${step}: ${JSON.stringify(result.errors)}`).toEqual([]);
        expect(result.valid, `${strategy.id} step ${step}`).toBe(true);
      }
    }
  });

  it("covers all six implemented entry-rule categories and full operator set", () => {
    const categories = new Set<string>();
    const operators = new Set<string>();
    let nestedGroups = 0;
    for (const { strategy } of strategies) {
      const visit = (g: RuleGroup, depth: number) => {
        if (depth > 0) nestedGroups += 1;
        for (const r of g.rules || []) {
          if ("rules" in r) visit(r as RuleGroup, depth + 1);
          else {
            categories.add((r as RuleNode).category);
            operators.add((r as RuleNode).operator);
          }
        }
      };
      strategy.entryRules.groups.forEach((g) => visit(g, 0));
    }
    for (const cat of ["PRICE", "TIME", "PREMIUM", "GREEKS", "INDICATOR", "VOLATILITY"]) {
      expect(categories.has(cat), `category ${cat}`).toBe(true);
    }
    for (const op of [">", "<", ">=", "<=", "==", "!=", "CROSSES_ABOVE", "CROSSES_BELOW", "BETWEEN"]) {
      expect(operators.has(op), `operator ${op}`).toBe(true);
    }
    expect(nestedGroups).toBeGreaterThanOrEqual(3);
  });

  it("Iron Condor and Volatility strategy keep short legs defined-risk protected (wings precede shorts)", () => {
    for (const id of ["mst-04-nifty-iron-condor", "mst-05-nifty-volatility-premium"]) {
      const s = load(`${id}.strategy.json`);
      const enabled = s.legs.filter((l) => l.enabled);
      for (const side of ["CE", "PE"] as const) {
        const shorts = enabled.filter((l) => l.side === side && l.action === "SELL");
        const longs = enabled.filter((l) => l.side === side && l.action === "BUY");
        expect(shorts.length, `${id} short ${side}`).toBeGreaterThan(0);
        expect(longs.length, `${id} long ${side}`).toBeGreaterThan(0);
        for (const short of shorts) {
          const wing = longs.find((l) => l.legNumber < short.legNumber);
          expect(wing, `${id} long ${side} wing placed before short ${short.id}`).toBeTruthy();
          expect(wing!.quantity * wing!.lotRatio).toBeGreaterThanOrEqual(short.quantity * short.lotRatio);
          expect(wing!.strikeDistance).toBeGreaterThanOrEqual(short.strikeDistance);
        }
      }
    }
  });

  it("generates and compiles a Strategy Package for each master strategy", async () => {
    for (const { strategy } of strategies) {
      const pkg = strategyPackageGenerator.generate(strategy);
      expect(pkg.files.length).toBeGreaterThanOrEqual(17);
      const names = pkg.files.map((f) => f.filename);
      expect(names.some((n) => n.endsWith("-Strategy.json"))).toBe(true);
      expect(names.some((n) => n.endsWith("-DNA.json"))).toBe(true);
      expect(names.some((n) => n.endsWith("-Strategy.md"))).toBe(true);

      const exported = JSON.parse(pkg.files.find((f) => f.filename.endsWith("-Strategy.json"))!.content);
      expect(exported.journal).toEqual(strategy.journal);
      expect(exported.tags).toEqual(strategy.tags);
      expect(exported.notes).toBe(strategy.info.notes);
      expect(exported.eligibility).toHaveLength(strategy.eligibility.length);
      expect(exported.eligibility.some((e: any) => e.enabled === false)).toBe(
        strategy.eligibility.some((e) => e.enabled === false),
      );

      const validation = await validatePackage(pkg);
      expect(validation.valid, `${strategy.id} package validation errors: ${JSON.stringify(validation.errors)}`).toBe(true);

      const result = await compileStrategy(pkg);
      expect(result.success, `${strategy.id} compile errors: ${JSON.stringify(result.errors)}`).toBe(true);
      expect(result.executionObject).toBeTruthy();
      const exec = result.executionObject!;
      expect(exec.metadata.name).toBe(strategy.info.name);
      expect(exec.legs.length).toBe(strategy.legs.length);
      expect(exec.rules.entry.groups.length).toBe(strategy.entryRules.groups.length);
      expect(exec.rules.risk.stopLoss.type).toBe(strategy.stopLoss.type);
      expect(exec.dna.legCount).toBe(strategy.legs.length);
      expect(exec.validation.passed).toBe(true);
    }
  });

  it("round-trips builder domain -> API payload -> domain model for every strategy", () => {
    for (const { strategy } of strategies) {
      const payload = toStrategyPayload(strategy, { includeStatus: true });
      expect(payload.name).toBe(strategy.info.name);
      expect(payload.family).toBe(strategy.info.family);
      expect(payload.legs?.length).toBe(strategy.legs.length);
      expect((payload as any).id).toBeUndefined();

      // Simulate the backend response: flat columns + JSON blobs + DB-generated leg ids.
      const row = {
        id: strategy.id,
        ...payload,
        status: payload.status ?? "DRAFT",
        legs: (payload.legs || []).map((l, i) => ({ ...l, id: `db-leg-${i + 1}`, strategyId: strategy.id })),
      };
      const domain = toDomainStrategy(row as any);
      expect(domain.info.name).toBe(strategy.info.name);
      expect(domain.legs.length).toBe(strategy.legs.length);
      expect(domain.entryRules.groups.length).toBe(strategy.entryRules.groups.length);
      expect(domain.strike.type).toBe(strategy.strike.type);
      expect(domain.hedge.type).toBe(strategy.hedge.type);
      expect(domain.stopLoss.type).toBe(strategy.stopLoss.type);
      expect(domain.exit.type).toBe(strategy.exit.type);
      expect(domain.position.unit).toBe(strategy.position.unit);
      expect(domain.adjustments.length).toBe(strategy.adjustments.length);
      expect(domain.portfolio.maxMargin).toBe(strategy.portfolio.maxMargin);
      expect(domain.journal.captureGreeks).toBe(strategy.journal.captureGreeks);
    }
  });

  it("total configured rule/feature counts meet the master-testing minimums", () => {
    const allRules = new Set<string>();
    let ruleCount = 0;
    let adjustmentCount = 0;
    const legActions = new Set<string>();
    const legStrikeMethods = new Set<string>();
    const legExitTypes = new Set<string>();
    const legStopTypes = new Set<string>();
    const eligibilityConditions = new Set<string>();
    const stopTypes = new Set<string>();
    const exitTypes = new Set<string>();
    const hedgeTypes = new Set<string>();
    const strikeTypes = new Set<string>();
    const adjustmentTypes = new Set<string>();
    const legRelationTypes = new Set<string>();
    const widthTypes = new Set<string>();
    const positionUnits = new Set<string>();

    for (const { strategy } of strategies) {
      for (const g of strategy.entryRules.groups) {
        const rules = flattenRules(g);
        ruleCount += rules.length;
        rules.forEach((r) => allRules.add(`${r.category}.${r.field}.${r.operator}`));
      }
      adjustmentCount += strategy.adjustments.length;
      strategy.adjustments.forEach((a) => adjustmentTypes.add(a.type));
      strategy.legs.forEach((l) => {
        legActions.add(l.action);
        legStrikeMethods.add(l.strikeMethod);
        if (l.exitType) legExitTypes.add(l.exitType);
        if (l.stopType) legStopTypes.add(l.stopType);
      });
      strategy.eligibility.filter((e) => e.enabled).forEach((e) => eligibilityConditions.add(e.condition));
      stopTypes.add(strategy.stopLoss.type);
      exitTypes.add(strategy.exit.type);
      hedgeTypes.add(strategy.hedge.type);
      strikeTypes.add(strategy.strike.type);
      legRelationTypes.add(strategy.legRelationship.type);
      widthTypes.add(strategy.widthConfig.type);
      positionUnits.add(strategy.position.unit);
    }

    expect(allRules.size).toBeGreaterThanOrEqual(30);
    expect(ruleCount).toBeGreaterThanOrEqual(60);
    expect(adjustmentTypes.size).toBe(10);
    expect(adjustmentCount).toBeGreaterThanOrEqual(10);
    expect(legActions).toEqual(new Set(["BUY", "SELL"]));
    expect(legStrikeMethods).toEqual(new Set(["ATM", "ITM", "OTM"]));
    expect(legExitTypes.size).toBeGreaterThanOrEqual(2);
    expect(legStopTypes.size).toBeGreaterThanOrEqual(4);
    expect(eligibilityConditions.size).toBeGreaterThanOrEqual(6);
    expect(stopTypes.size).toBeGreaterThanOrEqual(5);
    expect(exitTypes.size).toBe(5);
    expect(hedgeTypes.size).toBeGreaterThanOrEqual(3);
    expect(strikeTypes.size).toBeGreaterThanOrEqual(3);
    expect(legRelationTypes.size).toBeGreaterThanOrEqual(5);
    expect(widthTypes.size).toBeGreaterThanOrEqual(3);
    expect(positionUnits.size).toBeGreaterThanOrEqual(5);
  });
});

