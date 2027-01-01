import { canonicalJson, sha256Hex } from './canonical-json';

/**
 * Kavach Adjustment Plan — canonical validation + normalization.
 *
 * Implements docs/kavach-adjustment/KAVACH_ADJUSTMENT_CONFIGURATION_SCHEMA.md
 * (`definition.adjustmentPlan` v1.0):
 *   - top-level plan fields and monitoring
 *   - stages (unique stageId/priority, enabled trigger requirements)
 *   - delta/price triggers (limits, restrictedRange, direction, inclusive)
 *   - canonical RuleGroup conditions
 *   - dependencies / orderConstraints / recovery
 *   - discriminated template schemas for all six templates
 *   - riskPolicy consistency (D-U11 envelope remains authoritative)
 *   - deterministic configId/configHash from canonical JSON
 *
 * Invalid/unknown fields fail validation. Unknown template types fail.
 */

export const ADJUSTMENT_PLAN_VERSION = '1.0';
export const ADJUSTMENT_TEMPLATE_TYPES = [
  'STRADDLE_BUY',
  'SYNTHETIC_STRANGLE_BUY',
  'SYNTHETIC_STRANGLE_SELL',
  'BULL_SPREAD',
  'BEAR_SPREAD',
  'RATIO_SPREAD_1_1',
] as const;
export type AdjustmentTemplateType = (typeof ADJUSTMENT_TEMPLATE_TYPES)[number];

export interface AdjustmentValidationIssue {
  code: string;
  path: string;
  message: string;
}

export interface AdjustmentPlanValidationContext {
  /** D-U11 riskPolicy envelope (authoritative strategy-level permissions). */
  riskPolicy?: unknown;
  /** Strategy underlying (marketSelection) for cross-field consistency. */
  underlying?: string | null;
  /**
   * Defaults to true: when the plan is enabled, riskPolicy must allow it.
   * Pass false only for isolated shape validation/tests.
   */
  enforceRiskPolicy?: boolean;
}

export interface AdjustmentPlanValidationResult {
  valid: boolean;
  errors: AdjustmentValidationIssue[];
  normalized: Record<string, any> | null;
  configId: string | null;
  configHash: string | null;
}

const PLAN_KEYS = [
  'version',
  'configVersion',
  'underlying',
  'expiryType',
  'tradingSession',
  'kavachMonitoringEnabled',
  'adjustmentRulesEnabled',
  'monitoring',
  'stages',
  'configId',
  'configHash',
];
const EXPIRY_TYPES = new Set(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANY']);
const MONITORING_KEYS = ['intervalMs', 'dataSource', 'portfolioName'];
const STAGE_KEYS = [
  'stageId',
  'name',
  'priority',
  'enabled',
  'trigger',
  'template',
  'dependencies',
  'orderConstraints',
  'recovery',
];
const TRIGGER_KEYS = ['combine', 'delta', 'price', 'conditions'];
const DIRECTIONAL_TRIGGER_KEYS = [
  'enabled',
  'upperLimit',
  'lowerLimit',
  'restrictedRange',
  'direction',
  'inclusive',
];
const DEPENDENCY_KEYS = [
  'requireExistingPosition',
  'minAvailableMargin',
  'maxOpenPositions',
  'maxCeExposure',
  'maxPeExposure',
  'minAvailableQuantity',
  'requireExpiryStrikeValid',
  'requirePreviousStageCompleted',
  'requireRmsApproval',
  'requireNoPendingOrders',
  'minLoss',
  'maxLoss',
];
const ORDER_CONSTRAINT_KEYS = [
  'orderType',
  'limitPrice',
  'maxPrice',
  'minPrice',
  'maxSlippagePercent',
  'priority',
];
const RECOVERY_KEYS = [
  'afterCompletion',
  'cooldownSeconds',
  'maxConsecutiveAdjustments',
  'completionCriteria',
  'recheckTrigger',
  'recheckAfterSeconds',
  'resetConditions',
];
const STRIKE_METHODS = ['ATM', 'ITM', 'OTM', 'DELTA', 'FIXED', 'STRIKE_DISTANCE'];
const EXPIRY_MODES = [
  'STRATEGY_LEG',
  'CURRENT_WEEKLY',
  'CURRENT_MONTHLY',
  'NEXT_WEEKLY',
  'NEXT_MONTHLY',
  'EXPLICIT',
];
const RULE_GROUP_OPERATORS = new Set(['AND', 'OR', 'NOT']);
const RULE_NODE_OPERATORS = new Set([
  '>',
  '<',
  '>=',
  '<=',
  '==',
  '!=',
  'CROSSES_ABOVE',
  'CROSSES_BELOW',
  'BETWEEN',
]);
const RULE_CATEGORIES = new Set(['PRICE', 'TIME', 'PREMIUM', 'GREEKS', 'INDICATOR', 'VOLATILITY']);

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(obj: Record<string, any>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function pushError(errors: AdjustmentValidationIssue[], code: string, path: string, message: string): void {
  errors.push({ code, path, message });
}

function joinPath(base: string, key: string | number): string {
  if (typeof key === 'number') return `${base}[${key}]`;
  return base ? `${base}.${key}` : key;
}

function checkUnknownKeys(
  obj: Record<string, any>,
  allowed: string[],
  path: string,
  errors: AdjustmentValidationIssue[],
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) {
      pushError(errors, 'ADJ_UNKNOWN_FIELD', joinPath(path, key), `Unknown field "${key}"`);
    }
  }
}

function requireField(obj: Record<string, any>, key: string, path: string, errors: AdjustmentValidationIssue[]): boolean {
  if (!hasOwn(obj, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, key), `Field "${key}" is required`);
    return false;
  }
  return true;
}

function readBoolean(
  obj: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
  fallback = false,
): boolean {
  const fieldPath = joinPath(path, key);
  if (!hasOwn(obj, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', fieldPath, `Field "${key}" is required`);
    return fallback;
  }
  if (typeof obj[key] !== 'boolean') {
    pushError(errors, 'ADJ_INVALID_TYPE', fieldPath, `Field "${key}" must be a boolean`);
    return fallback;
  }
  return obj[key];
}

interface NumberOptions {
  min?: number;
  exclusiveMin?: number;
  integer?: boolean;
}

function readNumber(
  obj: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
  opts: NumberOptions = {},
): number | null {
  const fieldPath = joinPath(path, key);
  if (!hasOwn(obj, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', fieldPath, `Field "${key}" is required`);
    return null;
  }
  const value = obj[key];
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    pushError(errors, 'ADJ_INVALID_TYPE', fieldPath, `Field "${key}" must be a finite number or null`);
    return null;
  }
  if (opts.integer && !Number.isInteger(value)) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be an integer`);
    return value;
  }
  if (opts.min !== undefined && value < opts.min) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be >= ${opts.min}`);
  }
  if (opts.exclusiveMin !== undefined && value <= opts.exclusiveMin) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be > ${opts.exclusiveMin}`);
  }
  return value;
}

function readNullableNumber(
  obj: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
  opts: NumberOptions = {},
): number | null {
  const fieldPath = joinPath(path, key);
  if (!hasOwn(obj, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', fieldPath, `Field "${key}" is required`);
    return null;
  }
  const value = obj[key];
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    pushError(errors, 'ADJ_INVALID_TYPE', fieldPath, `Field "${key}" must be a finite number or null`);
    return null;
  }
  if (opts.integer && !Number.isInteger(value)) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be an integer`);
  }
  if (opts.min !== undefined && value < opts.min) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be >= ${opts.min}`);
  }
  if (opts.exclusiveMin !== undefined && value <= opts.exclusiveMin) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be > ${opts.exclusiveMin}`);
  }
  return value;
}

function readOptionalNullableNumber(
  obj: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
  opts: NumberOptions = {},
): number | null {
  if (!hasOwn(obj, key) || obj[key] === undefined) return null;
  const value = obj[key];
  if (value === null) return null;
  const fieldPath = joinPath(path, key);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    pushError(errors, 'ADJ_INVALID_TYPE', fieldPath, `Field "${key}" must be a finite number or null`);
    return null;
  }
  if (opts.integer && !Number.isInteger(value)) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be an integer`);
  }
  if (opts.min !== undefined && value < opts.min) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be >= ${opts.min}`);
  }
  if (opts.exclusiveMin !== undefined && value <= opts.exclusiveMin) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be > ${opts.exclusiveMin}`);
  }
  return value;
}

function readString(
  obj: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
  opts: { nonEmpty?: boolean; fallback?: string } = {},
): string {
  const fieldPath = joinPath(path, key);
  if (!hasOwn(obj, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', fieldPath, `Field "${key}" is required`);
    return opts.fallback ?? '';
  }
  const value = obj[key];
  if (typeof value !== 'string') {
    pushError(errors, 'ADJ_INVALID_TYPE', fieldPath, `Field "${key}" must be a string`);
    return opts.fallback ?? '';
  }
  if (opts.nonEmpty && value.trim().length === 0) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be non-empty`);
  }
  return value;
}

function readEnum(
  obj: Record<string, any>,
  key: string,
  allowed: string[],
  path: string,
  errors: AdjustmentValidationIssue[],
  fallback: string,
): string {
  const fieldPath = joinPath(path, key);
  if (!hasOwn(obj, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', fieldPath, `Field "${key}" is required`);
    return fallback;
  }
  const raw = obj[key];
  if (typeof raw !== 'string') {
    pushError(errors, 'ADJ_INVALID_TYPE', fieldPath, `Field "${key}" must be a string`);
    return fallback;
  }
  const normalized = raw.trim().toUpperCase();
  if (!allowed.includes(normalized)) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be one of: ${allowed.join(', ')}`);
    return fallback;
  }
  return normalized;
}

function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// ---------------------------------------------------------------------------
// RuleGroup (canonical 25 fields / 9 operators shape)
// ---------------------------------------------------------------------------

function normalizeRuleGroup(
  raw: unknown,
  path: string,
  errors: AdjustmentValidationIssue[],
  depth = 0,
): Record<string, any> | null {
  if (raw === null || raw === undefined) return null;
  if (depth > 10) {
    pushError(errors, 'ADJ_RULE_DEPTH_EXCEEDED', path, 'Rule group nesting exceeds 10 levels');
    return null;
  }
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_RULE_GROUP_INVALID', path, 'Rule group must be an object');
    return null;
  }
  checkUnknownKeys(raw, ['id', 'operator', 'rules', 'enabled', 'priority', 'label'], path, errors);
  const id = hasOwn(raw, 'id') ? readString(raw, 'id', path, errors, { nonEmpty: true }).trim() : '';
  if (!hasOwn(raw, 'id')) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, 'id'), 'Field "id" is required');
  }
  const operator = hasOwn(raw, 'operator')
    ? readEnum(raw, 'operator', Array.from(RULE_GROUP_OPERATORS), path, errors, 'AND')
    : (requireField(raw, 'operator', path, errors), 'AND');
  let rulesRaw: unknown[] = [];
  if (!hasOwn(raw, 'rules')) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, 'rules'), 'Field "rules" is required');
  } else if (!Array.isArray(raw.rules)) {
    pushError(errors, 'ADJ_INVALID_TYPE', joinPath(path, 'rules'), 'Field "rules" must be an array');
  } else {
    rulesRaw = raw.rules;
  }

  const rules: Record<string, any>[] = [];
  rulesRaw.forEach((item, index) => {
    const rulePath = joinPath(joinPath(path, 'rules'), index);
    if (!isPlainObject(item)) {
      pushError(errors, 'ADJ_RULE_INVALID', rulePath, 'Rule must be an object');
      return;
    }
    if (Array.isArray(item.rules) || item.rules !== undefined) {
      const nested = normalizeRuleGroup(item, rulePath, errors, depth + 1);
      if (nested) rules.push(nested);
      return;
    }
    checkUnknownKeys(item, ['id', 'field', 'operator', 'value', 'category', 'label'], rulePath, errors);
    const nodeId = hasOwn(item, 'id') ? readString(item, 'id', rulePath, errors, { nonEmpty: true }).trim() : '';
    const field = hasOwn(item, 'field') ? readString(item, 'field', rulePath, errors, { nonEmpty: true }) : '';
    let nodeOperator = '';
    if (!hasOwn(item, 'operator')) {
      pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(rulePath, 'operator'), 'Field "operator" is required');
    } else if (typeof item.operator !== 'string' || !item.operator.trim()) {
      pushError(errors, 'ADJ_RULE_OPERATOR_INVALID', joinPath(rulePath, 'operator'), 'Rule operator is required');
    } else {
      nodeOperator = item.operator.trim().toUpperCase();
      if (!RULE_NODE_OPERATORS.has(nodeOperator)) {
        pushError(
          errors,
          'ADJ_RULE_OPERATOR_INVALID',
          joinPath(rulePath, 'operator'),
          `Unsupported rule operator "${item.operator}"`,
        );
      }
    }
    let value: string | number | boolean = '';
    if (!hasOwn(item, 'value')) {
      pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(rulePath, 'value'), 'Field "value" is required');
    } else if (!['string', 'number', 'boolean'].includes(typeof item.value)) {
      pushError(errors, 'ADJ_RULE_VALUE_INVALID', joinPath(rulePath, 'value'), 'Rule value must be a string, number or boolean');
    } else {
      value = item.value;
    }
    let category = '';
    if (!hasOwn(item, 'category')) {
      pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(rulePath, 'category'), 'Field "category" is required');
    } else if (typeof item.category !== 'string') {
      pushError(errors, 'ADJ_RULE_CATEGORY_INVALID', joinPath(rulePath, 'category'), 'Rule category must be a string');
    } else {
      category = item.category.trim().toUpperCase();
      if (!RULE_CATEGORIES.has(category)) {
        pushError(
          errors,
          'ADJ_RULE_CATEGORY_INVALID',
          joinPath(rulePath, 'category'),
          `Unsupported rule category "${item.category}"`,
        );
      }
    }
    const node: Record<string, any> = {
      id: nodeId || `rule-${index + 1}`,
      field,
      operator: nodeOperator || '==',
      value,
      category: RULE_CATEGORIES.has(category) ? category : 'PRICE',
    };
    if (typeof item.label === 'string') node.label = item.label;
    rules.push(node);
  });

  const group: Record<string, any> = {
    id: id || `group-${depth}`,
    operator: RULE_GROUP_OPERATORS.has(operator) ? operator : 'AND',
    rules,
  };
  if (typeof raw.enabled === 'boolean') group.enabled = raw.enabled;
  if (typeof raw.priority === 'number' && Number.isFinite(raw.priority)) group.priority = raw.priority;
  if (typeof raw.label === 'string') group.label = raw.label;
  return group;
}

// ---------------------------------------------------------------------------
// Restricted ranges & directional triggers
// ---------------------------------------------------------------------------

function normalizeRestrictedRange(
  raw: unknown,
  path: string,
  errors: AdjustmentValidationIssue[],
): Record<string, number | null> | null {
  if (raw === null || raw === undefined) return null;
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'restrictedRange must be null or an object');
    return null;
  }
  checkUnknownKeys(raw, ['lower', 'upper'], path, errors);
  requireField(raw, 'lower', path, errors);
  requireField(raw, 'upper', path, errors);
  const lower = readNullableNumber(raw, 'lower', path, errors);
  const upper = readNullableNumber(raw, 'upper', path, errors);
  if (lower !== null && upper !== null && lower > upper) {
    pushError(errors, 'ADJ_RANGE_INVALID', path, 'restrictedRange lower must be <= upper');
  }
  return { lower, upper };
}

function normalizeDirectionalTrigger(
  raw: unknown,
  path: string,
  errors: AdjustmentValidationIssue[],
): Record<string, any> {
  const fallback = {
    enabled: false,
    upperLimit: null as number | null,
    lowerLimit: null as number | null,
    restrictedRange: null as Record<string, number | null> | null,
    direction: 'EITHER',
    inclusive: true,
  };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'Trigger source must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, DIRECTIONAL_TRIGGER_KEYS, path, errors);
  const enabled = readBoolean(raw, 'enabled', path, errors, false);
  const upperLimit = readNullableNumber(raw, 'upperLimit', path, errors);
  const lowerLimit = readNullableNumber(raw, 'lowerLimit', path, errors);
  const restrictedRange = hasOwn(raw, 'restrictedRange')
    ? normalizeRestrictedRange(raw.restrictedRange, joinPath(path, 'restrictedRange'), errors)
    : (pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, 'restrictedRange'), 'Field "restrictedRange" is required'), null);
  const direction = readEnum(raw, 'direction', ['ABOVE', 'BELOW', 'EITHER'], path, errors, 'EITHER');
  const inclusive = readBoolean(raw, 'inclusive', path, errors, true);

  if (enabled) {
    const hasUpper = typeof upperLimit === 'number';
    const hasLower = typeof lowerLimit === 'number';
    const hasRange = restrictedRange !== null;
    if (!hasUpper && !hasLower && !hasRange) {
      pushError(
        errors,
        'ADJ_TRIGGER_THRESHOLD_MISSING',
        path,
        'Enabled trigger requires at least one of upperLimit, lowerLimit or restrictedRange',
      );
    }
    if (direction === 'ABOVE' && !hasUpper) {
      pushError(errors, 'ADJ_TRIGGER_UPPER_LIMIT_REQUIRED', joinPath(path, 'upperLimit'), 'ABOVE direction requires upperLimit');
    }
    if (direction === 'BELOW' && !hasLower) {
      pushError(errors, 'ADJ_TRIGGER_LOWER_LIMIT_REQUIRED', joinPath(path, 'lowerLimit'), 'BELOW direction requires lowerLimit');
    }
  }

  return { enabled, upperLimit, lowerLimit, restrictedRange, direction, inclusive };
}

// ---------------------------------------------------------------------------
// Dependencies / orderConstraints / recovery
// ---------------------------------------------------------------------------

function normalizeDependencies(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> {
  const fallback = {
    requireExistingPosition: true,
    minAvailableMargin: 0,
    maxOpenPositions: 0,
    maxCeExposure: 0,
    maxPeExposure: 0,
    minAvailableQuantity: 0,
    requireExpiryStrikeValid: true,
    requirePreviousStageCompleted: true,
    requireRmsApproval: true,
    requireNoPendingOrders: true,
    minLoss: 0,
    maxLoss: 0,
  };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'dependencies must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, DEPENDENCY_KEYS, path, errors);
  for (const key of DEPENDENCY_KEYS) requireField(raw, key, path, errors);
  const requireExistingPosition = readBoolean(raw, 'requireExistingPosition', path, errors, true);
  const minAvailableMargin = readNumber(raw, 'minAvailableMargin', path, errors, { min: 0 }) ?? 0;
  const maxOpenPositions = readNumber(raw, 'maxOpenPositions', path, errors, { min: 0, integer: true }) ?? 0;
  const maxCeExposure = readNumber(raw, 'maxCeExposure', path, errors, { min: 0 }) ?? 0;
  const maxPeExposure = readNumber(raw, 'maxPeExposure', path, errors, { min: 0 }) ?? 0;
  const minAvailableQuantity = readNumber(raw, 'minAvailableQuantity', path, errors, { min: 0 }) ?? 0;
  const requireExpiryStrikeValid = readBoolean(raw, 'requireExpiryStrikeValid', path, errors, true);
  const requirePreviousStageCompleted = readBoolean(raw, 'requirePreviousStageCompleted', path, errors, true);
  const requireRmsApproval = readBoolean(raw, 'requireRmsApproval', path, errors, true);
  const requireNoPendingOrders = readBoolean(raw, 'requireNoPendingOrders', path, errors, true);
  const minLoss = readNumber(raw, 'minLoss', path, errors, { min: 0 }) ?? 0;
  const maxLoss = readNumber(raw, 'maxLoss', path, errors, { min: 0 }) ?? 0;
  if (maxLoss > 0 && minLoss > maxLoss) {
    pushError(errors, 'ADJ_DEPENDENCY_LOSS_RANGE_INVALID', path, 'minLoss must be <= maxLoss when maxLoss is configured');
  }
  return {
    requireExistingPosition,
    minAvailableMargin,
    maxOpenPositions,
    maxCeExposure,
    maxPeExposure,
    minAvailableQuantity,
    requireExpiryStrikeValid,
    requirePreviousStageCompleted,
    requireRmsApproval,
    requireNoPendingOrders,
    minLoss,
    maxLoss,
  };
}

function normalizeOrderConstraints(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> {
  const fallback = {
    orderType: 'MARKET',
    limitPrice: null as number | null,
    maxPrice: null as number | null,
    minPrice: null as number | null,
    maxSlippagePercent: 0,
    priority: 'NORMAL',
  };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'orderConstraints must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, ORDER_CONSTRAINT_KEYS, path, errors);
  for (const key of ORDER_CONSTRAINT_KEYS) requireField(raw, key, path, errors);
  const orderType = readEnum(raw, 'orderType', ['MARKET', 'LIMIT'], path, errors, 'MARKET');
  const limitPrice = readNullableNumber(raw, 'limitPrice', path, errors, { exclusiveMin: 0 });
  const maxPrice = readNullableNumber(raw, 'maxPrice', path, errors, { exclusiveMin: 0 });
  const minPrice = readNullableNumber(raw, 'minPrice', path, errors, { exclusiveMin: 0 });
  const maxSlippagePercent = readNumber(raw, 'maxSlippagePercent', path, errors, { min: 0 }) ?? 0;
  const priority = readEnum(raw, 'priority', ['NORMAL', 'HIGH'], path, errors, 'NORMAL');
  if (orderType === 'LIMIT' && limitPrice === null) {
    pushError(errors, 'ADJ_LIMIT_PRICE_REQUIRED', joinPath(path, 'limitPrice'), 'LIMIT order requires a positive limitPrice');
  }
  if (maxPrice !== null && minPrice !== null && maxPrice < minPrice) {
    pushError(errors, 'ADJ_PRICE_RANGE_INVALID', path, 'maxPrice must be >= minPrice');
  }
  return { orderType, limitPrice, maxPrice, minPrice, maxSlippagePercent, priority };
}

function normalizeRecoveryBounds(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> {
  const fallback = { upperLimit: null as number | null, lowerLimit: null as number | null, restrictedRange: null };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'Recovery bounds must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, ['upperLimit', 'lowerLimit', 'restrictedRange'], path, errors);
  requireField(raw, 'upperLimit', path, errors);
  requireField(raw, 'lowerLimit', path, errors);
  requireField(raw, 'restrictedRange', path, errors);
  const upperLimit = readNullableNumber(raw, 'upperLimit', path, errors);
  const lowerLimit = readNullableNumber(raw, 'lowerLimit', path, errors);
  const restrictedRange = normalizeRestrictedRange(raw.restrictedRange, joinPath(path, 'restrictedRange'), errors);
  if (upperLimit !== null && lowerLimit !== null && lowerLimit > upperLimit) {
    pushError(errors, 'ADJ_RECOVERY_BOUNDS_INVALID', path, 'lowerLimit must be <= upperLimit');
  }
  return { upperLimit, lowerLimit, restrictedRange };
}

function normalizeRecovery(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> {
  const fallback: Record<string, any> = {
    afterCompletion: {
      delta: { upperLimit: null, lowerLimit: null, restrictedRange: null },
      price: { upperLimit: null, lowerLimit: null, restrictedRange: null },
    },
    cooldownSeconds: 0,
    maxConsecutiveAdjustments: 1,
    completionCriteria: 'ALL_ORDERS_FILLED',
    recheckTrigger: true,
    recheckAfterSeconds: 0,
    resetConditions: null as Record<string, any> | null,
  };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'recovery must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, RECOVERY_KEYS, path, errors);
  for (const key of RECOVERY_KEYS) requireField(raw, key, path, errors);

  const afterPath = joinPath(path, 'afterCompletion');
  let afterCompletion: Record<string, any> = fallback.afterCompletion;
  if (!isPlainObject(raw.afterCompletion)) {
    if (hasOwn(raw, 'afterCompletion')) {
      pushError(errors, 'ADJ_INVALID_TYPE', afterPath, 'afterCompletion must be an object');
    }
  } else {
    checkUnknownKeys(raw.afterCompletion, ['delta', 'price'], afterPath, errors);
    requireField(raw.afterCompletion, 'delta', afterPath, errors);
    requireField(raw.afterCompletion, 'price', afterPath, errors);
    afterCompletion = {
      delta: normalizeRecoveryBounds(raw.afterCompletion.delta, joinPath(afterPath, 'delta'), errors),
      price: normalizeRecoveryBounds(raw.afterCompletion.price, joinPath(afterPath, 'price'), errors),
    };
  }

  const cooldownSeconds = readNumber(raw, 'cooldownSeconds', path, errors, { min: 0 }) ?? 0;
  const maxConsecutiveAdjustments = readNumber(raw, 'maxConsecutiveAdjustments', path, errors, {
    min: 0,
    integer: true,
  }) ?? 1;
  const completionCriteria = readEnum(
    raw,
    'completionCriteria',
    ['ALL_ORDERS_FILLED', 'ANY_FILL'],
    path,
    errors,
    'ALL_ORDERS_FILLED',
  );
  const recheckTrigger = readBoolean(raw, 'recheckTrigger', path, errors, true);
  const recheckAfterSeconds = readNumber(raw, 'recheckAfterSeconds', path, errors, { min: 0 }) ?? 0;
  let resetConditions: Record<string, any> | null = null;
  if (hasOwn(raw, 'resetConditions') && raw.resetConditions !== null && raw.resetConditions !== undefined) {
    resetConditions = normalizeRuleGroup(raw.resetConditions, joinPath(path, 'resetConditions'), errors);
  }
  return {
    afterCompletion,
    cooldownSeconds,
    maxConsecutiveAdjustments,
    completionCriteria,
    recheckTrigger,
    recheckAfterSeconds,
    resetConditions,
  };
}

// ---------------------------------------------------------------------------
// Scenario templates (discriminated by template.type)
// ---------------------------------------------------------------------------

function normalizeStrikeSelection(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> {
  const fallback = { method: 'ATM', value: null as number | null, delta: null as number | null, distance: null as number | null };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'strikeSelection must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, ['method', 'value', 'delta', 'distance'], path, errors);
  const method = readEnum(raw, 'method', STRIKE_METHODS, path, errors, 'ATM');
  const value = readOptionalNullableNumber(raw, 'value', path, errors);
  const delta = readOptionalNullableNumber(raw, 'delta', path, errors);
  const distance = readOptionalNullableNumber(raw, 'distance', path, errors);
  if (method === 'FIXED') {
    if (value === null || value <= 0) {
      pushError(errors, 'ADJ_STRIKE_FIXED_VALUE_REQUIRED', joinPath(path, 'value'), 'FIXED strike selection requires value > 0');
    }
  } else if (method === 'DELTA') {
    if (delta === null || !(Math.abs(delta) > 0 && Math.abs(delta) <= 1)) {
      pushError(
        errors,
        'ADJ_STRIKE_DELTA_REQUIRED',
        joinPath(path, 'delta'),
        'DELTA strike selection requires 0 < |delta| <= 1',
      );
    }
  } else if (method === 'STRIKE_DISTANCE') {
    if (distance === null || distance <= 0) {
      pushError(
        errors,
        'ADJ_STRIKE_DISTANCE_REQUIRED',
        joinPath(path, 'distance'),
        'STRIKE_DISTANCE requires distance > 0',
      );
    }
  } else if ((method === 'ITM' || method === 'OTM') && distance !== null && distance <= 0) {
    pushError(errors, 'ADJ_STRIKE_DISTANCE_INVALID', joinPath(path, 'distance'), `${method} distance must be > 0 when provided`);
  }
  return { method, value, delta, distance };
}

function normalizeExpirySelection(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> {
  const fallback = { mode: 'STRATEGY_LEG', expiry: null as string | null };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'expirySelection must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, ['mode', 'expiry'], path, errors);
  const mode = readEnum(raw, 'mode', EXPIRY_MODES, path, errors, 'STRATEGY_LEG');
  let expiry: string | null = null;
  if (hasOwn(raw, 'expiry') && raw.expiry !== null && raw.expiry !== undefined) {
    if (typeof raw.expiry !== 'string' || !isValidDateOnly(raw.expiry.trim())) {
      pushError(errors, 'ADJ_INVALID_DATE', joinPath(path, 'expiry'), 'expirySelection.expiry must be YYYY-MM-DD or null');
    } else {
      expiry = raw.expiry.trim();
    }
  }
  if (mode === 'EXPLICIT' && expiry === null) {
    pushError(errors, 'ADJ_EXPIRY_REQUIRED', joinPath(path, 'expiry'), 'EXPLICIT expiry selection requires expiry (YYYY-MM-DD)');
  }
  return { mode, expiry };
}

function readLots(raw: Record<string, any>, key: string, path: string, errors: AdjustmentValidationIssue[]): number {
  if (!hasOwn(raw, key)) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, key), `Field "${key}" is required`);
    return 1;
  }
  const value = readNumber(raw, key, path, errors, { min: 1, integer: true });
  return value !== null ? value : 1;
}

function readQuantityMultiplier(raw: Record<string, any>, path: string, errors: AdjustmentValidationIssue[]): number {
  if (!hasOwn(raw, 'quantityMultiplier')) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, 'quantityMultiplier'), 'Field "quantityMultiplier" is required');
    return 1;
  }
  const value = readNumber(raw, 'quantityMultiplier', path, errors, { exclusiveMin: 0 });
  return value !== null ? value : 1;
}

function readMaxQuantity(raw: Record<string, any>, path: string, errors: AdjustmentValidationIssue[]): number {
  if (!hasOwn(raw, 'maxQuantity')) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, 'maxQuantity'), 'Field "maxQuantity" is required');
    return 0;
  }
  const value = readNumber(raw, 'maxQuantity', path, errors, { min: 0, integer: true });
  return value !== null ? value : 0;
}

function readOptionalPositiveNumber(
  raw: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
): number | undefined {
  if (!hasOwn(raw, key) || raw[key] === undefined || raw[key] === null) return undefined;
  const value = raw[key];
  const fieldPath = joinPath(path, key);
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be > 0 when provided`);
    return undefined;
  }
  return value;
}

function readOptionalPositiveInt(
  raw: Record<string, any>,
  key: string,
  path: string,
  errors: AdjustmentValidationIssue[],
): number | undefined {
  if (!hasOwn(raw, key) || raw[key] === undefined || raw[key] === null) return undefined;
  const value = raw[key];
  const fieldPath = joinPath(path, key);
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    pushError(errors, 'ADJ_INVALID_VALUE', fieldPath, `Field "${key}" must be an integer >= 1 when provided`);
    return undefined;
  }
  return value;
}

function checkMaxQuantity(
  effectiveUnits: number,
  maxQuantity: number,
  path: string,
  errors: AdjustmentValidationIssue[],
): void {
  if (maxQuantity > 0 && effectiveUnits > maxQuantity) {
    pushError(
      errors,
      'ADJ_MAX_QUANTITY_EXCEEDED',
      joinPath(path, 'maxQuantity'),
      `Effective quantity ${effectiveUnits} exceeds maxQuantity ${maxQuantity}`,
    );
  }
}

function requireParamKeys(
  params: Record<string, any>,
  requiredKeys: string[],
  path: string,
  errors: AdjustmentValidationIssue[],
): void {
  for (const key of requiredKeys) requireField(params, key, path, errors);
}

function normalizeTemplateParams(
  type: AdjustmentTemplateType,
  params: Record<string, any>,
  path: string,
  errors: AdjustmentValidationIssue[],
): Record<string, any> {
  if (type === 'STRADDLE_BUY') {
    checkUnknownKeys(params, ['strikeSelection', 'expirySelection', 'lots', 'quantityMultiplier', 'maxQuantity', 'strikeStep'], path, errors);
    requireParamKeys(params, ['strikeSelection', 'expirySelection', 'lots', 'quantityMultiplier', 'maxQuantity'], path, errors);
    const strikeSelection = normalizeStrikeSelection(params.strikeSelection, joinPath(path, 'strikeSelection'), errors);
    const expirySelection = normalizeExpirySelection(params.expirySelection, joinPath(path, 'expirySelection'), errors);
    const lots = readLots(params, 'lots', path, errors);
    const quantityMultiplier = readQuantityMultiplier(params, path, errors);
    const maxQuantity = readMaxQuantity(params, path, errors);
    const strikeStep = readOptionalPositiveNumber(params, 'strikeStep', path, errors);
    checkMaxQuantity(lots * quantityMultiplier, maxQuantity, path, errors);
    return {
      strikeSelection,
      expirySelection,
      lots,
      quantityMultiplier,
      maxQuantity,
      ...(strikeStep !== undefined ? { strikeStep } : {}),
    };
  }

  if (type === 'SYNTHETIC_STRANGLE_BUY' || type === 'SYNTHETIC_STRANGLE_SELL') {
    checkUnknownKeys(
      params,
      [
        'callStrikeSelection',
        'putStrikeSelection',
        'expirySelection',
        'lots',
        'callLots',
        'putLots',
        'quantityMultiplier',
        'maxQuantity',
        'strikeStep',
      ],
      path,
      errors,
    );
    requireParamKeys(
      params,
      ['callStrikeSelection', 'putStrikeSelection', 'expirySelection', 'lots', 'quantityMultiplier', 'maxQuantity'],
      path,
      errors,
    );
    const callStrikeSelection = normalizeStrikeSelection(params.callStrikeSelection, joinPath(path, 'callStrikeSelection'), errors);
    const putStrikeSelection = normalizeStrikeSelection(params.putStrikeSelection, joinPath(path, 'putStrikeSelection'), errors);
    const expirySelection = normalizeExpirySelection(params.expirySelection, joinPath(path, 'expirySelection'), errors);
    const lots = readLots(params, 'lots', path, errors);
    const callLots = readOptionalPositiveInt(params, 'callLots', path, errors);
    const putLots = readOptionalPositiveInt(params, 'putLots', path, errors);
    const quantityMultiplier = readQuantityMultiplier(params, path, errors);
    const maxQuantity = readMaxQuantity(params, path, errors);
    const strikeStep = readOptionalPositiveNumber(params, 'strikeStep', path, errors);
    checkMaxQuantity(Math.max(callLots ?? lots, putLots ?? lots) * quantityMultiplier, maxQuantity, path, errors);
    return {
      callStrikeSelection,
      putStrikeSelection,
      expirySelection,
      lots,
      ...(callLots !== undefined ? { callLots } : {}),
      ...(putLots !== undefined ? { putLots } : {}),
      quantityMultiplier,
      maxQuantity,
      ...(strikeStep !== undefined ? { strikeStep } : {}),
    };
  }

  if (type === 'BULL_SPREAD' || type === 'BEAR_SPREAD') {
    checkUnknownKeys(
      params,
      ['longStrikeSelection', 'shortStrikeSelection', 'expirySelection', 'lots', 'shortLots', 'quantityMultiplier', 'maxQuantity', 'strikeStep'],
      path,
      errors,
    );
    requireParamKeys(
      params,
      ['longStrikeSelection', 'shortStrikeSelection', 'expirySelection', 'lots', 'quantityMultiplier', 'maxQuantity'],
      path,
      errors,
    );
    const longStrikeSelection = normalizeStrikeSelection(params.longStrikeSelection, joinPath(path, 'longStrikeSelection'), errors);
    const shortStrikeSelection = normalizeStrikeSelection(params.shortStrikeSelection, joinPath(path, 'shortStrikeSelection'), errors);
    const expirySelection = normalizeExpirySelection(params.expirySelection, joinPath(path, 'expirySelection'), errors);
    const lots = readLots(params, 'lots', path, errors);
    const shortLots = readOptionalPositiveInt(params, 'shortLots', path, errors);
    if (shortLots !== undefined && shortLots > lots) {
      pushError(errors, 'ADJ_SHORT_LOTS_INVALID', joinPath(path, 'shortLots'), 'shortLots must be <= lots');
    }
    const quantityMultiplier = readQuantityMultiplier(params, path, errors);
    const maxQuantity = readMaxQuantity(params, path, errors);
    const strikeStep = readOptionalPositiveNumber(params, 'strikeStep', path, errors);
    checkMaxQuantity(lots * quantityMultiplier, maxQuantity, path, errors);
    return {
      longStrikeSelection,
      shortStrikeSelection,
      expirySelection,
      lots,
      ...(shortLots !== undefined ? { shortLots } : {}),
      quantityMultiplier,
      maxQuantity,
      ...(strikeStep !== undefined ? { strikeStep } : {}),
    };
  }

  // RATIO_SPREAD_1_1
  checkUnknownKeys(params, ['legs', 'expirySelection', 'lots', 'quantityMultiplier', 'maxQuantity', 'strikeStep'], path, errors);
  requireParamKeys(params, ['legs', 'lots', 'quantityMultiplier', 'maxQuantity'], path, errors);
  const templateExpiry = hasOwn(params, 'expirySelection') && params.expirySelection !== null && params.expirySelection !== undefined
    ? normalizeExpirySelection(params.expirySelection, joinPath(path, 'expirySelection'), errors)
    : null;
  const lots = readLots(params, 'lots', path, errors);
  const quantityMultiplier = readQuantityMultiplier(params, path, errors);
  const maxQuantity = readMaxQuantity(params, path, errors);
  const strikeStep = readOptionalPositiveNumber(params, 'strikeStep', path, errors);

  const legsNormalized: Record<string, any>[] = [];
  let ratios: number[] = [];
  if (!hasOwn(params, 'legs')) {
    // required error already pushed by requireParamKeys
  } else if (!Array.isArray(params.legs)) {
    pushError(errors, 'ADJ_INVALID_TYPE', joinPath(path, 'legs'), 'RATIO_SPREAD_1_1 legs must be an array');
  } else {
    if (params.legs.length < 2 || params.legs.length > 4) {
      pushError(errors, 'ADJ_TEMPLATE_RATIO_LEGS_INVALID', joinPath(path, 'legs'), 'RATIO_SPREAD_1_1 requires 2 to 4 legs');
    }
    params.legs.forEach((legRaw: unknown, index: number) => {
      const legPath = joinPath(joinPath(path, 'legs'), index);
      if (!isPlainObject(legRaw)) {
        pushError(errors, 'ADJ_INVALID_TYPE', legPath, 'Ratio leg must be an object');
        return;
      }
      checkUnknownKeys(legRaw, ['side', 'optionType', 'strikeSelection', 'expirySelection', 'ratio'], legPath, errors);
      requireField(legRaw, 'side', legPath, errors);
      requireField(legRaw, 'optionType', legPath, errors);
      requireField(legRaw, 'strikeSelection', legPath, errors);
      requireField(legRaw, 'ratio', legPath, errors);
      const side = readEnum(legRaw, 'side', ['BUY', 'SELL'], legPath, errors, 'BUY');
      const optionType = readEnum(legRaw, 'optionType', ['CE', 'PE'], legPath, errors, 'CE');
      const strikeSelection = normalizeStrikeSelection(legRaw.strikeSelection, joinPath(legPath, 'strikeSelection'), errors);
      const legExpiry = hasOwn(legRaw, 'expirySelection') && legRaw.expirySelection !== null && legRaw.expirySelection !== undefined
        ? normalizeExpirySelection(legRaw.expirySelection, joinPath(legPath, 'expirySelection'), errors)
        : null;
      if (!templateExpiry && !legExpiry) {
        pushError(
          errors,
          'ADJ_EXPIRY_SELECTION_REQUIRED',
          joinPath(legPath, 'expirySelection'),
          'RATIO_SPREAD_1_1 requires expirySelection at template level or per leg',
        );
      }
      const ratioValue = readNumber(legRaw, 'ratio', legPath, errors, { min: 1, integer: true });
      const ratio = ratioValue !== null ? ratioValue : 1;
      ratios.push(ratio);
      legsNormalized.push({
        side,
        optionType,
        strikeSelection,
        ...(legExpiry ? { expirySelection: legExpiry } : {}),
        ratio,
      });
    });
  }
  if (new Set(ratios).size > 1) {
    pushError(errors, 'ADJ_RATIO_MISMATCH', joinPath(path, 'legs'), 'All RATIO_SPREAD_1_1 leg ratios must be equal');
  }
  const maxRatio = ratios.length > 0 ? Math.max(...ratios) : 1;
  checkMaxQuantity(lots * maxRatio * quantityMultiplier, maxQuantity, path, errors);
  return {
    legs: legsNormalized,
    ...(templateExpiry ? { expirySelection: templateExpiry } : {}),
    lots,
    quantityMultiplier,
    maxQuantity,
    ...(strikeStep !== undefined ? { strikeStep } : {}),
  };
}

function normalizeTemplate(raw: unknown, path: string, errors: AdjustmentValidationIssue[]): Record<string, any> | null {
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'template must be an object');
    return null;
  }
  checkUnknownKeys(raw, ['type', 'params'], path, errors);
  const rawType = readString(raw, 'type', path, errors, { nonEmpty: true });
  const type = rawType.trim().toUpperCase();
  let validType = true;
  if (!hasOwn(raw, 'type')) {
    validType = false;
  } else if (!(ADJUSTMENT_TEMPLATE_TYPES as readonly string[]).includes(type)) {
    validType = false;
    pushError(errors, 'ADJ_TEMPLATE_TYPE_INVALID', joinPath(path, 'type'), `Unsupported template type "${rawType}"`);
  }
  let params: Record<string, any> = {};
  if (!hasOwn(raw, 'params')) {
    pushError(errors, 'ADJ_FIELD_REQUIRED', joinPath(path, 'params'), 'Field "params" is required');
  } else if (!isPlainObject(raw.params)) {
    pushError(errors, 'ADJ_INVALID_TYPE', joinPath(path, 'params'), 'template.params must be an object');
  } else {
    params = raw.params;
  }
  if (!validType) {
    return { type: type || rawType || 'UNKNOWN', params: {} };
  }
  return {
    type: type as AdjustmentTemplateType,
    params: normalizeTemplateParams(type as AdjustmentTemplateType, params, joinPath(path, 'params'), errors),
  };
}

// ---------------------------------------------------------------------------
// Stage
// ---------------------------------------------------------------------------

function normalizeStage(
  raw: unknown,
  index: number,
  path: string,
  errors: AdjustmentValidationIssue[],
  planEnabled: boolean,
  seenStageIds: Set<string>,
  seenPriorities: Set<number>,
): Record<string, any> {
  const fallback = {
    stageId: `stage-${index + 1}`,
    name: '',
    priority: index + 1,
    enabled: false,
    trigger: null,
    template: null,
    dependencies: null,
    orderConstraints: null,
    recovery: null,
  };
  if (!isPlainObject(raw)) {
    pushError(errors, 'ADJ_INVALID_TYPE', path, 'Stage must be an object');
    return fallback;
  }
  checkUnknownKeys(raw, STAGE_KEYS, path, errors);
  for (const key of STAGE_KEYS) requireField(raw, key, path, errors);

  const stageIdRaw = readString(raw, 'stageId', path, errors, { nonEmpty: true }).trim();
  if (stageIdRaw) {
    if (seenStageIds.has(stageIdRaw)) {
      pushError(errors, 'ADJ_STAGE_ID_DUPLICATE', joinPath(path, 'stageId'), `Duplicate stageId "${stageIdRaw}"`);
    } else {
      seenStageIds.add(stageIdRaw);
    }
  }
  const name = readString(raw, 'name', path, errors, { nonEmpty: true }).trim();
  let priority = index + 1;
  if (!hasOwn(raw, 'priority')) {
    // required error via requireField loop above
  } else {
    const p = readNumber(raw, 'priority', path, errors, { min: 1, integer: true });
    if (p !== null) {
      priority = p;
      if (seenPriorities.has(p)) {
        pushError(errors, 'ADJ_STAGE_PRIORITY_DUPLICATE', joinPath(path, 'priority'), `Duplicate priority ${p}`);
      } else {
        seenPriorities.add(p);
      }
    }
  }
  const enabled = readBoolean(raw, 'enabled', path, errors, false);
  if (enabled && !planEnabled) {
    pushError(errors, 'ADJ_STAGE_ENABLED_WHILE_PLAN_DISABLED', joinPath(path, 'enabled'), 'Stage cannot be enabled when adjustmentRulesEnabled=false');
  }

  // Trigger
  const triggerPath = joinPath(path, 'trigger');
  let trigger: Record<string, any> | null = null;
  if (!isPlainObject(raw.trigger)) {
    if (hasOwn(raw, 'trigger')) {
      pushError(errors, 'ADJ_INVALID_TYPE', triggerPath, 'trigger must be an object');
    }
  } else {
    const triggerRaw = raw.trigger;
    checkUnknownKeys(triggerRaw, TRIGGER_KEYS, triggerPath, errors);
    requireField(triggerRaw, 'combine', triggerPath, errors);
    requireField(triggerRaw, 'delta', triggerPath, errors);
    requireField(triggerRaw, 'price', triggerPath, errors);
    const combine = readEnum(triggerRaw, 'combine', ['AND', 'OR'], triggerPath, errors, 'AND');
    const delta = normalizeDirectionalTrigger(triggerRaw.delta, joinPath(triggerPath, 'delta'), errors);
    const price = normalizeDirectionalTrigger(triggerRaw.price, joinPath(triggerPath, 'price'), errors);
    let conditions: Record<string, any> | null = null;
    if (hasOwn(triggerRaw, 'conditions') && triggerRaw.conditions !== null && triggerRaw.conditions !== undefined) {
      conditions = normalizeRuleGroup(triggerRaw.conditions, joinPath(triggerPath, 'conditions'), errors);
    }
    if (enabled && !delta.enabled && !price.enabled && conditions === null) {
      pushError(
        errors,
        'ADJ_TRIGGER_SOURCE_REQUIRED',
        triggerPath,
        'Enabled stage requires at least one enabled trigger source (delta, price or conditions)',
      );
    }
    trigger = { combine, delta, price, conditions };
  }

  // Template: mandatory for every stage in the schema; enabled stages require a valid one.
  let template: Record<string, any> | null = null;
  if (hasOwn(raw, 'template') && raw.template !== null && raw.template !== undefined) {
    template = normalizeTemplate(raw.template, joinPath(path, 'template'), errors);
  } else if (enabled) {
    pushError(errors, 'ADJ_STAGE_TEMPLATE_REQUIRED', joinPath(path, 'template'), 'Enabled stage requires a template');
  }

  const dependencies = normalizeDependencies(raw.dependencies, joinPath(path, 'dependencies'), errors);
  const orderConstraints = normalizeOrderConstraints(raw.orderConstraints, joinPath(path, 'orderConstraints'), errors);
  const recovery = normalizeRecovery(raw.recovery, joinPath(path, 'recovery'), errors);

  return {
    stageId: stageIdRaw || fallback.stageId,
    name,
    priority,
    enabled,
    trigger,
    template,
    dependencies,
    orderConstraints,
    recovery,
  };
}

// ---------------------------------------------------------------------------
// riskPolicy consistency
// ---------------------------------------------------------------------------

function validateRiskPolicyConsistency(
  riskPolicy: unknown,
  planEnabled: boolean,
  stages: Record<string, any>[],
  errors: AdjustmentValidationIssue[],
): void {
  if (!planEnabled) return;
  if (!isPlainObject(riskPolicy)) {
    pushError(errors, 'ADJ_RISK_POLICY_MISSING', 'riskPolicy', 'riskPolicy is required when adjustmentRulesEnabled=true');
    return;
  }
  const adjustment = isPlainObject(riskPolicy.adjustment) ? riskPolicy.adjustment : null;
  if (!adjustment || adjustment.enabled !== true) {
    pushError(
      errors,
      'ADJ_RISK_POLICY_ADJUSTMENT_DISABLED',
      'riskPolicy.adjustment.enabled',
      'riskPolicy.adjustment.enabled must be true when adjustmentRulesEnabled=true',
    );
    return;
  }
  const permittedRaw = Array.isArray(adjustment.permittedAdjustmentTypes)
    ? adjustment.permittedAdjustmentTypes
    : Array.isArray(adjustment.permittedActionTypes)
      ? adjustment.permittedActionTypes
      : null;
  if (!permittedRaw) {
    pushError(
      errors,
      'ADJ_RISK_POLICY_PERMITTED_TYPES_MISSING',
      'riskPolicy.adjustment.permittedAdjustmentTypes',
      'riskPolicy.adjustment.permittedAdjustmentTypes must be an array',
    );
  }
  const permitted = new Set<string>(
    (permittedRaw ?? [])
      .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item: string) => item.trim().toLowerCase()),
  );
  stages.forEach((stage, index) => {
    if (!stage.enabled) return;
    const type = typeof stage.template?.type === 'string' ? stage.template.type : '';
    if (type && permitted.size >= 0 && !permitted.has(type.toLowerCase())) {
      pushError(
        errors,
        'ADJ_TEMPLATE_TYPE_NOT_PERMITTED',
        `stages[${index}].template.type`,
        `Template type "${type}" is not permitted by riskPolicy.adjustment.permittedAdjustmentTypes`,
      );
    }
  });
  if (hasOwn(adjustment, 'maxAdjustmentCount') && adjustment.maxAdjustmentCount !== undefined && adjustment.maxAdjustmentCount !== null) {
    const maxCount = adjustment.maxAdjustmentCount;
    if (typeof maxCount !== 'number' || !Number.isInteger(maxCount) || maxCount < 1) {
      pushError(
        errors,
        'ADJ_MAX_ADJUSTMENT_COUNT_INVALID',
        'riskPolicy.adjustment.maxAdjustmentCount',
        'riskPolicy.adjustment.maxAdjustmentCount must be an integer >= 1 when adjustmentRulesEnabled=true',
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Top-level validation
// ---------------------------------------------------------------------------

export function validateAdjustmentPlan(
  rawPlan: unknown,
  context: AdjustmentPlanValidationContext = {},
): AdjustmentPlanValidationResult {
  const errors: AdjustmentValidationIssue[] = [];
  if (!isPlainObject(rawPlan)) {
    pushError(errors, 'ADJ_PLAN_INVALID', '', 'adjustmentPlan must be an object');
    return { valid: false, errors, normalized: null, configId: null, configHash: null };
  }
  const raw = rawPlan;
  checkUnknownKeys(raw, PLAN_KEYS, '', errors);
  for (const key of [
    'version',
    'configVersion',
    'underlying',
    'expiryType',
    'tradingSession',
    'kavachMonitoringEnabled',
    'adjustmentRulesEnabled',
    'monitoring',
    'stages',
  ]) {
    requireField(raw, key, '', errors);
  }

  // version
  let version = ADJUSTMENT_PLAN_VERSION;
  if (hasOwn(raw, 'version')) {
    if (raw.version !== ADJUSTMENT_PLAN_VERSION) {
      pushError(errors, 'ADJ_VERSION_INVALID', 'version', `version must be "${ADJUSTMENT_PLAN_VERSION}"`);
      version = typeof raw.version === 'string' ? raw.version : ADJUSTMENT_PLAN_VERSION;
    }
  }

  // configVersion
  let configVersion = 1;
  if (hasOwn(raw, 'configVersion')) {
    const cv = readNumber(raw, 'configVersion', '', errors, { min: 1, integer: true });
    if (cv !== null) configVersion = cv;
  }

  // underlying
  let underlying = '';
  if (hasOwn(raw, 'underlying')) {
    underlying = readString(raw, 'underlying', '', errors, { nonEmpty: true }).trim();
    if (typeof context.underlying === 'string' && context.underlying.trim() && underlying) {
      if (underlying.toUpperCase() !== context.underlying.trim().toUpperCase()) {
        pushError(
          errors,
          'ADJ_UNDERLYING_MISMATCH',
          'underlying',
          `adjustmentPlan.underlying "${underlying}" does not match strategy market underlying "${context.underlying}"`,
        );
      }
    }
  }

  // expiryType
  const expiryType = hasOwn(raw, 'expiryType')
    ? readEnum(raw, 'expiryType', Array.from(EXPIRY_TYPES), '', errors, 'WEEKLY')
    : 'WEEKLY';

  // tradingSession
  let tradingSession = { start: '09:15', end: '15:30' };
  if (!isPlainObject(raw.tradingSession)) {
    if (hasOwn(raw, 'tradingSession')) {
      pushError(errors, 'ADJ_INVALID_TYPE', 'tradingSession', 'tradingSession must be an object');
    }
  } else {
    const sessionPath = 'tradingSession';
    checkUnknownKeys(raw.tradingSession, ['start', 'end'], sessionPath, errors);
    requireField(raw.tradingSession, 'start', sessionPath, errors);
    requireField(raw.tradingSession, 'end', sessionPath, errors);
    const start = readString(raw.tradingSession, 'start', sessionPath, errors, { nonEmpty: true }).trim();
    const end = readString(raw.tradingSession, 'end', sessionPath, errors, { nonEmpty: true }).trim();
    if (start && !isValidTime(start)) {
      pushError(errors, 'ADJ_INVALID_TIME', 'tradingSession.start', 'tradingSession.start must be HH:MM');
    }
    if (end && !isValidTime(end)) {
      pushError(errors, 'ADJ_INVALID_TIME', 'tradingSession.end', 'tradingSession.end must be HH:MM');
    }
    if (isValidTime(start) && isValidTime(end) && start >= end) {
      pushError(errors, 'ADJ_TRADING_SESSION_RANGE', 'tradingSession', 'tradingSession.start must be before end');
    }
    tradingSession = { start, end };
  }

  const kavachMonitoringEnabled = hasOwn(raw, 'kavachMonitoringEnabled')
    ? readBoolean(raw, 'kavachMonitoringEnabled', '', errors, false)
    : false;
  const adjustmentRulesEnabled = hasOwn(raw, 'adjustmentRulesEnabled')
    ? readBoolean(raw, 'adjustmentRulesEnabled', '', errors, false)
    : false;

  // monitoring
  let monitoring = { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null as string | null };
  if (!isPlainObject(raw.monitoring)) {
    if (hasOwn(raw, 'monitoring')) {
      pushError(errors, 'ADJ_INVALID_TYPE', 'monitoring', 'monitoring must be an object');
    }
  } else {
    const monPath = 'monitoring';
    const m = raw.monitoring;
    checkUnknownKeys(m, MONITORING_KEYS, monPath, errors);
    requireField(m, 'intervalMs', monPath, errors);
    requireField(m, 'dataSource', monPath, errors);
    const intervalMs = readNumber(m, 'intervalMs', monPath, errors, { min: 100 }) ?? 1000;
    const dataSource = readString(m, 'dataSource', monPath, errors, { nonEmpty: true }).trim();
    let portfolioName: string | null = null;
    if (hasOwn(m, 'portfolioName') && m.portfolioName !== null && m.portfolioName !== undefined) {
      if (typeof m.portfolioName !== 'string') {
        pushError(errors, 'ADJ_INVALID_TYPE', 'monitoring.portfolioName', 'portfolioName must be a string or null');
      } else {
        portfolioName = m.portfolioName;
      }
    }
    monitoring = { intervalMs, dataSource: dataSource || 'TALKDELTA', portfolioName };
  }

  // stages
  const stages: Record<string, any>[] = [];
  if (!hasOwn(raw, 'stages')) {
    // required error pushed above
  } else if (!Array.isArray(raw.stages)) {
    pushError(errors, 'ADJ_INVALID_TYPE', 'stages', 'stages must be an array');
  } else {
    const seenStageIds = new Set<string>();
    const seenPriorities = new Set<number>();
    raw.stages.forEach((stageRaw: unknown, index: number) => {
      stages.push(
        normalizeStage(
          stageRaw,
          index,
          `stages[${index}]`,
          errors,
          adjustmentRulesEnabled,
          seenStageIds,
          seenPriorities,
        ),
      );
    });
  }
  if (adjustmentRulesEnabled && !stages.some((stage) => stage.enabled)) {
    pushError(errors, 'ADJ_ENABLED_STAGE_REQUIRED', 'stages', 'At least one enabled stage is required when adjustmentRulesEnabled=true');
  }

  // riskPolicy consistency
  if (context.enforceRiskPolicy !== false) {
    validateRiskPolicyConsistency(context.riskPolicy, adjustmentRulesEnabled, stages, errors);
  }

  const normalized: Record<string, any> = {
    version,
    configVersion,
    underlying,
    expiryType,
    tradingSession,
    kavachMonitoringEnabled,
    adjustmentRulesEnabled,
    monitoring,
    stages,
  };

  const hex = sha256Hex(canonicalJson(normalized));
  const configId = `adjcfg-${hex.slice(0, 16)}`;
  const configHash = `sha256:${hex}`;
  if (hasOwn(raw, 'configId') && raw.configId !== undefined) {
    if (typeof raw.configId !== 'string' || raw.configId !== configId) {
      pushError(errors, 'ADJ_CONFIG_ID_MISMATCH', 'configId', `configId does not match computed ${configId}`);
    }
  }
  if (hasOwn(raw, 'configHash') && raw.configHash !== undefined) {
    if (typeof raw.configHash !== 'string' || raw.configHash !== configHash) {
      pushError(errors, 'ADJ_CONFIG_HASH_MISMATCH', 'configHash', `configHash does not match computed ${configHash}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized,
    configId,
    configHash,
  };
}

/** Compute deterministic config identity from a canonical plan (metadata fields ignored). */
export function computeAdjustmentConfigMetadata(plan: Record<string, any>): {
  configId: string;
  configHash: string;
  canonical: string;
} {
  const { configId: _configId, configHash: _configHash, ...content } = plan as Record<string, any>;
  const canonical = canonicalJson(content);
  const hex = sha256Hex(canonical);
  return {
    configId: `adjcfg-${hex.slice(0, 16)}`,
    configHash: `sha256:${hex}`,
    canonical,
  };
}

/** Add deterministic non-persisted configId/configHash (overwrites stale values). */
export function withComputedAdjustmentMetadata<T extends Record<string, any>>(
  plan: T,
): T & { configId: string; configHash: string } {
  const { configId: _configId, configHash: _configHash, ...rest } = plan as Record<string, any>;
  const meta = computeAdjustmentConfigMetadata(rest);
  return { ...(rest as T), configId: meta.configId, configHash: meta.configHash };
}

/**
 * Deterministic content comparison used to decide whether configVersion must
 * increment when a plan is edited (ignores configVersion + derived metadata).
 */
export function adjustmentPlanContentJson(plan: Record<string, any> | null | undefined): string {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return 'null';
  const { configVersion: _cv, configId: _ci, configHash: _ch, ...content } = plan as Record<string, any>;
  return canonicalJson(content);
}

export function adjustmentPlanContentEqual(
  a: Record<string, any> | null | undefined,
  b: Record<string, any> | null | undefined,
): boolean {
  return adjustmentPlanContentJson(a) === adjustmentPlanContentJson(b);
}
