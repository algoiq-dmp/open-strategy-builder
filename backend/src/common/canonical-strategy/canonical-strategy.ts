import {
  canonicalJson,
  sha256Hex,
  canonicalSnapshotHash,
} from './canonical-json';
import {
  validateAdjustmentPlan,
  withComputedAdjustmentMetadata,
} from './adjustment-plan.validation';

export { canonicalJson, sha256Hex, canonicalSnapshotHash } from './canonical-json';

/**
 * Canonical Strategy Definition v1.0 exporter helpers.
 *
 * The machine-readable schema is documented in
 * docs/integration-phase1/canonical-strategy.schema.json. The snapshot hash is
 * SHA-256 over the canonical JSON serialization of `definition` (sorted object
 * keys, compact, UTF-8). Kuber Alpha's ControlPlaneHashing uses the same rules.
 */

export const CANONICAL_SCHEMA_VERSION = '1.0';
export const CANONICAL_DOCUMENT_TYPE = 'CANONICAL_STRATEGY_DEFINITION';

const STRATEGY_FAMILIES = new Set([
  'SHORT_STRADDLE', 'LONG_STRADDLE', 'SHORT_STRANGLE', 'LONG_STRANGLE', 'CUSTOM',
  'IRON_FLY', 'IRON_CONDOR', 'BUTTERFLY', 'CALENDAR', 'RATIO_SPREAD', 'DIAGONAL',
  'CUSTOM_MULTI_LEG',
]);
const ACTIONS = new Set(['BUY', 'SELL']);
const SIDES = new Set(['CE', 'PE', 'FUT']);
const EXPIRY_TYPES = new Set(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'CUSTOM']);
const STRIKE_METHODS = new Set([
  'ATM', 'ITM', 'OTM', 'DELTA', 'PREMIUM', 'EXPECTED_MOVE', 'PROBABILITY',
  'FIXED_PRICE', 'TARGET_CREDIT',
]);
const EXIT_TYPES = new Set([
  'TARGET_POINTS', 'TARGET_PERCENT', 'PREMIUM', 'THETA_CAPTURE', 'IV_CRUSH', 'TIME',
  'TRAILING', 'PARTIAL',
]);
const ADJUSTMENT_TARGETS = new Set([
  'INDIVIDUAL_LEG', 'SELECTED_LEGS', 'ALL_CE', 'ALL_PE', 'HIGHEST_DELTA',
  'LOWEST_PREMIUM', 'HEDGE_LEGS', 'SELL_LEGS', 'BUY_LEGS', 'ENTIRE_PORTFOLIO',
]);
const POSITION_UNITS = new Set(['LOTS', 'CAPITAL', 'MARGIN', 'RISK', 'PORTFOLIO', 'CONFIDENCE']);
const RULE_OPERATORS = new Set(['AND', 'OR', 'NOT']);
const RULE_NODE_OPERATORS = new Set([
  '>', '<', '>=', '<=', '==', '!=', 'CROSSES_ABOVE', 'CROSSES_BELOW', 'BETWEEN',
]);
const RULE_CATEGORIES = new Set(['PRICE', 'TIME', 'PREMIUM', 'GREEKS', 'INDICATOR', 'VOLATILITY']);
const EXCHANGES = new Set(['NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'CDS']);
const SEGMENTS = new Set(['FO', 'CM', 'CD', 'IX']);
const CREATION_MODES = new Set(['MANUAL', 'AI_ASSISTED', 'EXTERNAL_SOURCE']);
const KNOWN_INDEX_EXCHANGE: Record<string, { exchange: string; segment: string }> = {
  NIFTY: { exchange: 'NSE', segment: 'FO' },
  BANKNIFTY: { exchange: 'NSE', segment: 'FO' },
  FINNIFTY: { exchange: 'NSE', segment: 'FO' },
  MIDCPNIFTY: { exchange: 'NSE', segment: 'FO' },
  SENSEX: { exchange: 'BSE', segment: 'FO' },
  BANKEX: { exchange: 'BSE', segment: 'FO' },
};

export interface CanonicalIssue {
  code: string;
  path: string;
  message: string;
}

export interface CanonicalEnvelope {
  schemaVersion: string;
  documentType: string;
  snapshotHash: string;
  definition: Record<string, any>;
  runtimeConfig?: Record<string, any>;
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function nonNegative(value: unknown, fallback = 0): number {
  const n = finiteNumber(value);
  return n !== null && n >= 0 ? n : fallback;
}

function positiveInt(value: unknown, fallback = 1): number {
  const n = finiteNumber(value);
  return n !== null && Number.isFinite(n) && n >= 1 ? Math.round(n) : fallback;
}

function cloneJson<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

function isoOrNow(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

function sanitizeRuleGroup(
  raw: unknown,
  path: string,
  errors: CanonicalIssue[],
  depth = 0,
): Record<string, any> | null {
  if (raw === null || raw === undefined) return null;
  if (depth > 10) {
    errors.push({ code: 'RULE_DEPTH_EXCEEDED', path, message: 'Rule group nesting exceeds 10 levels' });
    return null;
  }
  if (!isPlainObject(raw)) {
    errors.push({ code: 'INVALID_RULE_GROUP', path, message: 'Rule group must be an object' });
    return null;
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) errors.push({ code: 'RULE_GROUP_ID_MISSING', path: `${path}.id`, message: 'Rule group id is required' });
  const operator = typeof raw.operator === 'string' ? raw.operator.toUpperCase() : 'AND';
  if (!RULE_OPERATORS.has(operator)) {
    errors.push({ code: 'INVALID_RULE_OPERATOR', path: `${path}.operator`, message: `Unsupported rule group operator "${operator}"` });
  }
  const rulesRaw = Array.isArray(raw.rules) ? raw.rules : [];
  const rules: Record<string, any>[] = [];
  rulesRaw.forEach((item, index) => {
    const rulePath = `${path}.rules[${index}]`;
    if (!isPlainObject(item)) {
      errors.push({ code: 'INVALID_RULE', path: rulePath, message: 'Rule must be an object' });
      return;
    }
    if (Array.isArray(item.rules) || raw.rules?.[index]?.rules !== undefined) {
      const nested = sanitizeRuleGroup(item, rulePath, errors, depth + 1);
      if (nested) rules.push(nested);
      return;
    }
    const nodeId = typeof item.id === 'string' ? item.id.trim() : '';
    if (!nodeId) errors.push({ code: 'RULE_ID_MISSING', path: `${rulePath}.id`, message: 'Rule id is required' });
    const field = typeof item.field === 'string' ? item.field : '';
    if (!field) errors.push({ code: 'RULE_FIELD_MISSING', path: `${rulePath}.field`, message: 'Rule field is required' });
    const nodeOperator = typeof item.operator === 'string' ? item.operator.trim().toUpperCase() : '';
    if (!nodeOperator) errors.push({ code: 'RULE_OPERATOR_MISSING', path: `${rulePath}.operator`, message: 'Rule operator is required' });
    else if (!RULE_NODE_OPERATORS.has(nodeOperator)) {
      errors.push({
        code: 'RULE_OPERATOR_INVALID',
        path: `${rulePath}.operator`,
        message: `Unsupported rule operator "${nodeOperator}"`,
      });
    }
    const value = item.value;
    if (!['string', 'number', 'boolean'].includes(typeof value)) {
      errors.push({ code: 'INVALID_RULE_VALUE', path: `${rulePath}.value`, message: 'Rule value must be a string, number or boolean' });
    }
    const category = typeof item.category === 'string' ? item.category.toUpperCase() : '';
    if (!RULE_CATEGORIES.has(category)) {
      errors.push({ code: 'INVALID_RULE_CATEGORY', path: `${rulePath}.category`, message: `Unsupported rule category "${category}"` });
    } else if (nodeOperator && RULE_NODE_OPERATORS.has(nodeOperator)) {
      // Operator is valid; category/field combinations are validated by the shared runtime contract.
    }
    const node: Record<string, any> = {
      id: nodeId || `rule-${index + 1}`,
      field,
      operator: nodeOperator || item.operator,
      value,
      category: category || 'PRICE',
    };
    if (typeof item.label === 'string') node.label = item.label;
    rules.push(node);
  });

  const group: Record<string, any> = {
    id: id || `group-${depth}`,
    operator: RULE_OPERATORS.has(operator) ? operator : 'AND',
    rules,
  };
  if (typeof raw.enabled === 'boolean') group.enabled = raw.enabled;
  if (typeof raw.priority === 'number' && Number.isFinite(raw.priority)) group.priority = raw.priority;
  if (typeof raw.label === 'string') group.label = raw.label;
  return group;
}

function sanitizeRuleGroups(rawGroups: unknown, path: string, errors: CanonicalIssue[]): Record<string, any>[] {
  if (!Array.isArray(rawGroups)) return [];
  const groups: Record<string, any>[] = [];
  rawGroups.forEach((group, index) => {
    const normalized = sanitizeRuleGroup(group, `${path}[${index}]`, errors);
    if (normalized) groups.push(normalized);
  });
  return groups;
}

function sanitizeAdjustmentRule(
  raw: unknown,
  index: number,
  errors: CanonicalIssue[],
): Record<string, any> | null {
  const path = `definition.adjustmentRules[${index}]`;
  if (!isPlainObject(raw)) {
    errors.push({ code: 'INVALID_ADJUSTMENT_RULE', path, message: 'Adjustment rule must be an object' });
    return null;
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const type = typeof raw.type === 'string' ? raw.type.trim() : '';
  const action = typeof raw.action === 'string' ? raw.action.trim() : '';
  if (!id) errors.push({ code: 'ADJUSTMENT_ID_MISSING', path: `${path}.id`, message: 'Adjustment id is required' });
  if (!name) errors.push({ code: 'ADJUSTMENT_NAME_MISSING', path: `${path}.name`, message: 'Adjustment name is required' });
  if (!type) errors.push({ code: 'ADJUSTMENT_TYPE_MISSING', path: `${path}.type`, message: 'Adjustment type is required' });
  if (!action) errors.push({ code: 'ADJUSTMENT_ACTION_MISSING', path: `${path}.action`, message: 'Adjustment action is required' });
  else if (/^(AI$|AI_|LLM_)/i.test(action)) {
    errors.push({
      code: 'AI_RUNTIME_DECISION_PROHIBITED',
      path: `${path}.action`,
      message: 'AI adjustment actions are advisory-only and are not permitted in canonical strategy definitions (Kuber Alpha rejects runtime AI decisions).',
    });
  }

  const out: Record<string, any> = {
    id: id || `adj-${index + 1}`,
    name: name || `Adjustment ${index + 1}`,
    type: type || 'CUSTOM',
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    action: action || 'NO_OP',
  };
  const trigger = sanitizeRuleGroup(raw.trigger, `${path}.trigger`, errors);
  if (trigger) out.trigger = trigger;
  const conditions = sanitizeRuleGroup(raw.conditions, `${path}.conditions`, errors);
  if (conditions) out.conditions = conditions;
  if (isPlainObject(raw.actionParameters)) out.actionParameters = cloneJson(raw.actionParameters);
  if (typeof raw.priority === 'number' && Number.isFinite(raw.priority)) out.priority = raw.priority;
  if (typeof raw.maxExecutions === 'number' && Number.isFinite(raw.maxExecutions) && raw.maxExecutions >= 0) {
    out.maxExecutions = Math.round(raw.maxExecutions);
  }
  if (typeof raw.coolingPeriod === 'number' && Number.isFinite(raw.coolingPeriod) && raw.coolingPeriod >= 0) {
    out.coolingPeriod = raw.coolingPeriod;
  }
  if (Array.isArray(raw.dependencies)) out.dependencies = raw.dependencies.filter((x: unknown) => typeof x === 'string');
  if (typeof raw.executionOrder === 'number' && Number.isFinite(raw.executionOrder)) out.executionOrder = raw.executionOrder;
  if (typeof raw.description === 'string') out.description = raw.description;
  const target = typeof raw.target === 'string' ? raw.target.toUpperCase() : 'ENTIRE_PORTFOLIO';
  if (ADJUSTMENT_TARGETS.has(target)) out.target = target;
  if (Array.isArray(raw.targetLegIds)) {
    out.targetLegIds = raw.targetLegIds.filter((x: unknown) => typeof x === 'string');
  }
  return out;
}

function sanitizeRiskPolicy(raw: unknown, errors: CanonicalIssue[]): Record<string, any> | null {
  if (!isPlainObject(raw)) return null;
  const path = 'definition.riskPolicy';
  const out: Record<string, any> = { version: typeof raw.version === 'string' ? raw.version : '1.0' };

  const stopRaw = isPlainObject(raw.stopLoss) ? raw.stopLoss : {};
  const stop: Record<string, any> = {
    enabled: typeof stopRaw.enabled === 'boolean' ? stopRaw.enabled : false,
  };
  const num = (obj: Record<string, any>, key: string, target: Record<string, any>, min = 0) => {
    const n = finiteNumber(obj[key]);
    if (n !== null && n >= min) target[key] = n;
  };
  // Optional bounds: 0 in the builder model means "not configured". Omitting
  // them keeps the canonical semantics aligned with the Kuber Alpha runtime
  // (where presence of e.g. maxDeltaExposure=0 would be treated as a limit).
  const positive = (obj: Record<string, any>, key: string, target: Record<string, any>) => {
    const n = finiteNumber(obj[key]);
    if (n !== null && n > 0) target[key] = n;
  };
  num(stopRaw, 'maxLossAmount', stop);
  const pct = finiteNumber(stopRaw.maxLossPercent);
  if (pct !== null && pct >= 0 && pct <= 100) stop.maxLossPercent = pct;
  const pnlThreshold = finiteNumber(stopRaw.pnlThreshold);
  if (pnlThreshold !== null && pnlThreshold !== 0) stop.pnlThreshold = pnlThreshold;
  if (isPlainObject(stopRaw.triggerConditions)) {
    const cond = sanitizeRuleGroup(stopRaw.triggerConditions, `${path}.stopLoss.triggerConditions`, errors);
    if (cond) stop.triggerConditions = cond;
  }
  if (typeof stopRaw.priority === 'string') stop.priority = stopRaw.priority.toUpperCase();
  if (typeof stopRaw.exitAllPositions === 'boolean') stop.exitAllPositions = stopRaw.exitAllPositions;
  if (typeof stopRaw.requireExitConfirmation === 'boolean') stop.requireExitConfirmation = stopRaw.requireExitConfirmation;
  if (finiteNumber(stopRaw.exitConfirmationTimeoutSeconds) !== null) {
    stop.exitConfirmationTimeoutSeconds = Math.max(0, Math.round(finiteNumber(stopRaw.exitConfirmationTimeoutSeconds) as number));
  }
  if (typeof stopRaw.exitFailurePolicy === 'string') stop.exitFailurePolicy = stopRaw.exitFailurePolicy.toUpperCase();
  if (typeof stopRaw.safeExitPolicy === 'string') stop.safeExitPolicy = stopRaw.safeExitPolicy.toUpperCase();
  out.stopLoss = stop;

  const adjRaw = isPlainObject(raw.adjustment) ? raw.adjustment : {};
  const adj: Record<string, any> = {
    enabled: typeof adjRaw.enabled === 'boolean' ? adjRaw.enabled : false,
  };
  if (Array.isArray(adjRaw.permittedAdjustmentTypes)) {
    adj.permittedAdjustmentTypes = adjRaw.permittedAdjustmentTypes
      .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x: string) => x.trim());
  }
  if (isPlainObject(adjRaw.activationConditions)) {
    const cond = sanitizeRuleGroup(adjRaw.activationConditions, `${path}.adjustment.activationConditions`, errors);
    if (cond) adj.activationConditions = cond;
  }
  if (isPlainObject(adjRaw.prohibitedConditions)) {
    const cond = sanitizeRuleGroup(adjRaw.prohibitedConditions, `${path}.adjustment.prohibitedConditions`, errors);
    if (cond) adj.prohibitedConditions = cond;
  }
  num(adjRaw, 'adjustmentLossThreshold', adj);
  positive(adjRaw, 'deltaAdjustmentThreshold', adj);
  positive(adjRaw, 'maxDeltaExposure', adj);
  if (isPlainObject(adjRaw.permittedLossRange)) {
    const range: Record<string, any> = {};
    num(adjRaw.permittedLossRange, 'minLoss', range);
    num(adjRaw.permittedLossRange, 'maxLoss', range);
    if (Object.keys(range).length > 0) adj.permittedLossRange = range;
  }
  if (finiteNumber(adjRaw.maxAdjustmentCount) !== null) {
    adj.maxAdjustmentCount = Math.max(0, Math.round(finiteNumber(adjRaw.maxAdjustmentCount) as number));
  }
  if (isPlainObject(adjRaw.maxExposureAfterAdjustment)) {
    const after: Record<string, any> = {};
    positive(adjRaw.maxExposureAfterAdjustment, 'maxDeltaExposure', after);
    positive(adjRaw.maxExposureAfterAdjustment, 'maxNotional', after);
    if (Object.keys(after).length > 0) adj.maxExposureAfterAdjustment = after;
  }
  if (typeof adjRaw.postAdjustmentRiskValidation === 'boolean') {
    adj.postAdjustmentRiskValidation = adjRaw.postAdjustmentRiskValidation;
  }
  out.adjustment = adj;
  return out;
}

function mapRuntimeConfig(riskConfig: unknown): Record<string, any> | undefined {
  if (!isPlainObject(riskConfig)) return undefined;
  const rc: Record<string, any> = {};
  const setNumber = (key: string, value: unknown, positive = false) => {
    const n = finiteNumber(value);
    if (n === null) return;
    if (positive ? n > 0 : n >= 0) rc[key] = n;
  };
  setNumber('quantityMultiplier', riskConfig.quantityMultiplier, true);
  setNumber('capitalAllocation', riskConfig.capitalAllocation);
  if (typeof riskConfig.maxLots === 'number' && Number.isInteger(riskConfig.maxLots) && riskConfig.maxLots >= 1) {
    rc.maxLots = riskConfig.maxLots;
  }
  if (typeof riskConfig.maxOpenPositions === 'number' && Number.isInteger(riskConfig.maxOpenPositions) && riskConfig.maxOpenPositions >= 1) {
    rc.maxOpenPositions = riskConfig.maxOpenPositions;
  }
  setNumber('maxDailyLoss', riskConfig.maxDailyLoss, true);
  setNumber('maxCapital', riskConfig.maxCapital, true);
  setNumber('strategyStopLoss', riskConfig.strategyStopLoss ?? riskConfig.overallStopLoss, true);
  setNumber('overallTarget', riskConfig.overallTarget, true);
  setNumber('trailingStopLoss', riskConfig.trailingStopLoss, true);
  if (Array.isArray(riskConfig.allowedInstruments) && riskConfig.allowedInstruments.every((x: unknown) => typeof x === 'string')) {
    if (riskConfig.allowedInstruments.length > 0) rc.allowedInstruments = [...riskConfig.allowedInstruments];
  }
  if (isPlainObject(riskConfig.tradingWindow)) {
    const tw: Record<string, any> = {};
    if (typeof riskConfig.tradingWindow.start === 'string') tw.start = riskConfig.tradingWindow.start;
    if (typeof riskConfig.tradingWindow.end === 'string') tw.end = riskConfig.tradingWindow.end;
    if (Array.isArray(riskConfig.tradingWindow.days)) {
      const validDays = riskConfig.tradingWindow.days.filter((d: unknown) => typeof d === 'string');
      if (validDays.length > 0) tw.days = validDays;
    }
    if (Object.keys(tw).length > 0) rc.tradingWindow = tw;
  }
  if (isPlainObject(riskConfig.parameterValues)) rc.parameterValues = cloneJson(riskConfig.parameterValues);
  return Object.keys(rc).length > 0 ? rc : undefined;
}

export interface CanonicalExportInput {
  strategy: Record<string, any>;
  legs: Record<string, any>[];
  template?: { templateCode?: string | null; riskConfig?: unknown } | null;
  exportedBy?: string | null;
  now?: Date;
}

export interface CanonicalExportResult {
  envelope: CanonicalEnvelope | null;
  errors: CanonicalIssue[];
  warnings: CanonicalIssue[];
}

export function buildCanonicalEnvelope(input: CanonicalExportInput): CanonicalExportResult {
  const { strategy } = input;
  const legsInput = (input.legs ?? []).slice().sort((a, b) => Number(a.legNumber ?? 0) - Number(b.legNumber ?? 0));
  const errors: CanonicalIssue[] = [];
  const warnings: CanonicalIssue[] = [];
  const now = input.now ?? new Date();

  if (!strategy || typeof strategy.id !== 'string' || !strategy.id.trim()) {
    errors.push({ code: 'STRATEGY_ID_MISSING', path: 'definition.strategyId', message: 'Strategy id is required' });
  }
  const name = typeof strategy.name === 'string' ? strategy.name.trim() : '';
  if (!name) {
    errors.push({ code: 'STRATEGY_NAME_MISSING', path: 'definition.strategyName', message: 'Strategy name is required' });
  }
  const strategyVersion = typeof strategy.version === 'string' && strategy.version.trim()
    ? strategy.version.trim()
    : '1.0.0';

  const family = typeof strategy.family === 'string' ? strategy.family.trim() : '';
  if (family && !STRATEGY_FAMILIES.has(family)) {
    errors.push({ code: 'INVALID_FAMILY', path: 'definition.family', message: `Unsupported strategy family "${family}"` });
  }

  // ---- instrument ----
  const marketSelection = isPlainObject(strategy.marketSelection) ? strategy.marketSelection : {};
  const indices = Array.isArray(marketSelection.indices)
    ? marketSelection.indices.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0).map((x: string) => x.trim())
    : [];
  const stocks = Array.isArray(marketSelection.stocks)
    ? marketSelection.stocks.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0).map((x: string) => x.trim())
    : [];
  let underlying = typeof marketSelection.underlying === 'string' ? marketSelection.underlying.trim() : '';
  if (!underlying) {
    const candidates = [...indices, ...stocks];
    if (candidates.length === 1) underlying = candidates[0];
  }
  if (!underlying) {
    errors.push({
      code: 'INSTRUMENT_MISSING_OR_AMBIGUOUS',
      path: 'definition.instrument.underlying',
      message: 'Select exactly one underlying index/stock in marketSelection before exporting',
    });
  }
  const known = underlying ? KNOWN_INDEX_EXCHANGE[underlying.toUpperCase()] : undefined;
  const rawExchange = typeof marketSelection.exchange === 'string' ? marketSelection.exchange.toUpperCase() : '';
  const rawSegment = typeof marketSelection.segment === 'string' ? marketSelection.segment.toUpperCase() : '';
  const exchange = EXCHANGES.has(rawExchange) ? rawExchange : known?.exchange;
  const segment = SEGMENTS.has(rawSegment) ? rawSegment : known?.segment;
  if (!exchange || !SEGMENTS.has(segment ?? '')) {
    if (underlying) {
      errors.push({
        code: 'INSTRUMENT_EXCHANGE_SEGMENT_MISSING',
        path: 'definition.instrument',
        message: `Exchange/segment could not be determined for "${underlying}"; set marketSelection.exchange and marketSelection.segment`,
      });
    }
  }
  const marketExpiry = Array.isArray(marketSelection.expiry)
    ? marketSelection.expiry.find((e: unknown) => typeof e === 'string' && EXPIRY_TYPES.has(e.toUpperCase()))
    : undefined;
  const legExpiry = legsInput.find((l) => typeof l.expiry === 'string' && EXPIRY_TYPES.has(String(l.expiry).toUpperCase()))?.expiry;
  const expiryType = String(marketExpiry ?? legExpiry ?? 'WEEKLY').toUpperCase();
  const expiryDate = typeof marketSelection.expiryDate === 'string' && marketSelection.expiryDate.trim()
    ? marketSelection.expiryDate.trim()
    : null;

  // ---- legs ----
  const legs: Record<string, any>[] = [];
  legsInput.forEach((leg, index) => {
    const path = `definition.legs[${index}]`;
    const legNumber = positiveInt(leg.legNumber, index + 1);
    const action = typeof leg.action === 'string' ? leg.action.toUpperCase() : '';
    const side = typeof leg.side === 'string' ? leg.side.toUpperCase() : '';
    const strikeMethod = typeof leg.strikeMethod === 'string' ? leg.strikeMethod.toUpperCase() : '';
    if (!ACTIONS.has(action)) errors.push({ code: 'INVALID_LEG_ACTION', path: `${path}.action`, message: `Leg ${legNumber}: action must be BUY or SELL` });
    if (!SIDES.has(side)) errors.push({ code: 'INVALID_LEG_SIDE', path: `${path}.side`, message: `Leg ${legNumber}: side must be CE, PE or FUT` });
    if (!STRIKE_METHODS.has(strikeMethod)) errors.push({ code: 'INVALID_STRIKE_METHOD', path: `${path}.strikeMethod`, message: `Leg ${legNumber}: unsupported strike method "${strikeMethod}"` });
    const legExpiryType = typeof leg.expiry === 'string' && EXPIRY_TYPES.has(leg.expiry.toUpperCase()) ? leg.expiry.toUpperCase() : expiryType;
    const quantity = positiveInt(leg.quantity, 1);
    const lotRatio = nonNegative(leg.lotRatio, 1);
    const explicitStrikeInput = finiteNumber((leg as any).strikePrice);
    const fixedPriceInput = finiteNumber(leg.fixedPrice);
    // Fixed-price legs carry an explicit strike target; export it as
    // strikePrice (missing/invalid values still fail closed to null → the
    // shared static compatibility check flags the gap instead of inventing).
    const exportedStrikePrice =
      explicitStrikeInput !== null && explicitStrikeInput > 0
        ? explicitStrikeInput
        : strikeMethod === 'FIXED_PRICE' && fixedPriceInput !== null && fixedPriceInput > 0
          ? fixedPriceInput
          : null;
    const out: Record<string, any> = {
      legNumber,
      action: ACTIONS.has(action) ? action : 'BUY',
      side: SIDES.has(side) ? side : 'CE',
      strikeMethod: STRIKE_METHODS.has(strikeMethod) ? strikeMethod : 'ATM',
      strikeDistance: nonNegative(leg.strikeDistance, 0),
      strikePrice: exportedStrikePrice,
      expiry: legExpiryType,
      expiryDate: null,
      quantity,
      lotRatio,
      lotSize: null,
      enabled: typeof leg.enabled === 'boolean' ? leg.enabled : true,
      hedgeEnabled: typeof leg.hedgeEnabled === 'boolean' ? leg.hedgeEnabled : false,
      adjustmentAllowed: typeof leg.adjustmentAllowed === 'boolean' ? leg.adjustmentAllowed : true,
      independentStop: typeof leg.independentStop === 'boolean' ? leg.independentStop : false,
      independentExit: typeof leg.independentExit === 'boolean' ? leg.independentExit : false,
      strikeParameters: {
        delta: finiteNumber(leg.delta),
        premium: finiteNumber(leg.premium),
        probability: finiteNumber(leg.probability),
        expectedMove: typeof leg.expectedMove === 'boolean' ? leg.expectedMove : false,
        fixedPrice: finiteNumber(leg.fixedPrice),
        targetCredit: finiteNumber(leg.targetCredit),
        aiEnabled: typeof leg.aiEnabled === 'boolean' ? leg.aiEnabled : false,
      },
      stopLoss: {
        stopType: typeof leg.stopType === 'string' ? leg.stopType : null,
        stopValue: finiteNumber(leg.stopValue),
        emergencyStop: finiteNumber(leg.emergencyStop),
        trailingStop: finiteNumber(leg.trailingStop),
      },
      exit: {
        exitType: typeof leg.exitType === 'string' ? leg.exitType : null,
        exitValue: finiteNumber(leg.exitValue),
        exitPercentage: finiteNumber(leg.exitPercentage),
        timeExit: finiteNumber(leg.timeExit) !== null ? Math.round(finiteNumber(leg.timeExit) as number) : null,
      },
    };
    legs.push(out);
  });
  if (legs.length === 0) {
    errors.push({ code: 'STRATEGY_LEGS_REQUIRED', path: 'definition.legs', message: 'At least one strategy leg is required' });
  }
  if (legs.length > 0 && !legs.some((l) => l.enabled)) {
    errors.push({ code: 'STRATEGY_ENABLED_LEG_REQUIRED', path: 'definition.legs', message: 'At least one enabled leg is required' });
  }
  const legNumbers = legs.map((l) => l.legNumber);
  if (new Set(legNumbers).size !== legNumbers.length) {
    errors.push({ code: 'DUPLICATE_LEG_NUMBER', path: 'definition.legs', message: 'Leg numbers must be unique' });
  }

  // ---- quantityAndLots ----
  const position = isPlainObject(strategy.positionSizing) ? strategy.positionSizing : {};
  const unit = typeof position.unit === 'string' && POSITION_UNITS.has(position.unit.toUpperCase())
    ? position.unit.toUpperCase()
    : 'LOTS';
  const quantityAndLots: Record<string, any> = {
    unit,
    value: nonNegative(position.value, 1),
    minLots: positiveInt(position.minLots, 1),
    maxLots: positiveInt(position.maxLots, 1),
    multiplier: nonNegative(position.multiplier, 1),
    maxPosition: nonNegative(position.maxPosition, 0),
    confidenceMultiplier: typeof position.confidenceMultiplier === 'boolean' ? position.confidenceMultiplier : false,
  };

  // ---- entryConditions ----
  const entryRules = isPlainObject(strategy.entryRules) ? strategy.entryRules : {};
  const entryGroups = sanitizeRuleGroups(entryRules.groups, 'definition.entryConditions.groups', errors);
  const entryConditions: Record<string, any> = {
    groups: entryGroups,
    maxRules: typeof entryRules.maxRules === 'number' && Number.isFinite(entryRules.maxRules)
      ? Math.max(0, Math.round(entryRules.maxRules))
      : 10,
  };

  // ---- exitConditions ----
  const exitConfig = isPlainObject(strategy.exitConfig) ? strategy.exitConfig : {};
  const exitTypeRaw = typeof exitConfig.type === 'string' ? exitConfig.type.toUpperCase() : 'TARGET_POINTS';
  if (!EXIT_TYPES.has(exitTypeRaw)) {
    errors.push({ code: 'INVALID_EXIT_TYPE', path: 'definition.exitConditions.type', message: `Unsupported exit type "${exitTypeRaw}"` });
  }
  const exitTargetRaw = typeof exitConfig.target === 'string' ? exitConfig.target.toUpperCase() : 'ENTIRE_PORTFOLIO';
  const partialExit = Array.isArray(exitConfig.partialExit)
    ? exitConfig.partialExit
        .filter((p: unknown) => isPlainObject(p))
        .map((p: any) => ({
          percentage: Math.min(100, nonNegative(p.percentage, 0)),
          target: nonNegative(p.target, 0),
        }))
    : [];
  const exitConditions: Record<string, any> = {
    type: EXIT_TYPES.has(exitTypeRaw) ? exitTypeRaw : 'TARGET_POINTS',
    enabled: typeof exitConfig.enabled === 'boolean' ? exitConfig.enabled : false,
    value: nonNegative(exitConfig.value, 0),
    percentage: Math.min(100, nonNegative(exitConfig.percentage, 100)),
    trailingActivation: nonNegative(exitConfig.trailingActivation, 0),
    trailDistance: nonNegative(exitConfig.trailDistance, 0),
    partialExit,
    timeExit: nonNegative(exitConfig.timeExit, 0),
    target: ADJUSTMENT_TARGETS.has(exitTargetRaw) ? exitTargetRaw : 'ENTIRE_PORTFOLIO',
    targetLegIds: Array.isArray(exitConfig.targetLegIds)
      ? exitConfig.targetLegIds.filter((x: unknown) => typeof x === 'string')
      : [],
    parameters: isPlainObject(exitConfig.parameters) ? cloneJson(exitConfig.parameters) : {},
  };

  // ---- stopLoss / target / trailing ----
  const stopConfig = isPlainObject(strategy.stopLossConfig) ? strategy.stopLossConfig : {};
  const stopType = typeof stopConfig.type === 'string' && stopConfig.type.trim() ? stopConfig.type.trim() : 'COMBINED_PREMIUM';
  const conditionalStop = sanitizeRuleGroup(
    stopConfig.conditionalStop,
    'definition.stopLoss.conditionalStop',
    errors,
  );
  const stopLoss: Record<string, any> = {
    type: stopType,
    enabled: typeof stopConfig.enabled === 'boolean' ? stopConfig.enabled : false,
    value: nonNegative(stopConfig.value, 0),
    initialStop: nonNegative(stopConfig.initialStop, 0),
    trailingStop: nonNegative(stopConfig.trailingStop, 0),
    timeBasedStop: nonNegative(stopConfig.timeBasedStop, 0),
    adaptiveStop: typeof stopConfig.adaptiveStop === 'boolean' ? stopConfig.adaptiveStop : false,
    conditionalStop,
    emergencyStop: nonNegative(stopConfig.emergencyStop, 0),
    parameters: isPlainObject(stopConfig.parameters) ? cloneJson(stopConfig.parameters) : {},
  };

  const targetTypes = new Set(['TARGET_POINTS', 'TARGET_PERCENT', 'PREMIUM', 'TRAILING', 'PARTIAL']);
  const target: Record<string, any> = {
    enabled: Boolean(exitConditions.enabled) && targetTypes.has(exitConditions.type),
    type: exitConditions.type,
    value: exitConditions.value,
    percentage: exitConditions.percentage,
  };
  const trailingDistance = stopLoss.trailingStop > 0 ? stopLoss.trailingStop : exitConditions.trailDistance;
  const trailingEnabled = trailingDistance > 0 || (exitConditions.type === 'TRAILING' && exitConditions.enabled);
  const trailingStopLoss: Record<string, any> = {
    enabled: trailingEnabled,
    activation: nonNegative(exitConditions.trailingActivation, 0),
    distance: nonNegative(trailingDistance, 0),
    unit: 'POINTS',
  };

  // ---- reentryConditions (currently no dedicated builder block; explicit default) ----
  const reentryConditions: Record<string, any> = {
    enabled: false,
    maxReentry: 0,
    cooldownSeconds: 0,
    conditions: null,
    parameters: {},
  };

  // ---- adjustmentRules ----
  const adjustmentRules: Record<string, any>[] = [];
  (Array.isArray(strategy.adjustments) ? strategy.adjustments : []).forEach((raw: unknown, index: number) => {
    const normalized = sanitizeAdjustmentRule(raw, index, errors);
    if (normalized) adjustmentRules.push(normalized);
  });

  // ---- strategy-specific risk management & adjustment policy ----
  const rawRiskPolicy = isPlainObject(strategy.riskPolicy)
    ? strategy.riskPolicy
    : (isPlainObject(stopConfig.riskPolicy) ? stopConfig.riskPolicy : null);
  const riskPolicy = sanitizeRiskPolicy(rawRiskPolicy, errors);

  // ---- Master Risk Governance — mandatory seven-field versioned contract (v1.0) ----
  const riskGovernance = isPlainObject(strategy.riskGovernance)
    ? cloneJson(strategy.riskGovernance)
    : undefined;

  // ---- Kavach adjustment plan (definition.adjustmentPlan, additive optional) ----
  const rawAdjustmentPlan = strategy.adjustmentPlan;
  let adjustmentPlan: Record<string, any> | undefined;
  if (rawAdjustmentPlan !== null && rawAdjustmentPlan !== undefined) {
    const planResult = validateAdjustmentPlan(rawAdjustmentPlan, {
      riskPolicy: rawRiskPolicy,
      underlying: underlying || null,
      enforceRiskPolicy: true,
    });
    for (const issue of planResult.errors) {
      const suffix = issue.path ? `.${issue.path}` : '';
      errors.push({
        code: issue.code,
        path: `definition.adjustmentPlan${suffix}`,
        message: issue.message,
      });
    }
    if (planResult.valid && planResult.normalized) {
      adjustmentPlan = withComputedAdjustmentMetadata(planResult.normalized);
    }
  }

  // ---- riskParameters ----
  const portfolio = isPlainObject(strategy.portfolioRules) ? strategy.portfolioRules : {};
  const disableRules = sanitizeRuleGroup(
    portfolio.strategyDisableRules,
    'definition.riskParameters.strategyDisableRules',
    errors,
  );
  const riskParameters: Record<string, any> = {
    maxMargin: nonNegative(portfolio.maxMargin, 0),
    maxCapital: nonNegative(portfolio.maxCapital, 0),
    maxDelta: finiteNumber(portfolio.maxDelta) ?? 0,
    maxGamma: finiteNumber(portfolio.maxGamma) ?? 0,
    maxVega: finiteNumber(portfolio.maxVega) ?? 0,
    maxTheta: finiteNumber(portfolio.maxTheta) ?? 0,
    maxTrades: positiveInt(portfolio.maxTrades, 0),
    maxPositions: positiveInt(portfolio.maxPositions, 0),
    maxCorrelation: nonNegative(portfolio.maxCorrelation, 0),
    circuitBreaker: nonNegative(portfolio.circuitBreaker, 0),
    strategyDisableRules: disableRules,
  };

  // ---- executionParameters ----
  const templateRisk = isPlainObject(input.template?.riskConfig) ? input.template!.riskConfig as Record<string, any> : {};
  const policy = isPlainObject(templateRisk.executionPolicy) ? templateRisk.executionPolicy : {};
  const defaultOrderTypeRaw = typeof policy.defaultOrderType === 'string' ? policy.defaultOrderType.toUpperCase() : null;
  const executionParameters: Record<string, any> = {
    productType: 'MIS',
    tradeType: 'INTRADAY',
    defaultOrderType: defaultOrderTypeRaw === 'MARKET' || defaultOrderTypeRaw === 'LIMIT' ? defaultOrderTypeRaw : null,
    maxSlippage: null,
  };

  // ---- marketConditions ----
  const tradingHours = isPlainObject(marketSelection.tradingHours) ? marketSelection.tradingHours : null;
  const selection: Record<string, any> = {
    indices,
    stocks,
    expiry: Array.isArray(marketSelection.expiry)
      ? marketSelection.expiry
          .filter((e: unknown): e is string => typeof e === 'string' && EXPIRY_TYPES.has(e.toUpperCase()))
          .map((e: string) => e.toUpperCase())
      : [],
  };
  if (tradingHours && typeof tradingHours.start === 'string' && typeof tradingHours.end === 'string') {
    selection.tradingHours = { start: tradingHours.start, end: tradingHours.end };
  }
  if (Array.isArray(marketSelection.customSessions)) {
    selection.customSessions = marketSelection.customSessions
      .filter((x: unknown) => isPlainObject(x))
      .map((x: any) => cloneJson(x));
  }
  const marketConditions: Record<string, any> = {
    selection,
    eligibilityRules: Array.isArray(strategy.eligibility)
      ? strategy.eligibility.filter((x: unknown) => isPlainObject(x)).map((x: any) => cloneJson(x))
      : [],
  };

  // ---- userConfigurableParameters ----
  const stopDefault = stopLoss.enabled && stopLoss.value > 0 ? stopLoss.value : null;
  const userConfigurableParameters: Record<string, any>[] = [
    {
      key: 'quantityMultiplier',
      label: 'Quantity multiplier',
      type: 'NUMBER',
      defaultValue: quantityAndLots.multiplier,
      min: 0.1,
      max: null,
      description: 'Scales lots at deployment',
      overridableAtRuntime: true,
    },
    {
      key: 'capitalAllocation',
      label: 'Capital allocation',
      type: 'NUMBER',
      defaultValue: null,
      min: 0,
      max: null,
      description: 'Capital allocated to this strategy',
      overridableAtRuntime: true,
    },
    {
      key: 'maxLots',
      label: 'Maximum lots',
      type: 'INTEGER',
      defaultValue: quantityAndLots.maxLots,
      min: 1,
      max: null,
      description: 'Maximum lots per entry',
      overridableAtRuntime: true,
    },
    {
      key: 'maxOpenPositions',
      label: 'Maximum open positions',
      type: 'INTEGER',
      defaultValue: Math.max(1, riskParameters.maxPositions),
      min: 1,
      max: null,
      description: 'Maximum concurrent open positions',
      overridableAtRuntime: true,
    },
    {
      key: 'maxDailyLoss',
      label: 'Maximum daily loss',
      type: 'NUMBER',
      defaultValue: null,
      min: 1,
      max: null,
      description: 'Strategy-level daily loss limit',
      overridableAtRuntime: true,
    },
    {
      key: 'strategyStopLoss',
      label: 'Strategy stop loss',
      type: 'NUMBER',
      defaultValue: stopDefault,
      min: 1,
      max: null,
      description: 'Strategy-level stop loss amount',
      overridableAtRuntime: true,
    },
  ];

  // ---- risk control requirement ----
  const runtimeConfig = mapRuntimeConfig(templateRisk);
  const hasDefinitionControl =
    (stopLoss.enabled && stopLoss.value > 0) ||
    (target.enabled && (target.value > 0 || target.percentage > 0)) ||
    riskParameters.maxCapital > 0 ||
    riskParameters.maxMargin > 0;
  const hasRuntimeControl = Boolean(
    runtimeConfig &&
      ((runtimeConfig.maxDailyLoss ?? 0) > 0 ||
        (runtimeConfig.strategyStopLoss ?? 0) > 0 ||
        (runtimeConfig.maxCapital ?? 0) > 0 ||
        (runtimeConfig.overallTarget ?? 0) > 0),
  );
  if (!hasDefinitionControl && !hasRuntimeControl) {
    errors.push({
      code: 'STRATEGY_RISK_CONTROL_REQUIRED',
      path: 'definition.stopLoss',
      message: 'At least one risk control (stop loss, target, max capital/margin or runtime risk limit) is required',
    });
  }

  // ---- source / metadata ----
  const creationMode = typeof strategy.creationMode === 'string' && CREATION_MODES.has(strategy.creationMode)
    ? strategy.creationMode
    : undefined;
  // Canonical identity must be deterministic: the same saved strategy version must always
  // produce the same definition hash and snapshotHash. Use the strategy's own persisted
  // timestamp (not wall-clock export time / operator identity), otherwise every export
  // changes snapshotHash, duplicates sync outbox rows and triggers false version conflicts
  // in Kuber Alpha. Export provenance is recorded by API logs/audit, not inside signed content.
  const rawSourceDate = strategy.updatedAt ?? strategy.createdAt;
  const parsedSourceDate = rawSourceDate instanceof Date
    ? rawSourceDate
    : typeof rawSourceDate === 'string' || typeof rawSourceDate === 'number'
      ? new Date(rawSourceDate)
      : null;
  const exportedAt = parsedSourceDate && Number.isFinite(parsedSourceDate.getTime())
    ? parsedSourceDate.toISOString()
    : now.toISOString();
  const source: Record<string, any> = {
    system: 'STRATEGY_FACTORY',
    sourceTemplateCode: typeof input.template?.templateCode === 'string' && input.template.templateCode
      ? input.template.templateCode
      : null,
    exportedAt,
  };
  if (creationMode) source.creationMode = creationMode;
  // Universal connectivity provenance: Screener -> Strategy Factory -> Kuber Alpha.
  const provenance = isPlainObject(strategy.provenance) ? cloneJson(strategy.provenance) : undefined;
  if (provenance) source.provenance = provenance;

  const definition: Record<string, any> = {
    strategyId: String(strategy.id ?? ''),
    strategyFactoryId: String(strategy.id ?? ''),
    strategyName: name,
    strategyDescription: typeof strategy.description === 'string' && strategy.description.length > 0
      ? strategy.description
      : null,
    strategyVersion,
    family: family && STRATEGY_FAMILIES.has(family) ? family : 'CUSTOM',
    category: typeof strategy.category === 'string' ? strategy.category : null,
    riskProfile: typeof strategy.riskProfile === 'string' ? strategy.riskProfile : null,
    objective: typeof strategy.objective === 'string' ? strategy.objective : null,
    tags: Array.isArray(strategy.tags) ? strategy.tags.filter((t: unknown) => typeof t === 'string') : [],
    instrument: {
      underlying: underlying || '',
      exchange: EXCHANGES.has(exchange ?? '') ? exchange : 'NSE',
      segment: SEGMENTS.has(segment ?? '') ? segment : 'FO',
      expiryConfiguration: {
        expiryType,
        expiryDate,
        rollRule: null,
      },
    },
    legs,
    quantityAndLots,
    entryConditions,
    exitConditions,
    stopLoss,
    target,
    trailingStopLoss,
    reentryConditions,
    adjustmentRules,
    ...(riskPolicy ? { riskPolicy } : {}),
    ...(riskGovernance ? { riskGovernance } : {}),
    ...(adjustmentPlan ? { adjustmentPlan } : {}),
    riskParameters,
    executionParameters,
    marketConditions,
    userConfigurableParameters,
    authoringStatus: typeof strategy.status === 'string' && strategy.status.trim() ? strategy.status.trim() : 'DRAFT',
    createdAt: isoOrNow(strategy.createdAt),
    updatedAt: isoOrNow(strategy.updatedAt),
    source,
    sourceBlobs: cloneJson({
      marketSelection: strategy.marketSelection ?? null,
      eligibility: strategy.eligibility ?? [],
      entryRules: strategy.entryRules ?? null,
      strikeConfig: strategy.strikeConfig ?? null,
      hedgeConfig: strategy.hedgeConfig ?? null,
      positionSizing: strategy.positionSizing ?? null,
      adjustments: strategy.adjustments ?? [],
      riskPolicy: rawRiskPolicy ?? null,
      riskGovernance: strategy.riskGovernance ?? null,
      provenance: strategy.provenance ?? null,
      adjustmentPlan: rawAdjustmentPlan ?? null,
      stopLossConfig: strategy.stopLossConfig ?? null,
      exitConfig: strategy.exitConfig ?? null,
      portfolioRules: strategy.portfolioRules ?? null,
      journalConfig: strategy.journalConfig ?? null,
      legRelationship: strategy.legRelationship ?? null,
      widthConfig: strategy.widthConfig ?? null,
    }),
  };

  if (errors.length > 0) {
    return { envelope: null, errors, warnings };
  }

  const envelope: CanonicalEnvelope = {
    schemaVersion: CANONICAL_SCHEMA_VERSION,
    documentType: CANONICAL_DOCUMENT_TYPE,
    snapshotHash: canonicalSnapshotHash(definition),
    definition,
  };
  if (runtimeConfig) envelope.runtimeConfig = runtimeConfig;
  return { envelope, errors, warnings };
}
