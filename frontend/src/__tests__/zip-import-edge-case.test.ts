import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { importFromZip } from "@/lib/strategy-package/import";
import { strategyPackageGenerator } from "@/lib/strategy-package/package-generator";

function makeValidStrategy() {
  return {
    id: "test-strat-001",
    info: {
      name: "Iron Condor Alpha",
      description: "Market-neutral iron condor on NIFTY",
      family: "IRON_CONDOR",
      version: "1.0",
      owner: "tester",
      tags: ["iron-condor", "theta"],
      riskProfile: "MEDIUM",
      objective: "Theta decay income",
      notes: "Weekly expiry",
    },
    market: {
      indices: ["NIFTY"],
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
    ],
    entryRules: { groups: [], maxRules: 50 },
    strike: { type: "OTM", offset: 2, dynamicRecalculation: false, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    hedge: { type: "WING", distance: 300, premium: 0, lots: 1, replacement: false, rehedgeRules: [], target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    position: { unit: "LOTS", value: 2, minLots: 1, maxLots: 50, multiplier: 1, confidenceMultiplier: false, maxPosition: 100 },
    adjustments: [],
    stopLoss: { type: "COMBINED_PREMIUM", enabled: true, value: 5000, initialStop: 0, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: { id: "c1", operator: "AND", rules: [], enabled: true, priority: 1 }, emergencyStop: 10000, parameters: {} },
    exit: { type: "TARGET_POINTS", enabled: true, value: 50, percentage: 50, trailingActivation: 0, trailDistance: 0, partialExit: [], timeExit: 0, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    portfolio: { maxMargin: 500000, maxCapital: 200000, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 5, maxPositions: 3, maxCorrelation: 0.8, circuitBreaker: 10, strategyDisableRules: { id: "d1", operator: "AND", rules: [], enabled: true, priority: 1 } },
    journal: { captureLegDetails: true, captureMarketSnapshot: true, captureGreeks: true, capturePremium: true, captureStrikes: true, captureEntry: true, captureAdjustments: true, captureExit: true, capturePnL: true, captureExecutionCost: true, captureSlippage: true, captureMargin: true, enableAINotes: true, enableOperatorNotes: true, enableLessonsLearned: true, autoJournalAdjustments: true, autoJournalLegEvents: true, customFields: [] },
    legRelationship: { type: "INDEPENDENT", enabled: false, targetLegIds: [], parameters: {} },
    widthConfig: { type: "FIXED", value: 0, enabled: false },
    status: "DRAFT" as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    tags: ["iron-condor"],
  };
}

function bufferToFile(buffer: ArrayBuffer, name = "strategy-package.zip"): File {
  return new File([buffer], name, { type: "application/zip" });
}

async function createValidZipBuffer(): Promise<ArrayBuffer> {
  const strategy = makeValidStrategy() as any;
  const pkg = strategyPackageGenerator.generate(strategy);
  const zip = new JSZip();
  const folder = zip.folder("iron-condor-alpha")!;
  for (const file of pkg.files) {
    folder.file(file.filename, file.content);
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

// ─────────────────────────────────────────────────────────────
// Test Suite: ZIP Import Edge Cases
// ─────────────────────────────────────────────────────────────

describe("ZIP Import: Corrupt / Invalid ZIP files", () => {
  it("rejects a file with invalid ZIP header bytes", async () => {
    const corruptBytes = new Uint8Array([0xDE, 0xAD, 0xBE, 0xEF, 0x00, 0x01, 0x02, 0x03]);
    const file = bufferToFile(corruptBytes.buffer, "corrupt.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some((e) => e.includes("Failed to import ZIP"))).toBe(true);
  });

  it("rejects a non-ZIP file pretending to be .zip (plain text)", async () => {
    const textContent = "This is just a plain text file, not a ZIP at all.";
    const encoder = new TextEncoder();
    const buffer = encoder.encode(textContent).buffer;
    const file = bufferToFile(buffer, "not-a-zip.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some((e) => e.includes("Failed to import ZIP"))).toBe(true);
  });

  it("rejects a file with random binary garbage masquerading as ZIP", async () => {
    const randomBytes = new Uint8Array(1024);
    for (let i = 0; i < randomBytes.length; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
    const file = bufferToFile(randomBytes.buffer, "random-garbage.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some((e) => e.includes("Failed to import ZIP"))).toBe(true);
  });

  it("rejects a truncated ZIP file (partial valid header, rest corrupt)", async () => {
    const validBuffer = await createValidZipBuffer();
    const validBytes = new Uint8Array(validBuffer);
    const truncated = validBytes.slice(0, Math.floor(validBytes.length / 4));
    const file = bufferToFile(truncated.buffer, "truncated.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some((e) => e.includes("Failed to import ZIP"))).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────
// Test Suite: Empty ZIP file
// ─────────────────────────────────────────────────────────────

describe("ZIP Import: Empty ZIP", () => {
  it("returns failure with 'Missing Strategy.json' for an empty ZIP", async () => {
    const zip = new JSZip();
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "empty.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("Missing Strategy.json"))).toBe(true);
  });

  it("returns empty files array for empty ZIP", async () => {
    const zip = new JSZip();
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "empty.zip");

    const result = await importFromZip(file);

    expect(result.files).toEqual([]);
  });

  it("empty ZIP has zero file entries", async () => {
    const zip = new JSZip();
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "empty.zip");

    const result = await importFromZip(file);

    expect(result.files).toHaveLength(0);
    expect(result.strategy).toBeUndefined();
    expect(result.dna).toBeUndefined();
    expect(result.metadata).toBeUndefined();
  });

  it("empty ZIP has no warnings", async () => {
    const zip = new JSZip();
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "empty.zip");

    const result = await importFromZip(file);

    expect(result.warnings).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────
// Test Suite: Missing required files
// ─────────────────────────────────────────────────────────────

describe("ZIP Import: Missing required files", () => {
  it("rejects ZIP with only markdown files, no JSON at all", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("README.md", "# My Strategy\nSome description.");
    folder.file("entry-rules.md", "## Entry Rules\n1. Market opens");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "docs-only.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("Missing Strategy.json"))).toBe(true);
  });

  it("rejects ZIP with Metadata.json and DNA.json but no Strategy.json", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Metadata.json", JSON.stringify({ author: "test", generatedAt: new Date().toISOString() }));
    folder.file("DNA.json", JSON.stringify({ hash: "0xABC", composition: { totalLegs: 2 } }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "partial.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("Missing Strategy.json"))).toBe(true);
  });

  it("includes files in result even when Strategy.json is missing", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Metadata.json", JSON.stringify({ author: "test" }));
    folder.file("DNA.json", JSON.stringify({ hash: "0xABC" }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "partial.zip");

    const result = await importFromZip(file);

    expect(result.files).toBeDefined();
    expect(result.files!.length).toBe(2);
    expect(result.files!.some((f) => f.filename === "Metadata.json")).toBe(true);
    expect(result.files!.some((f) => f.filename === "DNA.json")).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────
// Test Suite: Truncated / Malformed JSON inside ZIP
// ─────────────────────────────────────────────────────────────

describe("ZIP Import: Truncated / malformed JSON", () => {
  it("rejects Strategy.json with truncated JSON (missing closing brace)", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", '{"name": "Test", "legs": [{"action": "SELL"');
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "truncated-json.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("not valid JSON"))).toBe(true);
  });

  it("rejects Strategy.json with truncated JSON (mid-string)", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", '{"name": "Straddle", "description": "A strad');
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "truncated-string.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("not valid JSON"))).toBe(true);
  });

  it("rejects Strategy.json with missing comma between fields", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", '{"name": "Test" "family": "IRON_CONDOR"}');
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "bad-json.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("not valid JSON"))).toBe(true);
  });

  it("rejects Strategy.json with unescaped control characters", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    const raw = '{"name": "Test\nBreak", "family": "CUSTOM"}';
    folder.file("Strategy.json", raw);
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "bad-chars.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("not valid JSON"))).toBe(true);
  });

  it("still succeeds with valid Strategy.json even if Metadata.json is malformed", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", JSON.stringify({ name: "Test Strategy", family: "CUSTOM", legs: [] }));
    folder.file("Metadata.json", "{broken json");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "partial-bad.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.warnings.some((w) => w.includes("Metadata.json is not valid JSON"))).toBe(true);
  });

  it("still succeeds with valid Strategy.json even if DNA.json is malformed", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", JSON.stringify({ name: "Test Strategy", family: "CUSTOM", legs: [] }));
    folder.file("DNA.json", "not json at all {{{");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "bad-dna.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.warnings.some((w) => w.includes("DNA.json is not valid JSON"))).toBe(true);
  });

  it("rejects Strategy.json that is valid JSON but an empty object with no name", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", "{}");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "empty-strategy.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("no name field"))).toBe(true);
  });

  it("rejects Strategy.json that is valid JSON with only unrelated fields", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", JSON.stringify({ version: 1, unrelated: "data", meta: {} }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "no-name.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("no name field"))).toBe(true);
  });

  it("rejects a Strategy.json that is a literal null (crashes on property access)", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", "null");
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "null-strategy.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some((e) => e.includes("Failed to import ZIP"))).toBe(true);
  });

  it("accepts Strategy.json that is a valid JSON array (not an object)", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", '["item1", "item2"]');
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "array-strategy.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("no name field"))).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────
// Test Suite: Very large file / stress
// ─────────────────────────────────────────────────────────────

describe("ZIP Import: Very large files", () => {
  it("handles a ZIP with many junk entries alongside valid Strategy.json", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;

    folder.file("Strategy.json", JSON.stringify({
      name: "Test Strategy",
      family: "CUSTOM",
      legs: [
        { action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, expiry: "WEEKLY", quantity: 1 },
      ],
    }));

    for (let i = 0; i < 200; i++) {
      folder.file(`junk-${i}.txt`, `Junk content ${i}: ${"A".repeat(500)}`);
    }

    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "many-entries.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.files!.length).toBeGreaterThanOrEqual(200);
  });

  it("handles a ZIP with a very large payload inside a single file", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;

    const largePayload = "A".repeat(100_000);
    folder.file("Strategy.json", JSON.stringify({
      name: "Test Strategy",
      family: "CUSTOM",
      legs: [
        { action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, expiry: "WEEKLY", quantity: 1 },
      ],
      info: { notes: largePayload },
    }));

    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "large-payload.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.strategy!.info!.notes).toBe(largePayload);
  });

  it("handles a deep nested folder structure with Strategy.json at the leaf", async () => {
    const zip = new JSZip();
    let current = zip.folder("level-0")!;
    for (let i = 1; i <= 10; i++) {
      current = current.folder(`level-${i}`)!;
    }
    current.file("Strategy.json", JSON.stringify({
      name: "Deep Nested Strategy",
      family: "CUSTOM",
      legs: [],
    }));
    current.file("DNA.json", JSON.stringify({ hash: "0xDEEP", composition: { totalLegs: 0 } }));

    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "deep-nested.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.strategy!.info!.name).toBe("Deep Nested Strategy");
  });

  it("does not crash on a ZIP bomb with deeply recursive entries", async () => {
    const zip = new JSZip();
    let current = zip.folder("root")!;
    for (let i = 0; i < 100; i++) {
      current = current.folder(`sub-${i}`)!;
    }
    current.file("Strategy.json", JSON.stringify({ name: "Deep", family: "CUSTOM", legs: [] }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "deep-zip-bomb.zip");

    const start = performance.now();
    const result = await importFromZip(file);
    const elapsed = performance.now() - start;

    expect(result.success).toBe(true);
    expect(elapsed).toBeLessThan(5000);
  });
});

// ─────────────────────────────────────────────────────────────
// Test Suite: Boundary edge cases
// ─────────────────────────────────────────────────────────────

describe("ZIP Import: Boundary edge cases", () => {
  it("handles Strategy.json with 0 legs", async () => {
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", JSON.stringify({ name: "Legless", family: "CUSTOM", legs: [] }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "legless.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.strategy!.legs).toHaveLength(0);
  });

  it("handles Strategy.json with special characters in name", async () => {
    const specialName = "Strategy <>&\"'!@#$%^*()_+-=[]{}|;:',.<>?/~` and emoji: \u{1F4B0}";
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", JSON.stringify({ name: specialName, family: "CUSTOM", legs: [] }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "special-chars.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.strategy!.info!.name).toBe(specialName);
  });

  it("handles Strategy.json with extremely long field values", async () => {
    const longName = "A".repeat(10_000);
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", JSON.stringify({ name: longName, family: "CUSTOM", legs: [] }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "long-name.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.strategy!.info!.name).toBe(longName);
  });

  it("handles filename collisions (same filename in multiple directories)", async () => {
    const zip = new JSZip();
    const folder1 = zip.folder("dir-a")!;
    folder1.file("Strategy.json", JSON.stringify({ name: "Strategy A", family: "CUSTOM", legs: [] }));
    const folder2 = zip.folder("dir-b")!;
    folder2.file("Strategy.json", JSON.stringify({ name: "Strategy B", family: "CUSTOM", legs: [] }));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "collision.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(true);
    expect(result.files!.filter((f) => f.filename === "Strategy.json")).toHaveLength(2);
  });

  it("rejects Strategy.json with UTF-8 BOM prefix as invalid JSON", async () => {
    const json = JSON.stringify({ name: "BOM Strategy", family: "CUSTOM", legs: [] });
    const bomBytes = new TextEncoder().encode("\uFEFF" + json);
    const zip = new JSZip();
    const folder = zip.folder("strategy")!;
    folder.file("Strategy.json", new Uint8Array(bomBytes));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const file = bufferToFile(buffer, "bom-strategy.zip");

    const result = await importFromZip(file);

    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("not valid JSON"))).toBe(true);
  });
});
