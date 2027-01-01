import { OWNER_SUB_LOGIN_PATTERN } from './route-a.config';

/** Route A signal request contract (RC1-draft baseline v1.0). */
export const ROUTE_A_SIGNAL_SCHEMA_VERSION = '1.0';
export const ROUTE_A_SIGNAL_MAX_BYTES = 64 * 1024;

export const ROUTE_A_SOURCE_TYPES = [
  'AALAP_CALL',
  'STOCK_OPTIONS',
  'SPREAD_WATCH',
  'DELTA_SCREENER',
  'SCREENER',
  'MANUAL',
  'OTHER',
] as const;
export type RouteASourceType = (typeof ROUTE_A_SOURCE_TYPES)[number];

export const ROUTE_A_SIGNAL_TYPES = ['ENTRY', 'EXIT', 'ADJUSTMENT', 'SQUARE_OFF'] as const;
export type RouteASignalType = (typeof ROUTE_A_SIGNAL_TYPES)[number];

export const ROUTE_A_SIGNAL_SIDES = ['BUY', 'SELL'] as const;
export const ROUTE_A_SIGNAL_EXCHANGES = ['NSE', 'BSE'] as const;
export const ROUTE_A_SIGNAL_SEGMENTS = ['FO', 'CM', 'CD', 'MCX'] as const;
export const ROUTE_A_SIGNAL_ORDER_TYPES = ['LIMIT', 'MARKET', 'SL', 'SL-M'] as const;
export const ROUTE_A_SIGNAL_PRODUCTS = ['NRML', 'MIS', 'CNC'] as const;
export const ROUTE_A_SIGNAL_VALIDITIES = ['DAY', 'IOC'] as const;

export interface RouteASignalPayload {
  signalType: RouteASignalType;
  side: 'BUY' | 'SELL';
  exchange: 'NSE' | 'BSE';
  segment: 'FO' | 'CM' | 'CD' | 'MCX';
  symbol: string;
  token: string;
  quantity: number;
  orderType: 'LIMIT' | 'MARKET' | 'SL' | 'SL-M';
  product: 'NRML' | 'MIS' | 'CNC';
  validity: 'DAY' | 'IOC';
  price?: number;
  triggerPrice?: number;
  legId?: string;
}

export interface RouteAStrategyContext {
  strategyName: string;
  signalReason: string;
  ruleReference?: string;
}

export interface RouteASignalRequest {
  schemaVersion: '1.0';
  signalId: string;
  idempotencyKey: string;
  correlationId: string;
  externalStrategyId: string;
  canonicalStrategyId: string;
  externalStrategyVersion: string;
  configVersion: number;
  ownerSubLogin: string;
  sourceId: string;
  sourceType: RouteASourceType;
  generatedAtUtc: string;
  signal: RouteASignalPayload;
  strategyContext: RouteAStrategyContext;
}

export type RouteASignalValidationResult =
  | { ok: true; value: RouteASignalRequest; bytes: number }
  | { ok: false; code: 'ROUTE_A_SIGNAL_INVALID' | 'ROUTE_A_SIGNAL_TOO_LARGE'; errors: string[] };

const ROOT_KEYS = new Set([
  'schemaVersion',
  'signalId',
  'idempotencyKey',
  'correlationId',
  'externalStrategyId',
  'canonicalStrategyId',
  'externalStrategyVersion',
  'configVersion',
  'ownerSubLogin',
  'sourceId',
  'sourceType',
  'generatedAtUtc',
  'signal',
  'strategyContext',
]);

const SIGNAL_KEYS = new Set([
  'signalType',
  'side',
  'exchange',
  'segment',
  'symbol',
  'token',
  'quantity',
  'orderType',
  'product',
  'validity',
  'price',
  'triggerPrice',
  'legId',
]);

const CONTEXT_KEYS = new Set(['strategyName', 'signalReason', 'ruleReference']);

const FORBIDDEN_KEY_PATTERN =
  /^(password|passwd|secret|apikey|api_key|api-key|accesstoken|access_token|refreshtoken|refresh_token|privatekey|private_key|credential|credentials|brokeraccount|broker_account|vegastrategysetid|vega_strategy_set_id|vegaorderid|vega_order_id|vegoorderid|authorization|cookie)$/i;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNAL_ID_PATTERN = /^SF-SIG-[A-Za-z0-9._:-]{1,118}$/;
// Aligned with Kuber Alpha Ka2RouteASignalService validation patterns.
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:@|-]{1,160}$/;
const EXTERNAL_STRATEGY_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const SOURCE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const CANONICAL_STRATEGY_ID_PATTERN = /^STR-[A-Z0-9]{6}-K[0-9]{2}-[0-9]{2}$/;
const MAX_SIGNAL_QUANTITY = 2147483647;
// Kuber Alpha Execution Authority ParseToken requires a positive Int64 numeric token
// (JSON integer or numeric string). Normalise numeric strings to canonical decimal digits.
const MAX_INT64_TOKEN = '9223372036854775807';

export function normalizeRouteASignalToken(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return String(value);
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[0-9]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/^0+/, '');
  if (!digits) return null;
  if (digits.length > MAX_INT64_TOKEN.length) return null;
  if (digits.length === MAX_INT64_TOKEN.length && digits > MAX_INT64_TOKEN) return null;
  return digits;
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function scanForbiddenKeys(value: unknown, path: string, errors: string[], depth = 0): void {
  if (depth > 8) {
    errors.push(`MAX_DEPTH:${path}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanForbiddenKeys(item, `${path}[${index}]`, errors, depth + 1));
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEY_PATTERN.test(key)) {
      errors.push(`FORBIDDEN_FIELD:${path ? `${path}.` : ''}${key}`);
    }
    scanForbiddenKeys(child, path ? `${path}.${key}` : key, errors, depth + 1);
  }
}

function rejectUnknownKeys(obj: Record<string, any>, allowed: Set<string>, path: string, errors: string[]): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) errors.push(`UNKNOWN_FIELD:${path ? `${path}.` : ''}${key}`);
  }
}

function requiredString(value: unknown, field: string, errors: string[], maxLength: number): string {
  if (typeof value !== 'string') {
    errors.push(`REQUIRED_STRING:${field}`);
    return '';
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) {
    errors.push(`INVALID_STRING_LENGTH:${field}`);
    return trimmed;
  }
  return trimmed;
}

function optionalString(value: unknown, field: string, errors: string[], maxLength: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    errors.push(`INVALID_STRING:${field}`);
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    errors.push(`INVALID_STRING:${field}`);
    return undefined;
  }
  if (trimmed.length > maxLength) {
    errors.push(`INVALID_STRING_LENGTH:${field}`);
    return undefined;
  }
  return trimmed;
}

function enumString<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  errors: string[],
): T {
  const raw = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!(allowed as readonly string[]).includes(raw)) {
    errors.push(`INVALID_ENUM:${field}`);
    return allowed[0];
  }
  return raw as T;
}

function optionalNonNegativeNumber(value: unknown, field: string, errors: string[]): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    errors.push(`INVALID_NUMBER:${field}`);
    return undefined;
  }
  return value;
}

/**
 * Strict validation/normalisation for Route A signal requests. Rejects unknown
 * root/nested fields, secret/credential/vega/broker fields, invalid enums and
 * payloads larger than 64 KB.
 */
export function validateRouteASignalRequest(input: unknown): RouteASignalValidationResult {
  const errors: string[] = [];
  let bytes = 0;
  try {
    bytes = Buffer.byteLength(JSON.stringify(input ?? null), 'utf8');
  } catch {
    return { ok: false, code: 'ROUTE_A_SIGNAL_INVALID', errors: ['INVALID_JSON'] };
  }
  if (bytes > ROUTE_A_SIGNAL_MAX_BYTES) {
    return {
      ok: false,
      code: 'ROUTE_A_SIGNAL_TOO_LARGE',
      errors: [`PAYLOAD_TOO_LARGE:${bytes}>${ROUTE_A_SIGNAL_MAX_BYTES}`],
    };
  }
  if (!isPlainObject(input)) {
    return { ok: false, code: 'ROUTE_A_SIGNAL_INVALID', errors: ['ROOT_MUST_BE_OBJECT'] };
  }
  scanForbiddenKeys(input, '', errors);
  rejectUnknownKeys(input, ROOT_KEYS, '', errors);
  if (errors.length > 0) {
    return { ok: false, code: 'ROUTE_A_SIGNAL_INVALID', errors };
  }

  if (input.schemaVersion !== ROUTE_A_SIGNAL_SCHEMA_VERSION) {
    errors.push('INVALID_SCHEMA_VERSION');
  }
  const signalId = requiredString(input.signalId, 'signalId', errors, 128);
  if (signalId && !SIGNAL_ID_PATTERN.test(signalId)) errors.push('INVALID_SIGNAL_ID');
  const idempotencyKey = requiredString(input.idempotencyKey, 'idempotencyKey', errors, 160);
  if (idempotencyKey && !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) errors.push('INVALID_IDEMPOTENCY_KEY');
  const correlationId = requiredString(input.correlationId, 'correlationId', errors, 64);
  if (correlationId && !UUID_PATTERN.test(correlationId)) errors.push('INVALID_CORRELATION_ID');
  const externalStrategyId = requiredString(input.externalStrategyId, 'externalStrategyId', errors, 128);
  if (externalStrategyId && !EXTERNAL_STRATEGY_ID_PATTERN.test(externalStrategyId)) errors.push('INVALID_EXTERNAL_STRATEGY_ID');
  const canonicalStrategyId = requiredString(input.canonicalStrategyId, 'canonicalStrategyId', errors, 128);
  if (canonicalStrategyId && !CANONICAL_STRATEGY_ID_PATTERN.test(canonicalStrategyId)) {
    errors.push('INVALID_CANONICAL_STRATEGY_ID');
  }
  const externalStrategyVersion = requiredString(input.externalStrategyVersion, 'externalStrategyVersion', errors, 64);
  const ownerSubLogin = requiredString(input.ownerSubLogin, 'ownerSubLogin', errors, 16).toUpperCase();
  if (ownerSubLogin && !OWNER_SUB_LOGIN_PATTERN.test(ownerSubLogin)) errors.push('INVALID_OWNER_SUB_LOGIN');
  const sourceId = requiredString(input.sourceId, 'sourceId', errors, 128);
  if (sourceId && !SOURCE_ID_PATTERN.test(sourceId)) errors.push('INVALID_SOURCE_ID');
  const sourceType = enumString(input.sourceType, ROUTE_A_SOURCE_TYPES, 'sourceType', errors);
  const generatedAtUtc = requiredString(input.generatedAtUtc, 'generatedAtUtc', errors, 64);
  if (generatedAtUtc && Number.isNaN(new Date(generatedAtUtc).getTime())) errors.push('INVALID_GENERATED_AT_UTC');
  let configVersion = 0;
  if (!Number.isInteger(input.configVersion) || input.configVersion < 1) {
    errors.push('INVALID_CONFIG_VERSION');
  } else {
    configVersion = input.configVersion;
  }

  // signal payload
  if (!isPlainObject(input.signal)) {
    errors.push('SIGNAL_MUST_BE_OBJECT');
  } else {
    rejectUnknownKeys(input.signal, SIGNAL_KEYS, 'signal', errors);
  }
  const rawSignal = isPlainObject(input.signal) ? input.signal : {};
  const signalType = enumString(rawSignal.signalType, ROUTE_A_SIGNAL_TYPES, 'signal.signalType', errors);
  const side = enumString(rawSignal.side, ROUTE_A_SIGNAL_SIDES, 'signal.side', errors);
  const exchange = enumString(rawSignal.exchange, ROUTE_A_SIGNAL_EXCHANGES, 'signal.exchange', errors);
  const segment = enumString(rawSignal.segment, ROUTE_A_SIGNAL_SEGMENTS, 'signal.segment', errors);
  const symbol = requiredString(rawSignal.symbol, 'signal.symbol', errors, 64);
  const token = normalizeRouteASignalToken(rawSignal.token) ?? '';
  if (!token) errors.push('INVALID_SIGNAL_TOKEN');
  const quantity = rawSignal.quantity;
  if (
    typeof quantity !== 'number' ||
    !Number.isFinite(quantity) ||
    !Number.isInteger(quantity) ||
    quantity <= 0 ||
    quantity > MAX_SIGNAL_QUANTITY
  ) {
    errors.push('INVALID_SIGNAL_QUANTITY');
  }
  const orderType = enumString(rawSignal.orderType, ROUTE_A_SIGNAL_ORDER_TYPES, 'signal.orderType', errors);
  const product = enumString(rawSignal.product, ROUTE_A_SIGNAL_PRODUCTS, 'signal.product', errors);
  const validity = enumString(rawSignal.validity, ROUTE_A_SIGNAL_VALIDITIES, 'signal.validity', errors);
  const price = optionalNonNegativeNumber(rawSignal.price, 'signal.price', errors);
  const triggerPrice = optionalNonNegativeNumber(rawSignal.triggerPrice, 'signal.triggerPrice', errors);
  // Align with Kuber Alpha Ka2RouteASignalService order-type price/trigger rules so
  // invalid orders are rejected/hold locally instead of consuming a Main request.
  if (
    (orderType === 'LIMIT' || orderType === 'SL') &&
    (price === undefined || price <= 0)
  ) {
    errors.push('SIGNAL_PRICE_REQUIRED');
  }
  if (
    (orderType === 'SL' || orderType === 'SL-M') &&
    (triggerPrice === undefined || triggerPrice <= 0)
  ) {
    errors.push('SIGNAL_TRIGGER_PRICE_REQUIRED');
  }
  const legId = optionalString(rawSignal.legId, 'signal.legId', errors, 64);

  // strategyContext
  if (!isPlainObject(input.strategyContext)) {
    errors.push('STRATEGY_CONTEXT_MUST_BE_OBJECT');
  } else {
    rejectUnknownKeys(input.strategyContext, CONTEXT_KEYS, 'strategyContext', errors);
  }
  const rawContext = isPlainObject(input.strategyContext) ? input.strategyContext : {};
  const strategyName = requiredString(rawContext.strategyName, 'strategyContext.strategyName', errors, 200);
  const signalReason = requiredString(rawContext.signalReason, 'strategyContext.signalReason', errors, 1000);
  const ruleReference = optionalString(rawContext.ruleReference, 'strategyContext.ruleReference', errors, 500);

  if (errors.length > 0) {
    return { ok: false, code: 'ROUTE_A_SIGNAL_INVALID', errors: Array.from(new Set(errors)) };
  }

  const value: RouteASignalRequest = {
    schemaVersion: ROUTE_A_SIGNAL_SCHEMA_VERSION,
    signalId,
    idempotencyKey,
    correlationId,
    externalStrategyId,
    canonicalStrategyId,
    externalStrategyVersion,
    configVersion,
    ownerSubLogin,
    sourceId,
    sourceType,
    generatedAtUtc,
    signal: {
      signalType,
      side,
      exchange,
      segment,
      symbol,
      token,
      quantity,
      orderType,
      product,
      validity,
      ...(price !== undefined ? { price } : {}),
      ...(triggerPrice !== undefined ? { triggerPrice } : {}),
      ...(legId ? { legId } : {}),
    },
    strategyContext: {
      strategyName,
      signalReason,
      ...(ruleReference ? { ruleReference } : {}),
    },
  };
  return { ok: true, value, bytes };
}
