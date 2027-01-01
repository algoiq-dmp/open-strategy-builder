import type { CompilerRequirement, StrategyArchitecture, ArchLeg } from "./types";
import { strategyFamilies } from "@/lib/strategy-families";

interface FamilyProfile {
  id: string;
  label: string;
  score: number;
  reasons: string[];
}

interface FamilyDetectionResult {
  primary: FamilyProfile;
  alternatives: FamilyProfile[];
}

interface RiskModel {
  type: string;
  maxLoss: string;
  maxLossPercent: number;
  marginRequired: string;
  greeksExposure: { delta: string; gamma: string; theta: string; vega: string };
}

const FAMILY_WEIGHTS: Record<string, { direction: string[]; risk: string[]; objective: string[]; legs: number }> = {
  SHORT_STRADDLE: { direction: ["NEUTRAL", "VOLATILE"], risk: ["MEDIUM"], objective: ["INCOME", "SPECULATION"], legs: 2 },
  LONG_STRADDLE: { direction: ["VOLATILE", "BULLISH", "BEARISH"], risk: ["HIGH", "EXTREME"], objective: ["SPECULATION"], legs: 2 },
  SHORT_STRANGLE: { direction: ["NEUTRAL"], risk: ["LOW", "MEDIUM"], objective: ["INCOME"], legs: 2 },
  LONG_STRANGLE: { direction: ["VOLATILE", "BULLISH", "BEARISH"], risk: ["HIGH", "EXTREME"], objective: ["SPECULATION", "GROWTH"], legs: 2 },
  IRON_CONDOR: { direction: ["NEUTRAL"], risk: ["LOW", "MEDIUM"], objective: ["INCOME"], legs: 4 },
  IRON_FLY: { direction: ["NEUTRAL"], risk: ["MEDIUM"], objective: ["INCOME", "SPECULATION"], legs: 4 },
  BUTTERFLY: { direction: ["NEUTRAL"], risk: ["LOW", "MEDIUM"], objective: ["INCOME", "SPECULATION"], legs: 4 },
  CALENDAR: { direction: ["NEUTRAL", "BULLISH", "BEARISH"], risk: ["LOW", "MEDIUM"], objective: ["INCOME", "HEDGE"], legs: 2 },
  RATIO_SPREAD: { direction: ["BULLISH", "BEARISH", "NEUTRAL"], risk: ["HIGH", "EXTREME"], objective: ["INCOME", "SPECULATION"], legs: 3 },
  DIAGONAL: { direction: ["BULLISH", "BEARISH"], risk: ["LOW", "MEDIUM", "HIGH"], objective: ["GROWTH", "INCOME", "HEDGE"], legs: 2 },
};

export class StrategyArchitect {
  detectFamily(requirements: CompilerRequirement[]): FamilyDetectionResult {
    const reqMap = new Map(requirements.map((r) => [r.field, r.value || ""]));
    const direction = reqMap.get("direction") || "";
    const riskProfile = reqMap.get("riskProfile") || "";
    const objective = reqMap.get("objective") || "";

    const scored: FamilyProfile[] = Object.entries(FAMILY_WEIGHTS).map(([id, profile]) => {
      let score = 0;
      const reasons: string[] = [];

      if (profile.direction.includes(direction)) {
        score += 30;
        reasons.push(`direction match (${direction})`);
      }
      if (profile.risk.includes(riskProfile)) {
        score += 25;
        reasons.push(`risk profile match (${riskProfile})`);
      }
      if (profile.objective.includes(objective)) {
        score += 25;
        reasons.push(`objective match (${objective})`);
      }

      const activeLegs = requirements.filter((r) => r.category === "FAMILY" || r.category === "ENTRY").length;
      if (activeLegs > 0) {
        score += 20;
        reasons.push(`complexity match`);
      }

      const familyDef = strategyFamilies.find((f) => f.id === id);
      if (familyDef?.supported) {
        score += 5;
        reasons.push("family is supported");
      }

      return { id, label: familyDef?.label || id, score: Math.min(score, 100), reasons };
    });

    scored.sort((a, b) => b.score - a.score);
    const [primary, ...alternatives] = scored.filter((f) => f.score > 0 || scored.indexOf(f) < 3);
    return { primary: primary || scored[0], alternatives: alternatives.slice(0, 3) };
  }

  generateArchitecture(requirements: CompilerRequirement[]): StrategyArchitecture {
    const { primary } = this.detectFamily(requirements);
    const reqMap = new Map(requirements.map((r) => [r.field, r.value || ""]));
    const direction = reqMap.get("direction") || "NEUTRAL";
    const riskProfile = reqMap.get("riskProfile") || "MEDIUM";

    const legs = this.generateLegs(primary.id, direction, riskProfile);
    const riskModel = this.generateRiskModel(primary.id, riskProfile);
    const stateMachine = this.generateStateMachine(primary.id, direction);
    const decisionTree = this.generateDecisionTree(primary.id, direction);

    return { family: primary.id, direction, legs, riskModel: JSON.stringify(riskModel), stateMachine, decisionTree };
  }

  private generateLegs(familyId: string, _direction: string, _riskProfile: string): ArchLeg[] {
    const familyDef = strategyFamilies.find((f) => f.id === familyId);
    if (familyDef && familyDef.defaultLegs.length > 0) {
      return familyDef.defaultLegs.map((tpl, i) => ({
        legNumber: i + 1,
        action: tpl.action,
        side: tpl.side,
        strikeMethod: tpl.strikeMethod,
        strikeDistance: tpl.strikeDistance,
        quantity: tpl.quantity,
        description: tpl.description,
      }));
    }

    return [
      { legNumber: 1, action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, description: "Default short call" },
      { legNumber: 2, action: "SELL", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, description: "Default short put" },
    ];
  }

  private generateRiskModel(familyId: string, riskProfile: string): RiskModel {
    const isShort = familyId.startsWith("SHORT_");
    const maxLossPercent = isShort ? (riskProfile === "HIGH" ? 200 : 100) : 100;

    return {
      type: isShort ? "UNLIMITED" : "DEFINED",
      maxLoss: isShort ? "Unlimited (theoretically)" : "Limited to net premium paid",
      maxLossPercent,
      marginRequired: riskProfile === "LOW" ? "2x" : riskProfile === "HIGH" ? "1x" : "1.5x",
      greeksExposure: {
        delta: isShort ? "Small negative" : "Small positive",
        gamma: isShort ? "Negative" : "Positive",
        theta: isShort ? "Positive (time decay benefits)" : "Negative (time decay costs)",
        vega: isShort ? "Negative (volatility hurts)" : "Positive (volatility helps)",
      },
    };
  }

  private generateStateMachine(familyId: string, direction: string): { id: string; label: string; transitions: { to: string; condition: string }[] }[] {
    const directionLabel = direction.charAt(0).toUpperCase() + direction.slice(1).toLowerCase();
    return [
      { id: "INIT", label: "Initial Setup", transitions: [{ to: "MONITOR", condition: "Position opened" }] },
      { id: "MONITOR", label: "Monitoring", transitions: [
        { to: "PROFIT_TARGET", condition: "Profit target reached" },
        { to: "STOP_LOSS", condition: "Stop loss triggered" },
        { to: "ADJUST", condition: "Greeks threshold breached" },
      ]},
      { id: "PROFIT_TARGET", label: "Profit Target", transitions: [{ to: "EXIT", condition: "Take profit" }] },
      { id: "STOP_LOSS", label: "Stop Loss", transitions: [{ to: "EXIT", condition: "Emergency exit" }] },
      { id: "ADJUST", label: `Adjust (${directionLabel})`, transitions: [
        { to: "MONITOR", condition: "Adjustment applied" },
        { to: "EXIT", condition: "Adjustment failed" },
      ]},
      { id: "EXIT", label: "Exit", transitions: [] },
    ];
  }

  private generateDecisionTree(familyId: string, direction: string): { id: string; label: string; type: "DECISION" | "ACTION" | "TERMINAL"; branches?: { condition: string; node: any }[]; action?: string } {
    const isShort = familyId.startsWith("SHORT_");
    return {
      id: "ROOT",
      label: `Manage ${familyId}`,
      type: "DECISION",
      branches: [
        {
          condition: "Profit target reached",
          node: { id: "EXIT_PROFIT", label: "Close position", type: "ACTION" as const, action: "Exit at profit target" },
        },
        {
          condition: "Stop loss triggered",
          node: { id: "EXIT_LOSS", label: "Emergency exit", type: "ACTION" as const, action: "Exit at stop loss" },
        },
        {
          condition: direction === "NEUTRAL" ? "Breakout detected" : "Trend reversal",
          node: {
            id: "ADJUST",
            label: "Adjust position",
            type: "DECISION" as const,
            branches: [
              { condition: "Add hedge", node: { id: "HEDGE", label: `Add ${isShort ? "long" : "short"} hedge`, type: "ACTION" as const, action: "Place hedge order" } },
              { condition: "Roll strikes", node: { id: "ROLL", label: "Roll to next strike", type: "ACTION" as const, action: "Roll position" } },
            ],
          },
        },
        {
          condition: "Holding to expiry",
          node: { id: "EXPIRY", label: "Let expire", type: "TERMINAL" as const },
        },
      ],
    };
  }
}

export const strategyArchitect = new StrategyArchitect();
