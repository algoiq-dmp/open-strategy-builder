import {
  CANONICAL_DOCUMENT_TYPE,
  canonicalSnapshotHash,
  canonicalJson,
} from '../strategies/canonical-strategy';
import { FailureKnowledgebase, findTextQualityIssues, loadFailureKnowledgebase } from './knowledgebase';

/**
 * Strategy Factory <-> Kuber Alpha canonical compatibility contract checks.
 *
 * These checks are derived from verified historical failures in
 * KUBER_ALPHA_FAILURE_KNOWLEDGEBASE. They are intentionally stricter than the
 * exporter so that an invalid/unsafe strategy is rejected pre-deployment even
 * if it somehow reached the import stage.
 */

export type CheckStatus = 'PASS' | 'FAIL' | 'WARN' | 'SKIP' | 'SIMULATED_PASS' | 'BLOCKED';

export interface CompatCheck {
  id: string;
  title: string;
  category: string;
  status: CheckStatus;
  message: string;
  details?: string[];
}

export interface CompatIssue {
  code: string;
  path: string;
  message: string;
  severity: 'ERROR' | 'WARNING';
}

export interface CompatibilityResult {
  ok: boolean;
  checks: CompatCheck[];
  issues: CompatIssue[];
  errors: string[];
  warnings: string[];
  derivedFromKnowledgebase: {
    name: string;
    version: string;
    totalErrors: number;
    preventiveChecks: string[];
  };
}

const CANONICAL_ENVELOPE_KEYS = new Set(['schemaVersion', 'documentType', 'snapshotHash', 'definition', 'runtimeConfig']);
const SCHEMA_VERSION_PATTERN = /^1\.[0-9]+$/;
const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/;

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
const RULE_OPERATORS = new Set(['AND', 'OR', 'NOT']);
const RULE_CATEGORIES = new Set(['PRICE', 'TIME', 'PREMIUM', 'GREEKS', 'PROBABILITY', 'INDICATOR', 'VOLATILITY']);
const EXCHANGES = new Set(['NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'CDS']);
const SEGMENTS = new Set(['FO', 'CM', 'CD', 'IX']);
const KNOWN_INDEX_EXCHANGE: Record<string, { exchange: string; segment: string }> = {
  NIFTY: { exchange: 'NSE', segment: 'FO' },
  BANKNIFTY: { exchange: 'NSE', segment: 'FO' },
  FINNIFTY: { exchange: 'NSE', segment: 'FO' },
  MIDCPNIFTY: { exchange: 'NSE', segment: 'FO' },
  SENSEX: { exchange: 'BSE', segment: 'FO' },
  BANKEX: { exchange: 'BSE', segment: 'FO' },
};

/** Kuber Alpha runtime config allowlist (mirrors StrategyRuntimeConfigService.AllowedKeys). */
export const RUNTIME_CONFIG_ALLOWED_KEYS = new Set([
  'quantityMultiplier', 'capitalAllocation', 'maxLots', 'maxOpenPositions', 'maxDailyLoss',
  'maxCapital', 'strategyStopLoss', 'overallTarget', 'trailingStopLoss',
  'allowedInstruments', 'tradingWindow', 'parameterValues',
]);
export const RUNTIME_CONFIG_POSITIVE_KEYS = new Set([
  'quantityMultiplier', 'maxLots', 'maxOpenPositions', 'maxDailyLoss', 'maxCapital',
  'strategyStopLoss', 'overallTarget', 'trailingStopLoss',
]);
export const RUNTIME_CONFIG_POSITIVE_INTEGER_KEYS = new Set(['maxLots', 'maxOpenPositions']);

/** Kuber Alpha RMS defaults (appsettings ControlPlane + NIFTY FO lot size 75). */
export const KA_RMS_HARD_CAPS = {
  maxOrderQty: 1800,
  maxOpenOrdersPerAccount: 50,
  maxOpenPositionsPerAccount: 20,
  maxDailyLossLimit: 100000,
  niftyLotSize: 75,
  maxLotsForHardQtyCap: Math.floor(1800 / 75),
};

export const SUPPORTED_ADJUSTMENT_ACTIONS = new Set([
  'SHIFT_ATM', 'ROLL_STRIKE', 'ROLL_EXPIRY', 'TIGHTEN_STOP', 'TRAIL_STOP',
  'ADD_HEDGE', 'REHEDGE', 'EXIT_LEG', 'EXIT_STRATEGY', 'SCALE_OUT', 'SCALE_IN',
  'CONVERT_SPREAD', 'RECENTER', 'EXIT_ALL', 'CLOSE_ALL', 'SQUAREOFF', 'NO_OP',
]);

/**
 * Mirror of Kuber Alpha's CanonicalRuntimeSupport matrix (Phase 4 canonical
 * rule runtime). A strategy must stay inside this matrix to be executable by
 * the generic canonical evaluator; otherwise lifecycle validation rejects it
 * (RUNTIME_UNSUPPORTED_*).
 */
export const KA_RUNTIME_SUPPORT = {
  fields: new Set([
    'price', 'underlyingPrice', 'ltp', 'open', 'high', 'low', 'close',
    'time', 'day_of_week', 'days_to_expiry',
    'option_premium', 'premium_pct', 'iv_percentile',
    'delta', 'gamma', 'theta', 'vega',
    'rsi', 'ema', 'sma', 'macd', 'bb_upper', 'bb_lower',
    'iv', 'hv', 'iv_hv_ratio', 'atr',
  ]),
  operators: new Set(['>', '<', '>=', '<=', '==', '!=', 'CROSSES_ABOVE', 'CROSSES_BELOW', 'BETWEEN']),
  stopTypes: new Set(['COMBINED_PREMIUM', 'PORTFOLIO', 'EMERGENCY']),
  exitTypes: new Set(['TARGET_POINTS', 'TARGET_PERCENT', 'PREMIUM', 'TIME', 'TRAILING', 'PARTIAL']),
  adjustmentActions: new Set(['EXIT_ALL', 'CLOSE_ALL', 'SQUAREOFF', 'TIGHTEN_STOP']),
  relativeStrikeMethods: new Set(['ATM', 'OTM', 'ITM']),
};

function isObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function walkStrings(node: unknown, visit: (key: string, value: unknown, path: string) => void, currentPath = 'definition') {
  if (Array.isArray(node)) {
    node.forEach((item, index) => walkStrings(item, visit, `${currentPath}[${index}]`));
    return;
  }
  if (isObject(node)) {
    for (const [key, child] of Object.entries(node)) {
      visit(key, child, `${currentPath}.${key}`);
      walkStrings(child, visit, `${currentPath}.${key}`);
    }
  }
}

interface RuleBudgetResult {
  errors: string[];
  nodeCount: number;
  maxDepth: number;
  ruleCount: number;
}

function inspectRuleGroups(groupsRaw: unknown, path: string): RuleBudgetResult {
  const errors: string[] = [];
  let nodeCount = 0;
  let maxDepth = 0;
  let ruleCount = 0;
  const groupIds = new Set<string>();
  const ruleIds = new Set<string>();

  const visitGroup = (raw: unknown, currentPath: string, depth: number) => {
    if (!isObject(raw)) {
      errors.push(`${currentPath}: rule group must be an object`);
      return;
    }
    nodeCount += 1;
    maxDepth = Math.max(maxDepth, depth);
    if (depth > 10) errors.push(`${currentPath}: rule nesting exceeds 10 levels`);
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id) errors.push(`${currentPath}.id: rule group id is required`);
    else if (groupIds.has(id)) errors.push(`${currentPath}.id: duplicate rule group id ${id}`);
    else groupIds.add(id);
    const operator = typeof raw.operator === 'string' ? raw.operator.toUpperCase() : '';
    if (!RULE_OPERATORS.has(operator)) errors.push(`${currentPath}.operator: must be AND, OR or NOT`);
    const rules = Array.isArray(raw.rules) ? raw.rules : null;
    if (!rules) errors.push(`${currentPath}.rules: must be an array`);
    (rules ?? []).forEach((item: unknown, index: number) => {
      const itemPath = `${currentPath}.rules[${index}]`;
      if (!isObject(item)) {
        errors.push(`${itemPath}: rule or group must be an object`);
        return;
      }
      if (Array.isArray(item.rules)) {
        visitGroup(item, itemPath, depth + 1);
        return;
      }
      ruleCount += 1;
      nodeCount += 1;
      const ruleId = typeof item.id === 'string' ? item.id.trim() : '';
      if (!ruleId) errors.push(`${itemPath}.id: rule id is required`);
      else if (ruleIds.has(ruleId)) errors.push(`${itemPath}.id: duplicate rule id ${ruleId}`);
      else ruleIds.add(ruleId);
      if (typeof item.field !== 'string' || !item.field.trim()) errors.push(`${itemPath}.field: rule field is required`);
      if (typeof item.operator !== 'string' || !item.operator.trim()) errors.push(`${itemPath}.operator: rule operator is required`);
      if (!['string', 'number', 'boolean'].includes(typeof item.value)) {
        errors.push(`${itemPath}.value: must be string, number or boolean`);
      }
      if (typeof item.category !== 'string' || !RULE_CATEGORIES.has(item.category.toUpperCase())) {
        errors.push(`${itemPath}.category: unsupported category "${item.category}"`);
      }
    });
  };

  if (groupsRaw === null || groupsRaw === undefined) return { errors: [], nodeCount: 0, maxDepth: 0, ruleCount: 0 };
  if (!Array.isArray(groupsRaw)) {
    errors.push(`${path}: must be an array`);
    return { errors, nodeCount, maxDepth, ruleCount };
  }
  groupsRaw.forEach((group, index) => visitGroup(group, `${path}[${index}]`, 1));
  if (nodeCount > 512) errors.push(`${path}: node budget exceeded (${nodeCount} > 512)`);
  if (ruleCount > 512) errors.push(`${path}: rule budget exceeded (${ruleCount} > 512)`);
  return { errors, nodeCount, maxDepth, ruleCount };
}

export interface CompatibilityOptions {
  knowledgebase?: FailureKnowledgebase;
}

export function validateCanonicalCompatibility(
  envelope: unknown,
  options: CompatibilityOptions = {},
): CompatibilityResult {
  const kb = options.knowledgebase ?? loadFailureKnowledgebase();
  const checks: CompatCheck[] = [];
  const issues: CompatIssue[] = [];

  const addIssue = (code: string, path: string, message: string, severity: 'ERROR' | 'WARNING' = 'ERROR') => {
    issues.push({ code, path, message, severity });
  };
  const addCheck = (
    id: string,
    title: string,
    category: string,
    errors: string[],
    warnings: string[] = [],
    skipReason?: string,
  ) => {
    if (skipReason) {
      checks.push({ id, title, category, status: 'SKIP', message: skipReason });
      return;
    }
    if (errors.length > 0) {
      checks.push({ id, title, category, status: 'FAIL', message: errors[0], details: errors.slice(0, 25) });
    } else if (warnings.length > 0) {
      checks.push({ id, title, category, status: 'WARN', message: warnings[0], details: warnings.slice(0, 25) });
    } else {
      checks.push({ id, title, category, status: 'PASS', message: 'OK' });
    }
  };

  // ---------- 1. Canonical envelope / legacy wrapper rejection ----------
  const envelopeErrors: string[] = [];
  const envelopeWarnings: string[] = [];
  if (!isObject(envelope)) {
    envelopeErrors.push('envelope: must be an object');
  } else {
    for (const key of Object.keys(envelope)) {
      if (!CANONICAL_ENVELOPE_KEYS.has(key)) envelopeErrors.push(`envelope.${key}: unexpected top-level property`);
    }
    if (typeof envelope.schemaVersion !== 'string' || !SCHEMA_VERSION_PATTERN.test(envelope.schemaVersion)) {
      envelopeErrors.push('envelope.schemaVersion: must match 1.x');
    }
    if (envelope.documentType !== CANONICAL_DOCUMENT_TYPE) {
      envelopeErrors.push(`envelope.documentType: must be ${CANONICAL_DOCUMENT_TYPE}`);
    }
    if (!isObject(envelope.definition)) envelopeErrors.push('envelope.definition: must be an object');
    // Legacy evaluator wrapper detection (KA-ERR-003).
    const forbiddenWrapperKeys = ['evaluator', 'parameters', 'factoryPayload'];
    for (const key of forbiddenWrapperKeys) {
      if (key in envelope) envelopeErrors.push(`envelope.${key}: legacy import wrapper is not allowed; export canonical envelope`);
      if (isObject(envelope.definition) && key in envelope.definition) {
        envelopeErrors.push(`envelope.definition.${key}: legacy import wrapper is not allowed`);
      }
    }
  }
  envelopeErrors.forEach((message) => addIssue('ENVELOPE_SCHEMA_VERSION', 'envelope', message));
  addCheck(
    'ENVELOPE_SCHEMA_VERSION',
    'Canonical envelope schema + no legacy import wrapper',
    'SCHEMA_COMPATIBILITY',
    envelopeErrors,
    envelopeWarnings,
  );

  const definition: Record<string, any> = isObject(envelope) && isObject(envelope.definition) ? envelope.definition : {};

  // ---------- 2. Snapshot hash integrity (independent recompute) ----------
  const hashErrors: string[] = [];
  if (!isObject(envelope)) {
    hashErrors.push('envelope missing');
  } else {
    if (typeof envelope.snapshotHash !== 'string' || !HASH_PATTERN.test(envelope.snapshotHash)) {
      hashErrors.push('envelope.snapshotHash: must match sha256:<64 hex>');
    } else {
      try {
        const recomputed = canonicalSnapshotHash(definition);
        if (recomputed !== envelope.snapshotHash) {
          hashErrors.push(`snapshotHash mismatch: envelope=${envelope.snapshotHash} recomputed=${recomputed}`);
        }
      } catch (err: any) {
        hashErrors.push(`snapshotHash recompute failed: ${err?.message ?? err}`);
      }
    }
  }
  hashErrors.forEach((message) => addIssue('SNAPSHOT_HASH_INTEGRITY', 'envelope.snapshotHash', message));
  addCheck('SNAPSHOT_HASH_INTEGRITY', 'SHA-256 snapshot hash matches canonical definition', 'SCHEMA_COMPATIBILITY', hashErrors);

  // ---------- 3. Identity / metadata ----------
  const identityErrors: string[] = [];
  for (const key of ['strategyId', 'strategyFactoryId', 'strategyName', 'strategyVersion']) {
    if (typeof definition[key] !== 'string' || !definition[key].trim()) {
      identityErrors.push(`definition.${key}: non-empty string required`);
    }
  }
  if (typeof definition.family !== 'string' || !STRATEGY_FAMILIES.has(definition.family)) {
    identityErrors.push(`definition.family: unsupported value "${definition.family}"`);
  }
  if (!isObject(definition.source) || definition.source.system !== 'STRATEGY_FACTORY') {
    identityErrors.push('definition.source.system: must be STRATEGY_FACTORY');
  }
  if (definition.authoringStatus === 'ACTIVE') {
    identityErrors.push('definition.authoringStatus: ACTIVE is not importable; strategies are certified as READY only');
  }
  identityErrors.forEach((message) => addIssue('DEFINITION_IDENTITY', 'definition', message));
  addCheck('DEFINITION_IDENTITY', 'Strategy identity, version, family and authoring status', 'SCHEMA_COMPATIBILITY', identityErrors);

  // ---------- 4. Explicit instrument / expiry (no invented defaults) ----------
  const instrumentErrors: string[] = [];
  const instrumentWarnings: string[] = [];
  const instrument = isObject(definition.instrument) ? definition.instrument : {};
  const underlying = typeof instrument.underlying === 'string' ? instrument.underlying.trim() : '';
  if (!underlying) {
    instrumentErrors.push('definition.instrument.underlying: required (no default index)');
  } else {
    const known = KNOWN_INDEX_EXCHANGE[underlying.toUpperCase()];
    if (known) {
      if (instrument.exchange && instrument.exchange !== known.exchange) {
        instrumentErrors.push(`definition.instrument.exchange: ${instrument.exchange} incompatible with ${underlying} (${known.exchange})`);
      }
      if (instrument.segment && instrument.segment !== known.segment) {
        instrumentErrors.push(`definition.instrument.segment: ${instrument.segment} incompatible with ${underlying} (${known.segment})`);
      }
    }
  }
  if (typeof instrument.exchange !== 'string' || !EXCHANGES.has(instrument.exchange)) {
    instrumentErrors.push('definition.instrument.exchange: valid exchange required');
  }
  if (typeof instrument.segment !== 'string' || !SEGMENTS.has(instrument.segment)) {
    instrumentErrors.push('definition.instrument.segment: valid segment required');
  }
  const expiryConfig = isObject(instrument.expiryConfiguration) ? instrument.expiryConfiguration : {};
  if (typeof expiryConfig.expiryType !== 'string' || !EXPIRY_TYPES.has(expiryConfig.expiryType)) {
    instrumentErrors.push('definition.instrument.expiryConfiguration.expiryType: valid expiry type required');
  }
  if (expiryConfig.expiryType === 'CUSTOM' && !expiryConfig.expiryDate) {
    instrumentErrors.push('definition.instrument.expiryConfiguration.expiryDate: required for CUSTOM expiry');
  }
  instrumentErrors.forEach((message) => addIssue('EXPLICIT_INSTRUMENT', 'definition.instrument', message));
  addCheck('EXPLICIT_INSTRUMENT', 'Explicit underlying, exchange, segment and expiry (no defaults)', 'PARAMETER_VALIDATION', instrumentErrors, instrumentWarnings);

  // ---------- 5. Legs ----------
  const legErrors: string[] = [];
  const legWarnings: string[] = [];
  const legs = Array.isArray(definition.legs) ? definition.legs : [];
  if (legs.length === 0) legErrors.push('definition.legs: at least one leg required');
  if (legs.length > 12) legErrors.push(`definition.legs: too many legs (${legs.length} > 12)`);
  const seenLegNumbers = new Set<number>();
  let enabledLegs = 0;
  legs.forEach((leg: unknown, index: number) => {
    const path = `definition.legs[${index}]`;
    if (!isObject(leg)) {
      legErrors.push(`${path}: must be an object`);
      return;
    }
    if (!Number.isInteger(leg.legNumber) || leg.legNumber < 1) legErrors.push(`${path}.legNumber: positive integer required`);
    else if (seenLegNumbers.has(leg.legNumber)) legErrors.push(`${path}.legNumber: duplicate leg number ${leg.legNumber}`);
    else seenLegNumbers.add(leg.legNumber);
    if (typeof leg.action !== 'string' || !ACTIONS.has(leg.action)) legErrors.push(`${path}.action: must be BUY or SELL`);
    if (typeof leg.side !== 'string' || !SIDES.has(leg.side)) legErrors.push(`${path}.side: must be CE, PE or FUT`);
    if (typeof leg.strikeMethod !== 'string' || !STRIKE_METHODS.has(leg.strikeMethod)) {
      legErrors.push(`${path}.strikeMethod: unsupported "${leg.strikeMethod}"`);
    }
    if (!Number.isInteger(leg.quantity) || leg.quantity < 1) legErrors.push(`${path}.quantity: positive integer required`);
    if (!isFiniteNumber(leg.lotRatio) || leg.lotRatio < 0) legErrors.push(`${path}.lotRatio: non-negative number required`);
    if (typeof leg.enabled !== 'boolean') legErrors.push(`${path}.enabled: boolean required`);
    if (leg.enabled === true) enabledLegs += 1;
    if (typeof leg.expiry !== 'string' || !EXPIRY_TYPES.has(leg.expiry)) legErrors.push(`${path}.expiry: valid expiry type required`);
    if (leg.side === 'FUT' && leg.strikeMethod !== 'ATM' && leg.strikeMethod !== 'FIXED_PRICE') {
      legWarnings.push(`${path}: FUT leg uses strikeMethod ${leg.strikeMethod}`);
    }
  });
  if (legs.length > 0 && enabledLegs === 0) legErrors.push('definition.legs: at least one enabled leg required');
  legErrors.forEach((message) => addIssue('LEGS_UNIQUE_ENABLED', 'definition.legs', message));
  addCheck('LEGS_UNIQUE_ENABLED', 'Leg structure: unique leg numbers, valid enums, at least one enabled leg', 'PARAMETER_VALIDATION', legErrors, legWarnings);

  // ---------- 6. Exit/stop/adjustment enums ----------
  const enumErrors: string[] = [];
  const exitConditions = isObject(definition.exitConditions) ? definition.exitConditions : {};
  if (typeof exitConditions.type !== 'string' || !EXIT_TYPES.has(exitConditions.type)) {
    enumErrors.push(`definition.exitConditions.type: unsupported value "${exitConditions.type}"`);
  }
  const exitTarget = exitConditions.target;
  if (exitTarget !== undefined && (typeof exitTarget !== 'string' || !ADJUSTMENT_TARGETS.has(exitTarget))) {
    enumErrors.push(`definition.exitConditions.target: unsupported value "${exitTarget}"`);
  }
  const stopLoss = isObject(definition.stopLoss) ? definition.stopLoss : {};
  if (typeof stopLoss.type !== 'string' || !stopLoss.type.trim()) enumErrors.push('definition.stopLoss.type: required');
  const adjustmentRules = Array.isArray(definition.adjustmentRules) ? definition.adjustmentRules : [];
  const adjustmentErrors: string[] = [];
  adjustmentRules.forEach((adj: unknown, index: number) => {
    const path = `definition.adjustmentRules[${index}]`;
    if (!isObject(adj)) {
      enumErrors.push(`${path}: must be an object`);
      return;
    }
    for (const key of ['id', 'name', 'type', 'action']) {
      if (typeof adj[key] !== 'string' || !adj[key].trim()) enumErrors.push(`${path}.${key}: required`);
    }
    if (typeof adj.action === 'string' && !SUPPORTED_ADJUSTMENT_ACTIONS.has(adj.action)) {
      adjustmentErrors.push(`${path}.action: unsupported adjustment action "${adj.action}" for execution contract`);
    }
    if (adj.target !== undefined && (typeof adj.target !== 'string' || !ADJUSTMENT_TARGETS.has(adj.target))) {
      enumErrors.push(`${path}.target: unsupported value "${adj.target}"`);
    }
    if ((adj.target === 'INDIVIDUAL_LEG' || adj.target === 'SELECTED_LEGS') &&
        (!Array.isArray(adj.targetLegIds) || adj.targetLegIds.filter((x: unknown) => typeof x === 'string' && x.trim()).length === 0)) {
      adjustmentErrors.push(`${path}.targetLegIds: required when target is ${adj.target}`);
    }
    if (adj.maxExecutions !== undefined && (!Number.isInteger(adj.maxExecutions) || adj.maxExecutions < 0)) {
      enumErrors.push(`${path}.maxExecutions: non-negative integer required`);
    }
    if (adj.coolingPeriod !== undefined && (!isFiniteNumber(adj.coolingPeriod) || adj.coolingPeriod < 0)) {
      enumErrors.push(`${path}.coolingPeriod: non-negative number required`);
    }
  });
  enumErrors.forEach((message) => addIssue('VALID_ENUMS_AND_EXITS', 'definition', message));
  addCheck('VALID_ENUMS_AND_EXITS', 'Exit, stop-loss and adjustment schema enums', 'PARAMETER_VALIDATION', enumErrors);
  adjustmentErrors.forEach((message) => addIssue('ADJUSTMENT_TARGETS_RESOLVE', 'definition.adjustmentRules', message));
  addCheck(
    'ADJUSTMENT_TARGETS_RESOLVE',
    'Adjustment targets resolve and actions are supported by execution contract',
    'ADJUSTMENT_SIMULATION',
    adjustmentErrors,
  );

  // ---------- 7. Rule tree depth/node budget ----------
  const ruleErrors: string[] = [];
  const entryConditions = isObject(definition.entryConditions) ? definition.entryConditions : {};
  const entryTree = inspectRuleGroups(entryConditions.groups, 'definition.entryConditions.groups');
  ruleErrors.push(...entryTree.errors);
  if (entryTree.ruleCount === 0) ruleErrors.push('definition.entryConditions: at least one entry rule is required');
  const ruleBudget = { nodes: entryTree.nodeCount, maxDepth: entryTree.maxDepth };
  const checkTree = (groups: unknown, path: string) => {
    const tree = inspectRuleGroups(groups, path);
    ruleErrors.push(...tree.errors);
    ruleBudget.nodes += tree.nodeCount;
    ruleBudget.maxDepth = Math.max(ruleBudget.maxDepth, tree.maxDepth);
  };
  checkTree(stopLoss.conditionalStop ? [stopLoss.conditionalStop] : [], 'definition.stopLoss.conditionalStop');
  adjustmentRules.forEach((adj: any, index: number) => {
    const path = `definition.adjustmentRules[${index}]`;
    if (isObject(adj)) {
      if (adj.trigger !== undefined) checkTree([adj.trigger], `${path}.trigger`);
      else if (adj.conditions !== undefined) checkTree([adj.conditions], `${path}.conditions`);
      else ruleErrors.push(`${path}: trigger or conditions rule group required`);
    }
  });
  const riskParameters = isObject(definition.riskParameters) ? definition.riskParameters : {};
  if (riskParameters.strategyDisableRules) {
    checkTree([riskParameters.strategyDisableRules], 'definition.riskParameters.strategyDisableRules');
  }
  if (ruleBudget.nodes > 512) ruleErrors.push(`total rule node budget exceeded (${ruleBudget.nodes} > 512)`);
  if (ruleBudget.maxDepth > 10) ruleErrors.push(`total rule nesting exceeds 10 levels (${ruleBudget.maxDepth})`);
  ruleErrors.forEach((message) => addIssue('RULE_DEPTH_AND_NODE_BUDGET', 'definition.entryConditions', message));
  addCheck('RULE_DEPTH_AND_NODE_BUDGET', 'Rule trees: valid nodes, depth <= 10, nodes <= 512', 'PARAMETER_VALIDATION', ruleErrors);

  // ---------- 8. Risk controls (RMS mandatory) ----------
  const riskErrors: string[] = [];
  const runtimeConfig = isObject((envelope as any)?.runtimeConfig) ? (envelope as any).runtimeConfig as Record<string, any> : undefined;
  const stopEnabled = stopLoss.enabled === true && isFiniteNumber(stopLoss.value) && stopLoss.value > 0;
  const targetObj = isObject(definition.target) ? definition.target : {};
  const targetEnabled = targetObj.enabled === true && ((isFiniteNumber(targetObj.value) && targetObj.value > 0) || (isFiniteNumber(targetObj.percentage) && targetObj.percentage > 0));
  const defCapital = isFiniteNumber(riskParameters.maxCapital) && riskParameters.maxCapital > 0;
  const defMargin = isFiniteNumber(riskParameters.maxMargin) && riskParameters.maxMargin > 0;
  const runtimeControl = Boolean(
    runtimeConfig && (
      (isFiniteNumber(runtimeConfig.maxDailyLoss) && runtimeConfig.maxDailyLoss > 0) ||
      (isFiniteNumber(runtimeConfig.strategyStopLoss) && runtimeConfig.strategyStopLoss > 0) ||
      (isFiniteNumber(runtimeConfig.maxCapital) && runtimeConfig.maxCapital > 0) ||
      (isFiniteNumber(runtimeConfig.overallTarget) && runtimeConfig.overallTarget > 0)
    ),
  );
  if (!stopEnabled && !targetEnabled && !defCapital && !defMargin && !runtimeControl) {
    riskErrors.push('At least one risk control (stop loss, target, max capital/margin or runtime limit) is required');
  }
  if (stopLoss.enabled === true && !(isFiniteNumber(stopLoss.value) && stopLoss.value > 0)) {
    riskErrors.push('definition.stopLoss.value: enabled stop loss must have positive value');
  }
  if (exitConditions.enabled !== true) riskErrors.push('definition.exitConditions.enabled: named exit condition must be enabled');
  for (const key of ['maxMargin', 'maxCapital', 'maxTrades', 'maxPositions', 'circuitBreaker']) {
    if (riskParameters[key] !== undefined && (!isFiniteNumber(riskParameters[key]) || riskParameters[key] < 0)) {
      riskErrors.push(`definition.riskParameters.${key}: non-negative number required`);
    }
  }
  if (stopEnabled && exitConditions.enabled === true && isFiniteNumber(exitConditions.value) && exitConditions.value <= 0 &&
      exitConditions.type !== 'TRAILING' && exitConditions.type !== 'PARTIAL' && exitConditions.type !== 'TIME') {
    riskErrors.push('definition.exitConditions.value: enabled named exit must have positive value');
  }
  riskErrors.forEach((message) => addIssue('RISK_CONTROL_REQUIRED', 'definition', message));
  addCheck('RISK_CONTROL_REQUIRED', 'Mandatory risk controls (stop/target/capital/runtime limits)', 'RISK_MANAGEMENT', riskErrors);

  // ---------- 9. Quantity hard caps ----------
  const capErrors: string[] = [];
  const capWarnings: string[] = [];
  const quantityAndLots = isObject(definition.quantityAndLots) ? definition.quantityAndLots : {};
  const maxLotsValue = Number(quantityAndLots.maxLots);
  if (!Number.isInteger(maxLotsValue) || maxLotsValue < 1) capErrors.push('definition.quantityAndLots.maxLots: positive integer required');
  if (maxLotsValue > KA_RMS_HARD_CAPS.maxLotsForHardQtyCap) {
    capErrors.push(`definition.quantityAndLots.maxLots: ${maxLotsValue} exceeds RMS hard cap (${KA_RMS_HARD_CAPS.maxLotsForHardQtyCap} lots @ NIFTY lot size ${KA_RMS_HARD_CAPS.niftyLotSize}, max order qty ${KA_RMS_HARD_CAPS.maxOrderQty})`);
  }
  let maxLegQty = 0;
  legs.forEach((leg: any, index: number) => {
    if (isObject(leg) && leg.enabled !== false) {
      const effectiveQty = Number(leg.quantity) * Math.max(1, Number(leg.lotRatio) || 1);
      maxLegQty = Math.max(maxLegQty, effectiveQty);
      if (effectiveQty > KA_RMS_HARD_CAPS.maxLotsForHardQtyCap) {
        capErrors.push(`definition.legs[${index}]: effective quantity ${effectiveQty} exceeds RMS lot cap ${KA_RMS_HARD_CAPS.maxLotsForHardQtyCap}`);
      }
    }
  });
  if (quantityAndLots.minLots !== undefined && quantityAndLots.maxLots !== undefined && quantityAndLots.minLots > quantityAndLots.maxLots) {
    capErrors.push('definition.quantityAndLots.minLots: cannot exceed maxLots');
  }
  if (isFiniteNumber(quantityAndLots.multiplier) && quantityAndLots.multiplier > 10) {
    capWarnings.push(`definition.quantityAndLots.multiplier ${quantityAndLots.multiplier} > 10; runtime bound may reject`);
  }
  capErrors.forEach((message) => addIssue('QUANTITY_HARD_CAP', 'definition.quantityAndLots', message));
  addCheck('QUANTITY_HARD_CAP', 'Position sizing within Kuber Alpha RMS hard caps', 'RISK_MANAGEMENT', capErrors, capWarnings);

  // ---------- 10. Runtime config allowlist ----------
  const runtimeErrors: string[] = [];
  const runtimeWarnings: string[] = [];
  if (runtimeConfig) {
    for (const [key, value] of Object.entries(runtimeConfig)) {
      if (!RUNTIME_CONFIG_ALLOWED_KEYS.has(key)) {
        runtimeErrors.push(`runtimeConfig.${key}: key not in Kuber Alpha runtime config allowlist`);
        continue;
      }
      if (RUNTIME_CONFIG_POSITIVE_KEYS.has(key)) {
        if (!isFiniteNumber(value) || value <= 0) runtimeErrors.push(`runtimeConfig.${key}: must be a positive number`);
        if (RUNTIME_CONFIG_POSITIVE_INTEGER_KEYS.has(key) && !Number.isInteger(value)) {
          runtimeErrors.push(`runtimeConfig.${key}: must be a positive integer`);
        }
      }
      if (key === 'maxLots' && isFiniteNumber(value) && value > KA_RMS_HARD_CAPS.maxLotsForHardQtyCap) {
        runtimeErrors.push(`runtimeConfig.maxLots: ${value} exceeds RMS hard cap ${KA_RMS_HARD_CAPS.maxLotsForHardQtyCap}`);
      }
      if (key === 'maxOpenPositions' && isFiniteNumber(value) && value > KA_RMS_HARD_CAPS.maxOpenPositionsPerAccount) {
        runtimeErrors.push(`runtimeConfig.maxOpenPositions: ${value} exceeds per-account hard cap ${KA_RMS_HARD_CAPS.maxOpenPositionsPerAccount}`);
      }
      if (key === 'maxDailyLoss' && isFiniteNumber(value) && value > KA_RMS_HARD_CAPS.maxDailyLossLimit) {
        runtimeWarnings.push(`runtimeConfig.maxDailyLoss ${value} exceeds server hard max ${KA_RMS_HARD_CAPS.maxDailyLossLimit}; server hard cap applies`);
      }
      if (key === 'quantityMultiplier' && isFiniteNumber(value) && value > 10) {
        runtimeErrors.push('runtimeConfig.quantityMultiplier: exceeds 10x bound');
      }
      if (key === 'tradingWindow' && !isObject(value)) runtimeErrors.push('runtimeConfig.tradingWindow: must be an object');
      if (key === 'allowedInstruments' && !Array.isArray(value)) runtimeErrors.push('runtimeConfig.allowedInstruments: must be an array');
      if (key === 'parameterValues' && !isObject(value)) runtimeErrors.push('runtimeConfig.parameterValues: must be an object');
      if (!['tradingWindow', 'allowedInstruments', 'parameterValues', 'capitalAllocation'].includes(key) &&
          typeof value === 'string') {
        runtimeErrors.push(`runtimeConfig.${key}: numeric value required`);
      }
    }
    if (isFiniteNumber(runtimeConfig.maxLots) && isFiniteNumber(quantityAndLots.maxLots) && runtimeConfig.maxLots > quantityAndLots.maxLots) {
      runtimeWarnings.push(`runtimeConfig.maxLots ${runtimeConfig.maxLots} exceeds definition maxLots ${quantityAndLots.maxLots}`);
    }
  }
  runtimeErrors.forEach((message) => addIssue('RUNTIME_CONFIG_ALLOWLIST', 'envelope.runtimeConfig', message));
  addCheck('RUNTIME_CONFIG_ALLOWLIST', 'Runtime config keys/bounds match Kuber Alpha allowlist', 'CONFIGURATION', runtimeErrors, runtimeWarnings);

  // ---------- 11. Text quality (mojibake/control chars) ----------
  const textIssues = findTextQualityIssues(envelope);
  const textErrors = textIssues.map((i) => `${i.path}: ${i.issue} (${i.value})`);
  textErrors.forEach((message) => addIssue('NO_MOJIBAKE_OR_CONTROL_CHARS', 'envelope', message));
  addCheck('NO_MOJIBAKE_OR_CONTROL_CHARS', 'No mojibake or control characters in strategy content', 'DATA_QUALITY', textErrors);

  // ---------- 12. No numeric/legacy BuySell encoding ----------
  const buySellErrors: string[] = [];
  walkStrings(envelope, (key, value, path) => {
    if (/^(buysell|buy_sell)$/i.test(key) && (typeof value === 'number' || typeof value === 'string' && /^-?\d+$/.test(value))) {
      buySellErrors.push(`${path}: numeric BuySell encoding is forbidden; use BUY/SELL strings`);
    }
    if (/^(side)$/i.test(key) && typeof value === 'number') {
      buySellErrors.push(`${path}: numeric side encoding is forbidden; use CE/PE/FUT`);
    }
    if (/^(buysell|buy_sell|side)$/i.test(key) && String(value) === '2') {
      buySellErrors.push(`${path}: legacy BuySell/Sell=2 encoding is forbidden`);
    }
  });
  buySellErrors.forEach((message) => addIssue('NO_NUMERIC_BUYSELL', 'definition', message));
  addCheck('NO_NUMERIC_BUYSELL', 'No numeric/legacy BuySell encoding in canonical payload', 'ORDER_EXECUTION', buySellErrors);

  // ---------- 13. No auto-activation flags ----------
  const activationErrors: string[] = [];
  walkStrings(envelope, (key, value, path) => {
    if (/^(isActive|autoActivate|autoStart|enabledForTrading)$/i.test(key) && value === true) {
      activationErrors.push(`${path}: auto-activation flag must not be present/true in a strategy definition`);
    }
  });
  activationErrors.forEach((message) => addIssue('NO_AUTO_ACTIVATION', 'definition', message));
  addCheck('NO_AUTO_ACTIVATION', 'Import payload contains no auto-activation flags', 'ACTIVATION_SAFETY', activationErrors);

  // ---------- 13b. Kuber Alpha canonical runtime support matrix ----------
  const runtimeSupportErrors: string[] = [];
  const collectRuleSupport = (groupRaw: unknown, path: string) => {
    if (!isObject(groupRaw)) return;
    if (groupRaw.enabled === false) return;
    const rules = Array.isArray(groupRaw.rules) ? groupRaw.rules : [];
    rules.forEach((node: unknown, index: number) => {
      if (!isObject(node)) return;
      const nodePath = `${path}.rules[${index}]`;
      if (Array.isArray(node.rules)) {
        collectRuleSupport(node, nodePath);
        return;
      }
      if (node.enabled === false) return;
      if (typeof node.field !== 'string' || !KA_RUNTIME_SUPPORT.fields.has(node.field)) {
        runtimeSupportErrors.push(`${nodePath}.field: '${String(node.field)}' is not supported by Kuber Alpha canonical runtime`);
      }
      if (typeof node.operator !== 'string' || !KA_RUNTIME_SUPPORT.operators.has(node.operator.toUpperCase())) {
        runtimeSupportErrors.push(`${nodePath}.operator: '${String(node.operator)}' is not supported by Kuber Alpha canonical runtime`);
      }
    });
  };
  (Array.isArray(entryConditions.groups) ? entryConditions.groups : []).forEach((g: unknown, i: number) =>
    collectRuleSupport(g, `definition.entryConditions.groups[${i}]`));
  if (isObject(stopLoss.conditionalStop) && stopLoss.conditionalStop.operator !== undefined) {
    collectRuleSupport(stopLoss.conditionalStop, 'definition.stopLoss.conditionalStop');
  }
  const reentry = isObject(definition.reentryConditions) ? definition.reentryConditions : {};
  if (isObject(reentry.conditions) && reentry.conditions.operator !== undefined) {
    collectRuleSupport(reentry.conditions, 'definition.reentryConditions.conditions');
  }
  if (isObject(riskParameters.strategyDisableRules) && riskParameters.strategyDisableRules.operator !== undefined) {
    collectRuleSupport(riskParameters.strategyDisableRules, 'definition.riskParameters.strategyDisableRules');
  }
  adjustmentRules.forEach((adj: any, i: number) => {
    if (!isObject(adj) || adj.enabled === false) return;
    const path = `definition.adjustmentRules[${i}]`;
    if (typeof adj.action === 'string' && !KA_RUNTIME_SUPPORT.adjustmentActions.has(adj.action.toUpperCase())) {
      runtimeSupportErrors.push(`${path}.action: '${adj.action}' is not supported by Kuber Alpha canonical runtime (supported: ${[...KA_RUNTIME_SUPPORT.adjustmentActions].join(', ')})`);
    }
    if (adj.trigger !== undefined) collectRuleSupport(adj.trigger, `${path}.trigger`);
    if (adj.conditions !== undefined) collectRuleSupport(adj.conditions, `${path}.conditions`);
  });
  if (stopLoss.enabled === true && stopLoss.value > 0 && !KA_RUNTIME_SUPPORT.stopTypes.has(String(stopLoss.type || '').toUpperCase())) {
    runtimeSupportErrors.push(`definition.stopLoss.type: '${stopLoss.type}' is not supported by Kuber Alpha canonical runtime`);
  }
  if (exitConditions.enabled === true && !KA_RUNTIME_SUPPORT.exitTypes.has(String(exitConditions.type || '').toUpperCase())) {
    runtimeSupportErrors.push(`definition.exitConditions.type: '${exitConditions.type}' is not supported by Kuber Alpha canonical runtime`);
  }
  legs.forEach((leg: any, i: number) => {
    if (!isObject(leg) || leg.enabled === false) return;
    const explicitStrike = isFiniteNumber(leg.strikePrice) && leg.strikePrice > 0;
    const method = String(leg.strikeMethod || '').toUpperCase();
    if (!explicitStrike && !KA_RUNTIME_SUPPORT.relativeStrikeMethods.has(method)) {
      runtimeSupportErrors.push(`definition.legs[${i}].strikeMethod: '${method}' requires an explicit strikePrice (runtime resolves ${[...KA_RUNTIME_SUPPORT.relativeStrikeMethods].join('/')})`);
    }
    if (leg.strikeDistance !== undefined && (!isFiniteNumber(leg.strikeDistance) || leg.strikeDistance < 0 || !Number.isInteger(leg.strikeDistance))) {
      runtimeSupportErrors.push(`definition.legs[${i}].strikeDistance: must be a non-negative whole number of strikes`);
    }
  });
  runtimeSupportErrors.forEach((message) => addIssue('CANONICAL_RUNTIME_SUPPORT', 'definition', message));
  addCheck(
    'CANONICAL_RUNTIME_SUPPORT',
    'Definition stays inside Kuber Alpha canonical runtime support matrix (fields/operators/strikes/stops/exits/adjustments)',
    'RUNTIME_COMPATIBILITY',
    runtimeSupportErrors,
  );

  // ---------- 14. Knowledgebase coverage check ----------
  const coverageIssues: string[] = [];
  const requiredChecks = kb.preventiveChecks;
  const implementedCheckIds = new Set(checks.map((c) => c.id));
  // Some KB checks are execution/staging-level and are verified by the simulator, not the static validator.
  const simulatorLevelChecks = new Set([
    'RUNTIME_EVALUATOR_AVAILABLE', 'NO_DIRECT_EXECUTION_TRANSPORT', 'KUBER_ALPHA_API_CONTRACT',
    'ENTRY_EXIT_SIMULATION', 'VEGA_PROCESSOR_CONTRACT', 'FAILURE_RECOVERY_SIMULATION',
    'IMPORT_ERROR_SEMANTICS', 'APPROVAL_SEPARATION', 'STAGING_PROVISIONED',
    'ADJUSTMENT_SIMULATION', 'MARKET_DATA_PROVIDER_READY', 'HUMAN_ACTIVATION_APPROVAL',
  ]);
  const checkAliases: Record<string, string> = {
    NO_LEGACY_EVALUATOR_WRAPPER: 'ENVELOPE_SCHEMA_VERSION',
  };
  const missingCoverage = requiredChecks.filter((c) => {
    const mapped = checkAliases[c] ?? c;
    return !implementedCheckIds.has(mapped) && !simulatorLevelChecks.has(c);
  });
  if (missingCoverage.length > 0) {
    coverageIssues.push(`Knowledgebase preventive checks without an implemented detector: ${missingCoverage.join(', ')}`);
  }
  coverageIssues.forEach((message) => addIssue('KNOWLEDGEBASE_COVERAGE', 'knowledgebase', message));
  addCheck('KNOWLEDGEBASE_COVERAGE', 'Every historical preventive check maps to a validator/simulator detector', 'TRAINING', coverageIssues);

  const errors = issues.filter((i) => i.severity === 'ERROR').map((i) => `${i.code}: ${i.path}: ${i.message}`);
  const warnings = issues.filter((i) => i.severity === 'WARNING').map((i) => `${i.code}: ${i.path}: ${i.message}`);
  return {
    ok: errors.length === 0,
    checks,
    issues,
    errors,
    warnings,
    derivedFromKnowledgebase: {
      name: kb.name,
      version: kb.version,
      totalErrors: kb.entries.length,
      preventiveChecks: kb.preventiveChecks,
    },
  };
}

/** Verify that a set of canonical definitions has distinct, stable hashes. */
export function assertDistinctStrategyHashes(envelopes: unknown[]): { ok: boolean; duplicates: string[] } {
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  envelopes.forEach((env) => {
    if (!isObject(env) || !isObject(env.definition)) return;
    const hash = typeof env.snapshotHash === 'string' ? env.snapshotHash : canonicalSnapshotHash(env.definition);
    const id = `${env.definition.strategyId ?? 'unknown'}@${env.definition.strategyVersion ?? '?'}`;
    if (seen.has(hash)) duplicates.push(`${seen.get(hash)} == ${id}`);
    else seen.set(hash, id);
  });
  return { ok: duplicates.length === 0, duplicates };
}
