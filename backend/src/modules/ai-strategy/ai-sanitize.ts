import {
  AI_CONDITION_OPERATORS,
  AiConditionCategory,
  AiConditionDraft,
  AiLegDraft,
  AiRiskDraft,
  AiSide,
  AiStrikeMethod,
  AiStrategyDraft,
} from './ai-strategy.types';
import {
  allowedOperatorsForRuleField,
  categoryForRuleField,
  isAiRuleField,
  normalizeAiRuleField,
  normalizeAiRuleReferenceValue,
} from './ai-rule-vocabulary';

/**
 * Sprint 24 — deterministic sanitisers for anything an interpreter (LLM or
 * local parser) returns.
 *
 * The LLM is untrusted input. Every field is whitelisted, bounded and type
 * coerced before it reaches the conversation draft; an invalid field is
 * dropped, never stored.
 */

export const MAX_LEGS = 8;
const MAX_AMOUNT = 1e12;
const STRIKE_METHODS: AiStrikeMethod[] = [
  'ATM',
  'ITM',
  'OTM',
  'DELTA',
  'PREMIUM',
  'FIXED',
  'STRATEGY_DEFAULT',
];

const STRATEGY_TYPE_PATTERNS: Array<[RegExp, string]> = [
  [/iron\s*condor/i, 'IRON_CONDOR'],
  [/iron\s*fly/i, 'IRON_FLY'],
  [/short\s*straddle/i, 'SHORT_STRADDLE'],
  [/long\s*straddle/i, 'LONG_STRADDLE'],
  [/short\s*strangle/i, 'SHORT_STRANGLE'],
  [/long\s*strangle/i, 'LONG_STRANGLE'],
  [/bull\s*call\s*spread/i, 'BULL_CALL_SPREAD'],
  [/bear\s*put\s*spread/i, 'BEAR_PUT_SPREAD'],
  [/covered\s*call/i, 'COVERED_CALL'],
  [/protective\s*put/i, 'PROTECTIVE_PUT'],
  [/butterfly/i, 'BUTTERFLY'],
  [/calendar/i, 'CALENDAR'],
  [/diagonal/i, 'DIAGONAL'],
  [/ratio\s*spread/i, 'RATIO_SPREAD'],
];

const FAMILY_TOKENS = new Set([
  'IRON_CONDOR',
  'IRON_FLY',
  'SHORT_STRADDLE',
  'LONG_STRADDLE',
  'SHORT_STRANGLE',
  'LONG_STRANGLE',
  'BULL_CALL_SPREAD',
  'BEAR_PUT_SPREAD',
  'COVERED_CALL',
  'PROTECTIVE_PUT',
  'BUTTERFLY',
  'CALENDAR',
  'DIAGONAL',
  'RATIO_SPREAD',
  'CUSTOM_MULTI_LEG',
]);

const BUILDER_FAMILY: Record<string, string> = {
  IRON_CONDOR: 'IRON_CONDOR',
  IRON_FLY: 'IRON_FLY',
  SHORT_STRADDLE: 'SHORT_STRADDLE',
  LONG_STRADDLE: 'LONG_STRADDLE',
  SHORT_STRANGLE: 'SHORT_STRANGLE',
  LONG_STRANGLE: 'LONG_STRANGLE',
  BUTTERFLY: 'BUTTERFLY',
  CALENDAR: 'CALENDAR',
  DIAGONAL: 'DIAGONAL',
  RATIO_SPREAD: 'RATIO_SPREAD',
};

export const STRATEGY_TYPE_LABELS: Record<string, string> = {
  IRON_CONDOR: 'Iron Condor',
  IRON_FLY: 'Iron Fly',
  SHORT_STRADDLE: 'Short Straddle',
  LONG_STRADDLE: 'Long Straddle',
  SHORT_STRANGLE: 'Short Strangle',
  LONG_STRANGLE: 'Long Strangle',
  BULL_CALL_SPREAD: 'Bull Call Spread',
  BEAR_PUT_SPREAD: 'Bear Put Spread',
  COVERED_CALL: 'Covered Call',
  PROTECTIVE_PUT: 'Protective Put',
  BUTTERFLY: 'Butterfly',
  CALENDAR: 'Calendar Spread',
  DIAGONAL: 'Diagonal Spread',
  RATIO_SPREAD: 'Ratio Spread',
  CUSTOM_MULTI_LEG: 'Custom Multi-Leg',
};

const UNDERLYING_ALIASES: Record<string, string> = {
  NIFTY50: 'NIFTY',
  'NIFTY 50': 'NIFTY',
  BANKNIFTY: 'BANKNIFTY',
  'BANK NIFTY': 'BANKNIFTY',
  FINNIFTY: 'FINNIFTY',
  'FIN NIFTY': 'FINNIFTY',
  SENSEX: 'SENSEX',
  BANKEX: 'BANKEX',
};

export function normalizeStrategyType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const upper = text.toUpperCase().replace(/[\s-]+/g, '_');
  if (FAMILY_TOKENS.has(upper)) return upper;
  for (const [pattern, token] of STRATEGY_TYPE_PATTERNS) {
    if (pattern.test(text)) return token;
  }
  return null;
}

export function familyForBuilder(strategyType: string): string {
  return BUILDER_FAMILY[strategyType] ?? 'CUSTOM_MULTI_LEG';
}

export function strategyTypeLabel(strategyType: string | undefined | null): string {
  if (!strategyType) return 'Custom Strategy';
  return STRATEGY_TYPE_LABELS[strategyType] ?? strategyType.replace(/_/g, ' ');
}

export function normalizeUnderlying(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  if (UNDERLYING_ALIASES[trimmed]) return UNDERLYING_ALIASES[trimmed];
  const compact = trimmed.replace(/[^A-Z0-9]/g, '');
  if (compact.length < 2 || compact.length > 20) return null;
  if (UNDERLYING_ALIASES[compact]) return UNDERLYING_ALIASES[compact];
  return compact;
}

export function normalizeExpiry(raw: unknown): 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  if (['weekly', 'week', 'w', 'साप्ताहिक', 'सप्ताह', 'સાપ્તાહિક'].includes(value)) return 'WEEKLY';
  if (['monthly', 'month', 'm', 'मासिक', 'માસિક'].includes(value)) return 'MONTHLY';
  if (['quarterly', 'quarter', 'q', 'त्रैमासिक', 'ત્રિમાસિક'].includes(value)) return 'QUARTERLY';
  return null;
}

export function normalizeLanguage(raw: unknown): 'en' | 'hi' | 'gu' | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  if (['en', 'english'].includes(value)) return 'en';
  if (['hi', 'hindi', 'हिंदी', 'हिन्दी'].includes(value)) return 'hi';
  if (['gu', 'gujarati', 'ગુજરાતી'].includes(value)) return 'gu';
  return null;
}

/** Coerces "₹25,000", "25k", "1.5 lakh" or a plain number into a number. */
function parseNumberLike(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim();
  if (!cleaned) return null;
  const match = /^(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k|lakh|lac|cr|crore)?$/i.exec(cleaned);
  if (!match) return null;
  const base = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(base)) return null;
  const suffix = (match[2] ?? '').toLowerCase();
  const multiplier =
    suffix === 'k'
      ? 1_000
      : suffix === 'lakh' || suffix === 'lac'
        ? 100_000
        : suffix === 'cr' || suffix === 'crore'
          ? 10_000_000
          : 1;
  const result = base * multiplier;
  return Number.isFinite(result) ? result : null;
}

function positiveNumber(value: unknown, max = MAX_AMOUNT): number | undefined {
  const num = parseNumberLike(value);
  if (num === null || num <= 0 || num > max) return undefined;
  return num;
}

function positiveInteger(value: unknown, max: number): number | undefined {
  const num = positiveNumber(value, max);
  return num !== undefined && Number.isInteger(num) ? num : undefined;
}

const LEG_ACTION = new Set(['BUY', 'SELL']);
const SIDE_ALIASES: Record<string, AiSide> = {
  CE: 'CE',
  CALL: 'CE',
  C: 'CE',
  PE: 'PE',
  PUT: 'PE',
  P: 'PE',
};

export function sanitizeLeg(raw: unknown): AiLegDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const leg = raw as Record<string, unknown>;
  const action = String(leg.action ?? '').trim().toUpperCase();
  const sideRaw = String(leg.side ?? '').trim().toUpperCase();
  const side = SIDE_ALIASES[sideRaw];
  if (!LEG_ACTION.has(action) || !side) return null;

  const methodRaw = String(leg.strikeMethod ?? leg.strike_method ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  let strikeMethod: AiStrikeMethod = 'STRATEGY_DEFAULT';
  if (methodRaw === 'FIXED_PRICE') strikeMethod = 'FIXED';
  else if ((STRIKE_METHODS as string[]).includes(methodRaw)) strikeMethod = methodRaw as AiStrikeMethod;
  else if (methodRaw === 'DEFAULT' || methodRaw === '') strikeMethod = 'STRATEGY_DEFAULT';

  const result: AiLegDraft = { action: action as AiLegDraft['action'], side, strikeMethod };

  const distance = positiveNumber(leg.strikeDistance ?? leg.strike_distance, 100);
  if (distance !== undefined) result.strikeDistance = Math.round(distance);
  const delta = positiveNumber(leg.delta, 99);
  if (delta !== undefined) result.delta = delta;
  const premium = positiveNumber(leg.premium, 1e6);
  if (premium !== undefined) result.premium = premium;
  const lots = positiveInteger(leg.lots, 10_000);
  if (lots !== undefined) result.lots = lots;
  const quantity = positiveInteger(leg.quantity, 10_000_000);
  if (quantity !== undefined) result.quantity = quantity;

  return result;
}

const OPERATOR_ALIASES: Record<string, string> = {
  '>=': '>=',
  '=>': '>=',
  'ABOVE OR EQUAL': '>=',
  'GREATER THAN OR EQUAL': '>=',
  AT_LEAST: '>=',
  '<=': '<=',
  '=<': '<=',
  'BELOW OR EQUAL': '<=',
  'LESS THAN OR EQUAL': '<=',
  AT_MOST: '<=',
  '>': '>',
  ABOVE: '>',
  GREATER_THAN: '>',
  OVER: '>',
  '<': '<',
  BELOW: '<',
  LESS_THAN: '<',
  UNDER: '<',
  '==': '==',
  '=': '==',
  EQUALS: '==',
  '!=': '!=',
  NOT_EQUALS: '!=',
  CROSSES_ABOVE: 'CROSSES_ABOVE',
  CROSSES_BELOW: 'CROSSES_BELOW',
};

/**
 * Canonical category for a field. Never guesses from loose keywords: every
 * canonical rule field has exactly one category in the shared rule
 * capabilities table (e.g. open/high/low/close => PRICE,
 * days_to_expiry/day_of_week/time => TIME).
 */
export function inferConditionCategory(field: string): AiConditionCategory {
  const normalized = normalizeAiRuleField(field);
  return categoryForRuleField(normalized) ?? 'PRICE';
}

export function sanitizeOperator(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if ((AI_CONDITION_OPERATORS as readonly string[]).includes(key)) return key;
  const alias = OPERATOR_ALIASES[key] ?? OPERATOR_ALIASES[key.replace(/\s+/g, '_')];
  return alias && (AI_CONDITION_OPERATORS as readonly string[]).includes(alias) ? alias : null;
}

export function sanitizeCondition(raw: unknown): AiConditionDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  const field = normalizeAiRuleField(item.field);
  if (!field || field.length > 64) return null;
  // Only canonical evaluator fields are accepted; unsupported LLM fields (e.g.
  // vwap/supertrend/oi/volume) are rejected at sanitize time, never stored.
  if (!isAiRuleField(field)) return null;
  const operator = sanitizeOperator(item.operator);
  if (!operator) return null;
  // Enforce the canonical field -> operator table so stored conditions cannot
  // fail manual-builder/canonical validation later (e.g. CROSSES on open).
  const allowedOperators = allowedOperatorsForRuleField(field);
  if (!allowedOperators.includes(operator)) return null;

  let value: string | number | boolean;
  const rawValue = item.value;
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim().slice(0, 200);
    if (trimmed === '') return null;
    value = Number.isFinite(Number(trimmed)) ? Number(trimmed) : String(normalizeAiRuleReferenceValue(trimmed));
  } else if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) return null;
    value = rawValue;
  } else if (typeof rawValue === 'boolean') {
    value = rawValue;
  } else {
    return null;
  }

  // Category is deterministic from the canonical field; ignore any conflicting
  // LLM-supplied label so stored AI conditions are always builder-compatible.
  const category = categoryForRuleField(field) as AiConditionCategory;
  const label = typeof item.label === 'string' && item.label.trim()
    ? item.label.trim().slice(0, 120)
    : undefined;

  return { field, operator, value, ...(label ? { label } : {}), category };
}

export function sanitizeConditions(raw: unknown): AiConditionDraft[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const conditions = raw
    .slice(0, 12)
    .map(sanitizeCondition)
    .filter((item): item is AiConditionDraft => item !== null);
  return conditions.length > 0 ? conditions : undefined;
}

export function sanitizeRisk(raw: unknown): AiRiskDraft | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const risk: AiRiskDraft = {};

  const numeric: Array<[keyof AiRiskDraft, number]> = [
    ['overallStopLoss', MAX_AMOUNT],
    ['overallTarget', MAX_AMOUNT],
    ['legStopLoss', MAX_AMOUNT],
    ['legTarget', MAX_AMOUNT],
    ['trailingStopLoss', MAX_AMOUNT],
    ['maxCapital', MAX_AMOUNT],
    ['maxDailyLoss', MAX_AMOUNT],
    ['maxLots', 10_000],
    ['maxQuantityPerLeg', 10_000_000],
    ['capitalAllocation', MAX_AMOUNT],
    ['quantityMultiplier', 100],
  ];

  for (const [key, max] of numeric) {
    const value = positiveNumber(source[key], max);
    if (value !== undefined) (risk as Record<string, unknown>)[key] = value;
  }

  const maxOpenPositions = positiveInteger(source.maxOpenPositions, 10_000);
  if (maxOpenPositions !== undefined) risk.maxOpenPositions = maxOpenPositions;

  // The "max loss" alias is the same concept as the overall stop loss.
  if (risk.overallStopLoss === undefined) {
    const maxLoss = positiveNumber(source.maxLoss ?? source.maximumLoss, MAX_AMOUNT);
    if (maxLoss !== undefined) risk.overallStopLoss = maxLoss;
  }

  for (const key of ['reEntryRules', 'exitRules', 'timeBasedExit', 'squareOffRules'] as const) {
    const value = source[key];
    if (value && typeof value === 'object') {
      try {
        const serialised = JSON.stringify(value);
        if (serialised.length <= 4000) (risk as Record<string, unknown>)[key] = value;
      } catch {
        /* ignore non-serialisable value */
      }
    }
  }

  return Object.keys(risk).length > 0 ? risk : undefined;
}

export function sanitizeQuantity(raw: unknown): AiStrategyDraft['quantity'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const quantity: NonNullable<AiStrategyDraft['quantity']> = {};
  const lots = positiveInteger(source.lots, 10_000);
  if (lots !== undefined) quantity.lots = lots;
  const qty = positiveInteger(source.quantity, 10_000_000);
  if (qty !== undefined) quantity.quantity = qty;
  const lotSize = positiveInteger(source.lotSize, 1_000_000);
  if (lotSize !== undefined) quantity.lotSize = lotSize;
  return Object.keys(quantity).length > 0 ? quantity : undefined;
}

function stringArray(raw: unknown, maxItems: number, maxLength: number): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
  return items.length > 0 ? items : undefined;
}

/** Whitelists a raw patch (typically from the LLM) into a safe partial draft. */
export function sanitizeDraftPatch(raw: unknown): Partial<AiStrategyDraft> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const patch: Partial<AiStrategyDraft> = {};

  for (const key of ['name', 'description'] as const) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) patch[key] = value.trim().slice(0, 160);
  }

  const underlying = normalizeUnderlying(source.underlying);
  if (underlying) patch.underlying = underlying;

  const strategyType = normalizeStrategyType(source.strategyType);
  if (strategyType) patch.strategyType = strategyType;

  const expiry = normalizeExpiry(source.expiry);
  if (expiry) patch.expiry = expiry;

  const exchange = typeof source.exchange === 'string' ? source.exchange.trim().toUpperCase() : '';
  if (exchange === 'NSE' || exchange === 'BSE') patch.exchange = exchange;

  const segment = typeof source.segment === 'string' ? source.segment.trim().toUpperCase() : '';
  if (segment === 'FNO') patch.segment = segment;

  if (Array.isArray(source.legs)) {
    const legs = source.legs
      .slice(0, MAX_LEGS)
      .map(sanitizeLeg)
      .filter((leg): leg is AiLegDraft => leg !== null);
    if (legs.length > 0) patch.legs = legs;
  }

  const entryConditions = sanitizeConditions(source.entryConditions);
  if (entryConditions) patch.entryConditions = entryConditions;
  const exitConditions = sanitizeConditions(source.exitConditions);
  if (exitConditions) patch.exitConditions = exitConditions;

  const marketConditions = stringArray(source.marketConditions, 8, 40);
  if (marketConditions) patch.marketConditions = marketConditions.map((item) => item.toUpperCase().replace(/\s+/g, '_'));

  const risk = sanitizeRisk(source.risk);
  if (risk) patch.risk = risk;

  const quantity = sanitizeQuantity(source.quantity);
  if (quantity) patch.quantity = quantity;

  if (source.strikeSelection && typeof source.strikeSelection === 'object' && !Array.isArray(source.strikeSelection)) {
    const strike = source.strikeSelection as Record<string, unknown>;
    const method = typeof strike.method === 'string' ? strike.method.trim().toUpperCase() : '';
    const value = positiveNumber(strike.value, 10_000);
    if (method || value !== undefined) {
      patch.strikeSelection = {
        ...(method ? { method } : {}),
        ...(value !== undefined ? { value } : {}),
      };
    }
  }

  for (const key of ['ivConditions', 'deltaConditions', 'executionPreferences'] as const) {
    const value = source[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      try {
        if (JSON.stringify(value).length <= 2000) patch[key] = value as Record<string, unknown>;
      } catch {
        /* ignore */
      }
    }
  }

  return patch;
}

export const VALID_EXCHANGES = new Set(['NSE', 'BSE']);
export const VALID_SEGMENTS = new Set(['FNO']);
export const VALID_EXPIRIES = new Set(['WEEKLY', 'MONTHLY', 'QUARTERLY']);
export const VALID_ACTIONS = new Set(['BUY', 'SELL']);
export const VALID_SIDES = new Set(['CE', 'PE', 'FUT']);
export const VALID_STRIKE_METHODS = new Set<string>(STRIKE_METHODS);
