import { describe, it, expect, beforeEach } from "vitest";
import JSZip from "jszip";
import { importFromZip } from "@/lib/strategy-package/import";
import { strategyPackageGenerator } from "@/lib/strategy-package/package-generator";
import { useStrategyStore } from "@/stores/strategy-store";
import { createDefaultStrategy } from "@/lib/strategy-defaults";
import { normalizeDomainStrategy, toDomainStrategy } from "@/lib/strategy-mapper";
import { sanitizeRedirectPath } from "@/lib/auth-redirect";
import { validateStep } from "@/lib/validation";
import { compileStrategy } from "@/lib/strategy-compiler";
import { ScePackageManager } from "@/lib/strategy-compiler-engine/sce-package-manager";
import { ConversationEngine } from "@/lib/strategy-compiler-engine/conversation-engine";
import { extractJsonObject } from "@/services/llm-service";
import { runBacktest, resolveLotSize } from "@/lib/backtesting/engine";
import type { BacktestConfig } from "@/lib/backtesting/types";
import { settingsFormToPayload, settingsToForm } from "@/lib/external-sources";
import { resolveApiBase } from "@/api/client";
import type { CompilerRequirement } from "@/lib/strategy-compiler-engine/types";

function baseStrategy() {
  const strategy = createDefaultStrategy();
  strategy.id = "original-strategy-id";
  strategy.info.name = "Audit Strategy";
  strategy.info.family = "SHORT_STRADDLE";
  strategy.info.objective = "INCOME";
  strategy.market.indices = ["NIFTY"];
  strategy.legs = [
    {
      id: "leg-a",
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
    {
      id: "leg-b",
      legNumber: 2,
      action: "SELL",
      side: "PE",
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
  return strategy;
}

describe("audit fixes 48-67", () => {
  beforeEach(() => {
    useStrategyStore.getState().reset();
  });

  it("48/50: import allocates a fresh id, strips _meta and does not mark savedStrategyId", async () => {
    const pkg = strategyPackageGenerator.generate(baseStrategy() as any);
    const strategyFile = pkg.files.find((f) => f.filename.endsWith("-Strategy.json"))!;
    const parsed = JSON.parse(strategyFile.content);
    parsed.id = "foreign-server-id";
    parsed.legs[0]._meta = { generated: "x" };
    strategyFile.content = JSON.stringify(parsed, null, 2);

    const zip = new JSZip();
    for (const file of pkg.files) zip.file(file.filename, file.content);
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const result = await importFromZip(new File([buffer], "pkg.zip"));

    expect(result.success).toBe(true);
    expect(result.strategy!.id).not.toBe("foreign-server-id");
    expect(result.strategy!.legs![0]).not.toHaveProperty("_meta");

    useStrategyStore.getState().loadStrategy(result.strategy as any);
    expect(useStrategyStore.getState().savedStrategyId).toBeNull();
  });

  it("49: SCE runFullPipeline preserves ingested requirements", async () => {
    const reqs: CompilerRequirement[] = [
      { id: "1", sessionId: "s", category: "MARKET", field: "underlying", label: "Underlying", value: "FINNIFTY", status: "COLLECTED", questionsAsked: [], createdAt: "" },
      { id: "2", sessionId: "s", category: "EXPIRY", field: "expiryType", label: "Expiry", value: "WEEKLY", status: "COLLECTED", questionsAsked: [], createdAt: "" },
      { id: "3", sessionId: "s", category: "FAMILY", field: "strategyFamily", label: "Family", value: "LONG_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: "" },
      { id: "4", sessionId: "s", category: "ENTRY", field: "entryTime", label: "Entry Time", value: "market open", status: "COLLECTED", questionsAsked: [], createdAt: "" },
      { id: "5", sessionId: "s", category: "ADJUSTMENT", field: "adjustmentTriggers", label: "Triggers", value: "DELTA > 0.3", status: "COLLECTED", questionsAsked: [], createdAt: "" },
      { id: "6", sessionId: "s", category: "ADJUSTMENT", field: "adjustmentFrequency", label: "Frequency", value: "DAILY", status: "COLLECTED", questionsAsked: [], createdAt: "" },
    ];
    const manager = new ScePackageManager();
    manager.ingest(reqs);
    const state = await manager.runFullPipeline();
    expect(state.requirements).toHaveLength(6);
    expect(state.compilationResult?.success).toBe(true);
    const ruleSet = state.ruleSet!;
    const rules = ruleSet.entry.groups.flatMap((g) => g.rules as any[]);
    expect(rules.some((r) => r.category === "TIME" && r.field === "time" && r.value === "09:15")).toBe(true);
    expect(ruleSet.adjustments.flatMap((g) => g.rules as any[]).some((r) => r.category === "GREEKS" && r.field === "delta")).toBe(true);
  });

  it("51/53: redirect sanitizer keeps same-origin paths with query and blocks off-site targets", () => {
    expect(sanitizeRedirectPath("/builder?id=123&x=1")).toBe("/builder?id=123&x=1");
    expect(sanitizeRedirectPath("https://evil.example/x")).toBe("/dashboard");
    expect(sanitizeRedirectPath("//evil.example/x")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath(null)).toBe("/dashboard");
  });

  it("54/55: mapper preserves derived version and normalizes legacy persisted drafts", () => {
    expect(toDomainStrategy({ id: "v", name: "Versioned", version: "3.0.0" }).version).toBe(3);
    expect(toDomainStrategy({ id: "v", name: "Versioned", version: "3.0.0" }).info.version).toBe("3.0.0");

    const legacy: any = {
      id: "old-draft",
      info: { name: "Old", riskProfile: "MODERATE", version: "2.0.0" },
      legs: [],
    };
    const normalized = normalizeDomainStrategy(legacy);
    expect(normalized.info.riskProfile).toBe("MEDIUM");
    expect(normalized.version).toBe(2);
    expect(normalized.riskPolicy?.stopLoss.enabled).toBe(false);
    expect(normalized.stopLoss.conditionalStop.rules).toEqual([]);
    expect(normalized.journal.customFields).toEqual([]);
  });

  it("56: removing/swapping legs clears stale primaryLegId and referenceLegId", () => {
    const store = useStrategyStore.getState();
    const leg = (id: string, legNumber: number) => ({
      id, legNumber, action: "SELL" as const, side: "CE" as const, strikeMethod: "ATM" as const,
      strikeDistance: 0, expiry: "WEEKLY" as const, quantity: 1, lotRatio: 1,
      hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true,
    });
    store.setLegs([leg("leg-a", 1), leg("leg-b", 2)]);
    store.setLegRelationship({ type: "SYMMETRICAL", enabled: true, primaryLegId: "leg-a" });
    store.setWidthConfig({ referenceLegId: "leg-b" });
    store.removeLeg(0);
    const s = useStrategyStore.getState().strategy;
    expect(s.legRelationship.primaryLegId).toBeUndefined();
    expect(s.widthConfig.referenceLegId).toBe("leg-b");
  });

  it("57: package hash depends on contents, not only lengths", async () => {
    const strategy = baseStrategy();
    const pkgA = strategyPackageGenerator.generate(strategy as any);
    // Make contents differ but keep length identical.
    const fileA = pkgA.files.find((f) => f.filename === "README.md")!;
    const contentB = (fileA.content.startsWith("X") ? "Y" : "X") + fileA.content.slice(1);
    const pkgB2 = {
      ...pkgA,
      files: pkgA.files.map((f) => (f.filename === "README.md" ? { ...f, content: contentB } : f)),
    };
    const a = await compileStrategy(pkgA);
    const b = await compileStrategy(pkgB2);
    expect(a.metadata.packageHash).not.toBe(b.metadata.packageHash);
  });

  it("58/61: compiler rejects invalid rule fields/BETWEEN and preserves riskPolicy in execution object", async () => {
    const strategy = baseStrategy();
    strategy.riskPolicy = {
      version: "1.0",
      stopLoss: {
        enabled: true,
        maxLossAmount: 5000,
        maxLossPercent: 10,
        pnlThreshold: -5000,
        triggerConditions: null,
        priority: "FINAL",
        exitAllPositions: true,
        requireExitConfirmation: true,
        exitConfirmationTimeoutSeconds: 30,
        exitFailurePolicy: "RETRY_RECONCILE",
        safeExitPolicy: "CANCEL_PENDING_ADJUSTMENT_ORDERS",
      },
      adjustment: {
        enabled: false,
        permittedAdjustmentTypes: [],
        activationConditions: null,
        prohibitedConditions: null,
        adjustmentLossThreshold: 0,
        permittedLossRange: { minLoss: 0, maxLoss: 0 },
        maxAdjustmentCount: 0,
        deltaAdjustmentThreshold: 0,
        maxDeltaExposure: 0,
        maxExposureAfterAdjustment: { maxDeltaExposure: 0, maxNotional: 0 },
        postAdjustmentRiskValidation: true,
      },
    };
    const pkg = strategyPackageGenerator.generate(strategy as any);
    const ok = await compileStrategy(pkg);
    expect(ok.success).toBe(true);
    expect(ok.executionObject!.config.riskPolicy?.stopLoss.maxLossAmount).toBe(5000);
    expect(ok.executionObject!.rules.risk.riskPolicy?.stopLoss.maxLossAmount).toBe(5000);

    const badPkg = {
      ...pkg,
      files: pkg.files.map((f) => {
        if (!f.filename.endsWith("-Strategy.json")) return f;
        const json = JSON.parse(f.content);
        json.entryRules = {
          groups: [{
            id: "g", operator: "AND", enabled: true, priority: 1,
            rules: [{ id: "r", category: "INDICATOR", field: "supertrend", operator: ">", value: 1, label: "bad" }],
          }],
          maxRules: 50,
        };
        return { ...f, content: JSON.stringify(json, null, 2) };
      }),
    };
    const bad = await compileStrategy(badPkg);
    expect(bad.success).toBe(false);
    expect(bad.errors.some((e) => e.message.includes("not valid for category"))).toBe(true);
  });

  it("62: builder validation catches duplicate adjustment ids and unknown dependencies", () => {
    const strategy = baseStrategy();
    const trigger = { id: "t", operator: "AND" as const, rules: [], enabled: true, priority: 1 };
    strategy.adjustments = [
      { id: "dup", name: "A", type: "PRICE", enabled: true, trigger, conditions: trigger, action: "SHIFT_ATM", actionParameters: {}, priority: 1, maxExecutions: 1, coolingPeriod: 0, dependencies: ["missing"], executionOrder: 1, description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [] },
      { id: "dup", name: "B", type: "PRICE", enabled: true, trigger, conditions: trigger, action: "SHIFT_ATM", actionParameters: {}, priority: 1, maxExecutions: 1, coolingPeriod: 0, dependencies: [], executionOrder: 2, description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [] },
    ] as any;
    const result = validateStep(6, strategy);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/Duplicate adjustment id/);
    expect(result.errors.join(" ")).toMatch(/does not reference an existing adjustment/);
  });

  it("63: conversation parser handles long families and corrected indices with uppercase", () => {
    const engine = new ConversationEngine();
    expect(engine.parseIdea("long straddle on finnifty").strategyFamily).toBe("LONG_STRADDLE");
    expect(engine.parseIdea("long strangle on bankex").strategyFamily).toBe("LONG_STRANGLE");
    expect(engine.parseIdea("short straddle on finnifty").underlying).toBe("FINNIFTY");
    expect(engine.parseIdea("bankex weekly").underlying).toBe("BANKEX");
  });

  it("64: LLM JSON parser handles fenced output", () => {
    expect(extractJsonObject('```json\n{"recommendedName":"X","riskProfile":"HIGH"}\n```')).toEqual({
      recommendedName: "X",
      riskProfile: "HIGH",
    });
    expect(extractJsonObject("not json")).toBeNull();
  });

  it("65: backtest uses lot sizes, percent costs, direction and running drawdown", () => {
    const strategy = baseStrategy();
    (strategy.legs[0] as any).lotSize = 10;
    expect(resolveLotSize(strategy, strategy.legs[0])).toBe(10);
    expect(resolveLotSize({ market: { indices: ["BANKNIFTY"] } } as any, {})).toBe(30);

    const config: BacktestConfig = {
      strategyId: "s",
      startDate: "2026-01-01",
      endDate: "2026-04-01",
      initialCapital: 100000,
      positionSize: 1,
      positionUnit: "LOTS",
      commissionPerLeg: 0.5,
      commissionType: "PERCENT",
      slippage: 0.1,
      slippageType: "PERCENT",
      dataSource: "mock",
    };
    const result = runBacktest(strategy, config);
    expect(result.status).toBe("COMPLETED");
    expect(result.trades.length).toBeGreaterThan(0);
    expect(result.metrics.totalFees).toBeGreaterThan(0);
    expect(result.metrics.totalSlippage).toBeGreaterThan(0);
    expect(result.trades.some((t) => t.direction === "SHORT")).toBe(true);
    expect(result.metrics.maxDrawdown).toBeGreaterThanOrEqual(0);
    expect(result.metrics.maxDrawdownPercent).toBeGreaterThanOrEqual(0);
  });

  it("66: external source settings preserve endpoint method/extras on edit", () => {
    const form = settingsToForm({
      endpoints: {
        listStrategies: { method: "POST", path: "/strategies", itemsPath: "data.items", extra: true } as any,
        test: { method: "GET", path: "/health" },
      },
    });
    form.strategiesPath = "/v2/strategies";
    const result = settingsFormToPayload(form);
    expect(result.ok).toBe(true);
    expect((result.settings!.endpoints!.listStrategies as any)).toMatchObject({
      method: "POST",
      path: "/v2/strategies",
      itemsPath: "data.items",
      extra: true,
    });
    expect((result.settings!.endpoints!.test as any)).toMatchObject({ method: "GET", path: "/health" });
  });

  it("67: resolveApiBase keeps configured LAN port/path and explicit HTTPS origin", () => {
    expect(resolveApiBase({ hostname: "192.168.180.50", protocol: "http:" }, "http://localhost:9001/custom/api"))
      .toBe("http://192.168.180.50:9001/custom/api");
    expect(resolveApiBase({ hostname: "127.0.0.1", protocol: "https:" }, "https://api.example.com:9443/custom/api"))
      .toBe("https://api.example.com:9443/custom/api");
    expect(resolveApiBase({ hostname: "127.0.0.1", protocol: "https:" }, "https://localhost:9443/custom/api"))
      .toBe("https://127.0.0.1:9443/custom/api");
  });
});
