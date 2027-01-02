import type { CompilerSession, CompilerMessage, CompilerRequirement, ConversationState, RequirementSpec } from "./types";

export class ConversationEngine {
  // Explicit long families come first so "long straddle"/"long strangle" are
  // not misclassified by the generic short-family fallback keywords.
  private readonly FAMILY_KEYWORDS: Array<[string, string]> = [
    ["long straddle", "LONG_STRADDLE"],
    ["long strangle", "LONG_STRANGLE"],
    ["short straddle", "SHORT_STRADDLE"],
    ["short strangle", "SHORT_STRANGLE"],
    ["iron condor", "IRON_CONDOR"],
    ["iron fly", "IRON_FLY"],
    ["butterfly", "BUTTERFLY"],
    ["calendar", "CALENDAR"],
    ["diagonal", "DIAGONAL"],
    ["ratio spread", "RATIO_SPREAD"],
    ["straddle", "SHORT_STRADDLE"],
    ["strangle", "SHORT_STRANGLE"],
  ];

  private readonly DIRECTION_KEYWORDS: Record<string, string> = {
    bullish: "BULLISH", bull: "BULLISH", bearish: "BEARISH", bear: "BEARISH",
    neutral: "NEUTRAL", volatile: "VOLATILE", volatility: "VOLATILE",
  };

  private readonly RISK_KEYWORDS: Record<string, string> = {
    low: "LOW", conservative: "LOW", medium: "MEDIUM", moderate: "MEDIUM",
    high: "HIGH", aggressive: "HIGH", extreme: "EXTREME", "ultra high": "EXTREME",
  };

  private readonly OBJECTIVE_KEYWORDS: Record<string, string> = {
    income: "INCOME", "premium collection": "INCOME", theta: "INCOME",
    growth: "GROWTH", capital: "GROWTH",
    hedge: "HEDGE", hedging: "HEDGE", protection: "HEDGE",
    speculation: "SPECULATION", speculative: "SPECULATION",
    arbitrage: "ARBITRAGE",
  };

  private readonly UNDERLYING_PATTERN = /\b(NIFTY|BANKNIFTY|FINNIFTY|SENSEX|BANKEX|MIDCPNIFTY)\b/i;

  parseIdea(input: string): Record<string, string> {
    const result: Record<string, string> = {};
    const lower = input.toLowerCase();

    // Extract family (ordered most-specific first)
    for (const [keyword, family] of this.FAMILY_KEYWORDS) {
      if (lower.includes(keyword)) { result.strategyFamily = family; break; }
    }

    // Extract direction
    for (const [keyword, dir] of Object.entries(this.DIRECTION_KEYWORDS)) {
      if (lower.includes(keyword)) { result.direction = dir; break; }
    }

    // Extract risk
    for (const [keyword, risk] of Object.entries(this.RISK_KEYWORDS)) {
      if (lower.includes(keyword)) { result.riskProfile = risk; break; }
    }

    // Extract objective
    for (const [keyword, obj] of Object.entries(this.OBJECTIVE_KEYWORDS)) {
      if (lower.includes(keyword)) { result.objective = obj; break; }
    }

    // Extract underlying
    const underlyingMatch = input.match(this.UNDERLYING_PATTERN);
    if (underlyingMatch) result.underlying = underlyingMatch[1].toUpperCase();

    // Extract expiry
    if (/\bweekly\b/i.test(input)) result.expiryType = "WEEKLY";
    else if (/\bmonthly\b/i.test(input)) result.expiryType = "MONTHLY";
    else if (/\bquarterly\b/i.test(input)) result.expiryType = "QUARTERLY";

    // Entry triggers
    const entryPatterns = [
      /(?:enter|entry|trigger)\s*(?:when|if|on|at)?\s*(.+?)(?:\.|$|and exit)/i,
      /(?:above|below|cross|break|reach)\s*[\d,]+\s*(?:points|percent|%|rs)/i,
    ];
    for (const pattern of entryPatterns) {
      const match = input.match(pattern);
      if (match) { result.entryTriggers = match[1]?.trim() || match[0].trim(); break; }
    }

    // Exit type
    if (/\btarget\b/i.test(input) && /\b(?:points|percent|%)\b/i.test(input)) result.exitType = "TARGET_POINTS";
    else if (/\btheta\b/i.test(input) || /time\s*decay/i.test(input)) result.exitType = "THETA_CAPTURE";
    else if (/\btrailing\b/i.test(input)) result.exitType = "TRAILING";
    else if (/\biv\s*crush|volatility\s*crush/i.test(input)) result.exitType = "IV_CRUSH";
    else if (/\btime\s*based|expir/i.test(input)) result.exitType = "TIME";

    // Stop loss
    if (/\bstop\s*loss|sl\b/i.test(input)) {
      if (/\bpercent|%\b/i.test(input)) result.stopLossType = "PERCENTAGE";
      else if (/\bpremium\b/i.test(input) || /\bcredit\b/i.test(input)) result.stopLossType = "COMBINED_PREMIUM";
      else if (/\batr\b/i.test(input)) result.stopLossType = "ATR";
      else result.stopLossType = "EMERGENCY";
    }

    return result;
  }

  private specs: RequirementSpec[] = [
    { category: "MARKET", field: "underlying", label: "Underlying / Market", type: "STRING", required: true, questionTemplate: "Which market or underlying instrument do you want to trade? (e.g., NIFTY, BANKNIFTY, stocks)" },
    { category: "MARKET", field: "indices", label: "Indices", type: "ARRAY", required: false, questionTemplate: "Which indices are relevant?" },
    { category: "EXPIRY", field: "expiryType", label: "Expiry Type", type: "ENUM", options: ["WEEKLY", "MONTHLY", "QUARTERLY"], required: true, questionTemplate: "What expiry cycle are you targeting? Weekly, monthly, or quarterly?" },
    { category: "EXPIRY", field: "dteRange", label: "DTE Range", type: "STRING", required: false, questionTemplate: "What days-to-expiry range are you targeting?" },
    { category: "FAMILY", field: "strategyFamily", label: "Strategy Family", type: "ENUM", options: ["SHORT_STRADDLE", "LONG_STRADDLE", "SHORT_STRANGLE", "LONG_STRANGLE", "IRON_CONDOR", "IRON_FLY", "BUTTERFLY", "CALENDAR", "RATIO_SPREAD", "DIAGONAL", "CUSTOM"], required: true, questionTemplate: "What type of strategy are you thinking about? (e.g., Short Straddle, Iron Condor, Custom)" },
    { category: "FAMILY", field: "direction", label: "Direction Bias", type: "ENUM", options: ["NEUTRAL", "BULLISH", "BEARISH", "VOLATILE"], required: true, questionTemplate: "What is your market direction bias? Neutral, Bullish, Bearish, or expecting high Volatility?" },
    { category: "FAMILY", field: "riskProfile", label: "Risk Profile", type: "ENUM", options: ["LOW", "MEDIUM", "HIGH", "EXTREME"], required: true, questionTemplate: "What risk profile do you want? Low, Medium, High, or Extreme?" },
    { category: "FAMILY", field: "objective", label: "Objective", type: "ENUM", options: ["INCOME", "GROWTH", "HEDGE", "SPECULATION", "ARBITRAGE"], required: true, questionTemplate: "What is your objective? Income generation, capital growth, hedging, speculation, or arbitrage?" },
    { category: "ENTRY", field: "entryTriggers", label: "Entry Triggers", type: "STRING", required: true, questionTemplate: "What conditions should trigger an entry? (e.g., price above EMA, RSI oversold, IV threshold)" },
    { category: "ENTRY", field: "entryTime", label: "Entry Time", type: "STRING", required: false, questionTemplate: "Any specific time or session for entry?" },
    { category: "EXIT", field: "exitType", label: "Exit Type", type: "ENUM", options: ["TARGET_POINTS", "TARGET_PERCENT", "THETA_CAPTURE", "IV_CRUSH", "TIME", "TRAILING", "PARTIAL", "AI"], required: true, questionTemplate: "How do you want to exit? Target points, percentage, theta capture, IV crush, time-based, trailing, partial, or AI-managed?" },
    { category: "EXIT", field: "exitTarget", label: "Exit Target", type: "NUMBER", required: true, questionTemplate: "What is your profit target?" },
    { category: "RISK", field: "stopLossType", label: "Stop Loss Type", type: "ENUM", options: ["COMBINED_PREMIUM", "PERCENTAGE", "ATR", "ADAPTIVE", "EMERGENCY"], required: true, questionTemplate: "What type of stop loss do you want? Combined premium, percentage, ATR-based, adaptive, or emergency?" },
    { category: "RISK", field: "maxLoss", label: "Maximum Loss", type: "NUMBER", required: true, questionTemplate: "What is your maximum acceptable loss per trade?" },
    { category: "RISK", field: "positionSizing", label: "Position Sizing", type: "ENUM", options: ["LOTS", "CAPITAL", "MARGIN", "RISK", "CONFIDENCE"], required: true, questionTemplate: "How do you want to size positions? By lots, capital allocation, margin usage, risk-based, or confidence-based?" },
    { category: "ADJUSTMENT", field: "adjustmentFrequency", label: "Adjustment Frequency", type: "STRING", required: false, questionTemplate: "How often do you want to adjust the position?" },
    { category: "ADJUSTMENT", field: "adjustmentTriggers", label: "Adjustment Triggers", type: "STRING", required: false, questionTemplate: "What conditions should trigger adjustments?" },
    { category: "PORTFOLIO", field: "maxPortfolioRisk", label: "Max Portfolio Risk", type: "NUMBER", required: false, questionTemplate: "What is your maximum portfolio-level risk exposure?" },
    { category: "PORTFOLIO", field: "circuitBreaker", label: "Circuit Breaker", type: "NUMBER", required: false, questionTemplate: "At what portfolio drawdown % should the strategy be disabled?" },
  ];

  getRequiredSpecs(): RequirementSpec[] {
    return this.specs;
  }

  getPendingRequirements(requirements: CompilerRequirement[]): CompilerRequirement[] {
    return requirements.filter((r) => r.status === "PENDING");
  }

  getCompletionPercent(requirements: CompilerRequirement[]): number {
    if (requirements.length === 0) return 0;
    const completed = requirements.filter((r) => r.status === "COLLECTED" || r.status === "CONFIRMED").length;
    return Math.round((completed / requirements.length) * 100);
  }

  initializeRequirements(input: string): Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">[] {
    const parsed = this.parseIdea(input);
    return this.specs.map((spec) => {
      const extracted = parsed[spec.field];
      return {
        category: spec.category,
        field: spec.field,
        label: spec.label,
        value: extracted || undefined,
        status: extracted ? "COLLECTED" : "PENDING",
        questionsAsked: [],
      };
    });
  }

  generateResponse(messages: CompilerMessage[], requirements: CompilerRequirement[]): string {
    const pending = this.getPendingRequirements(requirements);
    const percent = this.getCompletionPercent(requirements);

    if (pending.length === 0) {
      return "I have all the information I need. Ready to generate your strategy! Click 'Generate Strategy' to proceed.";
    }

    if (percent === 0) {
      return `I'll help you design your options strategy. Let me start with the basics.\n\n**${this.specs[0].questionTemplate}**`;
    }

    const nextPending = pending[0];
    const spec = this.specs.find((s) => s.field === nextPending.field && s.category === nextPending.category);
    if (spec) {
      return spec.questionTemplate;
    }

    return `Let's continue. ${nextPending.label} — what would you like to set?`;
  }

  computeState(session: CompilerSession, messages: CompilerMessage[], requirements: CompilerRequirement[]): ConversationState {
    return {
      sessionId: session.id,
      messages,
      requirements,
      collectedPercent: this.getCompletionPercent(requirements),
      waitingForAI: false,
    };
  }
}

export const conversationEngine = new ConversationEngine();
