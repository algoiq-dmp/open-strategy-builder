// ============================================================
// Core Strategy Types - Kuber Alpha OSF
// ============================================================

export type MarketIndex = "NIFTY" | "BANKNIFTY" | "FINNIFTY" | "SENSEX" | "BANKEX";
export type ExpiryType = "WEEKLY" | "MONTHLY" | "QUARTERLY";
export type StrategyStatus = "DRAFT" | "VALIDATING" | "READY" | "ACTIVE" | "DISABLED" | "ARCHIVED";
export type RuleOperator = "AND" | "OR" | "NOT";
export type StrikeType = "ATM" | "ITM" | "OTM" | "DELTA" | "PREMIUM" | "EXPECTED_MOVE" | "PROBABILITY" | "AI" | "FIXED_PRICE" | "TARGET_CREDIT";
export type HedgeType = "NONE" | "LEG_WISE" | "PORTFOLIO" | "DYNAMIC" | "DELTA" | "GAMMA" | "PREMIUM" | "EXPECTED_MOVE" | "WING" | "AI";
export type PositionUnit = "LOTS" | "CAPITAL" | "MARGIN" | "RISK" | "PORTFOLIO" | "CONFIDENCE";
export type StopType = "COMBINED_PREMIUM" | "LEG_PREMIUM" | "ATR" | "VWAP" | "EMA" | "SMA" | "SUPERTREND" | "DELTA" | "GAMMA" | "THETA" | "PORTFOLIO" | "EMERGENCY" | "DYNAMIC";
export type ExitType = "TARGET_POINTS" | "TARGET_PERCENT" | "PREMIUM" | "THETA_CAPTURE" | "IV_CRUSH" | "TIME" | "TRAILING" | "PARTIAL" | "AI";
export type MarketCondition = "TRENDING" | "RANGE_BOUND" | "VOLATILE" | "GAP" | "IV_CRUSH" | "IV_EXPANSION" | "EXPIRY" | "BUDGET" | "RBI" | "RESULT" | "FED" | "HOLIDAY" | "ZERO_DTE" | "AI_SUGGESTED";
export type AdjustmentType = "PRICE" | "DELTA_NEUTRAL" | "GAMMA_NEUTRAL" | "PREMIUM" | "TIME" | "LEG" | "ROLL" | "REHEDGE" | "EXPIRY" | "AI";
export type EntryCategory = "PRICE" | "TIME" | "PREMIUM" | "GREEKS" | "PROBABILITY" | "INDICATOR" | "VOLATILITY" | "AI";
export type OptionSide = "CE" | "PE";
export type Action = "BUY" | "SELL";
export type LegRelationshipType = "INDEPENDENT" | "SYMMETRICAL" | "ASYMMETRICAL" | "MIRROR" | "EQUAL_PREMIUM" | "EQUAL_DELTA" | "EQUAL_THETA" | "TARGET_CREDIT" | "TARGET_RISK" | "AI_BALANCED";
export type WidthType = "FIXED" | "PERCENTAGE" | "PREMIUM" | "DELTA" | "EXPECTED_MOVE" | "IV" | "ATR" | "AI";
export type StrategyFamily = "SHORT_STRADDLE" | "LONG_STRADDLE" | "SHORT_STRANGLE" | "LONG_STRANGLE" | "CUSTOM" | "IRON_FLY" | "IRON_CONDOR" | "BUTTERFLY" | "CALENDAR" | "RATIO_SPREAD" | "DIAGONAL" | "CUSTOM_MULTI_LEG";
export type AdjustmentTarget = "INDIVIDUAL_LEG" | "SELECTED_LEGS" | "ALL_CE" | "ALL_PE" | "HIGHEST_DELTA" | "LOWEST_PREMIUM" | "HEDGE_LEGS" | "SELL_LEGS" | "BUY_LEGS" | "ENTIRE_PORTFOLIO";

// ============================================================
// Option Leg
// ============================================================

export interface OptionLeg {
  id: string;
  legNumber: number;
  action: Action;
  side: OptionSide;
  strikeMethod: StrikeType;
  strikeDistance: number;
  expiry: ExpiryType;
  quantity: number;
  lotRatio: number;
  hedgeEnabled: boolean;
  adjustmentAllowed: boolean;
  independentStop: boolean;
  independentExit: boolean;
  enabled: boolean;

  // Per-leg strike parameters
  delta?: number;
  premium?: number;
  probability?: number;
  expectedMove?: boolean;
  aiEnabled?: boolean;
  fixedPrice?: number;
  targetCredit?: number;

  // Per-leg exit
  exitType?: ExitType;
  exitValue?: number;
  exitPercentage?: number;
  timeExit?: number;

  // Per-leg stop
  stopType?: StopType;
  stopValue?: number;
  emergencyStop?: number;
  trailingStop?: number;
}

// ============================================================
// Strategy Family
// ============================================================

export interface StrategyFamilyDefinition {
  id: StrategyFamily;
  label: string;
  description: string;
  icon: string;
  defaultLegs: TemplateLeg[];
  supported: boolean;
}

export interface TemplateLeg {
  action: Action;
  side: OptionSide;
  strikeMethod: StrikeType;
  strikeDistance: number;
  quantity: number;
  lotRatio: number;
  hedgeEnabled: boolean;
  adjustmentAllowed: boolean;
  description: string;
}

// ============================================================
// Leg Relationship
// ============================================================

export interface LegRelationship {
  type: LegRelationshipType;
  enabled: boolean;
  primaryLegId?: string;
  targetLegIds: string[];
  parameters: Record<string, number>;
}

export interface WidthConfig {
  type: WidthType;
  value: number;
  enabled: boolean;
  referenceLegId?: string;
}

// ============================================================
// Existing Types (updated for leg support)
// ============================================================

export interface VersionInfo {
  version: number;
  createdAt: string;
  createdBy: string;
  changes: string;
  snapshot: Record<string, unknown>;
}

export interface AuditEntry {
  id: string;
  action: string;
  field: string;
  oldValue?: string;
  newValue?: string;
  timestamp: string;
  userId: string;
}

export interface StrategyInfo {
  name: string;
  description: string;
  family: StrategyFamily;
  version: string;
  owner: string;
  tags: string[];
  riskProfile: "LOW" | "MEDIUM" | "HIGH" | "EXTREME";
  objective: string;
  notes: string;
}

export interface MarketSelection {
  indices: MarketIndex[];
  stocks: string[];
  expiry: ExpiryType[];
  tradingHours: { start: string; end: string };
  customSessions: { name: string; start: string; end: string }[];
}

export interface MarketEligibilityRule {
  id: string;
  condition: MarketCondition;
  enabled: boolean;
  mandatory: boolean;
  priority: number;
  confidence: number;
  parameters: Record<string, unknown>;
}

export interface RuleNode {
  id: string;
  field: string;
  operator: string;
  value: string | number | boolean;
  category: EntryCategory;
  label: string;
}

export interface RuleGroup {
  id: string;
  operator: RuleOperator;
  rules: (RuleNode | RuleGroup)[];
  enabled: boolean;
  priority: number;
  label?: string;
}

export interface EntryRules {
  groups: RuleGroup[];
  maxRules: number;
}

export interface StrikeConfig {
  type: StrikeType;
  offset: number;
  delta?: number;
  premium?: number;
  expectedMove?: boolean;
  probability?: number;
  aiEnabled?: boolean;
  dynamicRecalculation: boolean;
  parameters: Record<string, unknown>;
}

export interface HedgeConfig {
  type: HedgeType;
  distance: number;
  premium: number;
  lots: number;
  replacement: boolean;
  rehedgeRules: RuleGroup[];
  parameters: Record<string, unknown>;
}

export interface PositionSizing {
  unit: PositionUnit;
  value: number;
  minLots: number;
  maxLots: number;
  multiplier: number;
  confidenceMultiplier: boolean;
  maxPosition: number;
}

export interface AdjustmentTemplate {
  id: string;
  name: string;
  type: AdjustmentType;
  enabled: boolean;
  trigger: RuleGroup;
  conditions: RuleGroup;
  action: string;
  actionParameters: Record<string, unknown>;
  priority: number;
  maxExecutions: number;
  coolingPeriod: number;
  dependencies: string[];
  executionOrder: number;
  description: string;
  target: AdjustmentTarget;
  targetLegIds: string[];
}

export interface StopLossConfig {
  type: StopType;
  enabled: boolean;
  value: number;
  initialStop: number;
  trailingStop: number;
  timeBasedStop: number;
  adaptiveStop: boolean;
  conditionalStop: RuleGroup;
  emergencyStop: number;
  parameters: Record<string, unknown>;
}

export interface ExitConfig {
  type: ExitType;
  enabled: boolean;
  value: number;
  percentage: number;
  trailingActivation: number;
  trailDistance: number;
  partialExit: { percentage: number; target: number }[];
  timeExit: number;
  parameters: Record<string, unknown>;
}

export interface PortfolioRules {
  maxMargin: number;
  maxCapital: number;
  maxDelta: number;
  maxGamma: number;
  maxVega: number;
  maxTheta: number;
  maxTrades: number;
  maxPositions: number;
  maxCorrelation: number;
  circuitBreaker: number;
  strategyDisableRules: RuleGroup;
}

export interface TradeJournalTemplate {
  captureLegDetails: boolean;
  captureMarketSnapshot: boolean;
  captureGreeks: boolean;
  capturePremium: boolean;
  captureStrikes: boolean;
  captureEntry: boolean;
  captureAdjustments: boolean;
  captureExit: boolean;
  capturePnL: boolean;
  captureExecutionCost: boolean;
  captureSlippage: boolean;
  captureMargin: boolean;
  enableAINotes: boolean;
  enableOperatorNotes: boolean;
  enableLessonsLearned: boolean;
  autoJournalAdjustments: boolean;
  autoJournalLegEvents: boolean;
  customFields: { name: string; type: string; required: boolean }[];
}

export interface Strategy {
  id: string;
  info: StrategyInfo;
  market: MarketSelection;
  eligibility: MarketEligibilityRule[];
  legs: OptionLeg[];
  entryRules: EntryRules;
  strike: StrikeConfig;
  hedge: HedgeConfig;
  position: PositionSizing;
  adjustments: AdjustmentTemplate[];
  stopLoss: StopLossConfig;
  exit: ExitConfig;
  portfolio: PortfolioRules;
  journal: TradeJournalTemplate;
  legRelationship: LegRelationship;
  widthConfig: WidthConfig;
  status: StrategyStatus;
  createdAt: string;
  updatedAt: string;
  version: number;
  tags: string[];
  dna?: StrategyDNA;
}

export interface StrategyDNA {
  strategyId: string;
  version: number;
  signature: string;
  hash: string;
  components: {
    family: string;
    legs: string;
    market: string;
    eligibility: string;
    entry: string;
    strike: string;
    hedge: string;
    position: string;
    adjustments: string[];
    stopLoss: string;
    exit: string;
    portfolio: string;
    journal: string;
    legRelationship: string;
    widthConfig: string;
  };
  createdAt: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  suggestions: ValidationSuggestion[];
  ready: boolean;
}

export interface ValidationError {
  field: string;
  message: string;
  step: string;
  severity: "ERROR" | "WARNING" | "SUGGESTION";
}

export interface ValidationWarning {
  field: string;
  message: string;
  severity: "WARNING";
}

export interface ValidationSuggestion {
  field: string;
  message: string;
  severity: "SUGGESTION";
}

export interface GeneratedOutput {
  strategyDocument: string;
  developerLogic: string;
  tradePlan: string;
  stateMachine: string;
  flowDiagram: string;
  strategyJSON: Record<string, unknown>;
  strategyDNA: StrategyDNA;
  tradeJournalTemplate: string;
  configurationSummary: string;
  developerChecklist: string;
}

export interface StrategyVersion {
  id: string;
  strategyId: string;
  version: number;
  snapshot: Strategy;
  changes: string;
  createdAt: string;
  createdBy: string;
}

export interface WizardStep {
  id: number;
  title: string;
  subtitle: string;
  icon: string;
  description: string;
}

export interface MenuItem {
  id: string;
  label: string;
  icon: string;
  path: string;
  badge?: number;
  children?: MenuItem[];
}
