import type {
  CompilerRequirement, StrategyArchitecture, ArchLeg,
} from "./types";
import { strategyArchitect } from "./strategy-architect";
import type {
  Strategy, OptionLeg, StrategyInfo, EntryRules, RuleGroup,
  RuleNode, StrikeConfig, HedgeConfig, StopLossConfig,
  ExitConfig, PositionSizing, PortfolioRules, TradeJournalTemplate,
  MarketSelection, MarketEligibilityRule, MarketCondition,
} from "@/types";
import type { RuleOperator, EntryCategory } from "@/types";
import { createDefaultRiskPolicy, createDefaultStrategy } from "@/lib/strategy-defaults";
import { createDefaultAdjustmentPlan, deriveAdjustmentPlanIdentity } from "@/lib/kavach-adjustment";
import { canonicalTime } from "./sce-rule-engine";

export interface ArchitectureResult {
  strategy: Partial<Strategy>;
  architecture: StrategyArchitecture;
  warnings: string[];
}

const DEFAULT_RISK_PROFILES: Record<string, string> = {
  LOW: "Low risk, defined risk preferred",
  MEDIUM: "Moderate risk, defined or undefined with tight stops",
  HIGH: "Higher risk tolerance, undefined risk acceptable",
  EXTREME: "Aggressive risk, maximum capital utilization",
};

const DEFAULT_OBJECTIVE_MAP: Record<string, string> = {
  INCOME: "Income generation through premium collection",
  GROWTH: "Capital growth through directional exposure",
  HEDGE: "Portfolio hedging and risk reduction",
  SPECULATION: "Speculative directional or volatility bets",
  ARBITRAGE: "Price inefficiency capture across related instruments",
};

const UUID = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export class SceArchitect {
  buildStrategy(requirements: CompilerRequirement[]): ArchitectureResult {
    const architecture = strategyArchitect.generateArchitecture(requirements);
    const reqMap = new Map(requirements.map((r) => [r.field, r.value || ""]));
    const warnings: string[] = [];

    const legs = this.buildLegs(architecture.legs, warnings);
    const info = this.buildInfo(architecture, reqMap);
    const entry = this.buildEntryRules(reqMap, warnings);
    const strike = this.buildStrikeConfig(reqMap, architecture.legs);
    const hedge = this.buildHedgeConfig(reqMap);
    const stopLoss = this.buildStopLoss(reqMap);
    const exitCfg = this.buildExitConfig(reqMap);
    const position = this.buildPositionSizing(reqMap);
    const portfolio = this.buildPortfolio(reqMap);
    const journal = this.buildJournalTemplate();
    const market = this.buildMarketSelection(reqMap);
    const eligibility = this.buildEligibility(reqMap);

    const defaults = createDefaultStrategy();
    return {
      strategy: {
        id: UUID(),
        info,
        market,
        eligibility,
        legs,
        entryRules: entry,
        strike,
        hedge,
        stopLoss,
        riskPolicy: createDefaultRiskPolicy(),
        adjustmentPlan: createDefaultAdjustmentPlan(deriveAdjustmentPlanIdentity({ market })),
        exit: exitCfg,
        position,
        portfolio,
        journal,
        legRelationship: defaults.legRelationship,
        widthConfig: defaults.widthConfig,
        tags: [architecture.family, reqMap.get("direction") || "", reqMap.get("riskProfile") || ""].filter(Boolean),
        status: "DRAFT",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      },
      architecture,
      warnings,
    };
  }

  private buildInfo(arch: StrategyArchitecture, reqMap: Map<string, string>): StrategyInfo {
    return {
      name: reqMap.get("name") || `${arch.family.replace(/_/g, " ")} Strategy`,
      description: reqMap.get("description") || `A ${arch.family.replace(/_/g, " ").toLowerCase()} strategy for ${reqMap.get("underlying") || "NIFTY"}`,
      family: arch.family as any,
      version: "1.0.0",
      owner: reqMap.get("owner") || "Trader",
      tags: [],
      riskProfile: (reqMap.get("riskProfile") as any) || "MEDIUM",
      objective: DEFAULT_OBJECTIVE_MAP[reqMap.get("objective") || ""] || reqMap.get("objective") || "INCOME",
      notes: DEFAULT_RISK_PROFILES[reqMap.get("riskProfile") || ""] || "",
    };
  }

  private buildLegs(archLegs: ArchLeg[], warnings: string[]): OptionLeg[] {
    if (archLegs.length === 0) {
      warnings.push("No legs generated — creating default 2-leg structure");
      archLegs = [
        { legNumber: 1, action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, description: "Short call" },
        { legNumber: 2, action: "SELL", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, description: "Short put" },
      ];
    }
    return archLegs.map((al) => ({
      id: UUID(),
      legNumber: al.legNumber,
      action: al.action as any,
      side: al.side as any,
      strikeMethod: al.strikeMethod as any,
      strikeDistance: al.strikeDistance ?? 0,
      expiry: "WEEKLY" as const,
      quantity: al.quantity,
      lotRatio: 1,
      hedgeEnabled: false,
      adjustmentAllowed: true,
      independentStop: false,
      independentExit: false,
      enabled: true,
    }));
  }

  private buildEntryRules(reqMap: Map<string, string>, _warnings: string[]): EntryRules {
    const entryTime = canonicalTime(reqMap.get("entryTime"), "09:30");

    const rootGroup: RuleGroup = {
      id: UUID(),
      operator: "AND",
      rules: [
        {
          id: UUID(),
          field: "time",
          operator: ">=",
          value: entryTime,
          label: "Entry time threshold",
          category: "TIME",
        },
      ],
      enabled: true,
      priority: 1,
    };

    return {
      groups: [rootGroup],
      maxRules: 10,
    };
  }

  private buildStrikeConfig(reqMap: Map<string, string>, legs: ArchLeg[]): StrikeConfig {
    return {
      type: (reqMap.get("strikeMethod") || legs[0]?.strikeMethod || "ATM") as any,
      offset: 0,
      dynamicRecalculation: false,
      target: "INDIVIDUAL_LEG",
      targetLegIds: [],
      parameters: {},
    };
  }

  private buildHedgeConfig(reqMap: Map<string, string>): HedgeConfig {
    return {
      type: "NONE",
      distance: 0,
      premium: 0,
      lots: 0,
      replacement: false,
      rehedgeRules: [],
      target: "INDIVIDUAL_LEG",
      targetLegIds: [],
      parameters: {},
    };
  }

  private buildStopLoss(reqMap: Map<string, string>): StopLossConfig {
    const stopType = reqMap.get("stopLossType") || "COMBINED_PREMIUM";
    return {
      type: stopType as any,
      enabled: true,
      value: 100,
      initialStop: 100,
      trailingStop: 50,
      timeBasedStop: 0,
      adaptiveStop: false,
      conditionalStop: {
        id: UUID(),
        operator: "OR",
        rules: [],
        enabled: true,
        priority: 1,
      },
      emergencyStop: 200,
      parameters: {},
    };
  }

  private buildExitConfig(reqMap: Map<string, string>): ExitConfig {
    const exitType = reqMap.get("exitType") || "TARGET_POINTS";
    return {
      type: exitType as any,
      enabled: true,
      value: reqMap.get("exitTarget") && Number.isFinite(Number(reqMap.get("exitTarget"))) ? Number(reqMap.get("exitTarget")) : 50,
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

  private buildPositionSizing(reqMap: Map<string, string>): PositionSizing {
    return {
      unit: (reqMap.get("positionSizing") as any) || "LOTS",
      value: 1,
      minLots: 1,
      maxLots: 100,
      multiplier: 1,
      confidenceMultiplier: false,
      maxPosition: 100000,
    };
  }

  private buildPortfolio(reqMap: Map<string, string>): PortfolioRules {
    return {
      maxMargin: reqMap.get("maxPortfolioRisk") ? Number(reqMap.get("maxPortfolioRisk")) : 100000,
      maxCapital: 1000000,
      maxDelta: 1000,
      maxGamma: 500,
      maxVega: 500,
      maxTheta: 200,
      maxTrades: 10,
      maxPositions: 5,
      maxCorrelation: 0.7,
      circuitBreaker: reqMap.get("circuitBreaker") ? Number(reqMap.get("circuitBreaker")) : 10,
      strategyDisableRules: {
        id: UUID(),
        operator: "OR",
        rules: [],
        enabled: true,
        priority: 1,
      },
    };
  }

  private buildJournalTemplate(): TradeJournalTemplate {
    return {
      captureLegDetails: true,
      captureMarketSnapshot: true,
      captureGreeks: true,
      capturePremium: true,
      captureStrikes: true,
      captureEntry: true,
      captureAdjustments: true,
      captureExit: true,
      capturePnL: true,
      captureExecutionCost: true,
      captureSlippage: false,
      captureMargin: false,
      enableAINotes: true,
      enableOperatorNotes: true,
      enableLessonsLearned: true,
      autoJournalAdjustments: true,
      autoJournalLegEvents: false,
      customFields: [],
    };
  }

  private buildMarketSelection(reqMap: Map<string, string>): MarketSelection {
    const underlying = String(reqMap.get("underlying") || "").trim().toUpperCase();
    const knownIndices: MarketSelection["indices"] = ["NIFTY", "BANKNIFTY", "FINNIFTY", "SENSEX", "BANKEX"];
    const indices: MarketSelection["indices"] = knownIndices.includes(underlying as any)
      ? [underlying as MarketSelection["indices"][number]]
      : [];
    return {
      indices,
      stocks: [],
      expiry: reqMap.get("expiryType") === "WEEKLY" ? ["WEEKLY"] :
        reqMap.get("expiryType") === "MONTHLY" ? ["MONTHLY"] :
        reqMap.get("expiryType") === "QUARTERLY" ? ["WEEKLY", "MONTHLY"] :
        ["WEEKLY"],
      tradingHours: { start: "09:15", end: "15:30" },
      customSessions: [],
    };
  }

  private buildEligibility(reqMap: Map<string, string>): MarketEligibilityRule[] {
    const rules: MarketEligibilityRule[] = [{
      id: UUID(),
      condition: "EXPIRY",
      enabled: true,
      mandatory: true,
      priority: 1,
      confidence: 0.8,
      parameters: { disallowEntry: true },
    }];

    if (reqMap.get("underlying")) {
      rules.push({
        id: UUID(),
        condition: "TRENDING",
        enabled: true,
        mandatory: true,
        priority: 2,
        confidence: 1,
        parameters: { allowedUnderlying: reqMap.get("underlying") },
      });
    }

    return rules;
  }
}

export const sceArchitect = new SceArchitect();
