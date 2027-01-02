import { OWNER_SUB_LOGIN_PATTERN } from './route-a.config';

/** Route A return-flow event contract (RC1-draft baseline). */
export const ROUTE_A_RETURN_SCHEMA_VERSION = '1.0';

export const ROUTE_A_RETURN_EVENT_TYPES = [
  'SIGNAL_ACCEPTED',
  'SIGNAL_REJECTED',
  'ORDER_ACKNOWLEDGED',
  'ORDER_PARTIALLY_FILLED',
  'ORDER_FILLED',
  'ORDER_REJECTED',
  'ORDER_CANCELLED',
  'ORDER_MODIFIED',
  'TRADE',
  'POSITION',
] as const;
export type RouteAReturnEventType = (typeof ROUTE_A_RETURN_EVENT_TYPES)[number];

export const ROUTE_A_RETURN_PROCESSING_STATUSES = [
  'APPLIED',
  'DUPLICATE',
  'STALE',
  'GAP',
  'DEAD_LETTER',
] as const;

export interface RouteAReturnEnvelope {
  schemaVersion: '1.0';
  eventId: string;
  eventType: RouteAReturnEventType;
  sequence: number;
  occurredAtUtc: string;
  correlationId?: string;
  signalId: string;
  routeARequestId?: string;
  externalStrategyId?: string;
  canonicalStrategyId?: string;
  ownerSubLogin?: string;
  sourceId?: string;
  clientOrderId?: string;
  vegaOrderId?: string;
  tradeId?: string;
  status?: string;
  filledQuantity?: number;
  averagePrice?: number;
  reasonCode?: string;
  reasonMessage?: string;
  position?: Record<string, any>;
}

export type RouteAReturnValidationResult =
  | { ok: true; value: RouteAReturnEnvelope }
  | { ok: false; errors: string[] };

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown, field: string, maxLength: number, errors: string[]): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    errors.push(`INVALID_STRING:${field}`);
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) {
    errors.push(`INVALID_STRING_LENGTH:${field}`);
    return undefined;
  }
  return trimmed;
}

export function validateRouteAReturnEvent(input: unknown): RouteAReturnValidationResult {
  const errors: string[] = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['ROOT_MUST_BE_OBJECT'] };
  }
  if (input.schemaVersion !== ROUTE_A_RETURN_SCHEMA_VERSION) {
    errors.push('INVALID_SCHEMA_VERSION');
  }
  const eventId = typeof input.eventId === 'string' ? input.eventId.trim() : '';
  if (!eventId || eventId.length > 160) errors.push('INVALID_EVENT_ID');
  const eventTypeRaw = typeof input.eventType === 'string' ? input.eventType.trim().toUpperCase() : '';
  if (!(ROUTE_A_RETURN_EVENT_TYPES as readonly string[]).includes(eventTypeRaw)) {
    errors.push('INVALID_EVENT_TYPE');
  }
  if (!Number.isInteger(input.sequence) || input.sequence < 1) errors.push('INVALID_SEQUENCE');
  const occurredAtUtc = typeof input.occurredAtUtc === 'string' ? input.occurredAtUtc.trim() : '';
  if (!occurredAtUtc || Number.isNaN(new Date(occurredAtUtc).getTime())) errors.push('INVALID_OCCURRED_AT_UTC');
  const signalId = typeof input.signalId === 'string' ? input.signalId.trim() : '';
  if (!signalId || signalId.length > 128) errors.push('INVALID_SIGNAL_ID');

  const correlationId = optionalString(input.correlationId, 'correlationId', 128, errors);
  const routeARequestId = optionalString(input.routeARequestId, 'routeARequestId', 128, errors);
  const externalStrategyId = optionalString(input.externalStrategyId, 'externalStrategyId', 128, errors);
  const canonicalStrategyId = optionalString(input.canonicalStrategyId, 'canonicalStrategyId', 128, errors);
  const ownerRaw = optionalString(input.ownerSubLogin, 'ownerSubLogin', 16, errors);
  let ownerSubLogin: string | undefined;
  if (ownerRaw !== undefined) {
    ownerSubLogin = ownerRaw.toUpperCase();
    if (!OWNER_SUB_LOGIN_PATTERN.test(ownerSubLogin)) errors.push('INVALID_OWNER_SUB_LOGIN');
  }
  const sourceId = optionalString(input.sourceId, 'sourceId', 128, errors);
  const clientOrderId = optionalString(input.clientOrderId, 'clientOrderId', 128, errors);
  const vegaOrderId = optionalString(input.vegaOrderId, 'vegaOrderId', 128, errors);
  const tradeId = optionalString(input.tradeId, 'tradeId', 128, errors);
  const status = optionalString(input.status, 'status', 128, errors);
  const reasonCode = optionalString(input.reasonCode, 'reasonCode', 200, errors);
  const reasonMessage = optionalString(input.reasonMessage, 'reasonMessage', 1000, errors);

  let filledQuantity: number | undefined;
  if (input.filledQuantity !== undefined && input.filledQuantity !== null) {
    if (typeof input.filledQuantity !== 'number' || !Number.isFinite(input.filledQuantity) || input.filledQuantity < 0) {
      errors.push('INVALID_FILLED_QUANTITY');
    } else {
      filledQuantity = input.filledQuantity;
    }
  }
  let averagePrice: number | undefined;
  if (input.averagePrice !== undefined && input.averagePrice !== null) {
    if (typeof input.averagePrice !== 'number' || !Number.isFinite(input.averagePrice) || input.averagePrice < 0) {
      errors.push('INVALID_AVERAGE_PRICE');
    } else {
      averagePrice = input.averagePrice;
    }
  }
  let position: Record<string, any> | undefined;
  if (input.position !== undefined && input.position !== null) {
    if (!isPlainObject(input.position)) errors.push('INVALID_POSITION');
    else position = input.position;
  }

  if (errors.length > 0) return { ok: false, errors: Array.from(new Set(errors)) };

  return {
    ok: true,
    value: {
      schemaVersion: ROUTE_A_RETURN_SCHEMA_VERSION,
      eventId,
      eventType: eventTypeRaw as RouteAReturnEventType,
      sequence: input.sequence,
      occurredAtUtc,
      ...(correlationId ? { correlationId } : {}),
      signalId,
      ...(routeARequestId ? { routeARequestId } : {}),
      ...(externalStrategyId ? { externalStrategyId } : {}),
      ...(canonicalStrategyId ? { canonicalStrategyId } : {}),
      ...(ownerSubLogin ? { ownerSubLogin } : {}),
      ...(sourceId ? { sourceId } : {}),
      ...(clientOrderId ? { clientOrderId } : {}),
      ...(vegaOrderId ? { vegaOrderId } : {}),
      ...(tradeId ? { tradeId } : {}),
      ...(status ? { status } : {}),
      ...(filledQuantity !== undefined ? { filledQuantity } : {}),
      ...(averagePrice !== undefined ? { averagePrice } : {}),
      ...(reasonCode ? { reasonCode } : {}),
      ...(reasonMessage ? { reasonMessage } : {}),
      ...(position ? { position } : {}),
    },
  };
}
