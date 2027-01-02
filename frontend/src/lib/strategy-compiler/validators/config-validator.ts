import { StrategyFamily, OptionLeg } from "@/types";
import { ParsedStrategyJSON, CompilerError } from "../types";
import { validateRuleLeaf } from "@/lib/rule-vocabulary";
import { validateRiskPolicy } from "@/lib/validation";
import { validateAdjustmentPlan } from "@/lib/kavach-adjustment";

const VALID_FAMILIES: StrategyFamily[] = [
  "SHORT_STRADDLE", "LONG_STRADDLE", "SHORT_STRANGLE", "LONG_STRANGLE",
  "CUSTOM", "IRON_FLY", "IRON_CONDOR", "BUTTERFLY", "CALENDAR",
  "RATIO_SPREAD", "DIAGONAL", "CUSTOM_MULTI_LEG",
];
const VALID_STRIKE_METHODS = new Set([
  "ATM", "ITM", "OTM", "DELTA", "PREMIUM", "FIXED_PRICE",
  "EXPECTED_MOVE", "PROBABILITY", "AI", "TARGET_CREDIT",
]);
const VALID_EXPIRIES = new Set(["WEEKLY", "MONTHLY", "QUARTERLY"]);
const MAX_RULE_GROUP_DEPTH = 10;

export interface ConfigValidationResult {
  valid: boolean;
  errors: CompilerError[];
  warnings: CompilerError[];
}

export function validateConfig(parsed: ParsedStrategyJSON, filename: string): ConfigValidationResult {
  const errors: CompilerError[] = [];
  const warnings: CompilerError[] = [];

  // Name
  if (!parsed.name || parsed.name.trim() === "") {
    errors.push({
      code: "MISSING_FIELD",
      message: "Strategy name is required",
      file: filename,
      severity: "error",
    });
  }

  // Family
  if (!parsed.family || !VALID_FAMILIES.includes(parsed.family)) {
    warnings.push({
      code: "INVALID_TYPE",
      message: `Strategy family '${parsed.family}' is not a recognized family`,
      file: filename,
      severity: "warning",
    });
  }

  // Legs — normalize non-arrays defensively so later operations never throw.
  const legs: OptionLeg[] = Array.isArray(parsed.legs) ? parsed.legs : [];
  if (!Array.isArray(parsed.legs)) {
    errors.push({
      code: "INVALID_TYPE",
      message: "'legs' must be an array",
      file: filename,
      severity: "error",
    });
  }
  if (legs.length === 0) {
    errors.push({
      code: "EMPTY_LEGS",
      message: "Strategy must have at least one leg",
      file: filename,
      severity: "error",
    });
  } else {
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg || typeof leg !== "object") {
        errors.push({
          code: "INVALID_TYPE",
          message: `Leg ${i + 1} must be an object`,
          file: filename,
          severity: "error",
        });
        continue;
      }
      validateLeg(leg, i, filename, errors, warnings);
    }
  }

  if (parsed.riskPolicy) {
    const policyErrors: string[] = [];
    validateRiskPolicy(parsed.riskPolicy, policyErrors);
    for (const message of policyErrors) {
      errors.push({
        code: "SCHEMA_VIOLATION",
        message,
        file: filename,
        severity: "error",
      });
    }
  }

  if (parsed.adjustmentPlan) {
    const planValidation = validateAdjustmentPlan(
      parsed.adjustmentPlan,
      { market: parsed.market, riskPolicy: parsed.riskPolicy },
      parsed.riskPolicy,
    );
    for (const message of planValidation.errors) {
      errors.push({
        code: "SCHEMA_VIOLATION",
        message,
        file: filename,
        severity: "error",
      });
    }
  }

  // Entry rules (structural + operator/category/value + maxRules semantic checks)
  if (!parsed.entryRules || !Array.isArray(parsed.entryRules.groups)) {
    errors.push({
      code: "NO_ENTRY_RULES",
      message: "Strategy must have entry rules defined",
      file: filename,
      severity: "error",
    });
  } else {
    const leafCount = validateRuleGroups(parsed.entryRules.groups as any[], filename, errors);
    const maxRules = Number(parsed.entryRules.maxRules);
    if (Number.isFinite(maxRules) && maxRules > 0 && leafCount > maxRules) {
      errors.push({
        code: "CONSISTENCY_ERROR",
        message: `Entry rules contain ${leafCount} leaf rules, exceeding maxRules (${maxRules})`,
        file: filename,
        severity: "error",
      });
    }
  }

  // Leg cross-reference / defined-risk semantics
  const legIds = new Set(legs.map((leg) => leg?.id).filter((id): id is string => typeof id === "string" && id.length > 0));
  const duplicateIds = new Set<string>();
  for (const leg of legs) {
    if (!leg?.id) continue;
    if (legIds.has(leg.id) && legs.filter((l) => l?.id === leg.id).length > 1) duplicateIds.add(leg.id);
  }
  for (const id of Array.from(duplicateIds)) {
    errors.push({
      code: "CONSISTENCY_ERROR",
      message: `Duplicate leg id '${id}' breaks cross-leg targeting`,
      file: filename,
      severity: "error",
    });
  }
  const checkLegRefs = (label: string, ids: unknown) => {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      if (typeof id === "string" && id.length > 0 && !legIds.has(id)) {
        errors.push({
          code: "CONSISTENCY_ERROR",
          message: `${label} references unknown leg id '${id}'`,
          file: filename,
          severity: "error",
        });
      }
    }
  };
  checkLegRefs("Strike targetLegIds", parsed.strike?.targetLegIds);
  checkLegRefs("Hedge targetLegIds", parsed.hedge?.targetLegIds);
  checkLegRefs("Exit targetLegIds", parsed.exit?.targetLegIds);
  checkLegRefs("Leg relationship targetLegIds", parsed.legRelationship?.targetLegIds);
  if (parsed.legRelationship?.primaryLegId && !legIds.has(parsed.legRelationship.primaryLegId)) {
    errors.push({
      code: "CONSISTENCY_ERROR",
      message: `Leg relationship references unknown primaryLegId '${parsed.legRelationship.primaryLegId}'`,
      file: filename,
      severity: "error",
    });
  }
  if (parsed.widthConfig?.referenceLegId && !legIds.has(parsed.widthConfig.referenceLegId)) {
    errors.push({
      code: "CONSISTENCY_ERROR",
      message: `Width config references unknown referenceLegId '${parsed.widthConfig.referenceLegId}'`,
      file: filename,
      severity: "error",
    });
  }
  const adjustments: any[] = Array.isArray(parsed.adjustments) ? parsed.adjustments : [];
  adjustments.forEach((adj, index) => {
    const adjustment = adj as any;
    checkLegRefs(`Adjustment ${index + 1} targetLegIds`, adjustment?.targetLegIds);
    const trigger = adjustment?.trigger ?? adjustment?.conditions;
    if (trigger && Array.isArray(trigger.rules) && trigger.rules.length > 0) {
      validateRuleGroups([trigger], filename, errors, `adjustments[${index}].trigger`);
    }
    if (Array.isArray(adjustment?.dependencies)) {
      for (const dep of adjustment.dependencies) {
        if (dep === adjustment.id || !adjustments.some((a) => a?.id === dep)) {
          errors.push({
            code: "CONSISTENCY_ERROR",
            message: `Adjustment ${index + 1} has invalid dependency '${dep}'`,
            file: filename,
            severity: "error",
          });
        }
      }
    }
  });

  const shortOptions = legs.filter((leg) => leg.action === "SELL" && (leg.side === "CE" || leg.side === "PE"));
  const longOptions = legs.filter((leg) => leg.action === "BUY" && (leg.side === "CE" || leg.side === "PE"));
  if (shortOptions.length > 0 && longOptions.length === 0) {
    warnings.push({
      code: "CONSISTENCY_ERROR",
      message: "Strategy has short option legs without any long option wing/hedge; verify defined-risk protection",
      file: filename,
      severity: "warning",
    });
  }

  // Portfolio
  if (!parsed.portfolio) {
    warnings.push({
      code: "MISSING_FIELD",
      message: "Portfolio rules not defined",
      file: filename,
      severity: "warning",
    });
  } else {
    if (parsed.portfolio.maxCapital <= 0) {
      warnings.push({
        code: "INVALID_TYPE",
        message: "Max capital should be greater than 0",
        file: filename,
        severity: "warning",
      });
    }
    if (parsed.portfolio.circuitBreaker <= 0) {
      warnings.push({
        code: "INVALID_TYPE",
        message: "Circuit breaker should be configured (> 0%)",
        file: filename,
        severity: "warning",
      });
    }
    // Risk consistency: currency stop-loss larger than configured max capital is contradictory.
    const sl: any = parsed.stopLoss as any;
    if (sl?.enabled && ["COMBINED_PREMIUM", "LEG_PREMIUM", "PORTFOLIO"].includes(String(sl.type)) &&
        Number.isFinite(Number(sl.value)) && Number(sl.value) > Number(parsed.portfolio.maxCapital)) {
      warnings.push({
        code: "CONSISTENCY_ERROR",
        message: `Stop loss ${sl.value} exceeds max capital ${parsed.portfolio.maxCapital}; verify units and limits`,
        file: filename,
        severity: "warning",
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function validateRuleGroups(
  groups: any[],
  filename: string,
  errors: CompilerError[],
  pathPrefix = "entryRules.groups",
): number {
  let leaves = 0;
  const visitGroup = (group: any, path: string, depth = 0) => {
    if (depth > MAX_RULE_GROUP_DEPTH) {
      errors.push({
        code: "SCHEMA_VIOLATION",
        message: `${path} exceeds maximum rule nesting depth of ${MAX_RULE_GROUP_DEPTH}`,
        file: filename,
        severity: "error",
      });
      return;
    }
    if (!group || !Array.isArray(group.rules)) {
      errors.push({
        code: "SCHEMA_VIOLATION",
        message: `${path} must be a rule group with a rules array`,
        file: filename,
        severity: "error",
      });
      return;
    }
    if (group.enabled === false) return;
    if (group.operator && !["AND", "OR", "NOT"].includes(String(group.operator))) {
      errors.push({
        code: "SCHEMA_VIOLATION",
        message: `${path} has unsupported group operator '${group.operator}'`,
        file: filename,
        severity: "error",
      });
    }
    group.rules.forEach((rule: any, index: number) => {
      const childPath = `${path}.rules[${index}]`;
      if (rule && Array.isArray(rule.rules) && !rule.field) {
        visitGroup(rule, childPath, depth + 1);
        return;
      }
      leaves += 1;
      if (!rule || typeof rule !== "object") {
        errors.push({
          code: "SCHEMA_VIOLATION",
          message: `${childPath} must be a rule object`,
          file: filename,
          severity: "error",
        });
        return;
      }
      const leafErrors: string[] = [];
      validateRuleLeaf(rule, childPath, leafErrors);
      for (const message of leafErrors) {
        errors.push({ code: "SCHEMA_VIOLATION", message, file: filename, severity: "error" });
      }
    });
  };
  groups.forEach((group, index) => visitGroup(group, `${pathPrefix}[${index}]`));
  return leaves;
}

function validateLeg(
  leg: OptionLeg,
  index: number,
  filename: string,
  errors: CompilerError[],
  warnings: CompilerError[]
): void {
  if (!leg.id) {
    warnings.push({
      code: "MISSING_FIELD",
      message: `Leg ${index + 1} is missing 'id'`,
      file: filename,
      severity: "warning",
    });
  }
  if (!leg.action || !["BUY", "SELL"].includes(leg.action)) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid action '${leg.action}'`,
      file: filename,
      severity: "error",
    });
  }
  if (!leg.side || !["CE", "PE", "FUT"].includes(leg.side)) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid side '${leg.side}'`,
      file: filename,
      severity: "error",
    });
  }
  if (!leg.strikeMethod) {
    warnings.push({
      code: "MISSING_FIELD",
      message: `Leg ${index + 1} is missing strikeMethod`,
      file: filename,
      severity: "warning",
    });
  } else if (!VALID_STRIKE_METHODS.has(String(leg.strikeMethod))) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid strikeMethod '${leg.strikeMethod}'`,
      file: filename,
      severity: "error",
    });
  }
  if (leg.expiry && !VALID_EXPIRIES.has(String(leg.expiry))) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid expiry '${leg.expiry}'`,
      file: filename,
      severity: "error",
    });
  }
  if (typeof leg.quantity !== "number" || !Number.isFinite(leg.quantity) || leg.quantity <= 0) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid quantity '${leg.quantity}'`,
      file: filename,
      severity: "error",
    });
  }
  if (leg.lotRatio !== undefined && (typeof leg.lotRatio !== "number" || !Number.isFinite(leg.lotRatio) || leg.lotRatio <= 0)) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid lotRatio '${leg.lotRatio}'`,
      file: filename,
      severity: "error",
    });
  }
  if (
    leg.strikeDistance !== undefined &&
    (typeof leg.strikeDistance !== "number" || !Number.isFinite(leg.strikeDistance) || leg.strikeDistance < 0)
  ) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Leg ${index + 1} has invalid strikeDistance '${leg.strikeDistance}'`,
      file: filename,
      severity: "error",
    });
  }
}
