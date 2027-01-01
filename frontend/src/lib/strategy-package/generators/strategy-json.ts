import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateStrategyJSON(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const json = {
    id: strategy.id,
    name: info.name,
    version: "v" + (strategy.version || 1),
    status: strategy.status || "DRAFT",
    generatedAt: date,
    family: info.family,
    riskProfile: info.riskProfile,
    objective: info.objective || "",
    description: info.description || "",
    owner: info.owner || "",
    notes: info.notes || "",
    tags: strategy.tags ?? info.tags ?? [],
    market: strategy.market,
    position: strategy.position,
    legs: (strategy.legs || []).map((leg: any) => {
      const { _meta: _ignored, ...rest } = leg;
      return rest;
    }),
    legRelationship: strategy.legRelationship,
    widthConfig: strategy.widthConfig,
    entryRules: strategy.entryRules,
    strike: strategy.strike,
    hedge: strategy.hedge,
    stopLoss: strategy.stopLoss,
    ...(strategy.riskPolicy ? { riskPolicy: strategy.riskPolicy } : {}),
    ...(strategy.adjustmentPlan ? { adjustmentPlan: strategy.adjustmentPlan } : {}),
    exit: strategy.exit,
    portfolio: strategy.portfolio,
    adjustments: (strategy.adjustments || []).map((adj: any) => {
      const { _meta: _ignored, ...rest } = adj;
      return rest;
    }),
    eligibility: strategy.eligibility || [],
    journal: strategy.journal,
  };

  const content = JSON.stringify(json, null, 2);

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-Strategy.json`,
    content,
    type: "json",
    category: "machine",
    description: "Complete strategy configuration in JSON format for machine consumption.",
  };
}
