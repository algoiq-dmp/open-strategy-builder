import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateMetadataJSON(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const json = {
    strategyId: strategy.id || "unknown",
    name: info.name || "Untitled Strategy",
    version: "v" + (strategy.version || 1),
    createdAt: date,
    updatedAt: date,
    status: strategy.status || "draft",
    owner: info.owner || "",
    family: info.family || "",
    riskProfile: info.riskProfile || "",
    tags: info.tags || [],
    description: info.description?.substring(0, 200) || "",
    stats: {
      totalLegs: (strategy.legs || []).length,
      totalAdjustments: (strategy.adjustments || []).length,
      totalEntryRules: (strategy.entryRules?.groups || []).reduce((sum: number, g: any) => sum + (g.rules?.length || 0), 0),
      eligibilityRules: (strategy.eligibility || []).filter((r: any) => r.enabled).length,
      hasHedge: strategy.hedge?.type !== "NONE",
      hasStopLoss: !!strategy.stopLoss?.enabled,
    },
    package: {
      format: "osf-strategy-package",
      version: "2.0.0",
      generator: "OSF Builder",
      generatedAt: date,
      files: [],
    },
  };

  const content = JSON.stringify(json, null, 2);

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-Metadata.json`,
    content,
    type: "json",
    category: "metadata",
    description: "Strategy metadata including identity, stats, and package format version.",
  };
}
