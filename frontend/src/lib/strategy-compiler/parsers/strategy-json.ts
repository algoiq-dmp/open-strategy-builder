import {
  StrategyFamily,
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
  RiskManagementPolicy,
  KavachAdjustmentPlan,
} from "@/types";
import { ParsedStrategyJSON, CompilerError } from "../types";

export interface ParseJSONResult {
  data: ParsedStrategyJSON | null;
  errors: CompilerError[];
}

export function parseStrategyJSON(content: string, filename: string): ParseJSONResult {
  const errors: CompilerError[] = [];
  let raw: Record<string, unknown>;

  try {
    raw = JSON.parse(content);
  } catch {
    errors.push({
      code: "INVALID_JSON",
      message: `Failed to parse ${filename} as JSON`,
      file: filename,
      severity: "error",
    });
    return { data: null, errors };
  }

  if (typeof raw !== "object" || raw === null) {
    errors.push({
      code: "SCHEMA_VIOLATION",
      message: `${filename} must be a JSON object`,
      file: filename,
      severity: "error",
    });
    return { data: null, errors };
  }

  const requiredFields = ["id", "name", "family", "legs"];
  for (const field of requiredFields) {
    if (raw[field] === undefined || raw[field] === null || (field === "legs" && !Array.isArray(raw.legs))) {
      errors.push({
        code: "MISSING_FIELD",
        message: `Required field '${field}' missing from ${filename}`,
        file: filename,
        severity: "error",
      });
    }
  }

  const data: ParsedStrategyJSON = {
    id: String(raw.id || ""),
    name: String(raw.name || ""),
    version: String(raw.version || ""),
    status: String(raw.status || ""),
    family: (raw.family as StrategyFamily) || "CUSTOM",
    riskProfile: String(raw.riskProfile || ""),
    objective: String(raw.objective || ""),
    description: String(raw.description || ""),
    owner: String(raw.owner || ""),
    legs: Array.isArray(raw.legs) ? (raw.legs as OptionLeg[]) : [],
    entryRules: (raw.entryRules as EntryRules) || { groups: [], maxRules: 0 },
    strike: (raw.strike as StrikeConfig) || {
      type: "ATM",
      offset: 0,
      dynamicRecalculation: false,
      parameters: {},
    },
    hedge: (raw.hedge as HedgeConfig) || {
      type: "NONE",
      distance: 0,
      premium: 0,
      lots: 0,
      replacement: false,
      rehedgeRules: [],
      parameters: {},
    },
    ...(raw.riskPolicy && typeof raw.riskPolicy === "object" && !Array.isArray(raw.riskPolicy)
      ? { riskPolicy: raw.riskPolicy as RiskManagementPolicy }
      : {}),
    ...(raw.adjustmentPlan && typeof raw.adjustmentPlan === "object" && !Array.isArray(raw.adjustmentPlan)
      ? { adjustmentPlan: raw.adjustmentPlan as KavachAdjustmentPlan }
      : {}),
    stopLoss: (raw.stopLoss as StopLossConfig) || {
      type: "COMBINED_PREMIUM",
      enabled: false,
      value: 0,
      initialStop: 0,
      trailingStop: 0,
      timeBasedStop: 0,
      adaptiveStop: false,
      conditionalStop: {
        id: "default",
        operator: "AND",
        rules: [],
        enabled: false,
        priority: 0,
      },
      emergencyStop: 0,
      parameters: {},
    },
    exit: (raw.exit as ExitConfig) || {
      type: "TARGET_POINTS",
      enabled: false,
      value: 0,
      percentage: 0,
      trailingActivation: 0,
      trailDistance: 0,
      partialExit: [],
      timeExit: 0,
      parameters: {},
    },
    portfolio: (raw.portfolio as PortfolioRules) || {
      maxMargin: 0,
      maxCapital: 0,
      maxDelta: 0,
      maxGamma: 0,
      maxVega: 0,
      maxTheta: 0,
      maxTrades: 0,
      maxPositions: 0,
      maxCorrelation: 0,
      circuitBreaker: 0,
      strategyDisableRules: {
        id: "default",
        operator: "AND",
        rules: [],
        enabled: false,
        priority: 0,
      },
    },
    adjustments: Array.isArray(raw.adjustments) ? (raw.adjustments as AdjustmentTemplate[]) : [],
    market: (raw.market as ParsedStrategyJSON["market"]) || {
      indices: [],
      stocks: [],
      expiry: [],
      tradingHours: { start: "", end: "" },
      customSessions: [],
    },
    position: (raw.position as ParsedStrategyJSON["position"]) || {
      unit: "LOTS",
      value: 0,
      minLots: 0,
      maxLots: 0,
      multiplier: 1,
      confidenceMultiplier: false,
      maxPosition: 0,
    },
    legRelationship: (raw.legRelationship as LegRelationship) || {
      type: "INDEPENDENT",
      enabled: false,
      targetLegIds: [],
      parameters: {},
    },
    widthConfig: (raw.widthConfig as WidthConfig) || {
      type: "FIXED",
      value: 0,
      enabled: false,
    },
    eligibility: Array.isArray(raw.eligibility) ? (raw.eligibility as MarketEligibilityRule[]) : [],
  };

  // Validate legs array; non-arrays are normalized to [] so downstream
  // validation/compilation never crashes on `.map`/`.length`.
  if (!Array.isArray(raw.legs)) {
    errors.push({
      code: "INVALID_TYPE",
      message: "'legs' must be an array",
      file: filename,
      severity: "error",
    });
    data.legs = [];
  }
  if (raw.adjustments !== undefined && !Array.isArray(raw.adjustments)) {
    errors.push({
      code: "INVALID_TYPE",
      message: "'adjustments' must be an array",
      file: filename,
      severity: "error",
    });
  }
  if (raw.riskPolicy !== undefined && (raw.riskPolicy === null || typeof raw.riskPolicy !== "object" || Array.isArray(raw.riskPolicy))) {
    errors.push({
      code: "INVALID_TYPE",
      message: "'riskPolicy' must be an object",
      file: filename,
      severity: "error",
    });
  }
  if (raw.adjustmentPlan !== undefined && raw.adjustmentPlan !== null && (typeof raw.adjustmentPlan !== "object" || Array.isArray(raw.adjustmentPlan))) {
    errors.push({
      code: "INVALID_TYPE",
      message: "'adjustmentPlan' must be an object",
      file: filename,
      severity: "error",
    });
  }

  return { data, errors };
}
