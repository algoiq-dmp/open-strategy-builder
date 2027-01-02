import { conversationEngine } from "./conversation-engine";
import type { CompilerRequirement } from "./types";
import type {
  Strategy, OptionLeg,
} from "@/types";

export type ValidationLevel = "STEP" | "CONFIG" | "RISK" | "GREEKS" | "CONSISTENCY" | "PORTFOLIO";

export interface ValidationIssue {
  level: ValidationLevel;
  severity: "ERROR" | "WARNING" | "INFO";
  code: string;
  message: string;
  field?: string;
  category?: string;
}

export interface ValidationCenterResult {
  passed: boolean;
  issues: ValidationIssue[];
  byLevel: Record<ValidationLevel, ValidationIssue[]>;
  score: number;
}

const ALLOWED_SIDES = ["CE", "PE", "FUT"];
const ALLOWED_ACTIONS = ["BUY", "SELL"];
const ALLOWED_STRIKE_METHODS = ["ATM", "OTM", "ITM", "DELTA", "PREMIUM", "PROBABILITY", "EXPECTED_MOVE", "FIXED_PRICE", "TARGET_CREDIT", "AI"];
const ALLOWED_RISK_PROFILES = ["LOW", "MEDIUM", "HIGH", "EXTREME", "DEFINED"];

export class SceValidationCenter {
  validateAll(strategy: Partial<Strategy>, requirements?: CompilerRequirement[]): ValidationCenterResult {
    const issues: ValidationIssue[] = [];

    issues.push(...this.validateStep(strategy, requirements));
    issues.push(...this.validateConfig(strategy));
    issues.push(...this.validateRisk(strategy));
    issues.push(...this.validateGreeks(strategy));
    issues.push(...this.validateConsistency(strategy));
    issues.push(...this.validatePortfolio(strategy));

    const byLevel = this.groupByLevel(issues);
    const score = this.computeScore(issues);
    const errors = issues.filter((i) => i.severity === "ERROR");

    return { passed: errors.length === 0, issues, byLevel, score };
  }

  private groupByLevel(issues: ValidationIssue[]): Record<ValidationLevel, ValidationIssue[]> {
    const grouped: Record<string, ValidationIssue[]> = {};
    for (const issue of issues) {
      if (!grouped[issue.level]) grouped[issue.level] = [];
      grouped[issue.level].push(issue);
    }
    return grouped as Record<ValidationLevel, ValidationIssue[]>;
  }

  private computeScore(issues: ValidationIssue[]): number {
    if (issues.length === 0) return 100;
    let deduction = 0;
    for (const issue of issues) {
      if (issue.severity === "ERROR") deduction += 15;
      else if (issue.severity === "WARNING") deduction += 5;
      else deduction += 1;
    }
    return Math.max(0, 100 - deduction);
  }

  private validateStep(strategy: Partial<Strategy>, requirements?: CompilerRequirement[]): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    if (!strategy.info?.name) {
      issues.push({ level: "STEP", severity: "ERROR", code: "STEP_NAME", message: "Strategy name is required", field: "name", category: "INFO" });
    }
    if (!strategy.info?.family || strategy.info.family === "CUSTOM" as any) {
      issues.push({ level: "STEP", severity: "WARNING", code: "STEP_FAMILY", message: "Strategy family is CUSTOM or not set", field: "family", category: "FAMILY" });
    }
    if (strategy.info?.riskProfile && !ALLOWED_RISK_PROFILES.includes(strategy.info.riskProfile)) {
      issues.push({ level: "STEP", severity: "ERROR", code: "STEP_RISK", message: `Invalid risk profile: ${strategy.info.riskProfile}`, field: "riskProfile", category: "FAMILY" });
    }

    if (requirements && requirements.length > 0) {
      const pending = conversationEngine.getPendingRequirements(requirements);
      if (pending.length > 0) {
        issues.push({ level: "STEP", severity: "INFO", code: "STEP_PENDING_REQS", message: `${pending.length} requirements still pending`, category: "FAMILY" });
      }
    }

    return issues;
  }

  private validateConfig(strategy: Partial<Strategy>): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    if (!strategy.legs || strategy.legs.length === 0) {
      issues.push({ level: "CONFIG", severity: "ERROR", code: "CONFIG_NO_LEGS", message: "Strategy must have at least one leg", field: "legs" });
    } else {
      for (const leg of strategy.legs) {
        if (!ALLOWED_SIDES.includes(leg.side)) {
          issues.push({ level: "CONFIG", severity: "ERROR", code: "CONFIG_LEG_SIDE", message: `Leg ${leg.legNumber}: invalid side "${leg.side}"`, field: `legs.${leg.legNumber}.side` });
        }
        if (!ALLOWED_ACTIONS.includes(leg.action)) {
          issues.push({ level: "CONFIG", severity: "ERROR", code: "CONFIG_LEG_ACTION", message: `Leg ${leg.legNumber}: invalid action "${leg.action}"`, field: `legs.${leg.legNumber}.action` });
        }
        if (!ALLOWED_STRIKE_METHODS.includes(leg.strikeMethod)) {
          issues.push({ level: "CONFIG", severity: "WARNING", code: "CONFIG_LEG_STRIKE", message: `Leg ${leg.legNumber}: unrecognized strike method "${leg.strikeMethod}"`, field: `legs.${leg.legNumber}.strikeMethod` });
        }
        if (leg.quantity <= 0) {
          issues.push({ level: "CONFIG", severity: "ERROR", code: "CONFIG_LEG_QTY", message: `Leg ${leg.legNumber}: quantity must be > 0`, field: `legs.${leg.legNumber}.quantity` });
        }
      }
    }

    if (strategy.entryRules && (!strategy.entryRules.groups || strategy.entryRules.groups.length === 0)) {
      issues.push({ level: "CONFIG", severity: "WARNING", code: "CONFIG_ENTRY_DISABLED", message: "Entry rules are empty" });
    }
    if (strategy.exit && !strategy.exit.enabled) {
      issues.push({ level: "CONFIG", severity: "WARNING", code: "CONFIG_EXIT_DISABLED", message: "Exit config is disabled" });
    }

    return issues;
  }

  private validateRisk(strategy: Partial<Strategy>): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    if (!strategy.stopLoss?.enabled) {
      issues.push({ level: "RISK", severity: "ERROR", code: "RISK_NO_STOP", message: "Stop loss must be enabled" });
    }
    if (strategy.stopLoss?.emergencyStop && strategy.stopLoss.emergencyStop <= 0) {
      issues.push({ level: "RISK", severity: "WARNING", code: "RISK_EMERGENCY", message: "Emergency stop must be > 0" });
    }
    if (strategy.stopLoss?.trailingStop && strategy.stopLoss.trailingStop < 0) {
      issues.push({ level: "RISK", severity: "ERROR", code: "RISK_TRAILING", message: "Trailing stop cannot be negative" });
    }

    if (!strategy.position) {
      issues.push({ level: "RISK", severity: "WARNING", code: "RISK_NO_POSITION", message: "Position sizing not configured" });
    } else {
      if (strategy.position.maxLots <= 0) {
        issues.push({ level: "RISK", severity: "WARNING", code: "RISK_MAX_LOTS", message: "Max lots should be > 0" });
      }
      if (strategy.position.value <= 0) {
        issues.push({ level: "RISK", severity: "WARNING", code: "RISK_POSITION_VALUE", message: "Position value should be > 0" });
      }
    }

    return issues;
  }

  private validateGreeks(strategy: Partial<Strategy>): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    const legCount = strategy.legs?.length || 0;

    if (legCount === 0) return issues;

    const netAction = this.computeNetAction(strategy.legs!);
    if (netAction === 0) {
      issues.push({ level: "GREEKS", severity: "INFO", code: "GREEKS_MARKET_NEUTRAL", message: "Strategy appears market-neutral (equal buy/sell legs)" });
    } else if (netAction > 0) {
      issues.push({ level: "GREEKS", severity: "INFO", code: "GREEKS_BULLISH_BIAS", message: "Strategy has net bullish bias (more buy legs)" });
    } else {
      issues.push({ level: "GREEKS", severity: "INFO", code: "GREEKS_BEARISH_BIAS", message: "Strategy has net bearish bias (more sell legs)" });
    }

    if (strategy.portfolio) {
      const p = strategy.portfolio;
      if (p.maxDelta <= 0) {
        issues.push({ level: "GREEKS", severity: "WARNING", code: "GREEKS_NO_DELTA_LIMIT", message: "Max delta exposure not configured" });
      }
      if (p.maxGamma <= 0 && legCount > 2) {
        issues.push({ level: "GREEKS", severity: "WARNING", code: "GREEKS_NO_GAMMA_LIMIT", message: "Max gamma exposure not configured for multi-leg strategy" });
      }
      if (p.maxTheta <= 0) {
        issues.push({ level: "GREEKS", severity: "WARNING", code: "GREEKS_NO_THETA_LIMIT", message: "Max theta decay not configured" });
      }
    }

    return issues;
  }

  private validateConsistency(strategy: Partial<Strategy>): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    if (strategy.legs && strategy.legs.length > 0) {
      const legNumbers = strategy.legs.map((l) => l.legNumber);
      const uniqueLegNumbers = new Set(legNumbers);
      if (uniqueLegNumbers.size !== legNumbers.length) {
        issues.push({ level: "CONSISTENCY", severity: "ERROR", code: "CONSIST_DUP_LEG_NUM", message: "Duplicate leg numbers detected" });
      }

      const legsWithSameAction = strategy.legs.filter((l) => l.action === strategy.legs![0].action).length;
      if (strategy.hedge?.type !== "NONE" && strategy.hedge?.type !== undefined && legsWithSameAction === strategy.legs.length) {
        issues.push({ level: "CONSISTENCY", severity: "INFO", code: "CONSIST_ALL_SAME_ACTION", message: "All legs have same action — hedge may be redundant" });
      }
    }

    if (strategy.entryRules && strategy.entryRules.groups) {
      const emptyGroups = strategy.entryRules.groups.filter((g) => !g.rules || g.rules.length === 0);
      for (const g of emptyGroups) {
        issues.push({ level: "CONSISTENCY", severity: "WARNING", code: "CONSIST_EMPTY_GROUP", message: `Entry rule group "${g.id}" is empty` });
      }
    }

    if (strategy.info?.description && strategy.info.description.length < 10) {
      issues.push({ level: "CONSISTENCY", severity: "WARNING", code: "CONSIST_SHORT_DESC", message: "Strategy description is very short" });
    }

    const familyLegCount = this.expectedLegCount(strategy.info?.family as string);
    if (familyLegCount > 0 && strategy.legs && strategy.legs.length !== familyLegCount) {
      issues.push({ level: "CONSISTENCY", severity: "WARNING", code: "CONSIST_LEG_COUNT", message: `Expected ${familyLegCount} legs for ${strategy.info?.family} but got ${strategy.legs.length}` });
    }

    return issues;
  }

  private validatePortfolio(strategy: Partial<Strategy>): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    if (!strategy.portfolio) {
      issues.push({ level: "PORTFOLIO", severity: "WARNING", code: "PORTFOLIO_DISABLED", message: "Portfolio-level risk rules not configured" });
    } else {
      const p = strategy.portfolio;
      if (p.circuitBreaker <= 0) {
        issues.push({ level: "PORTFOLIO", severity: "WARNING", code: "PORTFOLIO_CIRCUIT", message: "Circuit breaker threshold must be > 0" });
      }
      if (p.circuitBreaker > 50) {
        issues.push({ level: "PORTFOLIO", severity: "WARNING", code: "PORTFOLIO_CIRCUIT_HIGH", message: "Circuit breaker > 50% may be too high for effective risk control" });
      }
      if (p.maxMargin > 5000000) {
        issues.push({ level: "PORTFOLIO", severity: "WARNING", code: "PORTFOLIO_MARGIN", message: "Margin allocation may be excessive" });
      }
    }

    return issues;
  }

  private computeNetAction(legs: OptionLeg[]): number {
    let net = 0;
    for (const leg of legs) {
      if (leg.action === "BUY") net += leg.quantity;
      else net -= leg.quantity;
    }
    return net;
  }

  private expectedLegCount(family?: string): number {
    if (!family) return 0;
    const map: Record<string, number> = {
      SHORT_STRADDLE: 2, LONG_STRADDLE: 2,
      SHORT_STRANGLE: 2, LONG_STRANGLE: 2,
      IRON_CONDOR: 4, IRON_FLY: 4,
      BUTTERFLY: 4, CALENDAR: 2,
      RATIO_SPREAD: 3, DIAGONAL: 2,
    };
    return map[family] || 0;
  }
}

export const sceValidationCenter = new SceValidationCenter();
