import { FIELD_REFERENCES } from '../rule-evaluator/observation';
import { RULE_CAPABILITIES } from '../rule-evaluator/rule-tree.evaluator';
import type { AiConditionDraft, AiConditionCategory } from './ai-strategy.types';

/**
 * Canonical AI rule vocabulary (remediation AI-AUD-03/04).
 *
 * The AI interpreter is untrusted input, so its condition fields, categories,
 * operators and value shapes must match the exact vocabulary accepted by the
 * manual builder (`rule-vocabulary.ts`) and the observe-only evaluator
 * (`RULE_CAPABILITIES`). Crucially, categories are derived from the field and
 * never inferred from loose keyword heuristics (which previously classified
 * `open`/`days_to_expiry` as the unsupported `AI` category).
 */
export const AI_RULE_CATEGORIES: AiConditionCategory[] = [
  'PRICE',
  'TIME',
  'PREMIUM',
  'GREEKS',
  'INDICATOR',
  'VOLATILITY',
];

export const AI_FIELD_REFERENCES = FIELD_REFERENCES as readonly string[];

const CANONICAL_FIELD_CATEGORY = new Map<string, AiConditionCategory>();
for (const category of AI_RULE_CATEGORIES) {
  const fields = RULE_CAPABILITIES[category]?.fields ?? {};
  for (const field of Object.keys(fields)) {
    CANONICAL_FIELD_CATEGORY.set(field, category);
  }
}

export const AI_CANONICAL_RULE_FIELDS = Array.from(CANONICAL_FIELD_CATEGORY.keys());

/** Safe aliases accepted from the LLM/interpreter before validation. */
const FIELD_ALIASES: Record<string, string> = {
  spot: 'price',
  spot_price: 'price',
  underlying_price: 'price',
  current_price: 'price',
  opening_price: 'open',
  open_price: 'open',
  day_open: 'open',
  previous_close: 'close',
  prev_close: 'close',
  dte: 'days_to_expiry',
};

export function normalizeAiRuleField(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const field = raw.trim().toLowerCase().replace(/\s+/g, '_');
  return FIELD_ALIASES[field] ?? field;
}

export function isAiRuleField(field: string): boolean {
  return CANONICAL_FIELD_CATEGORY.has(field);
}

export function categoryForRuleField(field: string): AiConditionCategory | null {
  return CANONICAL_FIELD_CATEGORY.get(field) ?? null;
}

export function allowedOperatorsForRuleField(field: string): string[] {
  const category = categoryForRuleField(field);
  if (!category) return [];
  return RULE_CAPABILITIES[category]?.fields?.[field] ?? [];
}

export function isAiRuleFieldReference(value: unknown): boolean {
  return typeof value === 'string' && AI_FIELD_REFERENCES.includes(value.trim().toLowerCase());
}

export function normalizeAiRuleReferenceValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return value;
  const lower = trimmed.toLowerCase();
  if (AI_FIELD_REFERENCES.includes(lower)) return lower;
  const alias = FIELD_ALIASES[lower];
  if (alias && AI_FIELD_REFERENCES.includes(alias)) return alias;
  return value;
}

export interface AiRuleConditionValidationIssue {
  code: string;
  message: string;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function numericValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

/**
 * Validates one AI condition against the canonical vocabulary (field,
 * category, operator and value/reference rules). Returns human-readable
 * issues; callers map these to AiValidationIssue codes.
 */
export function validateAiRuleCondition(
  condition: Partial<AiConditionDraft>,
  context: { entry: boolean } = { entry: true },
): AiRuleConditionValidationIssue[] {
  const issues: AiRuleConditionValidationIssue[] = [];
  const prefix = context.entry ? 'ENTRY' : 'EXIT';
  const field = typeof condition.field === 'string' ? condition.field.trim().toLowerCase() : '';
  if (!field) {
    issues.push({ code: `${prefix}_FIELD_MISSING`, message: 'condition has no field' });
    return issues;
  }
  const canonicalCategory = categoryForRuleField(field);
  if (!canonicalCategory) {
    issues.push({
      code: `${prefix}_FIELD_UNSUPPORTED`,
      message: `unsupported field "${condition.field}"; supported fields: ${AI_CANONICAL_RULE_FIELDS.join(', ')}`,
    });
    return issues;
  }

  if (condition.category !== undefined && condition.category !== null) {
    const category = String(condition.category).trim().toUpperCase();
    if (category !== canonicalCategory) {
      issues.push({
        code: `${prefix}_CATEGORY_MISMATCH`,
        message: `field "${field}" belongs to category ${canonicalCategory}, not "${condition.category}"`,
      });
    }
  }

  const operator = typeof condition.operator === 'string' ? condition.operator.trim().toUpperCase() : '';
  const allowed = allowedOperatorsForRuleField(field);
  if (!operator || !allowed.includes(operator)) {
    issues.push({
      code: `${prefix}_OPERATOR_INVALID`,
      message: `operator "${condition.operator ?? ''}" is not supported for ${field} (supported: ${allowed.join(', ')})`,
    });
  }

  const value = condition.value;
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    issues.push({ code: `${prefix}_VALUE_MISSING`, message: 'condition has no value' });
    return issues;
  }

  if (field === 'time') {
    if (typeof value !== 'string' || !TIME_RE.test(value.trim())) {
      issues.push({ code: `${prefix}_VALUE_INVALID`, message: 'time value must be HH:MM (24-hour)' });
    }
    return issues;
  }
  if (field === 'day_of_week') {
    const n = numericValue(value);
    if (n === null || !Number.isInteger(n) || n < 0 || n > 6) {
      issues.push({ code: `${prefix}_VALUE_INVALID`, message: 'day_of_week must be an integer 0-6' });
    }
    return issues;
  }
  if (field === 'days_to_expiry') {
    const n = numericValue(value);
    if (n === null || n < 0) {
      issues.push({ code: `${prefix}_VALUE_INVALID`, message: 'days_to_expiry must be a non-negative number' });
    }
    return issues;
  }

  if (numericValue(value) !== null) return issues;
  if (isAiRuleFieldReference(value)) return issues;
  issues.push({
    code: `${prefix}_VALUE_INVALID`,
    message: `value must be numeric or a supported field reference (${AI_FIELD_REFERENCES.join(', ')})`,
  });
  return issues;
}
