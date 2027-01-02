import {
  Strategy,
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
  StrategyFamily,
  RuleGroup,
  RiskManagementPolicy,
  KavachAdjustmentPlan,
} from "@/types";

// ============================================================
// Compiler Error
// ============================================================

export type ErrorCode =
  | "PARSE_ERROR"
  | "INVALID_JSON"
  | "MISSING_FIELD"
  | "INVALID_TYPE"
  | "DNA_HASH_MISMATCH"
  | "LEG_COUNT_MISMATCH"
  | "EMPTY_LEGS"
  | "NO_ENTRY_RULES"
  | "NO_RISK_RULES"
  | "FILE_NOT_FOUND"
  | "SCHEMA_VIOLATION"
  | "CONSISTENCY_ERROR"
  | "UNKNOWN_ERROR";

export type ErrorSeverity = "error" | "warning" | "info";

export interface CompilerError {
  code: ErrorCode;
  message: string;
  file?: string;
  line?: number;
  severity: ErrorSeverity;
}

// ============================================================
// Compilation Metadata
// ============================================================

export interface CompilationMetadata {
  strategyName: string;
  version: string;
  compiledAt: string;
  packageHash: string;
  source: "package" | "directory";
}

// ============================================================
// Execution Object
// ============================================================

export interface ExecutionMetadata {
  name: string;
  family: StrategyFamily;
  version: string;
  compiledAt: string;
  packageHash: string;
}

export interface ExecutionRules {
  entry: EntryRules;
  exit: ExitConfig;
  risk: RiskExecutionRules;
  adjustment: AdjustmentTemplate[];
}

export interface RiskExecutionRules {
  stopLoss: StopLossConfig;
  portfolio: PortfolioRules;
  eligibility: MarketEligibilityRule[];
  /** D-U11 strategy-specific final stop loss + adjustment policy. */
  riskPolicy?: RiskManagementPolicy;
  /** Kavach Adjustment Plan (canonical v1.0) — strategy-specific adjustment rules. */
  adjustmentPlan?: KavachAdjustmentPlan;
}

export interface ExecutionDNA {
  hash: string;
  version: string | number;
  legCount: number;
  strikeMethod: string;
  signature: string;
}

export interface ExecutionValidation {
  passed: boolean;
  errors: CompilerError[];
  warnings: string[];
}

export interface ExecutionObject {
  metadata: ExecutionMetadata;
  config: ExecutionConfig;
  legs: OptionLeg[];
  rules: ExecutionRules;
  dna: ExecutionDNA;
  validation: ExecutionValidation;
}

export interface ExecutionConfig {
  id: string;
  status: string;
  riskProfile: string;
  objective: string;
  description: string;
  market: Strategy["market"];
  position: Strategy["position"];
  strike: StrikeConfig;
  hedge: HedgeConfig;
  legRelationship: LegRelationship;
  widthConfig: WidthConfig;
  /** D-U11 strategy-specific final stop loss + adjustment policy. */
  riskPolicy?: RiskManagementPolicy;
  /** Kavach Adjustment Plan (canonical v1.0) — strategy-specific adjustment rules. */
  adjustmentPlan?: KavachAdjustmentPlan;
}

// ============================================================
// Compilation Result
// ============================================================

export interface CompilationResult {
  success: boolean;
  executionObject?: ExecutionObject;
  errors: CompilerError[];
  warnings: string[];
  metadata: CompilationMetadata;
}

// ============================================================
// Package Validation Result
// ============================================================

export interface PackageValidationResult {
  valid: boolean;
  errors: CompilerError[];
  warnings: string[];
  dnaMatch: boolean;
  legCountMatch: boolean;
  legCountDetails: LegCountDetail[];
}

export interface LegCountDetail {
  source: string;
  count: number;
}

// ============================================================
// Parsed data shapes
// ============================================================

export interface ParsedStrategyMD {
  name: string;
  family: string;
  description: string;
  objective: string;
  version: string;
  riskProfile: string;
  owner: string;
  status: string;
  generatedAt: string;
  indices: string[];
  expiry: string[];
  positionValue: number | string;
  positionUnit: string;
  legRelationshipType: string;
  widthConfigType: string;
  legs: ParsedMDLeg[];
  entryRuleGroupCount: number;
  strikeMethod: string;
  hedgeType: string;
  stopLossType: string;
  exitType: string;
  adjustmentsCount: number;
}

export interface ParsedMDLeg {
  index: number;
  action: string;
  side: string;
  quantity: string;
  strikeMethod: string;
}

export interface ParsedStrategyJSON {
  id: string;
  name: string;
  version: string;
  status: string;
  family: StrategyFamily;
  riskProfile: string;
  objective: string;
  description: string;
  owner: string;
  legs: OptionLeg[];
  entryRules: EntryRules;
  strike: StrikeConfig;
  hedge: HedgeConfig;
  stopLoss: StopLossConfig;
  exit: ExitConfig;
  portfolio: PortfolioRules;
  adjustments: AdjustmentTemplate[];
  market: Strategy["market"];
  position: Strategy["position"];
  legRelationship: LegRelationship;
  widthConfig: WidthConfig;
  eligibility: MarketEligibilityRule[];
  riskPolicy?: RiskManagementPolicy;
  adjustmentPlan?: KavachAdjustmentPlan;
}

export interface ParsedDNAJSON {
  strategyId: string;
  version: string;
  signature: string;
  hash: string;
  generatedAt: string;
  composition: {
    family: string;
    totalLegs: number;
    legSignature: string;
    strikeMethod: string;
    [key: string]: unknown;
  };
  riskFingerprint: Record<string, unknown>;
  checksum: {
    algorithm: string;
    value: string;
  };
}
