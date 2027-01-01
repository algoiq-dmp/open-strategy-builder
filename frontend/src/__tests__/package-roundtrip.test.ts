import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { strategyPackageGenerator } from "@/lib/strategy-package/package-generator";
import { compileStrategy, validatePackage } from "@/lib/strategy-compiler";
import { importFromZip } from "@/lib/strategy-package/import";
import type { Strategy, StrategyFamily } from "@/types";
import type { StrategyPackage, ExportOptions } from "@/lib/strategy-package/types";

function makeStrategy(overrides?: Partial<Strategy>): Strategy {
  return {
    id: "test-strat-001",
    info: {
      name: "Iron Condor Alpha",
      description: "Market-neutral iron condor on NIFTY",
      family: "IRON_CONDOR" as StrategyFamily,
      version: "1.0",
      owner: "tester",
      tags: ["iron-condor", "theta"],
      riskProfile: "MEDIUM",
      objective: "Theta decay income",
      notes: "Weekly expiry",
    },
    market: {
      indices: ["NIFTY", "BANKNIFTY"],
      stocks: [],
      expiry: ["WEEKLY"],
      tradingHours: { start: "09:15", end: "15:30" },
      customSessions: [],
    },
    eligibility: [],
    legs: [
      {
        id: "leg-1",
        legNumber: 1,
        action: "SELL",
        side: "CE",
        strikeMethod: "OTM",
        strikeDistance: 200,
        expiry: "WEEKLY",
        quantity: 1,
        lotRatio: 1,
        hedgeEnabled: true,
        adjustmentAllowed: false,
        independentStop: false,
        independentExit: false,
        enabled: true,
      },
      {
        id: "leg-2",
        legNumber: 2,
        action: "SELL",
        side: "PE",
        strikeMethod: "OTM",
        strikeDistance: 200,
        expiry: "WEEKLY",
        quantity: 1,
        lotRatio: 1,
        hedgeEnabled: true,
        adjustmentAllowed: false,
        independentStop: false,
        independentExit: false,
        enabled: true,
      },
      {
        id: "leg-3",
        legNumber: 3,
        action: "BUY",
        side: "CE",
        strikeMethod: "OTM",
        strikeDistance: 500,
        expiry: "WEEKLY",
        quantity: 1,
        lotRatio: 1,
        hedgeEnabled: false,
        adjustmentAllowed: false,
        independentStop: false,
        independentExit: false,
        enabled: true,
      },
      {
        id: "leg-4",
        legNumber: 4,
        action: "BUY",
        side: "PE",
        strikeMethod: "OTM",
        strikeDistance: 500,
        expiry: "WEEKLY",
        quantity: 1,
        lotRatio: 1,
        hedgeEnabled: false,
        adjustmentAllowed: false,
        independentStop: false,
        independentExit: false,
        enabled: true,
      },
    ],
    entryRules: { groups: [], maxRules: 50 },
    strike: { type: "OTM", offset: 2, dynamicRecalculation: false, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    hedge: { type: "WING", distance: 300, premium: 0, lots: 1, replacement: false, rehedgeRules: [], target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    position: { unit: "LOTS", value: 2, minLots: 1, maxLots: 50, multiplier: 1, confidenceMultiplier: false, maxPosition: 100 },
    adjustments: [],
    stopLoss: {
      type: "COMBINED_PREMIUM",
      enabled: true,
      value: 5000,
      initialStop: 0,
      trailingStop: 0,
      timeBasedStop: 0,
      adaptiveStop: false,
      conditionalStop: { id: "c1", operator: "AND", rules: [], enabled: true, priority: 1 },
      emergencyStop: 10000,
      parameters: {},
    },
    exit: {
      type: "TARGET_POINTS",
      enabled: true,
      value: 50,
      percentage: 50,
      trailingActivation: 0,
      trailDistance: 0,
      partialExit: [],
      timeExit: 0,
      target: "ENTIRE_PORTFOLIO",
      targetLegIds: [],
      parameters: {},
    },
    portfolio: {
      maxMargin: 500000,
      maxCapital: 200000,
      maxDelta: 0,
      maxGamma: 0,
      maxVega: 0,
      maxTheta: 0,
      maxTrades: 5,
      maxPositions: 3,
      maxCorrelation: 0.8,
      circuitBreaker: 10,
      strategyDisableRules: { id: "d1", operator: "AND", rules: [], enabled: true, priority: 1 },
    },
    journal: {
      captureLegDetails: true,
      captureMarketSnapshot: true,
      captureGreeks: true,
      capturePremium: true,
      captureStrikes: true,
      captureEntry: true,
      captureAdjustments: true,
      captureExit: true,
      capturePnL: true,
      captureExecutionCost: true,
      captureSlippage: true,
      captureMargin: true,
      enableAINotes: true,
      enableOperatorNotes: true,
      enableLessonsLearned: true,
      autoJournalAdjustments: true,
      autoJournalLegEvents: true,
      customFields: [],
    },
    legRelationship: { type: "INDEPENDENT", enabled: false, targetLegIds: [], parameters: {} },
    widthConfig: { type: "FIXED", value: 0, enabled: false },
    status: "DRAFT",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    tags: ["iron-condor"],
    ...overrides,
  };
}

async function createZipBuffer(pkg: StrategyPackage, options?: ExportOptions): Promise<ArrayBuffer> {
  const opts: ExportOptions = options ?? { includeMarkdown: true, includeJSON: true };
  const zip = new JSZip();
  const folderName = pkg.strategyName.replace(/\s+/g, "-").toLowerCase();
  const folder = zip.folder(folderName)!;

  for (const file of pkg.files) {
    if (opts.includeKnowledgeBase && file.filename.endsWith("KnowledgeBase.md")) {
      folder.file(file.filename, file.content);
      continue;
    }
    if (file.type === "markdown" && opts.includeMarkdown) {
      if (file.filename.endsWith("KnowledgeBase.md")) continue;
      folder.file(file.filename, file.content);
    } else if (file.type === "json" && opts.includeJSON) {
      folder.file(file.filename, file.content);
    }
  }

  return zip.generateAsync({ type: "arraybuffer" });
}

function bufferToFile(buffer: ArrayBuffer, name = "strategy-package.zip"): File {
  return new File([buffer], name, { type: "application/zip" });
}

// ─────────────────────────────────────────────────────────────
// Test 1: Generate → Compile → Validate
// ─────────────────────────────────────────────────────────────
describe("Package round-trip: Generate → Compile → Validate", () => {
  it("generates a package, compiles it, and validates execution object", async () => {
    const strategy = makeStrategy();
    const pkg = strategyPackageGenerator.generate(strategy);

    expect(pkg.strategyName).toBe(strategy.info.name);
    expect(pkg.files.length).toBeGreaterThan(0);

    const result = await compileStrategy(pkg);

    expect(result.success).toBe(true);
    expect(result.errors.filter((e) => e.severity === "error")).toHaveLength(0);
    expect(result.executionObject).toBeDefined();

    const eo = result.executionObject!;
    expect(eo.metadata.name).toBe(strategy.info.name);
    expect(eo.metadata.family).toBe(strategy.info.family);
    expect(eo.legs).toHaveLength(strategy.legs.length);

    expect(eo.dna.legCount).toBe(strategy.legs.length);
    expect(eo.validation.passed).toBe(true);

    const originalLegActions = strategy.legs.map((l) => l.action);
    const compiledLegActions = eo.legs.map((l) => l.action);
    expect(compiledLegActions).toEqual(originalLegActions);

    const originalLegSides = strategy.legs.map((l) => l.side);
    const compiledLegSides = eo.legs.map((l) => l.side);
    expect(compiledLegSides).toEqual(originalLegSides);
  });

  it("DNA hash matches between package generation and compiler validation", async () => {
    const strategy = makeStrategy();
    const pkg = strategyPackageGenerator.generate(strategy);

    const result = await compileStrategy(pkg);
    expect(result.success).toBe(true);

    const dnaErrors = result.errors.filter((e) => e.code === "DNA_HASH_MISMATCH");
    expect(dnaErrors).toHaveLength(0);

    const legErrors = result.errors.filter((e) => e.code === "LEG_COUNT_MISMATCH");
    expect(legErrors).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────
// Test 2: Generate → Export ZIP → Import → Verify
// ─────────────────────────────────────────────────────────────
describe("Package round-trip: Generate → ZIP → Import → Verify", () => {
  it("imports a strategy from ZIP with matching name, family, and legs", async () => {
    const strategy = makeStrategy();
    const pkg = strategyPackageGenerator.generate(strategy);
    const buffer = await createZipBuffer(pkg);
    const file = bufferToFile(buffer);

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.strategy).toBeDefined();

    const imported = result.strategy!;
    expect(imported.info?.name).toBe(strategy.info.name);
    expect(imported.info?.family).toBe(strategy.info.family);
    expect(imported.legs).toHaveLength(strategy.legs.length);
  });

  it("imported legs have matching actions and sides", async () => {
    const strategy = makeStrategy();
    const pkg = strategyPackageGenerator.generate(strategy);
    const buffer = await createZipBuffer(pkg);
    const file = bufferToFile(buffer);

    const result = await importFromZip(file);
    const imported = result.strategy!;

    const originalActions = strategy.legs.map((l) => l.action);
    const importedActions = imported.legs!.map((l: any) => l.action);
    expect(importedActions).toEqual(originalActions);

    const originalSides = strategy.legs.map((l) => l.side);
    const importedSides = imported.legs!.map((l: any) => l.side);
    expect(importedSides).toEqual(originalSides);
  });

  it("full round-trip: generate → zip → import → compile succeeds", async () => {
    const strategy = makeStrategy();
    const pkg = strategyPackageGenerator.generate(strategy);
    const buffer = await createZipBuffer(pkg);
    const file = bufferToFile(buffer);

    const importResult = await importFromZip(file);
    expect(importResult.success).toBe(true);

    const files = importResult.files!;
    const rePkg: StrategyPackage = {
      strategyName: strategy.info.name,
      version: "v1",
      generatedAt: new Date().toISOString(),
      files,
    };

    const compileResult = await compileStrategy(rePkg);
    expect(compileResult.success).toBe(true);
    expect(compileResult.executionObject).toBeDefined();
    expect(compileResult.executionObject!.legs).toHaveLength(strategy.legs.length);
  });
});

// ─────────────────────────────────────────────────────────────
// Test 3: Export variants produce different results
// ─────────────────────────────────────────────────────────────
describe("Package export variants", () => {
  async function getZipFileNames(buffer: ArrayBuffer): Promise<string[]> {
    const zip = await JSZip.loadAsync(buffer);
    const names: string[] = [];
    zip.forEach((path) => names.push(path));
    return names;
  }

  it("complete ZIP includes both markdown and JSON files", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const buffer = await createZipBuffer(pkg, { includeMarkdown: true, includeJSON: true });
    const names = await getZipFileNames(buffer);

    const jsonFiles = names.filter((n) => n.endsWith(".json"));
    const mdFiles = names.filter((n) => n.endsWith(".md"));

    expect(jsonFiles.length).toBeGreaterThan(0);
    expect(mdFiles.length).toBeGreaterThan(0);
  });

  it("docs-only ZIP includes markdown but not JSON", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const buffer = await createZipBuffer(pkg, { includeMarkdown: true, includeJSON: false });
    const names = await getZipFileNames(buffer);

    const jsonFiles = names.filter((n) => n.endsWith(".json"));
    const mdFiles = names.filter((n) => n.endsWith(".md"));

    expect(jsonFiles).toHaveLength(0);
    expect(mdFiles.length).toBeGreaterThan(0);
  });

  it("JSON-only ZIP includes JSON but not markdown", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const buffer = await createZipBuffer(pkg, { includeMarkdown: false, includeJSON: true });
    const names = await getZipFileNames(buffer);

    const jsonFiles = names.filter((n) => n.endsWith(".json"));
    const mdFiles = names.filter((n) => n.endsWith(".md"));

    expect(jsonFiles.length).toBeGreaterThan(0);
    expect(mdFiles).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────
// Test 4: Import validates DNA integrity
// ─────────────────────────────────────────────────────────────
describe("Import DNA integrity validation", () => {
  it("detects corrupted DNA leg count and emits warning", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const buffer = await createZipBuffer(pkg);
    const zip = await JSZip.loadAsync(buffer);

    const dnaEntry = Object.entries(zip.files).find(([name]) => name.endsWith("DNA.json"));
    expect(dnaEntry).toBeDefined();

    const [dnaPath, dnaZipEntry] = dnaEntry!;
    const dnaContent = await dnaZipEntry.async("string");
    const dna = JSON.parse(dnaContent);
    dna.composition.totalLegs = 99;
    zip.file(dnaPath, JSON.stringify(dna, null, 2));

    const corruptedBuffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(corruptedBuffer);

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.warnings.some((w) => w.includes("Leg count mismatch"))).toBe(true);
  });

  it("handles missing Strategy.json gracefully", async () => {
    const zip = new JSZip();
    zip.file("readme.md", "# No strategy here");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer);

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("Missing Strategy.json"))).toBe(true);
  });

  it("handles invalid JSON in Strategy.json gracefully", async () => {
    const zip = new JSZip();
    zip.file("strat-Strategy.json", "{ not valid json }");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer);

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("not valid JSON"))).toBe(true);
  });

  it("corrupted DNA hash does not crash and preserves DNA for downstream validation", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const buffer = await createZipBuffer(pkg);
    const zip = await JSZip.loadAsync(buffer);

    const dnaEntry = Object.entries(zip.files).find(([name]) => name.endsWith("DNA.json"));
    expect(dnaEntry).toBeDefined();

    const [dnaPath, dnaZipEntry] = dnaEntry!;
    const dnaContent = await dnaZipEntry.async("string");
    const dna = JSON.parse(dnaContent);
    dna.hash = "0xDEADBEEF";
    zip.file(dnaPath, JSON.stringify(dna, null, 2));

    const corruptedBuffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(corruptedBuffer);

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.dna).toBeDefined();
    expect(result.dna!.hash).toBe("0xDEADBEEF");
    expect(result.errors).toHaveLength(0);
  });

  it("corrupted composition triggers 'modified since export' warning", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const buffer = await createZipBuffer(pkg);
    const zip = await JSZip.loadAsync(buffer);

    const dnaEntry = Object.entries(zip.files).find(([name]) => name.endsWith("DNA.json"));
    const [dnaPath, dnaZipEntry] = dnaEntry!;
    const dnaContent = await dnaZipEntry.async("string");
    const dna = JSON.parse(dnaContent);
    dna.composition.strikeMethod = "INVALID";
    dna.composition.totalLegs = 999;
    zip.file(dnaPath, JSON.stringify(dna, null, 2));

    const corruptedBuffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(corruptedBuffer);

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.warnings.some((w) => w.includes("modified since export"))).toBe(true);
  });

  it("compile rejects package with corrupted DNA hash", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());

    const dnaFile = pkg.files.find((f) => f.filename.endsWith("DNA.json"));
    expect(dnaFile).toBeDefined();

    const dna = JSON.parse(dnaFile!.content);
    dna.hash = "0x00000000";
    dnaFile!.content = JSON.stringify(dna, null, 2);

    const result = await compileStrategy(pkg);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.code === "DNA_HASH_MISMATCH")).toBe(true);
  });

  it("compile rejects package with leg count mismatch in DNA", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());

    const dnaFile = pkg.files.find((f) => f.filename.endsWith("DNA.json"));
    const dna = JSON.parse(dnaFile!.content);
    dna.composition.totalLegs = 99;
    dnaFile!.content = JSON.stringify(dna, null, 2);

    const result = await compileStrategy(pkg);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.code === "LEG_COUNT_MISMATCH")).toBe(true);
  });

  it("validatePackage returns legCountDetails and package filenames are sanitized (audit fix)", async () => {
    const base = makeStrategy();
    const unsafeName = "Iron / Condor .. Alpha";
    const strategy = makeStrategy({
      info: { ...base.info, name: unsafeName },
    });
    const pkg = strategyPackageGenerator.generate(strategy);
    for (const file of pkg.files) {
      expect(file.filename).not.toContain("..");
      if (file.filename.startsWith("assets/")) {
        expect(file.filename).toBe("assets/asf-logo.svg");
      } else {
        expect(file.filename).not.toContain("/");
      }
    }
    const validation = await validatePackage(pkg);
    expect(validation.legCountDetails.length).toBeGreaterThanOrEqual(2);
    expect(validation.legCountDetails.some((d) => d.source === "Strategy.json" && d.count === 4)).toBe(true);
  });

  it("compiler rejects invalid leg fields and disabled empty entry group is allowed (audit fix)", async () => {
    const pkg = strategyPackageGenerator.generate(makeStrategy());
    const jsonFile = pkg.files.find((f) => f.filename.endsWith("-Strategy.json"))!;
    const parsed = JSON.parse(jsonFile.content);
    parsed.legs[0].strikeMethod = "BOGUS";
    parsed.legs[0].lotRatio = 0;
    parsed.entryRules = {
      groups: [{ id: "disabled", operator: "AND", rules: [], enabled: false, priority: 1 }],
      maxRules: 50,
    };
    jsonFile.content = JSON.stringify(parsed, null, 2);
    const result = await compileStrategy(pkg);
    expect(result.success).toBe(false);
    expect(result.errors.some((e) => /invalid strikeMethod/i.test(e.message))).toBe(true);
    expect(result.errors.some((e) => /invalid lotRatio/i.test(e.message))).toBe(true);
    expect(result.errors.some((e) => /rule group with a rules array/i.test(e.message))).toBe(false);
  });
});
