import type { Strategy, RuleGroup, RuleNode } from "@/types";
import {
  EXPIRY_TYPE_VALUES,
  MARKET_CONDITION_VALUES,
  MARKET_INDEX_VALUES,
} from "@/lib/market-eligibility";
import { TIME_RE, validateRuleLeaf } from "@/lib/rule-vocabulary";
import { validateAdjustmentPlan } from "@/lib/kavach-adjustment";

export type StepValidation = {
  valid: boolean;
  errors: string[];
};
const STRIKE_METHODS = new Set([
  "ATM", "ITM", "OTM", "DELTA", "PREMIUM", "FIXED_PRICE",
  "EXPECTED_MOVE", "PROBABILITY", "AI", "TARGET_CREDIT",
]);
const EXPIRIES = new Set(["WEEKLY", "MONTHLY", "QUARTERLY"]);
const LEG_STOP_TYPES = new Set([
  "COMBINED_PREMIUM", "LEG_PREMIUM", "PREMIUM", "ATR", "VWAP", "EMA", "SMA", "SUPERTREND",
  "DELTA", "GAMMA", "THETA", "PORTFOLIO", "EMERGENCY", "DYNAMIC",
]);
const LEG_EXIT_TYPES = new Set([
  "TARGET_POINTS", "TARGET_PERCENT", "PREMIUM", "THETA_CAPTURE", "IV_CRUSH",
  "TIME", "TRAILING", "PARTIAL", "AI",
]);
const STRIKE_TYPES = new Set([
  "ATM", "ITM", "OTM", "DELTA", "PREMIUM", "EXPECTED_MOVE", "PROBABILITY",
  "AI", "FIXED_PRICE", "TARGET_CREDIT",
]);
const HEDGE_TYPES = new Set([
  "NONE", "LEG_WISE", "PORTFOLIO", "DYNAMIC", "DELTA", "GAMMA", "PREMIUM",
  "EXPECTED_MOVE", "WING", "AI",
]);
const JOURNAL_CUSTOM_FIELD_TYPES = new Set(["string", "number", "boolean", "date"]);
const ADJUSTMENT_TYPES = new Set([
  "PRICE", "DELTA_NEUTRAL", "GAMMA_NEUTRAL", "PREMIUM", "TIME",
  "LEG", "ROLL", "REHEDGE", "EXPIRY", "AI",
]);
const GROUP_OPERATORS = new Set(["AND", "OR", "NOT"]);
const MAX_RULE_GROUP_DEPTH = 10;

function validateRuleNode(node: RuleNode, path: string, errors: string[]): void {
  validateRuleLeaf(node, path, errors);
}

function validateRuleGroup(
  group: RuleGroup,
  path: string,
  errors: string[],
  counter: { count: number },
  depth = 0,
): void {
  if (depth > MAX_RULE_GROUP_DEPTH) {
    errors.push(`${path}: rule nesting exceeds maximum depth of ${MAX_RULE_GROUP_DEPTH}`);
    return;
  }
  // Disabled groups are skipped by the rule evaluator; an empty disabled
  // group must not block saving an otherwise valid strategy.
  if (group && (group as RuleGroup).enabled === false) return;
  if (!group || !Array.isArray(group.rules) || group.rules.length === 0) {
    errors.push(`${path} is empty`);
    return;
  }
  if (!GROUP_OPERATORS.has(group.operator)) {
    errors.push(`${path}: unsupported group operator '${String(group.operator)}'`);
  }
  group.rules.forEach((rule, index) => {
    const childPath = `${path} rule ${index + 1}`;
    if (rule && typeof rule === "object" && "rules" in rule) {
      validateRuleGroup(rule as RuleGroup, `${path} subgroup ${index + 1}`, errors, counter, depth + 1);
    } else {
      counter.count += 1;
      validateRuleNode(rule as RuleNode, childPath, errors);
    }
  });
}

function validateLegTargetReferences(strategy: Strategy, errors: string[]): void {
  const legIds = new Set(
    (strategy.legs ?? [])
      .map((leg) => leg.id)
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0),
  );
  const checkIds = (label: string, ids: unknown) => {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      if (typeof id === "string" && id.length > 0 && !legIds.has(id)) {
        errors.push(`${label} references unknown leg id '${id}'`);
      }
    }
  };
  checkIds("Strike targeting", strategy.strike?.targetLegIds);
  checkIds("Hedge targeting", strategy.hedge?.targetLegIds);
  checkIds("Exit targeting", strategy.exit?.targetLegIds);
  checkIds("Leg relationship targeting", strategy.legRelationship?.targetLegIds);
  const primary = strategy.legRelationship?.primaryLegId;
  if (primary && !legIds.has(primary)) {
    errors.push(`Leg relationship references unknown primaryLegId '${primary}'`);
  }
  const widthRef = strategy.widthConfig?.referenceLegId;
  if (widthRef && !legIds.has(widthRef)) {
    errors.push(`Width config references unknown referenceLegId '${widthRef}'`);
  }
  (strategy.adjustments ?? []).forEach((adjustment: any, index: number) => {
    checkIds(`Adjustment ${index + 1} targeting`, adjustment?.targetLegIds);
  });
}

export function validateRiskPolicy(policy: Strategy["riskPolicy"], errors: string[]): void {
  if (!policy) return;
  const stop = policy.stopLoss;
  const adj = policy.adjustment;

  if (stop) {
    if (stop.enabled) {
      const hasTrigger =
        (Number.isFinite(stop.maxLossAmount) && stop.maxLossAmount > 0) ||
        (Number.isFinite(stop.maxLossPercent) && stop.maxLossPercent > 0) ||
        (Number.isFinite(stop.pnlThreshold) && stop.pnlThreshold !== 0) ||
        Boolean(stop.triggerConditions);
      if (!hasTrigger) {
        errors.push("Final strategy stop loss is enabled but has no trigger (amount, percent, P&L threshold or condition)");
      }
    }
    if (!Number.isFinite(stop.maxLossAmount) || stop.maxLossAmount < 0) {
      errors.push("Final stop loss max loss amount cannot be negative");
    }
    if (!Number.isFinite(stop.maxLossPercent) || stop.maxLossPercent < 0 || stop.maxLossPercent > 100) {
      errors.push("Final stop loss max loss percent must be between 0 and 100");
    }
    if (stop.exitAllPositions !== true) {
      errors.push("Final strategy stop loss must exit all positions");
    }
    if (stop.priority !== "FINAL") {
      errors.push("Final strategy stop loss priority must be FINAL");
    }
    if (!Number.isInteger(stop.exitConfirmationTimeoutSeconds) || stop.exitConfirmationTimeoutSeconds < 0) {
      errors.push("Exit confirmation timeout must be a non-negative integer");
    }
    if (stop.triggerConditions) {
      const counter = { count: 0 };
      validateRuleGroup(stop.triggerConditions, "Final stop loss trigger conditions", errors, counter);
    }
  }

  if (adj) {
    if (adj.enabled) {
      if (!Array.isArray(adj.permittedAdjustmentTypes) || adj.permittedAdjustmentTypes.filter((t) => t.trim()).length === 0) {
        errors.push("Enabled adjustment policy requires at least one permitted adjustment type");
      }
      if (!Number.isInteger(adj.maxAdjustmentCount) || adj.maxAdjustmentCount < 1) {
        errors.push("Enabled adjustment policy requires max adjustment count of at least 1");
      }
    }
    for (const [label, value] of [
      ["Adjustment loss threshold", adj.adjustmentLossThreshold],
      ["Delta adjustment threshold", adj.deltaAdjustmentThreshold],
      ["Max delta exposure", adj.maxDeltaExposure],
      ["Permitted loss range min", adj.permittedLossRange?.minLoss],
      ["Permitted loss range max", adj.permittedLossRange?.maxLoss],
      ["Post-adjustment max delta exposure", adj.maxExposureAfterAdjustment?.maxDeltaExposure],
      ["Post-adjustment max notional", adj.maxExposureAfterAdjustment?.maxNotional],
    ] as const) {
      if (!Number.isFinite(value) || value < 0) errors.push(`${label} cannot be negative`);
    }
    if (!Number.isInteger(adj.maxAdjustmentCount) || adj.maxAdjustmentCount < 0) {
      errors.push("Max adjustment count must be a non-negative integer");
    }
    if (
      adj.permittedLossRange &&
      adj.permittedLossRange.minLoss > adj.permittedLossRange.maxLoss &&
      adj.permittedLossRange.maxLoss > 0
    ) {
      errors.push("Permitted adjustment loss range min cannot exceed max");
    }
    for (const [label, group] of [
      ["Adjustment activation conditions", adj.activationConditions],
      ["Adjustment prohibited conditions", adj.prohibitedConditions],
    ] as const) {
      if (group) {
        const counter = { count: 0 };
        validateRuleGroup(group, label, errors, counter);
      }
    }
  }
}

export const STEP_NAMES: Record<number, string> = {
  1: "Family & Market",
  2: "Legs",
  3: "Entry Rules",
  4: "Strike",
  5: "Hedge",
  6: "Adjustments",
  7: "Risk Rules",
  8: "Exit",
  9: "Journal",
  10: "Outputs",
};

export interface AllStepsValidation {
  valid: boolean;
  errorsByStep: Array<{ step: number; stepName: string; errors: string[] }>;
  errors: string[];
  firstInvalidStep: number | null;
}

/**
 * P2-02: aggregate validation of all 10 Builder steps.
 *
 * Used by "Finish & Save" so a strategy cannot be marked finished/redirected
 * with incomplete or invalid steps. "Save draft" remains allowed for incomplete
 * work and explicitly persists/labels the strategy as DRAFT.
 */
export function validateAllSteps(strategy: Strategy): AllStepsValidation {
  const errorsByStep: Array<{ step: number; stepName: string; errors: string[] }> = [];
  const errors: string[] = [];
  for (let step = 1; step <= 10; step += 1) {
    const result = validateStep(step, strategy);
    if (!result.valid && result.errors.length > 0) {
      const stepName = STEP_NAMES[step] ?? `Step ${step}`;
      errorsByStep.push({ step, stepName, errors: result.errors });
      for (const error of result.errors) {
        errors.push(`Step ${step} (${stepName}): ${error}`);
      }
    }
  }
  return {
    valid: errorsByStep.length === 0,
    errorsByStep,
    errors,
    firstInvalidStep: errorsByStep[0]?.step ?? null,
  };
}

export function validateStep(step: number, strategy: Strategy): StepValidation {
  const errors: string[] = [];

  switch (step) {
    case 1: {
      if (!strategy.info.family) errors.push("Select a strategy family");
      if (!strategy.info.name?.trim()) errors.push("Enter a strategy name");
      if (!strategy.info.description?.trim()) errors.push("Enter a strategy description");
      if (!strategy.info.riskProfile) errors.push("Select a risk profile");
      else if (!["LOW", "MEDIUM", "HIGH", "EXTREME", "DEFINED"].includes(strategy.info.riskProfile)) {
        errors.push(`Unsupported risk profile '${String(strategy.info.riskProfile)}'`);
      }
      if (!strategy.info.objective) errors.push("Select an objective");

      const market = strategy.market;
      if (market) {
        (market.indices ?? []).forEach((index) => {
          if (!MARKET_INDEX_VALUES.has(index)) errors.push(`Unsupported market index '${String(index)}'`);
        });
        (market.expiry ?? []).forEach((expiry) => {
          if (!EXPIRY_TYPE_VALUES.has(expiry)) errors.push(`Unsupported expiry '${String(expiry)}'`);
        });
        (market.stocks ?? []).forEach((stock, index) => {
          if (typeof stock !== "string" || !stock.trim()) errors.push(`Stock symbol ${index + 1} cannot be blank`);
        });
        const hours = market.tradingHours;
        if (hours) {
          if (!TIME_RE.test(hours.start || "") || !TIME_RE.test(hours.end || "")) {
            errors.push("Trading hours must use HH:MM (24-hour)");
          } else if (hours.start >= hours.end) {
            errors.push("Trading start time must be before end time");
          }
        }
        (market.customSessions ?? []).forEach((session, index) => {
          const label = `Custom session ${index + 1}`;
          if (!session.name?.trim()) errors.push(`${label}: name is required`);
          if (!TIME_RE.test(session.start || "") || !TIME_RE.test(session.end || "")) {
            errors.push(`${label}: start and end times must use HH:MM (24-hour)`);
          } else if (session.start >= session.end) {
            errors.push(`${label}: start time must be before end time`);
          }
        });
      }

      (strategy.eligibility ?? []).forEach((rule, index) => {
        const label = `Eligibility rule ${index + 1}`;
        if (!MARKET_CONDITION_VALUES.has(rule.condition)) {
          errors.push(`${label}: unsupported condition '${String(rule.condition)}'`);
        }
        if (!Number.isInteger(rule.priority) || rule.priority < 1) {
          errors.push(`${label}: priority must be a positive integer`);
        }
        if (!Number.isFinite(rule.confidence) || rule.confidence < 0 || rule.confidence > 100) {
          errors.push(`${label}: confidence must be between 0 and 100`);
        }
        if (
          rule.parameters !== undefined &&
          (rule.parameters === null || typeof rule.parameters !== "object" || Array.isArray(rule.parameters))
        ) {
          errors.push(`${label}: parameters must be a JSON object`);
        }
      });
      break;
    }
    case 2: {
      if (!strategy.legs || strategy.legs.length === 0) errors.push("Add at least one leg");
      const invalidLegs = strategy.legs.filter((l) => !l.side || !l.action || !l.strikeMethod);
      if (invalidLegs.length > 0) errors.push(`${invalidLegs.length} leg(s) have incomplete configuration`);
      const seenLegIds = new Map<string, number>();
      strategy.legs.forEach((leg, index) => {
        const label = `Leg ${leg.legNumber || index + 1}`;
        if (!leg.id || !String(leg.id).trim()) {
          errors.push(`${label}: leg id is required`);
        } else {
          seenLegIds.set(leg.id, (seenLegIds.get(leg.id) ?? 0) + 1);
        }
        if (!["BUY", "SELL"].includes(leg.action)) errors.push(`${label}: action must be BUY or SELL`);
        if (!["CE", "PE", "FUT"].includes(leg.side)) errors.push(`${label}: side must be CE, PE or FUT`);
        if (leg.strikeMethod && !STRIKE_METHODS.has(leg.strikeMethod)) {
          errors.push(`${label}: unsupported strike method '${leg.strikeMethod}'`);
        }
        if (leg.expiry && !EXPIRIES.has(leg.expiry)) {
          errors.push(`${label}: unsupported expiry '${leg.expiry}'`);
        }
        if (!Number.isFinite(leg.quantity) || leg.quantity <= 0) {
          errors.push(`${label}: quantity must be greater than 0`);
        }
        if (!Number.isFinite(leg.lotRatio) || leg.lotRatio <= 0) {
          errors.push(`${label}: lot ratio must be greater than 0`);
        }
        if (!Number.isFinite(leg.strikeDistance) || leg.strikeDistance < 0) {
          errors.push(`${label}: strike distance must be a non-negative number`);
        }
        if (leg.delta !== undefined && (!Number.isFinite(leg.delta) || leg.delta < -1 || leg.delta > 1)) {
          errors.push(`${label}: delta must be between -1 and 1`);
        }
        if (leg.premium !== undefined && (!Number.isFinite(leg.premium) || leg.premium < 0)) {
          errors.push(`${label}: premium cannot be negative`);
        }
        if (leg.probability !== undefined && (!Number.isFinite(leg.probability) || leg.probability < 0 || leg.probability > 100)) {
          errors.push(`${label}: probability must be between 0 and 100`);
        }
        if (leg.fixedPrice !== undefined && (!Number.isFinite(leg.fixedPrice) || leg.fixedPrice < 0)) {
          errors.push(`${label}: fixed price cannot be negative`);
        }
        if (leg.targetCredit !== undefined && (!Number.isFinite(leg.targetCredit) || leg.targetCredit < 0)) {
          errors.push(`${label}: target credit cannot be negative`);
        }
        if (leg.stopType && !LEG_STOP_TYPES.has(leg.stopType)) {
          errors.push(`${label}: unsupported stop type '${String(leg.stopType)}'`);
        }
        if (leg.stopValue !== undefined && (!Number.isFinite(leg.stopValue) || leg.stopValue < 0)) {
          errors.push(`${label}: stop value cannot be negative`);
        }
        if (leg.emergencyStop !== undefined && (!Number.isFinite(leg.emergencyStop) || leg.emergencyStop < 0)) {
          errors.push(`${label}: emergency stop cannot be negative`);
        }
        if (leg.trailingStop !== undefined && (!Number.isFinite(leg.trailingStop) || leg.trailingStop < 0)) {
          errors.push(`${label}: trailing stop cannot be negative`);
        }
        if (leg.exitType && !LEG_EXIT_TYPES.has(leg.exitType)) {
          errors.push(`${label}: unsupported exit type '${String(leg.exitType)}'`);
        }
        if (leg.exitValue !== undefined && (!Number.isFinite(leg.exitValue) || leg.exitValue < 0)) {
          errors.push(`${label}: exit value cannot be negative`);
        }
        if (leg.exitPercentage !== undefined && (!Number.isFinite(leg.exitPercentage) || leg.exitPercentage < 0 || leg.exitPercentage > 100)) {
          errors.push(`${label}: exit percentage must be between 0 and 100`);
        }
        if (leg.timeExit !== undefined && (!Number.isFinite(leg.timeExit) || leg.timeExit < 0)) {
          errors.push(`${label}: time exit cannot be negative`);
        }
      });
      seenLegIds.forEach((count, id) => {
        if (count > 1) errors.push(`Duplicate leg id '${id}' breaks cross-leg targeting`);
      });
      validateLegTargetReferences(strategy, errors);
      break;
    }
    case 3: {
      // Entry rules are optional, but any group that exists must be valid.
      const groups = strategy.entryRules?.groups ?? [];
      if (groups.length > 0) {
        const counter = { count: 0 };
        groups.forEach((g, index) => validateRuleGroup(g, `Entry rule group ${index + 1}`, errors, counter));
        const maxRules = strategy.entryRules?.maxRules;
        if (typeof maxRules === "number" && maxRules > 0 && counter.count > maxRules) {
          errors.push(`Entry rules exceed maxRules (${counter.count} > ${maxRules})`);
        }
      }
      break;
    }
    case 4: {
      if (!strategy.strike?.type) errors.push("Select a strike selection method");
      else if (!STRIKE_TYPES.has(strategy.strike.type)) {
        errors.push(`Unsupported strike selection method '${String(strategy.strike.type)}'`);
      }
      if (
        strategy.strike?.parameters !== undefined &&
        (strategy.strike.parameters === null ||
          typeof strategy.strike.parameters !== "object" ||
          Array.isArray(strategy.strike.parameters))
      ) {
        errors.push("Strike parameters must be a JSON object");
      }
      validateLegTargetReferences(strategy, errors);
      break;
    }
    case 5: {
      if (!strategy.hedge?.type) errors.push("Select a hedge type");
      else if (!HEDGE_TYPES.has(strategy.hedge.type)) {
        errors.push(`Unsupported hedge type '${String(strategy.hedge.type)}'`);
      }
      const hedge = strategy.hedge;
      if (hedge) {
        if (
          hedge.parameters !== undefined &&
          (hedge.parameters === null || typeof hedge.parameters !== "object" || Array.isArray(hedge.parameters))
        ) {
          errors.push("Hedge parameters must be a JSON object");
        }
        if (hedge.rehedgeRules !== undefined) {
          if (!Array.isArray(hedge.rehedgeRules)) {
            errors.push("Re-hedge rules must be an array of rule groups");
          } else {
            const counter = { count: 0 };
            hedge.rehedgeRules.forEach((group, index) => {
              if (!group || typeof group !== "object" || Array.isArray(group)) {
                errors.push(`Re-hedge rule group ${index + 1} must be an object`);
                return;
              }
              if (Array.isArray(group.rules) && group.rules.length > 0) {
                validateRuleGroup(group, `Re-hedge rule group ${index + 1}`, errors, counter);
              }
            });
          }
        }
        if (
          (typeof hedge.distance === "number" && (!Number.isFinite(hedge.distance) || hedge.distance < 0)) ||
          (typeof hedge.premium === "number" && (!Number.isFinite(hedge.premium) || hedge.premium < 0)) ||
          (typeof hedge.lots === "number" && (!Number.isFinite(hedge.lots) || hedge.lots < 0))
        ) {
          errors.push("Hedge distance, premium and lots cannot be negative");
        }
      }
      validateLegTargetReferences(strategy, errors);
      break;
    }
    case 6: {
      const adjustments: any[] = strategy.adjustments ?? [];
      const invalid = adjustments.filter((a) => !a.type || !a.action);
      if (invalid.length > 0) errors.push(`${invalid.length} adjustment(s) need a type and action`);

      const idCounts = new Map<string, number>();
      for (const adjustment of adjustments) {
        if (typeof adjustment?.id === "string" && adjustment.id.trim()) {
          idCounts.set(adjustment.id, (idCounts.get(adjustment.id) ?? 0) + 1);
        }
      }
      Array.from(idCounts.entries()).forEach(([id, count]) => {
        if (count > 1) errors.push(`Duplicate adjustment id '${id}'`);
      });
      const adjustmentIds = new Set(idCounts.keys());

      adjustments.forEach((a: any, index: number) => {
        if (!a.type || !a.action) return;
        if (!ADJUSTMENT_TYPES.has(String(a.type))) {
          errors.push(`Adjustment ${index + 1}: unsupported type '${String(a.type)}'`);
        }
        const counter = { count: 0 };
        const trigger = a.trigger ?? a.conditions;
        if (trigger && Array.isArray(trigger.rules) && trigger.rules.length > 0) {
          validateRuleGroup(trigger, `Adjustment ${index + 1} trigger`, errors, counter);
        }
        if (typeof a.maxExecutions === "number" && a.maxExecutions < 0) {
          errors.push(`Adjustment ${index + 1}: maxExecutions cannot be negative`);
        }
        if (typeof a.coolingPeriod === "number" && a.coolingPeriod < 0) {
          errors.push(`Adjustment ${index + 1}: coolingPeriod cannot be negative`);
        }
        if (
          a.actionParameters !== undefined &&
          (a.actionParameters === null || typeof a.actionParameters !== "object" || Array.isArray(a.actionParameters))
        ) {
          errors.push(`Adjustment ${index + 1}: actionParameters must be a JSON object`);
        }
        if (a.dependencies !== undefined) {
          if (!Array.isArray(a.dependencies) || a.dependencies.some((d: unknown) => typeof d !== "string")) {
            errors.push(`Adjustment ${index + 1}: dependencies must be an array of adjustment ids`);
          } else {
            for (const dep of a.dependencies as string[]) {
              if (dep === a.id) {
                errors.push(`Adjustment ${index + 1}: an adjustment cannot depend on itself`);
              } else if (!adjustmentIds.has(dep)) {
                errors.push(`Adjustment ${index + 1}: dependency '${dep}' does not reference an existing adjustment`);
              }
            }
          }
        }
      });
      validateLegTargetReferences(strategy, errors);
      break;
    }
    case 7: {
      if (!strategy.stopLoss?.type) errors.push("Select a stop-loss type");
      else if (!LEG_STOP_TYPES.has(strategy.stopLoss.type)) {
        errors.push(`Unsupported stop-loss type '${String(strategy.stopLoss.type)}'`);
      }
      if (!strategy.position?.value || strategy.position.value <= 0) errors.push("Enter a position size");
      if (!strategy.portfolio?.maxMargin || strategy.portfolio.maxMargin <= 0) errors.push("Enter a maximum margin");

      const stop = strategy.stopLoss;
      if (stop?.enabled) {
        if (!Number.isFinite(stop.value) || stop.value <= 0) {
          errors.push("Enabled stop loss needs a value greater than 0");
        }
      }
      if (
        stop?.value < 0 ||
        stop?.initialStop < 0 ||
        stop?.trailingStop < 0 ||
        stop?.emergencyStop < 0 ||
        stop?.timeBasedStop < 0
      ) {
        errors.push("Stop-loss values cannot be negative");
      }
      const pos = strategy.position;
      if (pos && pos.minLots > 0 && pos.maxLots > 0 && pos.minLots > pos.maxLots) {
        errors.push("Min lots cannot exceed max lots");
      }
      if (pos) {
        if (typeof pos.multiplier === "number" && (!Number.isFinite(pos.multiplier) || pos.multiplier < 0)) {
          errors.push("Quantity multiplier cannot be negative");
        }
        if (typeof pos.maxPosition === "number" && (!Number.isFinite(pos.maxPosition) || pos.maxPosition < 0)) {
          errors.push("Hard max position cannot be negative");
        }
      }
      const stopParams = stop?.parameters;
      if (
        stopParams !== undefined &&
        (stopParams === null || typeof stopParams !== "object" || Array.isArray(stopParams))
      ) {
        errors.push("Stop-loss parameters must be a JSON object");
      }
      if (
        stop?.conditionalStop !== undefined &&
        (stop.conditionalStop === null ||
          typeof stop.conditionalStop !== "object" ||
          Array.isArray(stop.conditionalStop))
      ) {
        errors.push("Conditional stop rules must be a rule group object");
      }
      const portfolio = strategy.portfolio;
      if (portfolio) {
        if (portfolio.maxMargin < 0 || portfolio.maxCapital < 0) errors.push("Portfolio limits cannot be negative");
        if (portfolio.circuitBreaker < 0 || portfolio.circuitBreaker > 100) {
          errors.push("Circuit breaker must be between 0 and 100%");
        }
        if (
          typeof portfolio.maxPositions === "number" &&
          (!Number.isInteger(portfolio.maxPositions) || portfolio.maxPositions < 0)
        ) {
          errors.push("Max positions must be a non-negative integer");
        }
        if (
          portfolio.strategyDisableRules !== undefined &&
          (portfolio.strategyDisableRules === null ||
            typeof portfolio.strategyDisableRules !== "object" ||
            Array.isArray(portfolio.strategyDisableRules))
        ) {
          errors.push("Strategy disable rules must be a rule group object");
        }
      }
      validateRiskPolicy(strategy.riskPolicy, errors);
      if (strategy.adjustmentPlan) {
        const planValidation = validateAdjustmentPlan(strategy.adjustmentPlan, strategy, strategy.riskPolicy);
        errors.push(...planValidation.errors);
      }
      break;
    }
    case 8: {
      if (!strategy.exit?.type) errors.push("Select an exit method");
      else if (!LEG_EXIT_TYPES.has(strategy.exit.type)) {
        errors.push(`Unsupported exit type '${String(strategy.exit.type)}'`);
      }
      const exit = strategy.exit;
      if (exit) {
        if (exit.value < 0 || exit.percentage < 0 || exit.percentage > 100) {
          errors.push("Exit percentage must be between 0 and 100 and value cannot be negative");
        }
        if (exit.timeExit < 0 || exit.trailingActivation < 0 || exit.trailDistance < 0) {
          errors.push("Exit timing/trailing values cannot be negative");
        }
        (exit.partialExit || []).forEach((pe, index) => {
          if (pe.percentage <= 0 || pe.percentage > 100) {
            errors.push(`Partial exit ${index + 1}: percentage must be between 1 and 100`);
          }
          if (pe.target < 0) errors.push(`Partial exit ${index + 1}: target cannot be negative`);
        });
      }
      validateLegTargetReferences(strategy, errors);
      break;
    }
    case 9: {
      // Journal configuration is optional; defaults are applied by the store.
      const journal = strategy.journal;
      if (journal) {
        if (!Array.isArray(journal.customFields)) {
          errors.push("Journal custom fields must be an array");
        } else {
          journal.customFields.forEach((field, index) => {
            const label = `Journal custom field ${index + 1}`;
            if (!field || typeof field !== "object" || Array.isArray(field)) {
              errors.push(`${label} must be an object`);
              return;
            }
            if (typeof field.name !== "string" || !field.name.trim()) {
              errors.push(`${label}: name is required`);
            }
            if (!JOURNAL_CUSTOM_FIELD_TYPES.has(field.type)) {
              errors.push(`${label}: unsupported type '${String(field.type)}'`);
            }
            if (typeof field.required !== "boolean") {
              errors.push(`${label}: required must be a boolean`);
            }
          });
        }
        if (
          journal.captureLegDetails !== undefined &&
          typeof journal.captureLegDetails !== "boolean"
        ) {
          errors.push("Journal captureLegDetails must be a boolean");
        }
        if (
          journal.autoJournalLegEvents !== undefined &&
          typeof journal.autoJournalLegEvents !== "boolean"
        ) {
          errors.push("Journal autoJournalLegEvents must be a boolean");
        }
      }
      break;
    }
    case 10: {
      // Output generation does not block finishing.
      break;
    }
  }

  return { valid: errors.length === 0, errors };
}
