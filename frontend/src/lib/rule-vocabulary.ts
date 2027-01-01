import type { EntryCategory } from "@/types";

/**
 * Canonical entry-rule vocabulary shared by the builder validation and the
 * strategy compiler. Keeping one table prevents the compiler from accepting or
 * rejecting a different set of fields/operators than the builder UI.
 */
export const ENTRY_FIELD_OPERATORS: Record<EntryCategory, { fields: Record<string, string[]> }> = {
  PRICE: {
    fields: {
      price: [">", "<", ">=", "<=", "==", "CROSSES_ABOVE", "CROSSES_BELOW"],
      open: [">", "<", ">=", "<="],
      high: [">", "<", ">=", "<="],
      low: [">", "<", ">=", "<="],
      close: [">", "<", ">=", "<="],
    },
  },
  TIME: {
    fields: {
      time: [">", "<", ">=", "<=", "BETWEEN"],
      day_of_week: ["==", "!="],
      days_to_expiry: [">", "<", ">=", "<=", "=="],
    },
  },
  PREMIUM: {
    fields: {
      option_premium: [">", "<", ">=", "<="],
      premium_pct: [">", "<", ">=", "<="],
      iv_percentile: [">", "<", ">=", "<="],
    },
  },
  GREEKS: {
    fields: {
      delta: [">", "<", ">=", "<=", "=="],
      gamma: [">", "<", ">=", "<="],
      theta: [">", "<", ">=", "<="],
      vega: [">", "<", ">=", "<="],
    },
  },
  INDICATOR: {
    fields: {
      rsi: [">", "<", ">=", "<=", "CROSSES_ABOVE", "CROSSES_BELOW"],
      ema: [">", "<", "CROSSES_ABOVE", "CROSSES_BELOW"],
      sma: [">", "<", "CROSSES_ABOVE", "CROSSES_BELOW"],
      macd: [">", "<", "CROSSES_ABOVE", "CROSSES_BELOW"],
      bb_upper: [">", "<", ">=", "<="],
      bb_lower: [">", "<", ">=", "<="],
    },
  },
  VOLATILITY: {
    fields: {
      iv: [">", "<", ">=", "<="],
      hv: [">", "<", ">=", "<="],
      iv_hv_ratio: [">", "<", ">=", "<="],
      atr: [">", "<", ">=", "<="],
    },
  },
};

export const SUPPORTED_RULE_CATEGORIES = Object.keys(ENTRY_FIELD_OPERATORS).join(", ");

export const SUPPORTED_RULE_OPERATORS = new Set([
  ">",
  "<",
  ">=",
  "<=",
  "==",
  "!=",
  "CROSSES_ABOVE",
  "CROSSES_BELOW",
  "BETWEEN",
]);

export const FIELD_REFERENCE_VALUES = new Set([
  "open",
  "high",
  "low",
  "close",
  "price",
  "ema",
  "sma",
]);

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface RuleLeafLike {
  category?: unknown;
  field?: unknown;
  operator?: unknown;
  value?: unknown;
}

export function isNumericValue(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string" && value.trim() !== "") return Number.isFinite(Number(value));
  return false;
}

/**
 * Validate a single rule leaf against the canonical category/field/operator
 * table and value rules (BETWEEN bounds, time format, numeric/reference).
 * Errors are appended to `errors` using the same messages as the builder.
 */
export function validateRuleLeaf(node: RuleLeafLike, path: string, errors: string[]): void {
  const categoryKey = String(node.category ?? "") as EntryCategory;
  const category = ENTRY_FIELD_OPERATORS[categoryKey];
  if (!category) {
    errors.push(
      `${path}: unsupported rule category '${String(node.category)}' (supported: ${SUPPORTED_RULE_CATEGORIES})`,
    );
    return;
  }
  const field = String(node.field ?? "");
  const allowedOperators = category.fields[field];
  if (!allowedOperators) {
    errors.push(`${path}: field '${field}' is not valid for category '${categoryKey}'`);
    return;
  }
  const operator = String(node.operator ?? "");
  const betweenSupported = !(categoryKey === "TIME" && field === "day_of_week");
  if (!allowedOperators.includes(operator) && !(operator === "BETWEEN" && betweenSupported)) {
    errors.push(`${path}: operator '${operator}' is not supported for ${categoryKey}.${field}`);
    return;
  }

  const rawValue = node.value;
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    errors.push(`${path}: value is required`);
    return;
  }

  if (operator === "BETWEEN") {
    if (typeof rawValue !== "string" || !rawValue.includes("|")) {
      errors.push(`${path}: BETWEEN value must use 'from|to' format`);
      return;
    }
    const parts = rawValue.split("|").map((p) => p.trim());
    if (parts.length !== 2 || parts.some((p) => p === "")) {
      errors.push(`${path}: BETWEEN value must contain exactly two bounds separated by '|'`);
      return;
    }
    if (categoryKey === "TIME" && field === "time") {
      if (!TIME_RE.test(parts[0]) || !TIME_RE.test(parts[1])) {
        errors.push(`${path}: BETWEEN bounds must be HH:MM times`);
      } else if (parts[0] > parts[1]) {
        errors.push(`${path}: BETWEEN lower bound must not exceed upper bound`);
      }
    } else {
      if (!isNumericValue(parts[0]) || !isNumericValue(parts[1])) {
        errors.push(`${path}: BETWEEN bounds must be numeric`);
      } else if (Number(parts[0]) > Number(parts[1])) {
        errors.push(`${path}: BETWEEN lower bound must not exceed upper bound`);
      }
    }
    return;
  }

  if (categoryKey === "TIME" && field === "time") {
    if (typeof rawValue !== "string" || !TIME_RE.test(rawValue.trim())) {
      errors.push(`${path}: time value must be HH:MM (24-hour)`);
    }
    return;
  }

  if (categoryKey === "TIME" && field === "day_of_week") {
    const n = Number(rawValue);
    if (!Number.isInteger(n) || n < 0 || n > 6) {
      errors.push(`${path}: day_of_week must be an integer 0-6`);
    }
    return;
  }

  if (categoryKey === "TIME" && field === "days_to_expiry") {
    if (!isNumericValue(rawValue) || Number(rawValue) < 0) {
      errors.push(`${path}: days_to_expiry must be a non-negative number`);
    }
    return;
  }

  if (isNumericValue(rawValue)) return;
  if (typeof rawValue === "string" && FIELD_REFERENCE_VALUES.has(rawValue.trim())) return;
  errors.push(`${path}: value must be numeric or a supported field reference`);
}
