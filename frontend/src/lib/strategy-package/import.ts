import { Strategy } from "@/types";
import { StrategyPackageFile } from "./types";

export interface ImportResult {
  success: boolean;
  strategy?: Partial<Strategy>;
  metadata?: Record<string, unknown>;
  dna?: Record<string, unknown>;
  files?: StrategyPackageFile[];
  errors: string[];
  warnings: string[];
}

export async function importFromZip(file: File): Promise<ImportResult> {
  const result: ImportResult = { success: false, errors: [], warnings: [] };

  try {
    const arrayBuffer = await file.arrayBuffer();
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(arrayBuffer);

    const files: StrategyPackageFile[] = [];
    const fileEntries: { name: string; content: string }[] = [];

    for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
      if (zipEntry.dir) continue;
      const content = await zipEntry.async("string");
      fileEntries.push({ name: relativePath, content });

      const isJSON = relativePath.endsWith(".json");
      files.push({
        filename: relativePath.split("/").pop() || relativePath,
        content,
        type: isJSON ? "json" : "markdown",
        category: "metadata",
        description: relativePath,
      });
    }

    result.files = files;

    const jsonFiles = fileEntries.filter((f) => f.name.endsWith(".json"));
    const strategyJson = jsonFiles.find((f) => f.name.includes("Strategy.json"));
    const metadataJson = jsonFiles.find((f) => f.name.includes("Metadata.json"));
    const dnaJson = jsonFiles.find((f) => f.name.includes("DNA.json"));

    if (!strategyJson) {
      result.errors.push("Missing Strategy.json — cannot rebuild strategy.");
      return result;
    }

    let parsedStrategy: any;
    try {
      parsedStrategy = JSON.parse(strategyJson.content);
    } catch {
      result.errors.push("Strategy.json is not valid JSON.");
      return result;
    }

    if (!parsedStrategy.name && !parsedStrategy.info?.name) {
      result.errors.push("Strategy.json has no name field.");
      return result;
    }

    if (dnaJson) {
      try {
        const dna = JSON.parse(dnaJson.content);
        result.dna = dna;
        const validation = validateDNA(parsedStrategy, dna);
        result.warnings.push(...validation.warnings);
        if (!validation.valid) {
          result.warnings.push("DNA validation warning: strategy may have been modified since export.");
        }
      } catch {
        result.warnings.push("DNA.json is not valid JSON — skipping DNA validation.");
      }
    }

    if (metadataJson) {
      try {
        result.metadata = JSON.parse(metadataJson.content);
      } catch {
        result.warnings.push("Metadata.json is not valid JSON.");
      }
    }

    const strategy = rebuildStrategy(parsedStrategy);
    result.strategy = strategy;
    result.success = true;
    return result;
  } catch (err) {
    result.errors.push(`Failed to import ZIP: ${err instanceof Error ? err.message : "Unknown error"}`);
    return result;
  }
}

function newId(prefix: string): string {
  return crypto.randomUUID?.() || `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function withoutMeta<T extends Record<string, any>>(record: T): Record<string, any> {
  const copy: Record<string, any> = { ...record };
  delete copy._meta;
  return copy;
}

function rebuildStrategy(parsed: any): Partial<Strategy> {
  const strategy: Partial<Strategy> = {
    // Always allocate a fresh client id: an imported package must never
    // overwrite the original server strategy, nor PUT a foreign id.
    id: newId("imported"),
    info: {
      name: parsed.info?.name || parsed.name || "Imported Strategy",
      family: parsed.info?.family || parsed.family || "CUSTOM",
      objective: parsed.info?.objective || parsed.objective || "",
      description: parsed.info?.description || parsed.description || "",
      riskProfile: parsed.info?.riskProfile || parsed.riskProfile || "MEDIUM",
      owner: parsed.info?.owner || parsed.owner || "",
      tags: parsed.info?.tags || parsed.tags || [],
      version: parsed.info?.version || (parsed.version ? String(parsed.version) : "1.0.0"),
      notes: parsed.info?.notes || "",
    },
    version: typeof parsed.version === "number" ? parsed.version : 1,
    market: parsed.market || { indices: [], expiry: [] },
    eligibility: parsed.eligibility || [],
    legs: (Array.isArray(parsed.legs) ? parsed.legs : [])
      .filter((leg: any) => leg && typeof leg === "object")
      .map((leg: any) => ({
        ...withoutMeta(leg),
        id: leg.id || newId("leg"),
      })),
    entryRules: parsed.entryRules || { groups: [], maxRules: 10 },
    strike: parsed.strike || { type: "ATM", offset: 0, dynamicRecalculation: false, parameters: {} },
    hedge: parsed.hedge || { type: "NONE", distance: 0, premium: 0, lots: 0, replacement: false, rehedgeRules: [], parameters: {} },
    position: parsed.position || { unit: "LOTS", value: 1, minLots: 1, maxLots: 10, multiplier: 1, confidenceMultiplier: false, maxPosition: 10 },
    adjustments: (Array.isArray(parsed.adjustments) ? parsed.adjustments : [])
      .filter((adj: any) => adj && typeof adj === "object")
      .map((adj: any) => ({
        ...withoutMeta(adj),
        id: adj.id || newId("adj"),
      })),
    stopLoss: parsed.stopLoss || { type: "COMBINED_PREMIUM", enabled: false, value: 0, initialStop: 0, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: { id: "", operator: "AND", rules: [], enabled: true, priority: 0 }, emergencyStop: 0, parameters: {} },
    ...(parsed.riskPolicy ? { riskPolicy: parsed.riskPolicy } : {}),
    ...(parsed.adjustmentPlan ? { adjustmentPlan: parsed.adjustmentPlan } : {}),
    exit: parsed.exit || { type: "TARGET_POINTS", enabled: false, value: 0, percentage: 100, trailingActivation: 0, trailDistance: 0, partialExit: [], timeExit: 0, parameters: {} },
    portfolio: parsed.portfolio || { maxMargin: 0, maxCapital: 0, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: { id: "", operator: "AND", rules: [], enabled: true, priority: 0 } },
    journal: parsed.journal || { captureLegDetails: true, captureMarketSnapshot: true, captureGreeks: true, capturePremium: true, captureStrikes: true, captureEntry: true, captureAdjustments: true, captureExit: true, capturePnL: true, captureExecutionCost: true, captureSlippage: true, captureMargin: true, enableAINotes: true, enableOperatorNotes: true, enableLessonsLearned: true, autoJournalAdjustments: true, autoJournalLegEvents: true, customFields: [] },
    legRelationship: parsed.legRelationship || { type: "INDEPENDENT", enabled: true, targetLegIds: [], parameters: {} },
    widthConfig: parsed.widthConfig || { type: "FIXED", value: 0, enabled: true, parameters: {} },
    status: "DRAFT",
    createdAt: parsed.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    tags: parsed.tags || [],
  };

  if (parsed.legRelationship?.type) {
    strategy.legRelationship = parsed.legRelationship;
  }

  // Non-enumerable marker so loadStrategy() can clear savedStrategyId even
  // when callers do not pass explicit options.
  Object.defineProperty(strategy, "__importedFromPackage", {
    value: true,
    enumerable: false,
    configurable: true,
  });

  return strategy;
}

function validateDNA(strategy: any, dna: any): { valid: boolean; warnings: string[] } {
  const warnings: string[] = [];
  if (!dna.composition) return { valid: false, warnings: ["DNA has no composition data."] };

  const comp = dna.composition;
  const actualLegCount = (strategy.legs || []).length;
  if (comp.totalLegs !== undefined && comp.totalLegs !== actualLegCount) {
    warnings.push(`Leg count mismatch: expected ${comp.totalLegs}, found ${actualLegCount}.`);
  }

  if (comp.strikeMethod && strategy.strike?.type && comp.strikeMethod !== strategy.strike.type) {
    warnings.push(`Strike method mismatch: expected ${comp.strikeMethod}, found ${strategy.strike.type}.`);
  }

  return { valid: warnings.length === 0, warnings };
}
