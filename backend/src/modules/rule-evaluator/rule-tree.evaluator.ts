import { FIELD_REFERENCES, RULE_FIELDS, isPlainObject, parseTimeMinutes } from './observation';
import {
  EntryEvaluation,
  FieldReference,
  MetricSource,
  ResolvedMetrics,
  RuleField,
  RuleGroupTrace,
  RuleNodeTrace,
  Tri,
  UnknownReason,
} from './rule-evaluator.types';

/**
 * Rule-tree evaluator — observe-only.
 *
 * Three-valued logic is used deliberately: a rule whose input was not supplied
 * evaluates to `null` (unknown), never to `false`. AND/OR combine with Kleene
 * semantics, so a definitely-false child still makes an AND false, but a
 * missing input can never silently turn a "would-have-triggered" strategy into
 * a "no signal".
 *
 * Operator semantics (canonical, frozen here and returned by /capabilities):
 *   >  <  >=  <=  ==  !=   numeric comparison; `time` compares HH:MM minutes
 *   BETWEEN                inclusive range; value "from|to"; HH:MM bounds for `time`
 *   CROSSES_ABOVE          previous <= target AND current >  target
 *   CROSSES_BELOW          previous >= target AND current <  target
 *                          target may be a number or a field reference
 *                          ("open","high","low","close","price","ema","sma")
 *   NOT group              negation of the AND of its children
 */

export const NUMERIC_COMPARISON_OPERATORS = ['>', '<', '>=', '<=', '==', '!='] as const;
export const CROSS_OPERATORS = ['CROSSES_ABOVE', 'CROSSES_BELOW'] as const;
export const ALL_RULE_OPERATORS = [...NUMERIC_COMPARISON_OPERATORS, 'BETWEEN', ...CROSS_OPERATORS];

/** The builder's category → field → operators map (same contract as the UI validator). */
export const RULE_CAPABILITIES: Record<string, { fields: Record<string, string[]> }> = {
  PRICE: {
    fields: {
      price: ['>', '<', '>=', '<=', '==', 'CROSSES_ABOVE', 'CROSSES_BELOW'],
      open: ['>', '<', '>=', '<='],
      high: ['>', '<', '>=', '<='],
      low: ['>', '<', '>=', '<='],
      close: ['>', '<', '>=', '<='],
    },
  },
  TIME: {
    fields: {
      time: ['>', '<', '>=', '<=', 'BETWEEN'],
      day_of_week: ['==', '!='],
      days_to_expiry: ['>', '<', '>=', '<=', '=='],
    },
  },
  PREMIUM: {
    fields: {
      option_premium: ['>', '<', '>=', '<='],
      premium_pct: ['>', '<', '>=', '<='],
      iv_percentile: ['>', '<', '>=', '<='],
    },
  },
  GREEKS: {
    fields: {
      delta: ['>', '<', '>=', '<=', '=='],
      gamma: ['>', '<', '>=', '<='],
      theta: ['>', '<', '>=', '<='],
      vega: ['>', '<', '>=', '<='],
    },
  },
  INDICATOR: {
    fields: {
      rsi: ['>', '<', '>=', '<=', 'CROSSES_ABOVE', 'CROSSES_BELOW'],
      ema: ['>', '<', 'CROSSES_ABOVE', 'CROSSES_BELOW'],
      sma: ['>', '<', 'CROSSES_ABOVE', 'CROSSES_BELOW'],
      macd: ['>', '<', 'CROSSES_ABOVE', 'CROSSES_BELOW'],
      bb_upper: ['>', '<', '>=', '<='],
      bb_lower: ['>', '<', '>=', '<='],
    },
  },
  VOLATILITY: {
    fields: {
      iv: ['>', '<', '>=', '<='],
      hv: ['>', '<', '>=', '<='],
      iv_hv_ratio: ['>', '<', '>=', '<='],
      atr: ['>', '<', '>=', '<='],
    },
  },
};

const FIELD_SET = new Set<string>(RULE_FIELDS);
const FIELD_REF_SET = new Set<string>(FIELD_REFERENCES);

function normalizeOperator(raw: string): string {
  const value = raw.trim();
  const upper = value.toUpperCase();
  if (upper === 'CROSSES_ABOVE' || upper === 'CROSSES_BELOW' || upper === 'BETWEEN') return upper;
  return value;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

type TargetResult =
  | { ok: true; value: number }
  | { ok: false; reason: UnknownReason; missing?: string[] };

/** Resolves a rule's comparison target: a number or a field reference. */
function resolveNumericTarget(raw: unknown, metrics: ResolvedMetrics): TargetResult {
  const direct = toNumber(raw);
  if (direct !== null) return { ok: true, value: direct };
  if (typeof raw === 'string' && FIELD_REF_SET.has(raw.toLowerCase())) {
    const field = raw.toLowerCase() as FieldReference;
    const value = metrics.values[field as RuleField];
    if (value === undefined) return { ok: false, reason: 'MISSING_INPUT', missing: [field] };
    if (typeof value === 'number') return { ok: true, value };
    return { ok: false, reason: 'INVALID_VALUE' };
  }
  return { ok: false, reason: 'INVALID_VALUE' };
}

/** Resolves a previous-bar target for CROSSES_* (numeric literal or field reference). */
function previousTarget(raw: unknown, metrics: ResolvedMetrics): TargetResult {
  if (typeof raw === 'string' && FIELD_REF_SET.has(raw.toLowerCase())) {
    const field = raw.toLowerCase() as RuleField;
    const prev = metrics.previous[field];
    if (prev === undefined) return { ok: false, reason: 'PREVIOUS_VALUE_REQUIRED', missing: [`previous.${field}`] };
    return { ok: true, value: prev };
  }
  return resolveNumericTarget(raw, metrics);
}

export function evaluateRuleNode(node: unknown, metrics: ResolvedMetrics): RuleNodeTrace {
  if (!isPlainObject(node) || typeof node.field !== 'string') {
    return {
      kind: 'RULE',
      id: isPlainObject(node) && typeof node.id === 'string' ? node.id : null,
      field: '',
      operator: '',
      expected: null,
      actual: null,
      previous: null,
      result: null,
      reason: 'INVALID_VALUE',
    };
  }

  const field = node.field.trim();
  const rawOperator = typeof node.operator === 'string' ? node.operator : '';
  const operator = normalizeOperator(rawOperator);
  const rawValue = node.value;
  const base: RuleNodeTrace = {
    kind: 'RULE',
    id: typeof node.id === 'string' ? node.id : null,
    ...(typeof node.label === 'string' ? { label: node.label } : {}),
    ...(typeof node.category === 'string' ? { category: node.category } : {}),
    field,
    operator: operator || rawOperator,
    expected: rawValue,
    actual: null,
    previous: null,
    result: null,
  };

  if (!FIELD_SET.has(field)) {
    return { ...base, reason: 'UNSUPPORTED_FIELD', missing: [field] };
  }
  if (!ALL_RULE_OPERATORS.includes(operator)) {
    return { ...base, reason: 'UNSUPPORTED_OPERATOR' };
  }

  const ruleField = field as RuleField;
  const actualRaw = metrics.values[ruleField];
  if (actualRaw === undefined) {
    return { ...base, reason: 'MISSING_INPUT', missing: [field] };
  }
  base.actual = actualRaw;

  // Time fields compare as minutes-since-midnight for ordering operators.
  if (ruleField === 'time') {
    const actualMinutes = parseTimeMinutes(actualRaw);
    if (actualMinutes === null) return { ...base, reason: 'INVALID_VALUE' };

    if (operator === 'BETWEEN') {
      if (typeof rawValue !== 'string') return { ...base, reason: 'INVALID_VALUE' };
      const parts = rawValue.split('|').map((p) => p.trim());
      if (parts.length !== 2) return { ...base, reason: 'INVALID_VALUE' };
      const from = parseTimeMinutes(parts[0]);
      const to = parseTimeMinutes(parts[1]);
      if (from === null || to === null || from > to) return { ...base, reason: 'INVALID_VALUE' };
      return { ...base, result: actualMinutes >= from && actualMinutes <= to };
    }

    if (['>', '<', '>=', '<=', '==', '!='].includes(operator)) {
      const expectedMinutes = parseTimeMinutes(rawValue);
      if (expectedMinutes === null) return { ...base, reason: 'INVALID_VALUE' };
      const result =
        operator === '>'
          ? actualMinutes > expectedMinutes
          : operator === '<'
            ? actualMinutes < expectedMinutes
            : operator === '>='
              ? actualMinutes >= expectedMinutes
              : operator === '<='
                ? actualMinutes <= expectedMinutes
                : operator === '=='
                  ? actualMinutes === expectedMinutes
                  : actualMinutes !== expectedMinutes;
      return { ...base, result };
    }

    return { ...base, reason: 'UNSUPPORTED_OPERATOR' };
  }

  // Numeric fields.
  if (operator === 'CROSSES_ABOVE' || operator === 'CROSSES_BELOW') {
    const current = toNumber(actualRaw);
    if (current === null) return { ...base, reason: 'INVALID_VALUE' };
    const target = resolveNumericTarget(rawValue, metrics);
    if (!target.ok) return { ...base, reason: target.reason, ...(target.missing ? { missing: target.missing } : {}) };
    const prev = metrics.previous[ruleField];
    if (prev === undefined) {
      return { ...base, reason: 'PREVIOUS_VALUE_REQUIRED', missing: [`previous.${field}`] };
    }
    const prevTargetResult = previousTarget(rawValue, metrics);
    if (!prevTargetResult.ok) {
      return {
        ...base,
        previous: prev,
        reason: prevTargetResult.reason,
        ...(prevTargetResult.missing ? { missing: prevTargetResult.missing } : {}),
      };
    }
    base.previous = prev;
    const result =
      operator === 'CROSSES_ABOVE'
        ? prev <= prevTargetResult.value && current > target.value
        : prev >= prevTargetResult.value && current < target.value;
    return { ...base, result };
  }

  const current = toNumber(actualRaw);
  if (current === null) return { ...base, reason: 'INVALID_VALUE' };

  if (operator === 'BETWEEN') {
    if (typeof rawValue !== 'string') return { ...base, reason: 'INVALID_VALUE' };
    const parts = rawValue.split('|').map((p) => p.trim());
    if (parts.length !== 2) return { ...base, reason: 'INVALID_VALUE' };
    const low = toNumber(parts[0]);
    const high = toNumber(parts[1]);
    if (low === null || high === null || low > high) return { ...base, reason: 'INVALID_VALUE' };
    return { ...base, result: current >= low && current <= high };
  }

  if (operator === '==' || operator === '!=') {
    const target = toNumber(rawValue);
    if (target === null) return { ...base, reason: 'INVALID_VALUE' };
    const equal = current === target;
    return { ...base, result: operator === '==' ? equal : !equal };
  }

  const target = resolveNumericTarget(rawValue, metrics);
  if (!target.ok) return { ...base, reason: target.reason, ...(target.missing ? { missing: target.missing } : {}) };
  const result =
    operator === '>'
      ? current > target.value
      : operator === '<'
        ? current < target.value
        : operator === '>='
          ? current >= target.value
          : current <= target.value;
  return { ...base, result };
}

function isGroupLike(node: unknown): boolean {
  return isPlainObject(node) && Array.isArray(node.rules) && typeof node.field !== 'string';
}

function traceMissing(trace: RuleNodeTrace | RuleGroupTrace): string[] {
  if (trace.result !== null) return [];
  if (trace.kind === 'RULE') return trace.missing ?? (trace.reason === 'MISSING_INPUT' ? [trace.field] : []);
  return trace.children.flatMap((child) => traceMissing(child));
}

/** Collects missing inputs under a group whose result is unknown. */
export function collectGroupMissing(group: RuleGroupTrace): string[] {
  return unique(traceMissing(group));
}

function combine(operator: 'AND' | 'OR', results: Tri[]): Tri {
  if (operator === 'AND') {
    if (results.includes(false)) return false;
    if (results.includes(null)) return null;
    return true;
  }
  if (results.includes(true)) return true;
  if (results.includes(null)) return null;
  return false;
}

export function evaluateRuleGroup(group: unknown, metrics: ResolvedMetrics): RuleGroupTrace {
  if (!isPlainObject(group)) {
    return {
      kind: 'GROUP',
      id: null,
      operator: 'AND',
      enabled: true,
      result: null,
      reason: 'INVALID_VALUE',
      children: [],
    };
  }

  const enabled = group.enabled !== false;
  const rawOperator = typeof group.operator === 'string' ? group.operator.trim().toUpperCase() : 'AND';
  const supportedOperator = rawOperator === 'AND' || rawOperator === 'OR' || rawOperator === 'NOT';
  const children: Array<RuleNodeTrace | RuleGroupTrace> = (Array.isArray(group.rules) ? group.rules : []).map(
    (child) => (isGroupLike(child) ? evaluateRuleGroup(child, metrics) : evaluateRuleNode(child, metrics)),
  );

  const base = {
    kind: 'GROUP' as const,
    id: typeof group.id === 'string' ? group.id : null,
    ...(typeof group.label === 'string' ? { label: group.label } : {}),
    operator: rawOperator,
    enabled,
    children,
  };

  if (!enabled) {
    return { ...base, skipped: true, result: null };
  }
  if (!supportedOperator) {
    return { ...base, result: null, reason: 'UNSUPPORTED_OPERATOR' };
  }

  // Disabled nested groups are skipped and never influence the result.
  const active = children.filter(
    (child) => !(child.kind === 'GROUP' && child.skipped === true),
  );
  if (active.length === 0) {
    return { ...base, result: null, reason: 'NO_RULES' };
  }

  const results = active.map((child) => child.result);
  const combined = combine(rawOperator === 'OR' ? 'OR' : 'AND', results);
  const result: Tri =
    rawOperator === 'NOT' ? (combined === null ? null : !combined) : combined;

  if (result === null) {
    const firstUnknown = active.find((child) => child.result === null);
    return {
      ...base,
      result: null,
      ...(firstUnknown
        ? firstUnknown.kind === 'RULE'
          ? { reason: firstUnknown.reason }
          : { reason: firstUnknown.reason }
        : {}),
    };
  }
  return { ...base, result };
}

/**
 * Entry rules: any enabled top-level group matching is an entry (groups are
 * alternatives by priority). Unknown wins over false: if no group is true and
 * at least one group cannot be decided from the supplied observation, the
 * entry result is `null` (INSUFFICIENT_DATA), not false.
 */
export function evaluateEntryRules(raw: unknown, metrics: ResolvedMetrics): EntryEvaluation {
  if (!isPlainObject(raw) || !Array.isArray(raw.groups) || raw.groups.length === 0) {
    return { matched: false, reason: 'NO_RULES', groups: [], missing: [] };
  }

  const groups = raw.groups.map((group) => evaluateRuleGroup(group, metrics));
  // Enabled-but-empty groups are "not configured", not unknown; they must not
  // poison the entry verdict with INSUFFICIENT_DATA.
  const active = groups.filter(
    (group) => !group.skipped && !(group.result === null && group.reason === 'NO_RULES'),
  );
  if (active.length === 0) {
    return { matched: false, reason: 'NO_RULES', groups, missing: [] };
  }

  const results = active.map((group) => group.result);
  if (results.includes(true)) {
    return { matched: true, groups, missing: [] };
  }
  if (results.includes(null)) {
    const unknownGroups = active.filter((group) => group.result === null);
    return {
      matched: null,
      reason: unknownGroups[0]?.reason ?? 'MISSING_INPUT',
      groups,
      missing: unique(unknownGroups.flatMap((group) => collectGroupMissing(group))),
    };
  }
  return { matched: false, groups, missing: [] };
}

/** Source label helper used by the service when summarising missing inputs. */
export function describeMetricSources(metrics: ResolvedMetrics): Partial<Record<RuleField, MetricSource>> {
  return metrics.sources;
}
