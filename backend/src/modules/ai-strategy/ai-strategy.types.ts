/**
 * Sprint 24 — Mode 3 AI strategy builder types (Part 6).
 *
 * Every AI output is normalised into these canonical shapes before it touches
 * the database. Field provenance is first-class: a value the user typed is
 * USER, a value the model proposed is AI_SUGGESTED, a derived instrument
 * default is DEFAULT, and anything still unknown is MISSING. Nothing critical
 * is ever stored unlabelled.
 */

export type AiLanguage = 'en' | 'hi' | 'gu';

export type FieldSource = 'USER' | 'AI_SUGGESTED' | 'DEFAULT' | 'MISSING';

export type DraftFieldKey =
  | 'name'
  | 'description'
  | 'underlying'
  | 'exchange'
  | 'segment'
  | 'strategyType'
  | 'expiry'
  | 'marketConditions'
  | 'entryConditions'
  | 'exitConditions'
  | 'ivConditions'
  | 'deltaConditions'
  | 'strikeSelection'
  | 'legs'
  | 'quantity'
  | 'risk'
  | 'executionPreferences';

/** Fields the question engine insists on before a configuration is produced. */
export type MandatoryField =
  | 'underlying'
  | 'strategyType'
  | 'expiry'
  | 'legs'
  | 'entryConditions'
  | 'risk';

export const MANDATORY_FIELDS: MandatoryField[] = [
  'underlying',
  'strategyType',
  'expiry',
  'legs',
  'entryConditions',
  'risk',
];

export type AiAction = 'BUY' | 'SELL';
export type AiSide = 'CE' | 'PE';

export type AiStrikeMethod =
  | 'ATM'
  | 'ITM'
  | 'OTM'
  | 'DELTA'
  | 'PREMIUM'
  | 'FIXED'
  | 'STRATEGY_DEFAULT';

export interface AiLegDraft {
  action: AiAction;
  side: AiSide;
  strikeMethod: AiStrikeMethod;
  strikeDistance?: number;
  delta?: number;
  premium?: number;
  lots?: number;
  quantity?: number;
}

export type AiConditionCategory =
  | 'PRICE'
  | 'TIME'
  | 'PREMIUM'
  | 'GREEKS'
  | 'INDICATOR'
  | 'VOLATILITY';

export const AI_CONDITION_OPERATORS = [
  '>=',
  '<=',
  '>',
  '<',
  '==',
  '!=',
  'CROSSES_ABOVE',
  'CROSSES_BELOW',
] as const;

export interface AiConditionDraft {
  field: string;
  operator: string;
  value: string | number | boolean;
  label?: string;
  category?: AiConditionCategory;
}

export interface AiRiskDraft {
  /** Overall stop loss / maximum acceptable loss in rupees. */
  overallStopLoss?: number;
  overallTarget?: number;
  legStopLoss?: number;
  legTarget?: number;
  trailingStopLoss?: number;
  maxCapital?: number;
  maxDailyLoss?: number;
  maxOpenPositions?: number;
  maxLots?: number;
  maxQuantityPerLeg?: number;
  quantityMultiplier?: number;
  capitalAllocation?: number;
  reEntryRules?: unknown;
  exitRules?: unknown;
  timeBasedExit?: unknown;
  squareOffRules?: unknown;
}

/** The canonical rule-template risk document (shared with Manual and External modes). */
export type RiskConfig = AiRiskDraft & Record<string, unknown>;

export interface AiStrategyDraft {
  name?: string;
  description?: string;
  strategyType?: string;
  underlying?: string;
  exchange?: string;
  segment?: string;
  expiry?: string;
  marketConditions?: string[];
  entryConditions?: AiConditionDraft[];
  exitConditions?: AiConditionDraft[];
  ivConditions?: Record<string, unknown>;
  deltaConditions?: Record<string, unknown>;
  strikeSelection?: { method?: string; value?: number };
  legs?: AiLegDraft[];
  quantity?: { lots?: number; quantity?: number; lotSize?: number };
  risk?: AiRiskDraft;
  executionPreferences?: Record<string, unknown>;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
  at: string;
  kind?: 'text' | 'question' | 'config' | 'explanation' | 'saved' | 'attachment';
  attachmentId?: string;
  attachmentName?: string;
}

export interface AiQuestion {
  field: MandatoryField;
  text: string;
}

export interface InterpretInput {
  message: string;
  history: AiChatMessage[];
  draft: AiStrategyDraft;
  fieldSources: Record<string, FieldSource>;
  pendingField: MandatoryField | null;
  language: AiLanguage;
}

export interface Interpretation {
  reply: string;
  /** Values the user explicitly stated or changed in this message. */
  updates: Partial<AiStrategyDraft>;
  /** Values the model proposes for still-missing fields — never overwrites a user value. */
  suggested: Partial<AiStrategyDraft>;
  assumptions: string[];
  unresolved: string[];
  language?: AiLanguage;
}

/** The normalised structured configuration shown in the preview (Part 6.5). */
export interface AiStrategyLegConfig {
  legNumber: number;
  action: AiAction;
  side: AiSide;
  strikeMethod: AiStrikeMethod;
  strikeDistance: number;
  delta: number | null;
  premium: number | null;
  expiry: string;
  lots: number;
  quantity: number;
}

export interface AiStrategyConfiguration {
  schemaVersion: 1;
  name: string;
  description: string | null;
  strategyType: string;
  family: string;
  underlying: string;
  exchange: string;
  segment: string;
  expiry: string;
  marketConditions: string[];
  entryConditions: AiConditionDraft[];
  exitConditions: AiConditionDraft[];
  ivConditions: Record<string, unknown>;
  deltaConditions: Record<string, unknown>;
  strikeSelection: { method: string; value: number | null };
  legs: AiStrategyLegConfig[];
  quantity: { lots: number; quantity: number; lotSize: number | null };
  /** Canonical risk vocabulary shared with manual and external modes. */
  risk: RiskConfig;
  assumptions: string[];
  warnings: string[];
  unresolved: string[];
  fieldSources: Record<string, FieldSource>;
}

export interface AiValidationIssue {
  code: string;
  message: string;
  field?: string;
}

export interface AiValidationReport {
  ok: boolean;
  errors: AiValidationIssue[];
  warnings: AiValidationIssue[];
  checks: Record<string, boolean>;
  backtest: {
    executed: boolean;
    reason: string;
  };
}

export interface AiPreview {
  generationId: string | null;
  generationNumber: number | null;
  status: string;
  ready: boolean;
  missingFields: MandatoryField[];
  questions: AiQuestion[];
  draft: AiStrategyDraft;
  fieldSources: Record<string, FieldSource>;
  config: AiStrategyConfiguration | null;
  validation: AiValidationReport | null;
  explanation: string | null;
  pendingApproval: boolean;
  saved: {
    strategyId: string;
    templateId: string;
    templateCode: string | null;
  } | null;
}
