// ============================================================
// Core Strategy Types - Strategy Factory
// ============================================================

export type MarketIndex = "NIFTY" | "BANKNIFTY" | "FINNIFTY" | "SENSEX" | "BANKEX";
export type ExpiryType = "WEEKLY" | "MONTHLY" | "QUARTERLY";
export type StrategyStatus = "DRAFT" | "VALIDATING" | "READY" | "ACTIVE" | "DISABLED" | "ARCHIVED";
export type RuleOperator = "AND" | "OR" | "NOT";
export type StrikeType = "ATM" | "ITM" | "OTM" | "DELTA" | "PREMIUM" | "EXPECTED_MOVE" | "PROBABILITY" | "AI" | "FIXED_PRICE" | "TARGET_CREDIT";
export type HedgeType = "NONE" | "LEG_WISE" | "PORTFOLIO" | "DYNAMIC" | "DELTA" | "GAMMA" | "PREMIUM" | "EXPECTED_MOVE" | "WING" | "AI";
export type PositionUnit = "LOTS" | "CAPITAL" | "MARGIN" | "RISK" | "PORTFOLIO" | "CONFIDENCE";
export type StopType = "COMBINED_PREMIUM" | "LEG_PREMIUM" | "PREMIUM" | "ATR" | "VWAP" | "EMA" | "SMA" | "SUPERTREND" | "DELTA" | "GAMMA" | "THETA" | "PORTFOLIO" | "EMERGENCY" | "DYNAMIC";
export type ExitType = "TARGET_POINTS" | "TARGET_PERCENT" | "PREMIUM" | "THETA_CAPTURE" | "IV_CRUSH" | "TIME" | "TRAILING" | "PARTIAL" | "AI";
export type MarketCondition = "TRENDING" | "RANGE_BOUND" | "VOLATILE" | "GAP" | "IV_CRUSH" | "IV_EXPANSION" | "EXPIRY" | "BUDGET" | "RBI" | "RESULT" | "FED" | "HOLIDAY" | "ZERO_DTE" | "AI_SUGGESTED";
export type AdjustmentType = "PRICE" | "DELTA_NEUTRAL" | "GAMMA_NEUTRAL" | "PREMIUM" | "TIME" | "LEG" | "ROLL" | "REHEDGE" | "EXPIRY" | "AI";
// Deterministic entry-rule categories supported by the builder validator and
// observe-only rule evaluator (25 fields). PROBABILITY and AI are strike/leg
// parameters (strike method, leg probability, aiEnabled) — not entry-rule
// categories — and are intentionally absent here to avoid advertising
// conditions with no runtime semantics.
export type EntryCategory = "PRICE" | "TIME" | "PREMIUM" | "GREEKS" | "INDICATOR" | "VOLATILITY";
export type OptionSide = "CE" | "PE" | "FUT";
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
  riskProfile: "LOW" | "MEDIUM" | "HIGH" | "EXTREME" | "DEFINED";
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
  target: AdjustmentTarget;
  targetLegIds: string[];
  parameters: Record<string, unknown>;
}

export interface HedgeConfig {
  type: HedgeType;
  distance: number;
  premium: number;
  lots: number;
  replacement: boolean;
  rehedgeRules: RuleGroup[];
  target: AdjustmentTarget;
  targetLegIds: string[];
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
  target: AdjustmentTarget;
  targetLegIds: string[];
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

export type ExitFailurePolicy = "RETRY_RECONCILE" | "MANUAL_INTERVENTION" | "FAIL_CLOSED";
export type SafeExitPolicy = "CANCEL_PENDING_ADJUSTMENT_ORDERS" | "WAIT_AND_RECONCILE";

/**
 * D-U11: per-strategy final stop loss. Independent from adjustments and always
 * has priority: when triggered it exits the complete strategy.
 */
export interface RiskStopLossPolicy {
  enabled: boolean;
  maxLossAmount: number;
  maxLossPercent: number;
  /** Strategy-level P&L threshold; positive values are treated as a loss ceiling. */
  pnlThreshold: number;
  triggerConditions: RuleGroup | null;
  priority: "FINAL";
  exitAllPositions: true;
  requireExitConfirmation: boolean;
  exitConfirmationTimeoutSeconds: number;
  exitFailurePolicy: ExitFailurePolicy;
  safeExitPolicy: SafeExitPolicy;
}

/**
 * D-U11: strategy-specific adjustment policy. Adjustment loss threshold and the
 * final stop loss are separate parameters.
 */
export interface RiskAdjustmentPolicy {
  enabled: boolean;
  permittedAdjustmentTypes: string[];
  activationConditions: RuleGroup | null;
  prohibitedConditions: RuleGroup | null;
  adjustmentLossThreshold: number;
  permittedLossRange: { minLoss: number; maxLoss: number };
  maxAdjustmentCount: number;
  deltaAdjustmentThreshold: number;
  maxDeltaExposure: number;
  maxExposureAfterAdjustment: { maxDeltaExposure: number; maxNotional: number };
  postAdjustmentRiskValidation: boolean;
}

export interface RiskManagementPolicy {
  version: "1.0";
  stopLoss: RiskStopLossPolicy;
  adjustment: RiskAdjustmentPolicy;
}

// ============================================================
// Master Risk Governance — seven mandatory strategy go-live fields (v1.0)
// Shared contract with Kuber Alpha (same field names/validation rules).
// ============================================================

export type RiskGovernanceFieldCode =
  | "OWNER_USER_ID_CLIENT_ID"
  | "STANDARD_RISK_PERCENT"
  | "MAXIMUM_LOSS"
  | "AGGREGATE_RISK"
  | "MAXIMUM_CAPITAL"
  | "MAXIMUM_STRATEGIES"
  | "EXCEPTION_CEILING";

export type RiskGovernanceExceptionStatus =
  | "NONE"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "REVOKED"
  | "EXPIRED";

export interface RiskGovernanceAggregateConfig {
  maxAggregateRiskAmount: number;
  maxAggregateRiskPercent: number;
  policyReference: string;
}

export interface RiskGovernanceExceptionCeiling {
  standardRiskPercent: number;
  requestedExceptionRiskPercent: number;
  maxApprovedExceptionPercent: number;
  maxExceptionLossAmount: number;
  justification: string;
  requestedBy?: string;
  authorizedApprover: string;
  authorizedApproverRole: string;
  approvedAt: string | null;
  effectiveDate: string | null;
  expiryDate: string | null;
  status: RiskGovernanceExceptionStatus;
}

export interface RiskGovernancePolicyReference {
  policyId: string;
  policyVersion: number;
  masterPolicyVersion: number;
  policyHash?: string | null;
}

export interface RiskGovernanceContract {
  schemaVersion: string;
  riskConfigId: string;
  riskConfigVersion: number;
  ownerUserId: string;
  clientId: string;
  standardRiskPercent: number;
  capitalBasis: number;
  standardRiskAmount: number;
  maximumLoss: number;
  maximumCapital: number;
  maximumStrategies: number;
  aggregateRisk: RiskGovernanceAggregateConfig;
  exceptionCeiling: RiskGovernanceExceptionCeiling;
  policyReference: RiskGovernancePolicyReference;
  approvalStatus: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  approvedBy: string | null;
  approvedAt: string | null;
  effectiveDate: string | null;
  lastUpdatedAt: string;
}

export interface RiskGovernanceCheck {
  field: RiskGovernanceFieldCode | "POLICY_REFERENCE" | "APPROVAL_STATUS";
  code: string;
  label: string;
  passed: boolean;
  message: string;
  expected?: string;
  actual?: string;
}

export interface RiskGovernanceReport {
  schemaVersion: string;
  strategyId: string | null;
  evaluatedAt: string;
  decision: "GO" | "NO_GO";
  goNoGo: boolean;
  fieldChecksPassed: boolean;
  approvalSatisfied: boolean;
  governanceStatus: string;
  riskConfigId: string | null;
  riskConfigVersion: number;
  checks: RiskGovernanceCheck[];
  fields: Record<RiskGovernanceFieldCode, { passed: boolean; message: string; code: string }>;
  reasons: string[];
  metrics: {
    standardRiskPercent: number;
    capitalBasis: number;
    calculatedStandardRiskAmount: number;
    maximumLoss: number;
    effectiveRiskPercent: number;
    effectiveMaxLoss: number;
    aggregateRisk: {
      existingActiveRisk: number;
      openPositionsRisk: number;
      proposedRisk: number;
      combinedRisk: number;
      maxAllowedAmount: number;
      limitPercent: number;
      utilizationPercent: number;
      remainingCapacity: number;
    };
    capital: {
      alreadyAllocated: number;
      proposedAllocated: number;
      combinedAllocated: number;
      maxAllowed: number;
      available: number;
      utilizationPercent: number;
    };
    strategies: {
      activeCount: number;
      pendingActivationCount: number;
      proposedCount: number;
      combinedCount: number;
      maxAllowed: number;
      remainingCapacity: number;
    };
    exception: {
      required: boolean;
      approved: boolean;
      status: string;
      effectiveRiskPercent: number;
      effectiveMaxLoss: number;
    };
  };
  policyReference: RiskGovernancePolicyReference | null;
  masterPolicyVersion: number;
}

export interface RiskGovernanceHistoryEntry {
  id: string;
  action: string;
  field?: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  actorId?: string | null;
  actorRole?: string | null;
  policyId?: string | null;
  policyVersion?: number | null;
  details?: unknown;
  createdAt: string;
}

export interface RiskGovernanceStrategyView {
  strategyId: string;
  strategyStatus: string;
  riskGovernanceStatus: string;
  riskConfigId?: string | null;
  riskConfigVersion?: number | null;
  contract: RiskGovernanceContract | null;
  report: RiskGovernanceReport;
  storedReport?: RiskGovernanceReport | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  validatedAt?: string | null;
  applicablePolicy: {
    master: Record<string, any> & { policyHash?: string };
    user: Record<string, any>;
  };
  kuberAlpha: {
    validation: Record<string, any> | null;
    validatedAt: string | null;
  };
  history: RiskGovernanceHistoryEntry[];
  policyVersions: Array<Record<string, any>>;
}

// ============================================================
// Kavach Adjustment Plan (canonical v1.0)
// ============================================================

export type KavachExpiryType = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANY";
export type KavachTriggerCombine = "AND" | "OR";
export type KavachTriggerDirection = "ABOVE" | "BELOW" | "EITHER";
export type KavachStrikeMethod = "ATM" | "ITM" | "OTM" | "DELTA" | "FIXED" | "STRIKE_DISTANCE";
export type KavachExpiryMode =
  | "STRATEGY_LEG"
  | "CURRENT_WEEKLY"
  | "CURRENT_MONTHLY"
  | "NEXT_WEEKLY"
  | "NEXT_MONTHLY"
  | "EXPLICIT";
export type KavachTemplateType =
  | "STRADDLE_BUY"
  | "SYNTHETIC_STRANGLE_BUY"
  | "SYNTHETIC_STRANGLE_SELL"
  | "BULL_SPREAD"
  | "BEAR_SPREAD"
  | "RATIO_SPREAD_1_1";
export type KavachOrderType = "MARKET" | "LIMIT";
export type KavachOrderPriority = "NORMAL" | "HIGH";
export type KavachCompletionCriteria = "ALL_ORDERS_FILLED" | "ANY_FILL";

export interface KavachStrikeSelection {
  method: KavachStrikeMethod;
  value: number | null;
  delta: number | null;
  distance: number | null;
}

export interface KavachExpirySelection {
  mode: KavachExpiryMode;
  expiry: string | null;
}

export interface KavachRestrictedRange {
  lower: number | null;
  upper: number | null;
}

export interface KavachDeltaTrigger {
  enabled: boolean;
  upperLimit: number | null;
  lowerLimit: number | null;
  restrictedRange: KavachRestrictedRange | null;
  direction: KavachTriggerDirection;
  inclusive: boolean;
}

export interface KavachPriceTrigger {
  enabled: boolean;
  upperLimit: number | null;
  lowerLimit: number | null;
  restrictedRange: KavachRestrictedRange | null;
  direction: KavachTriggerDirection;
  inclusive: boolean;
}

export interface KavachStageTrigger {
  combine: KavachTriggerCombine;
  delta: KavachDeltaTrigger;
  price: KavachPriceTrigger;
  conditions: RuleGroup | null;
}

/** STRADDLE_BUY: BUY CE + BUY PE, same strike/expiry. */
export interface KavachStraddleBuyParams {
  strikeSelection: KavachStrikeSelection;
  expirySelection: KavachExpirySelection;
  lots: number;
  quantityMultiplier: number;
  maxQuantity: number;
  strikeStep?: number;
}

/** SYNTHETIC_STRANGLE_BUY / SYNTHETIC_STRANGLE_SELL: BUY/SELL OTM CE + OTM PE. */
export interface KavachSyntheticStrangleParams {
  callStrikeSelection: KavachStrikeSelection;
  putStrikeSelection: KavachStrikeSelection;
  expirySelection: KavachExpirySelection;
  lots: number;
  callLots?: number;
  putLots?: number;
  quantityMultiplier: number;
  maxQuantity: number;
  strikeStep?: number;
}

/** BULL_SPREAD / BEAR_SPREAD: long leg + optional short leg (shortLots <= lots). */
export interface KavachSpreadParams {
  longStrikeSelection: KavachStrikeSelection;
  shortStrikeSelection: KavachStrikeSelection;
  expirySelection: KavachExpirySelection;
  lots: number;
  shortLots?: number;
  quantityMultiplier: number;
  maxQuantity: number;
  strikeStep?: number;
}

export interface KavachRatioSpreadLeg {
  side: "BUY" | "SELL";
  optionType: "CE" | "PE";
  strikeSelection: KavachStrikeSelection;
  expirySelection: KavachExpirySelection;
  ratio: number;
}

/** RATIO_SPREAD_1_1: 2-4 legs with equal integer ratios. */
export interface KavachRatioSpreadParams {
  legs: KavachRatioSpreadLeg[];
  /** Optional template-level expiry; legs may inherit instead of per-leg expiry. */
  expirySelection?: KavachExpirySelection;
  lots: number;
  quantityMultiplier: number;
  maxQuantity: number;
  strikeStep?: number;
}

export type KavachAdjustmentTemplate =
  | { type: "STRADDLE_BUY"; params: KavachStraddleBuyParams }
  | { type: "SYNTHETIC_STRANGLE_BUY"; params: KavachSyntheticStrangleParams }
  | { type: "SYNTHETIC_STRANGLE_SELL"; params: KavachSyntheticStrangleParams }
  | { type: "BULL_SPREAD"; params: KavachSpreadParams }
  | { type: "BEAR_SPREAD"; params: KavachSpreadParams }
  | { type: "RATIO_SPREAD_1_1"; params: KavachRatioSpreadParams };

export interface KavachStageDependencies {
  requireExistingPosition: boolean;
  minAvailableMargin: number;
  maxOpenPositions: number;
  maxCeExposure: number;
  maxPeExposure: number;
  minAvailableQuantity: number;
  requireExpiryStrikeValid: boolean;
  requirePreviousStageCompleted: boolean;
  requireRmsApproval: boolean;
  requireNoPendingOrders: boolean;
  minLoss: number;
  maxLoss: number;
}

export interface KavachOrderConstraints {
  orderType: KavachOrderType;
  limitPrice: number | null;
  maxPrice: number | null;
  minPrice: number | null;
  maxSlippagePercent: number;
  priority: KavachOrderPriority;
}

export interface KavachRecoveryAfterCompletion {
  delta: { upperLimit: number | null; lowerLimit: number | null; restrictedRange: KavachRestrictedRange | null };
  price: { upperLimit: number | null; lowerLimit: number | null; restrictedRange: KavachRestrictedRange | null };
}

export interface KavachStageRecovery {
  afterCompletion: KavachRecoveryAfterCompletion;
  cooldownSeconds: number;
  maxConsecutiveAdjustments: number;
  completionCriteria: KavachCompletionCriteria;
  recheckTrigger: boolean;
  recheckAfterSeconds: number;
  resetConditions: RuleGroup | null;
}

export interface KavachAdjustmentStage {
  stageId: string;
  name: string;
  priority: number;
  enabled: boolean;
  trigger: KavachStageTrigger;
  template: KavachAdjustmentTemplate;
  dependencies: KavachStageDependencies;
  orderConstraints: KavachOrderConstraints;
  recovery: KavachStageRecovery;
}

export interface KavachMonitoringConfig {
  intervalMs: number;
  dataSource: "TALKDELTA";
  portfolioName: string | null;
}

export interface KavachAdjustmentPlan {
  version: "1.0";
  configVersion: number;
  underlying: string;
  expiryType: KavachExpiryType;
  tradingSession: { start: string; end: string };
  kavachMonitoringEnabled: boolean;
  adjustmentRulesEnabled: boolean;
  monitoring: KavachMonitoringConfig;
  stages: KavachAdjustmentStage[];
  /** Computed by the exporter/backend; never authored. */
  configId?: string;
  /** Computed by the exporter/backend; never authored. */
  configHash?: string;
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
  /** Strategy-specific final stop loss + adjustment policy (D-U11). */
  riskPolicy?: RiskManagementPolicy;
  /** Master Risk Governance mandatory seven-field contract (v1.0). */
  riskGovernance?: RiskGovernanceContract;
  riskGovernanceStatus?: string;
  riskConfigId?: string | null;
  riskConfigVersion?: number;
  riskGovernanceReport?: RiskGovernanceReport | null;
  kuberAlphaRiskValidation?: Record<string, any> | null;
  kuberAlphaRiskValidatedAt?: string | null;
  /** Kavach Adjustment Plan (canonical v1.0) — strategy-specific adjustment rules. */
  adjustmentPlan?: KavachAdjustmentPlan;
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
  packagePath?: string;
  packageVersion?: number;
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

export type MenuSection =
  | "Factory"
  | "Build"
  | "Validate"
  | "Reference"
  | "Connectivity"
  | "Manage"
  | "Administration";

export interface MenuItem {
  id: string;
  label: string;
  icon: string;
  path: string;
  badge?: number;
  /** Sidebar group. Items without a section are rendered in the pinned footer. */
  section?: MenuSection;
  /** Roles that can see this destination in the role-aware navigation. */
  roles?: string[];
  /** Keep route resolvable (help/command palette/account menu) without showing it in the sidebar. */
  sidebarHidden?: boolean;
  children?: MenuItem[];
}

export interface MarketQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  iv?: number;
  updatedAt: string;
}

export interface SectorData {
  name: string;
  change: number;
  advanceCount: number;
  declineCount: number;
}

export interface AlertRule {
  id: string;
  name: string;
  type: "PRICE" | "GREEK" | "VOLATILITY" | "TIME" | "STRATEGY" | "PORTFOLIO";
  condition: string;
  threshold: number;
  symbol?: string;
  strategyId?: string;
  enabled: boolean;
  severity: "INFO" | "WARNING" | "CRITICAL";
  createdAt: string;
  lastTriggered?: string;
}

export interface AlertHistoryEntry {
  id: string;
  ruleId: string;
  ruleName: string;
  message: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  timestamp: string;
  acknowledged: boolean;
  value?: number;
}

export interface WatchlistItem {
  id: string;
  symbol?: string;
  name: string;
  type: "INDEX" | "STOCK" | "STRATEGY";
  addedAt: string;
  currentPrice?: number;
  change?: number;
  notes?: string;
}

export interface ReportEntry {
  id: string;
  name: string;
  type: "STRATEGY" | "PORTFOLIO" | "PERFORMANCE" | "RISK" | "CUSTOM";
  format: "PDF" | "CSV" | "JSON";
  createdAt: string;
  size?: string;
  strategyId?: string;
  status: "COMPLETED" | "PROCESSING" | "FAILED";
}

export interface SystemMetrics {
  apiStatus: "healthy" | "degraded" | "down";
  dbStatus: "healthy" | "degraded" | "down";
  wsStatus: "healthy" | "degraded" | "down";
  uptime: string;
  responseTime: number;
  errorRate: number;
  activeUsers: number;
  memoryUsage: number;
  cpuUsage: number;
  cacheHitRate: number;
  cacheSize: string;
  requestCount24h: number;
  lastRestart: string;
  pid?: number;
  nodeVersion?: string;
  timestamp?: string;
}

export interface LogEntry {
  id: string;
  level: "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";
  message: string;
  source: string;
  timestamp: string;
  details?: string;
}
