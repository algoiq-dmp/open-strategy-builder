/**
 * Observe-only Strategy Rule Evaluation Engine — public types.
 *
 * The engine answers one question: "given this market observation, what would
 * this strategy's configured rules signal right now?" It never creates a
 * strategy instance, never builds an instruction and never calls an execution
 * transport. Every evaluation is persisted as a signal-log row only.
 */

export type RuleValue = string | number | boolean;

export type Tri = true | false | null;

export type UnknownReason =
  | 'MISSING_INPUT'
  | 'PREVIOUS_VALUE_REQUIRED'
  | 'UNSUPPORTED_FIELD'
  | 'UNSUPPORTED_OPERATOR'
  | 'INVALID_VALUE'
  | 'NO_RULES';

export interface ObservationCandle {
  timestamp?: string | number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface IndicatorSettings {
  smaPeriod?: number;
  emaPeriod?: number;
  rsiPeriod?: number;
  macdFast?: number;
  macdSlow?: number;
  macdSignal?: number;
  bbPeriod?: number;
  bbStdDev?: number;
  atrPeriod?: number;
  hvPeriod?: number;
  tradingDaysPerYear?: number;
}

/** Explicit previous-bar values for CROSSES_* (overrides values computed from candles). */
export interface PreviousValuesInput {
  price?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  ema?: number;
  sma?: number;
  rsi?: number;
  macd?: number;
  bbUpper?: number;
  bbLower?: number;
}

export interface MarketObservationInput {
  /** ISO timestamp the observation represents (defaults to evaluation time). */
  asOf?: string;
  symbol?: string;

  // Underlying price inputs
  price?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;

  // Calendar
  /** HH:MM in exchange time (IST). Derived from asOf when absent. */
  time?: string;
  /** 0 = Sunday … 6 = Saturday. Derived from asOf (IST) when absent. */
  dayOfWeek?: number;
  daysToExpiry?: number;

  // Option / greeks / volatility inputs
  optionPremium?: number;
  premiumPct?: number;
  delta?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
  iv?: number;
  hv?: number;
  ivPercentile?: number;

  // Explicit indicator values (win over values computed from candles)
  rsi?: number;
  ema?: number;
  sma?: number;
  macd?: number;
  bbUpper?: number;
  bbLower?: number;
  atr?: number;

  /** Explicit previous-bar values; win over values computed from candles. */
  previous?: PreviousValuesInput;

  /** Position state used only for stop-loss / target / exit evaluation. */
  positionPnl?: number;
  positionPnlPct?: number;
  highestPnl?: number;
  elapsedMinutes?: number;
  entryPremium?: number;

  /** OHLC history used to compute indicators and previous-bar values. */
  candles?: ObservationCandle[];
  indicatorSettings?: IndicatorSettings;
}

/** The 25 rule fields supported by the builder's rule validator. */
export type RuleField =
  | 'price'
  | 'open'
  | 'high'
  | 'low'
  | 'close'
  | 'time'
  | 'day_of_week'
  | 'days_to_expiry'
  | 'option_premium'
  | 'premium_pct'
  | 'iv_percentile'
  | 'delta'
  | 'gamma'
  | 'theta'
  | 'vega'
  | 'rsi'
  | 'ema'
  | 'sma'
  | 'macd'
  | 'bb_upper'
  | 'bb_lower'
  | 'iv'
  | 'hv'
  | 'iv_hv_ratio'
  | 'atr';

/** Fields that accept another field name as the comparison target. */
export type FieldReference = 'open' | 'high' | 'low' | 'close' | 'price' | 'ema' | 'sma';

export type MetricSource = 'INPUT' | 'COMPUTED' | 'DERIVED';

export interface ResolvedMetrics {
  values: Partial<Record<RuleField, number | string>>;
  sources: Partial<Record<RuleField, MetricSource>>;
  previous: Partial<Record<RuleField, number>>;
  /** Rule fields that could not be resolved from the observation. */
  missing: RuleField[];
}

export interface EntryConditionInput {
  groups?: unknown[];
  maxRules?: number;
}

export interface RuleNodeTrace {
  kind: 'RULE';
  id: string | null;
  label?: string;
  category?: string;
  field: string;
  operator: string;
  expected: unknown;
  actual: number | string | null;
  previous: number | null;
  result: Tri;
  reason?: UnknownReason;
  missing?: string[];
}

export interface RuleGroupTrace {
  kind: 'GROUP';
  id: string | null;
  label?: string;
  operator: string;
  enabled: boolean;
  skipped?: boolean;
  result: Tri;
  reason?: UnknownReason;
  children: Array<RuleNodeTrace | RuleGroupTrace>;
}

export type CheckKind =
  | 'STOP'
  | 'EMERGENCY_STOP'
  | 'TRAILING_STOP'
  | 'TIME_STOP'
  | 'CONDITIONAL_STOP'
  | 'TARGET'
  | 'TARGET_PERCENT'
  | 'TIME_EXIT'
  | 'TRAILING_EXIT'
  | 'INDICATOR_EXIT'
  | 'OPPOSITE_SIGNAL_EXIT'
  | 'SQUARE_OFF'
  | 'DISABLE_RULE'
  | 'PARTIAL_TARGET';

export interface ConditionCheckTrace {
  kind: CheckKind;
  label: string;
  result: Tri;
  actual?: number | string | null;
  expected?: number | string | null;
  reason?: string;
  missing?: string[];
  /** Partial-target checks are informational and never trigger a full EXIT. */
  advisory?: boolean;
  rule?: RuleNodeTrace | RuleGroupTrace;
}

export interface EntryEvaluation {
  matched: Tri;
  reason?: UnknownReason;
  groups: RuleGroupTrace[];
  missing: string[];
}

export interface ConditionEvaluation {
  triggered: Tri;
  checks: ConditionCheckTrace[];
  /** Informational partial-exit tranches (not part of `triggered`). */
  advisory: ConditionCheckTrace[];
  missing: string[];
}

export type EvaluationVerdict = 'ENTRY' | 'EXIT' | 'HOLD' | 'DISABLED' | 'INSUFFICIENT_DATA';

export interface EvaluationResult {
  evaluationId: string | null;
  strategyId: string;
  strategyName: string;
  strategyVersion: string | null;
  mode: 'OBSERVE_ONLY';
  /** Always false — the engine has no order path. */
  executed: false;
  verdict: EvaluationVerdict;
  entryMatched: Tri;
  stopTriggered: Tri;
  exitTriggered: Tri;
  disableRuleMatched: Tri;
  entry: EntryEvaluation;
  stopLoss: ConditionEvaluation;
  exit: ConditionEvaluation;
  disable: ConditionEvaluation;
  metrics: ResolvedMetrics;
  missingInputs: string[];
  asOf: string;
  evaluatedAt: string;
  summary: string;
}
