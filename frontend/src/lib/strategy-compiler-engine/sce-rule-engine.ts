import type {
  CompilerRequirement,
} from "./types";
import type {
  RuleNode, RuleGroup, EntryRules, StopLossConfig,
  ExitConfig, PortfolioRules,
} from "@/types";
import { validateRuleLeaf } from "@/lib/rule-vocabulary";

const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Normalize a user/AI time string into canonical HH:MM (24-hour). */
export function canonicalTime(raw: string | undefined | null, fallback: string): string {
  const value = String(raw ?? "").trim();
  if (!value) return fallback;
  if (TIME_HHMM.test(value)) return value;
  const digitMatch = value.match(/(?:^|\D)(\d{1,2})[:.](\d{2})(?:\D|$)/);
  if (digitMatch) {
    const h = Number(digitMatch[1]);
    const m = Number(digitMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  const lower = value.toLowerCase();
  if (/(eod|end of day|close|closing)/.test(lower)) return "15:15";
  if (/(open|start|morning)/.test(lower)) return "09:15";
  if (/(daily|every day|once|day)/.test(lower)) return "09:15";
  if (/hour/.test(lower)) return "10:15";
  return fallback;
}

function firstNumber(raw: string | undefined | null, fallback: number): number {
  const match = String(raw ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!match) return fallback;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : fallback;
}

function lastNumber(raw: string | undefined | null, fallback: number): number {
  const matches = String(raw ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return fallback;
  const n = Number(matches[matches.length - 1]);
  return Number.isFinite(n) ? n : fallback;
}

export interface RuleValidationResult {
  valid: boolean;
  errors: RuleEngineError[];
  warnings: RuleEngineWarning[];
}

export interface RuleEngineError {
  code: string;
  message: string;
  ruleId?: string;
}

export interface RuleEngineWarning {
  code: string;
  message: string;
  ruleId?: string;
}

export interface RuleSet {
  entry: EntryRules;
  exit: ExitConfig;
  stopLoss: StopLossConfig;
  portfolio: PortfolioRules;
  adjustments: RuleGroup[];
}

const UUID = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export class SceRuleEngine {
  generateRules(requirements: CompilerRequirement[]): RuleSet {
    const reqMap = new Map(requirements.map((r) => [r.field, r.value || ""]));
    const triggers = reqMap.get("entryTriggers") || "";
    const exitType = reqMap.get("exitType") || "TARGET_POINTS";
    const stopType = reqMap.get("stopLossType") || "COMBINED_PREMIUM";

    return {
      entry: this.buildEntryRules(triggers, reqMap),
      exit: this.buildExitConfig(exitType, reqMap),
      stopLoss: this.buildStopLoss(stopType, reqMap),
      portfolio: this.buildPortfolioRules(reqMap),
      adjustments: this.buildAdjustmentRules(reqMap.get("strategyFamily") || "SHORT_STRADDLE", reqMap),
    };
  }

  validateRules(rules: RuleSet): RuleValidationResult {
    const errors: RuleEngineError[] = [];
    const warnings: RuleEngineWarning[] = [];

    if (!rules.entry.groups || rules.entry.groups.length === 0) {
      errors.push({ code: "NO_ENTRY_GROUPS", message: "At least one entry rule group is required" });
    } else {
      const validateGroup = (group: RuleGroup, path: string) => {
        if (!group || !Array.isArray(group.rules)) {
          errors.push({ code: "INVALID_RULE_GROUP", message: `${path} must have a rules array` });
          return;
        }
        if (!["AND", "OR", "NOT"].includes(group.operator)) {
          errors.push({ code: "INVALID_RULE_GROUP", message: `${path} has unsupported operator '${String(group.operator)}'`, ruleId: group.id });
        }
        group.rules.forEach((rule, index) => {
          if (rule && "rules" in rule && Array.isArray((rule as RuleGroup).rules)) {
            validateGroup(rule as RuleGroup, `${path}.rules[${index}]`);
          } else {
            const leafErrors: string[] = [];
            validateRuleLeaf(rule as RuleNode, `${path}.rules[${index}]`, leafErrors);
            for (const message of leafErrors) {
              errors.push({ code: "INVALID_RULE", message, ruleId: (rule as RuleNode).id });
            }
          }
        });
      };
      rules.entry.groups.forEach((group, index) => validateGroup(group, `entry.groups[${index}]`));
    }
    (rules.adjustments || []).forEach((group, index) => {
      if (!group || !Array.isArray(group.rules)) {
        warnings.push({ code: "INVALID_ADJUSTMENT_GROUP", message: `Adjustment group ${index + 1} must have a rules array`, ruleId: group?.id });
        return;
      }
      group.rules.forEach((rule, ruleIndex) => {
        if (rule && "rules" in rule && Array.isArray((rule as RuleGroup).rules)) return;
        const leafErrors: string[] = [];
        validateRuleLeaf(rule as RuleNode, `adjustments[${index}].rules[${ruleIndex}]`, leafErrors);
        for (const message of leafErrors) {
          warnings.push({ code: "INVALID_ADJUSTMENT_RULE", message, ruleId: (rule as RuleNode).id });
        }
      });
    });

    if (!rules.exit.enabled) {
      warnings.push({ code: "EXIT_DISABLED", message: "Exit rules are disabled" });
    }
    if (!rules.stopLoss.enabled) {
      errors.push({ code: "NO_STOP_LOSS", message: "Stop loss must be enabled" });
    }
    if (rules.stopLoss.emergencyStop <= 0) {
      warnings.push({ code: "NO_EMERGENCY_STOP", message: "Emergency stop level is not configured" });
    }

    if (rules.portfolio.circuitBreaker <= 0) {
      warnings.push({ code: "NO_CIRCUIT_BREAKER", message: "Circuit breaker threshold is not configured" });
    }

    if (rules.adjustments.length > 0) {
      for (const adj of rules.adjustments) {
        if (!adj.rules || adj.rules.length === 0) {
          warnings.push({ code: "EMPTY_ADJUSTMENT", message: `Adjustment group "${adj.id}" has no rules`, ruleId: adj.id });
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  private buildEntryRules(_triggers: string, reqMap: Map<string, string>): EntryRules {
    const entryTime = canonicalTime(reqMap.get("entryTime"), "09:30");
    const rules: RuleNode[] = [];

    // Free-text AI entry triggers have no deterministic rule semantics, so they
    // are not emitted as fake rule nodes. Only supported entry categories are
    // generated here.

    rules.push({
      id: UUID(),
      field: "time",
      operator: ">=",
      value: entryTime,
      label: `Entry after ${entryTime}`,
      category: "TIME",
    });

    const groups: RuleGroup[] = [
      {
        id: UUID(),
        operator: "AND",
        rules,
        enabled: true,
        priority: 1,
      },
    ];

    if (reqMap.get("dteRange")) {
      const rawDte = reqMap.get("dteRange");
      groups.push({
        id: UUID(),
        operator: "AND",
        rules: [{
          id: UUID(),
          field: "days_to_expiry",
          operator: "<=",
          value: lastNumber(rawDte, 7),
          label: `Max DTE: ${rawDte}`,
          category: "TIME",
        }],
        enabled: true,
        priority: 2,
      });
    }

    return { groups, maxRules: 10 };
  }

  private buildExitConfig(exitType: string, reqMap: Map<string, string>): ExitConfig {
    return {
      type: exitType as any,
      enabled: true,
      value: reqMap.get("exitTarget") ? firstNumber(reqMap.get("exitTarget"), 50) : 50,
      percentage: 100,
      trailingActivation: 0,
      trailDistance: 0,
      partialExit: [],
      timeExit: 0,
      target: "INDIVIDUAL_LEG",
      targetLegIds: [],
      parameters: {},
    };
  }

  private buildStopLoss(stopType: string, reqMap: Map<string, string>): StopLossConfig {
    return {
      type: stopType as any,
      enabled: true,
      value: 100,
      initialStop: 100,
      trailingStop: 50,
      timeBasedStop: 0,
      adaptiveStop: stopType === "ADAPTIVE",
      conditionalStop: {
        id: UUID(),
        operator: "OR",
        rules: [],
        enabled: true,
        priority: 1,
      },
      emergencyStop: reqMap.get("maxLoss") ? firstNumber(reqMap.get("maxLoss"), 200) : 200,
      parameters: {},
    };
  }

  private buildPortfolioRules(reqMap: Map<string, string>): PortfolioRules {
    return {
      maxMargin: reqMap.get("maxPortfolioRisk") ? firstNumber(reqMap.get("maxPortfolioRisk"), 100000) : 100000,
      maxCapital: 1000000,
      maxDelta: 1000,
      maxGamma: 500,
      maxVega: 500,
      maxTheta: 200,
      maxTrades: 10,
      maxPositions: 5,
      maxCorrelation: 0.7,
      circuitBreaker: reqMap.get("circuitBreaker") ? firstNumber(reqMap.get("circuitBreaker"), 10) : 10,
      strategyDisableRules: {
        id: UUID(),
        operator: "OR",
        rules: [],
        enabled: true,
        priority: 1,
      },
    };
  }

  private buildAdjustmentRules(family: string, reqMap: Map<string, string>): RuleGroup[] {
    const freq = reqMap.get("adjustmentFrequency") || "";
    const trigs = reqMap.get("adjustmentTriggers") || "";
    if (!freq && !trigs) return [];

    const groups: RuleGroup[] = [];
    if (trigs) {
      const deltaThreshold = trigs.toLowerCase().includes("delta")
        ? firstNumber(trigs, 0.25)
        : 0.25;
      groups.push({
        id: UUID(),
        operator: "AND",
        rules: [{
          id: UUID(),
          field: "delta",
          operator: ">=",
          value: deltaThreshold,
          label: "Adjust on delta threshold breach",
          category: "GREEKS",
        }],
        enabled: true,
        priority: 1,
      });
    }
    if (freq) {
      groups.push({
        id: UUID(),
        operator: "AND",
        rules: [{
          id: UUID(),
          field: "time",
          operator: ">=",
          value: canonicalTime(freq, "09:15"),
          label: `Adjust ${freq}`,
          category: "TIME",
        }],
        enabled: true,
        priority: 2,
      });
    }
    return groups;
  }
}

export const sceRuleEngine = new SceRuleEngine();
