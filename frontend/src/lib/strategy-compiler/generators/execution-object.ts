import {
  Strategy,
  OptionLeg,
  EntryRules,
  StrikeConfig,
  HedgeConfig,
  StopLossConfig,
  ExitConfig,
  PortfolioRules,
  AdjustmentTemplate,
  MarketEligibilityRule,
  LegRelationship,
  WidthConfig,
  StrategyFamily,
} from "@/types";
import {
  ExecutionObject,
  ExecutionMetadata,
  ExecutionConfig,
  ExecutionRules,
  RiskExecutionRules,
  ExecutionDNA,
  ExecutionValidation,
  CompilerError,
  ParsedStrategyJSON,
  ParsedDNAJSON,
} from "../types";

export interface ExecutionObjectInput {
  strategyJSON: ParsedStrategyJSON;
  dna: ParsedDNAJSON | null;
  packageHash: string;
  errors: CompilerError[];
  warnings: string[];
}

/**
 * Produce the final ExecutionObject from validated data.
 */
export function generateExecutionObject(input: ExecutionObjectInput): ExecutionObject {
  const { strategyJSON, dna, packageHash, errors, warnings } = input;
  const now = new Date().toISOString();

  const metadata: ExecutionMetadata = {
    name: strategyJSON.name,
    family: strategyJSON.family,
    version: strategyJSON.version,
    compiledAt: now,
    packageHash,
  };

  const config: ExecutionConfig = {
    id: strategyJSON.id,
    status: strategyJSON.status,
    riskProfile: strategyJSON.riskProfile,
    objective: strategyJSON.objective,
    description: strategyJSON.description,
    market: strategyJSON.market,
    position: strategyJSON.position,
    strike: strategyJSON.strike,
    hedge: strategyJSON.hedge,
    legRelationship: strategyJSON.legRelationship,
    widthConfig: strategyJSON.widthConfig,
    ...(strategyJSON.riskPolicy ? { riskPolicy: strategyJSON.riskPolicy } : {}),
    ...(strategyJSON.adjustmentPlan ? { adjustmentPlan: strategyJSON.adjustmentPlan } : {}),
  };

  const riskRules: RiskExecutionRules = {
    stopLoss: strategyJSON.stopLoss,
    portfolio: strategyJSON.portfolio,
    eligibility: strategyJSON.eligibility,
    ...(strategyJSON.riskPolicy ? { riskPolicy: strategyJSON.riskPolicy } : {}),
    ...(strategyJSON.adjustmentPlan ? { adjustmentPlan: strategyJSON.adjustmentPlan } : {}),
  };

  const rules: ExecutionRules = {
    entry: strategyJSON.entryRules,
    exit: strategyJSON.exit,
    risk: riskRules,
    adjustment: strategyJSON.adjustments,
  };

  const dnaObj: ExecutionDNA = dna
    ? {
        hash: dna.hash,
        version: dna.version,
        legCount: dna.composition.totalLegs,
        strikeMethod: dna.composition.strikeMethod,
        signature: dna.signature,
      }
    : {
        hash: "",
        version: strategyJSON.version,
        legCount: Array.isArray(strategyJSON.legs) ? strategyJSON.legs.length : 0,
        strikeMethod: strategyJSON.strike?.type || "ATM",
        signature: "",
      };

  const validation: ExecutionValidation = {
    passed: errors.filter((e) => e.severity === "error").length === 0,
    errors,
    warnings,
  };

  return {
    metadata,
    config,
    legs: strategyJSON.legs,
    rules,
    dna: dnaObj,
    validation,
  };
}
