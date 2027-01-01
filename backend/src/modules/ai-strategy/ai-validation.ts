import {
  AiStrategyConfiguration,
  AiValidationIssue,
  AiValidationReport,
  AI_CONDITION_OPERATORS,
} from './ai-strategy.types';
import {
  VALID_ACTIONS,
  VALID_EXCHANGES,
  VALID_EXPIRIES,
  VALID_SEGMENTS,
  VALID_SIDES,
  VALID_STRIKE_METHODS,
} from './ai-sanitize';
import { validateRiskConfig } from '../external-source/risk-config';
import {
  AI_CANONICAL_RULE_FIELDS,
  categoryForRuleField,
  normalizeAiRuleField,
  validateAiRuleCondition,
} from './ai-rule-vocabulary';

/**
 * Sprint 24 — Part 6.6 deterministic validation.
 *
 * Runs on the structured configuration, not on prose, and never invents a
 * pass: missing/conflicting risk parameters are errors, and the report says
 * explicitly that backtesting was not executed rather than implying it was.
 */

/**
 * Deterministic safety net for LLM-authored assumptions: when an assumption
 * states a conditional market rule (e.g. "when spot is below opening price")
 * but no entry condition references the same canonical field(s), surface an
 * explicit validation warning instead of silently trusting the prose.
 */
const ASSUMPTION_FIELD_PATTERNS: Array<{ field: string; pattern: RegExp }> = [
  { field: 'iv_percentile', pattern: /\biv\s*percentile\b/i },
  { field: 'premium_pct', pattern: /\bpremium\s*%/i },
  { field: 'option_premium', pattern: /\b(option\s+premium|premium)\b/i },
  { field: 'days_to_expiry', pattern: /\b(days?\s+to\s+expiry|dte|expiry\s+day|on\s+expiry|expiry[- ]day)\b/i },
  { field: 'day_of_week', pattern: /\b(day\s+of\s+(?:the\s+)?week|weekday)\b/i },
  { field: 'market_time', pattern: /\b(market\s+time|at\s+\d{1,2}:\d{2}|time\s+(?:is|after|before))\b/i },
  { field: 'bb_upper', pattern: /\b(bollinger\s+upper|upper\s+band)\b/i },
  { field: 'bb_lower', pattern: /\b(bollinger\s+lower|lower\s+band)\b/i },
  { field: 'iv_hv_ratio', pattern: /\biv\s*\/\s*hv\b/i },
  { field: 'rsi', pattern: /\brsi\b/i },
  { field: 'macd', pattern: /\bmacd\b/i },
  { field: 'ema', pattern: /\bema\b/i },
  { field: 'sma', pattern: /\bsma\b/i },
  { field: 'atr', pattern: /\batr\b/i },
  { field: 'delta', pattern: /\bdelta\b/i },
  { field: 'gamma', pattern: /\bgamma\b/i },
  { field: 'theta', pattern: /\btheta\b/i },
  { field: 'vega', pattern: /\bvega\b/i },
  { field: 'implied_volatility', pattern: /\b(implied\s+volatility|iv)\b/i },
  { field: 'hv', pattern: /\b(historical\s+volatility|hv)\b/i },
  { field: 'opening_price', pattern: /\b(open(?:ing)?\s+price|opening\s+price|day\s+open|open)\b/i },
  { field: 'close', pattern: /\b(previous\s+close|prev\s+close|closing\s+price|close)\b/i },
  { field: 'high', pattern: /\b(day\s+high|high\s+price|high)\b/i },
  { field: 'low', pattern: /\b(day\s+low|low\s+price|low)\b/i },
  { field: 'price', pattern: /\b(spot(?:\s+price)?|underlying\s+price|current\s+price|ltp|price)\b/i },
];

const ASSUMPTION_RULE_LANGUAGE =
  /\b(when|if|whenever|only|below|above|greater|less|cross(?:es)?|between|after|before|entry|expiry|at\s+\d{1,2}:\d{2})\b|[<>]=?/i;

function canonicalAssumptionField(field: string): string {
  if (field === 'market_time') return 'time';
  if (field === 'opening_price') return 'open';
  return normalizeAiRuleField(field);
}

export function assumptionReferencedFields(assumption: string): string[] {
  const text = String(assumption ?? '');
  if (!text.trim() || !ASSUMPTION_RULE_LANGUAGE.test(text)) return [];
  const fields = new Set<string>();
  for (const { field, pattern } of ASSUMPTION_FIELD_PATTERNS) {
    if (pattern.test(text)) fields.add(canonicalAssumptionField(field));
  }
  return Array.from(fields).filter((field) => categoryForRuleField(field) !== null);
}

function entryConditionFields(config: AiStrategyConfiguration): Set<string> {
  const used = new Set<string>();
  for (const condition of config.entryConditions ?? []) {
    const field = canonicalAssumptionField(String(condition.field ?? '').trim().toLowerCase());
    if (field) used.add(field);
    if (typeof condition.value === 'string') {
      const ref = normalizeAiRuleField(condition.value);
      if (categoryForRuleField(ref)) used.add(ref);
    }
  }
  return used;
}

const EXPECTED_LEG_COUNT: Record<string, number> = {
  SHORT_STRADDLE: 2,
  LONG_STRADDLE: 2,
  SHORT_STRANGLE: 2,
  LONG_STRANGLE: 2,
  IRON_CONDOR: 4,
  IRON_FLY: 4,
  BULL_CALL_SPREAD: 2,
  BEAR_PUT_SPREAD: 2,
  COVERED_CALL: 2,
  PROTECTIVE_PUT: 2,
  BUTTERFLY: 4,
};

export function validateAiConfiguration(config: AiStrategyConfiguration): AiValidationReport {
  const errors: AiValidationIssue[] = [];
  const warnings: AiValidationIssue[] = [];

  const err = (code: string, message: string, field?: string) =>
    errors.push({ code, message, ...(field ? { field } : {}) });
  const warn = (code: string, message: string, field?: string) =>
    warnings.push({ code, message, ...(field ? { field } : {}) });

  // --- Schema ---
  const schemaOk =
    config.schemaVersion === 1 &&
    Boolean(config.name?.trim()) &&
    Boolean(config.strategyType) &&
    Boolean(config.underlying) &&
    Array.isArray(config.legs);
  if (!config.name?.trim()) err('SCHEMA_NAME_MISSING', 'Strategy name is required', 'name');
  if (!config.strategyType) err('SCHEMA_TYPE_MISSING', 'Strategy type is required', 'strategyType');
  if (!config.underlying) err('SCHEMA_UNDERLYING_MISSING', 'Underlying instrument is required', 'underlying');
  if (!Array.isArray(config.legs) || config.legs.length === 0) {
    err('SCHEMA_LEGS_MISSING', 'At least one leg is required', 'legs');
  }

  // --- Instruments ---
  const underlyingOk = /^[A-Z0-9]{2,20}$/.test(config.underlying ?? '');
  if (!underlyingOk) {
    err('INSTRUMENT_INVALID', `Underlying "${config.underlying}" is not a valid instrument symbol`, 'underlying');
  }
  const exchangeOk = VALID_EXCHANGES.has(config.exchange);
  if (!exchangeOk) {
    err('EXCHANGE_UNSUPPORTED', `Exchange "${config.exchange}" is not supported (use NSE or BSE)`, 'exchange');
  }
  const segmentOk = VALID_SEGMENTS.has(config.segment);
  if (!segmentOk) {
    err('SEGMENT_UNSUPPORTED', `Segment "${config.segment}" is not supported (use FNO)`, 'segment');
  }
  const instrumentsOk = underlyingOk && exchangeOk && segmentOk;

  // --- Expiry ---
  const expiryOk = VALID_EXPIRIES.has(config.expiry);
  if (!expiryOk) {
    err('EXPIRY_INVALID', `Expiry "${config.expiry}" must be WEEKLY, MONTHLY or QUARTERLY`, 'expiry');
  }

  // --- Leg structure ---
  let legsOk = Array.isArray(config.legs) && config.legs.length > 0;
  const legs = config.legs ?? [];
  if (legs.length > 8) {
    err('LEGS_TOO_MANY', 'A strategy can have at most 8 legs', 'legs');
    legsOk = false;
  }

  const seenLegs = new Set<string>();
  for (const leg of legs) {
    const prefix = `legs[${leg.legNumber}].`;
    if (!VALID_ACTIONS.has(leg.action)) {
      err('LEG_ACTION_INVALID', `Leg ${leg.legNumber}: action must be BUY or SELL`, `${prefix}action`);
      legsOk = false;
    }
    if (!VALID_SIDES.has(leg.side)) {
      err('LEG_SIDE_INVALID', `Leg ${leg.legNumber}: side must be CE, PE or FUT`, `${prefix}side`);
      legsOk = false;
    }
    if (!VALID_STRIKE_METHODS.has(leg.strikeMethod)) {
      err('LEG_STRIKE_METHOD_INVALID', `Leg ${leg.legNumber}: strike method "${leg.strikeMethod}" is not recognised`, `${prefix}strikeMethod`);
      legsOk = false;
    }
    if (leg.strikeMethod === 'DELTA' && (leg.delta === null || leg.delta <= 0 || leg.delta >= 100)) {
      err('LEG_DELTA_INVALID', `Leg ${leg.legNumber}: delta strike selection needs a delta between 1 and 99`, `${prefix}delta`);
      legsOk = false;
    }
    if (leg.strikeMethod === 'PREMIUM' && (leg.premium === null || leg.premium <= 0)) {
      err('LEG_PREMIUM_INVALID', `Leg ${leg.legNumber}: premium strike selection needs a positive premium`, `${prefix}premium`);
      legsOk = false;
    }
    if (!Number.isInteger(leg.lots) || leg.lots < 1 || leg.lots > 10_000) {
      err('LEG_LOTS_INVALID', `Leg ${leg.legNumber}: lots must be a whole number of at least 1`, `${prefix}lots`);
      legsOk = false;
    }
    if (!Number.isInteger(leg.quantity) || leg.quantity < 1) {
      err('LEG_QUANTITY_INVALID', `Leg ${leg.legNumber}: quantity must be a whole number of at least 1`, `${prefix}quantity`);
      legsOk = false;
    }

    const signature = `${leg.action}:${leg.side}:${leg.strikeMethod}:${leg.delta ?? ''}:${leg.strikeDistance}:${leg.lots}`;
    if (seenLegs.has(signature)) {
      warn('LEG_DUPLICATE', `Leg ${leg.legNumber} duplicates another leg exactly`, `${prefix}side`);
    }
    seenLegs.add(signature);
  }

  const expectedLegs = EXPECTED_LEG_COUNT[config.strategyType];
  if (expectedLegs && legs.length > 0 && legs.length !== expectedLegs) {
    warn(
      'LEG_COUNT_MISMATCH',
      `${config.strategyType.replace(/_/g, ' ')} normally has ${expectedLegs} legs but ${legs.length} were configured`,
      'legs',
    );
  }

  // --- Entry conditions ---
  let entryOk = Array.isArray(config.entryConditions) && config.entryConditions.length > 0;
  if (!entryOk) {
    err('ENTRY_CONDITIONS_MISSING', 'At least one entry condition is required', 'entryConditions');
  }
  const conditionMessage = (label: string, issue: { code: string; message: string }) => {
    if (issue.code.endsWith('_FIELD_UNSUPPORTED')) return `${label} uses ${issue.message}`;
    if (issue.code.endsWith('_FIELD_MISSING')) return `${label} has no field`;
    if (issue.code.endsWith('_VALUE_MISSING')) return `${label} has no value`;
    return `${label}: ${issue.message}`;
  };

  for (const [index, condition] of (config.entryConditions ?? []).entries()) {
    const label = `Entry condition ${index + 1}`;
    const issues = validateAiRuleCondition(condition, { entry: true });
    for (const issue of issues) {
      err(issue.code, conditionMessage(label, issue), 'entryConditions');
      entryOk = false;
    }
    if (
      typeof condition.operator === 'string' &&
      !(AI_CONDITION_OPERATORS as readonly string[]).includes(condition.operator.trim())
    ) {
      // Preserve explicit operator-list errors even if field validation
      // already returned early for an unknown field.
      if (!issues.some((issue) => issue.code === 'ENTRY_OPERATOR_INVALID')) {
        err('ENTRY_OPERATOR_INVALID', `${label} has an unsupported operator "${condition.operator}"`, 'entryConditions');
        entryOk = false;
      }
    }
  }

  for (const [index, condition] of (config.exitConditions ?? []).entries()) {
    const label = `Exit condition ${index + 1}`;
    const issues = validateAiRuleCondition(condition, { entry: false });
    for (const issue of issues) {
      err(issue.code, conditionMessage(label, issue), 'exitConditions');
    }
  }

  // --- Exit & risk configuration ---
  const risk = config.risk ?? {};
  const riskValidation = validateRiskConfig(risk);
  for (const message of riskValidation.errors) {
    err('RISK_INVALID', message, 'risk');
  }
  const riskOk = riskValidation.ok;

  const hasExitRule =
    typeof risk.overallTarget === 'number' ||
    typeof risk.trailingStopLoss === 'number' ||
    (Array.isArray(config.exitConditions) && config.exitConditions.length > 0);
  if (!hasExitRule) {
    warn('EXIT_RULE_MISSING', 'No target, trailing stop or exit condition is configured; the position would need a manual exit.', 'risk');
  }
  if ((config.warnings ?? []).some((message) => /Quantity was not specified; defaulted to 1 lot/i.test(String(message)))) {
    warn(
      'QUANTITY_DEFAULTED',
      'Quantity was not specified and defaulted to 1 lot; confirm the lot size and quantity before approval.',
      'quantity',
    );
  }

  // Assumption-vs-configuration consistency check: an assumption that states a
  // rule using fields absent from entryConditions must be surfaced explicitly.
  const usedEntryFields = entryConditionFields(config);
  const flaggedAssumptions = new Set<string>();
  for (const assumption of config.assumptions ?? []) {
    const referenced = assumptionReferencedFields(assumption);
    const missing = referenced.filter((field) => !usedEntryFields.has(field));
    if (missing.length === 0) continue;
    const signature = `${assumption}|${missing.join(',')}`;
    if (flaggedAssumptions.has(signature)) continue;
    flaggedAssumptions.add(signature);
    const excerpt = assumption.length > 120 ? `${assumption.slice(0, 117)}...` : assumption;
    warn(
      'ASSUMPTION_RULE_NOT_IN_CONFIG',
      `Assumption "${excerpt}" mentions ${missing.join(', ')} but no entry condition references ${missing.length === 1 ? 'it' : 'them'} (supported fields: ${AI_CANONICAL_RULE_FIELDS.join(', ')}). Confirm the configuration matches the assumption.`,
      'entryConditions',
    );
  }

  // --- Quantity vs limits ---
  let quantityOk = true;
  if (typeof risk.maxLots === 'number') {
    for (const leg of legs) {
      if (leg.lots > risk.maxLots) {
        err('QUANTITY_EXCEEDS_MAX_LOTS', `Leg ${leg.legNumber} requests ${leg.lots} lot(s) but max lots is ${risk.maxLots}`, 'risk.maxLots');
        quantityOk = false;
      }
    }
  }
  if (typeof risk.maxQuantityPerLeg === 'number') {
    for (const leg of legs) {
      if (leg.quantity > risk.maxQuantityPerLeg) {
        err('QUANTITY_EXCEEDS_MAX_QUANTITY', `Leg ${leg.legNumber} quantity ${leg.quantity} exceeds max quantity per leg ${risk.maxQuantityPerLeg}`, 'risk.maxQuantityPerLeg');
        quantityOk = false;
      }
    }
  }

  // --- Conflicting rules ---
  let conflictsOk = true;
  if (
    typeof risk.maxDailyLoss === 'number' &&
    typeof risk.maxCapital === 'number' &&
    risk.maxDailyLoss > risk.maxCapital
  ) {
    err(
      'CONFLICT_DAILY_LOSS_EXCEEDS_CAPITAL',
      `Maximum daily loss (${risk.maxDailyLoss}) cannot exceed maximum capital (${risk.maxCapital})`,
      'risk',
    );
    conflictsOk = false;
  }
  if (
    typeof risk.overallStopLoss === 'number' &&
    typeof risk.maxCapital === 'number' &&
    risk.overallStopLoss > risk.maxCapital
  ) {
    warn(
      'CONFLICT_STOP_EXCEEDS_CAPITAL',
      `Overall stop loss (${risk.overallStopLoss}) is larger than maximum capital (${risk.maxCapital}); check the risk configuration.`,
      'risk',
    );
  }
  if (
    typeof risk.trailingStopLoss === 'number' &&
    typeof risk.overallStopLoss === 'number' &&
    risk.trailingStopLoss > risk.overallStopLoss
  ) {
    warn(
      'CONFLICT_TRAILING_EXCEEDS_STOP',
      `Trailing stop loss (${risk.trailingStopLoss}) is larger than the overall stop loss (${risk.overallStopLoss}).`,
      'risk',
    );
  }
  if (
    config.strategyType === 'IRON_CONDOR' &&
    config.underlying &&
    legs.length > 0 &&
    legs.some((leg) => leg.strikeMethod === 'STRATEGY_DEFAULT')
  ) {
    warnings.push({
      code: 'STRIKE_METHOD_DEFAULT',
      message: 'Some legs use the default ATM strike selection; confirm strike distances for a condor.',
      field: 'legs',
    });
  }

  const backtest = {
    executed: false,
    reason:
      'No backtest engine is connected to this API; profitability was not evaluated for this configuration.',
  };

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    checks: {
      schema: schemaOk,
      instruments: instrumentsOk,
      expiry: expiryOk,
      legs: legsOk,
      entryConditions: entryOk,
      exitRules: hasExitRule,
      risk: riskOk,
      quantity: quantityOk,
      conflicts: conflictsOk,
    },
    backtest,
  };
}
