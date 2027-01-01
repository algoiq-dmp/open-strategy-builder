import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { loadInstrumentMasterConfig, type InstrumentMasterConfig } from '../reference-data/instrument-master.service';

/**
 * Strategy Factory live market-data connector for the Lakshmi Algo WebSocket
 * API (AlgoWSServer) — canonical source:
 * `API Docs/Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.md`
 * (API v1.0, wire protocol version 2.2).
 *
 * Protocol surface implemented:
 *  - wss://wssreact.talkoptions.in/?token=<connection_token> (over TLS)
 *  - deterministic non-guest connection token (auto-{appname}...)
 *  - hello (protocolVersion/server/heartbeat/exchanges), ping -> pong, warning, ack/nack, policy
 *  - subscription requests without `type`: {requestId, exchange, lvl, feedSegment, token, subscribe}
 *  - type 100 (Level 1) / 101 (Level 2) ticks with sequence/feedTime/receivedAt
 *  - automatic resubscription + reconnect on disconnect
 *
 * Env vars are `LAKSHMI_WS_*`; legacy `TALKOPTIONS_WS_*` values are accepted as
 * a fallback so existing local deployments keep working.
 *
 * The connector is read-only: it never places orders or triggers strategies.
 */

export interface LakshmiSubscription {
  exchange: number;
  lvl: number;
  feedSegment: string;
  token: string;
  requestId?: string;
}

export interface AtmOptionTarget {
  underlying: string;
  exchange: number;
  definitionId: string;
  strikeSteps: number;
}

export interface LakshmiLiveConfig {
  enabled: boolean;
  url: string;
  token: string;
  autoSubscribeDefaults: boolean;
  autoAtmOptions: boolean;
  atmUnderlying: string;
  atmExchange: number;
  atmStrikeSteps: number;
  atmTargets: AtmOptionTarget[];
  reconnectDelaySeconds: number;
  staleAfterSeconds: number;
  /** Coalescing window for SSE snapshot frames pushed to browser clients (Sprint 4). */
  streamCoalesceMs: number;
  defaultSubscriptions: LakshmiSubscription[];
}

/** Snapshot frame pushed over SSE to browser clients (Sprint 4 realtime push). */
export interface LakshmiStreamFrame {
  capturedAtUtc: string;
  sentAtUtc: string;
  streamSeq: number;
  status: Record<string, unknown>;
  quotes: LakshmiLiveQuote[];
  options: Array<Record<string, unknown>>;
  ticks: LakshmiLiveTick[];
}

export interface AtmOptionSubscriptionResult {
  ok: boolean;
  code?: string;
  message?: string;
  underlying?: string;
  exchange?: number;
  expiry?: string;
  spot?: number;
  atmStrike?: number;
  strikes?: number[];
  contracts?: Array<{
    token: string;
    strike: number;
    side: 'CE' | 'PE';
    expiry: string;
    lotSize: number | null;
    symbol: string;
    subscribed: boolean;
    requestId?: string | null;
  }>;
}

export interface LakshmiLiveTick {
  exchange: number;
  feedSegment: string;
  token: string;
  type: 100 | 101;
  sequence: number | null;
  feedTime: string | null;
  receivedAt: string | null;
  ltt: string | null;
  ltp: number | null;
  change: number | null;
  changePer: number | null;
  volume: number | null;
  oi: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  pClose: number | null;
  payload: unknown;
  storedAtUtc: string;
}

export interface LakshmiLiveQuote {
  symbol: string;
  name: string;
  exchange: number;
  feedSegment: string;
  token: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  updatedAt: string;
  feedTime: string | null;
  receivedAt: string | null;
  sequence: number | null;
  ageSeconds: number | null;
  stale: boolean;
  source: 'LAKSHMI_WS';
}

export type ParsedLakshmiMessage =
  | { kind: 'ping' }
  | { kind: 'hello'; protocolVersion?: string; server?: string; serverVersion?: string; heartbeat?: unknown; exchanges?: unknown }
  | { kind: 'ack'; requestId?: string; action?: string; success?: boolean; alreadySubscribed?: boolean; raw: Record<string, unknown> }
  | { kind: 'nack'; requestId?: string; action?: string; success?: boolean; errorCode?: string; message?: string; raw: Record<string, unknown> }
  | { kind: 'warning'; code?: string; message?: string; graceSeconds?: number; raw: Record<string, unknown> }
  | { kind: 'policy'; requestId?: string; heartbeat?: unknown; exchanges?: unknown }
  | { kind: 'tick'; tick: LakshmiLiveTick }
  | { kind: 'ignored'; rawType?: unknown }
  | { kind: 'invalid'; error: string };

export interface LakshmiSubscribeResult {
  ok: boolean;
  code?: string;
  message?: string;
  accepted?: boolean;
  sent?: boolean;
  alreadySubscribed?: boolean;
  subscription?: LakshmiSubscription;
  requestId?: string | null;
}

export const LAKSHMI_DEFAULT_SUBSCRIPTIONS: LakshmiSubscription[] = [
  // NSE indices (exchange 1, IX_CM; Lakshmi spec Appendix A index tokens)
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '4' }, // NIFTY 50
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '8' }, // NIFTY BANK
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '1' }, // INDIA VIX
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '2' }, // NIFTY 100
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '5' }, // NIFTY 500
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '25' }, // NIFTY IT
  { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '29' }, // NIFTY MIDCAP 100
  // BSE indices (exchange 2, IX_CM; Lakshmi spec Appendix A index tokens)
  { exchange: 2, lvl: 1, feedSegment: 'IX_CM', token: '1' }, // SENSEX
  { exchange: 2, lvl: 1, feedSegment: 'IX_CM', token: '2' }, // BSE100
  { exchange: 2, lvl: 1, feedSegment: 'IX_CM', token: '4' }, // BSE500
  { exchange: 2, lvl: 1, feedSegment: 'IX_CM', token: '12' }, // BANKEX
  { exchange: 2, lvl: 1, feedSegment: 'IX_CM', token: '34' }, // BSE IT
];

const INDEX_QUOTE_META: Record<string, { symbol: string; name: string }> = {
  '1:IX_CM:4': { symbol: 'NIFTY', name: 'NIFTY 50' },
  '1:IX_CM:8': { symbol: 'BANKNIFTY', name: 'NIFTY BANK' },
  '1:IX_CM:1': { symbol: 'INDIAVIX', name: 'INDIA VIX' },
  '2:IX_CM:1': { symbol: 'SENSEX', name: 'SENSEX' },
  '1:IX_CM:2': { symbol: 'NIFTY100', name: 'NIFTY 100' },
  '1:IX_CM:3': { symbol: 'NIFTY200', name: 'NIFTY 200' },
  '1:IX_CM:5': { symbol: 'NIFTY500', name: 'NIFTY 500' },
  '1:IX_CM:25': { symbol: 'NIFTYIT', name: 'NIFTY IT' },
  '1:IX_CM:27': { symbol: 'NIFTYMETAL', name: 'NIFTY METAL' },
  '1:IX_CM:29': { symbol: 'NIFTYMIDCAP100', name: 'NIFTY MIDCAP 100' },
  '2:IX_CM:2': { symbol: 'BSE100', name: 'BSE 100' },
  '2:IX_CM:4': { symbol: 'BSE500', name: 'BSE 500' },
  '2:IX_CM:12': { symbol: 'BANKEX', name: 'BSE BANKEX' },
  '2:IX_CM:34': { symbol: 'BSEIT', name: 'BSE IT' },
};
const INDEX_QUOTE_ORDER = [
  'NIFTY', 'BANKNIFTY', 'INDIAVIX', 'SENSEX',
  'NIFTY100', 'NIFTY500', 'NIFTYIT', 'NIFTYMIDCAP100',
  'BSE100', 'BSE500', 'BANKEX', 'BSEIT',
];

const FEED_SEGMENTS = new Set(['IX_CM', 'CM', 'FO', 'CD']);
const MAX_SUBSCRIPTIONS = 1000;
const EXPECTED_PROTOCOL_VERSION = '2.2';

function parseBooleanEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  const v = value.trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(v)) return false;
  if (['true', '1', 'yes', 'on'].includes(v)) return true;
  return fallback;
}

function positiveIntEnv(value: string | undefined, fallback: number): number {
  const parsed = Number((value ?? '').trim());
  if (!Number.isInteger(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function atmStepsEnv(value: string | undefined, fallbackSteps: number): number {
  if (value === undefined || value.trim() === '') return fallbackSteps;
  return Math.min(5, Math.max(0, positiveIntEnv(value, 1) - 1));
}

const MONTHS_SHORT: Record<string, string> = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
};

/** Normalize Surya expiry formats: ISO `YYYY-MM-DD` and BSE `DD-MMM-YYYY` (e.g. 17-DEC-2026). */
export function normalizeSuryaExpiryDate(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})$/.exec(value);
  if (m) {
    const month = MONTHS_SHORT[m[2].toUpperCase()];
    if (month) return `${m[3]}-${month}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

/**
 * Resolve a config value from the primary `LAKSHMI_WS_*` variable, falling
 * back to the legacy `TALKOPTIONS_WS_*` name when the new one is unset/empty.
 */
function pickEnv(env: NodeJS.ProcessEnv, suffix: string): string | undefined {
  const primary = env[`LAKSHMI_WS_${suffix}`];
  if (primary !== undefined && primary.trim() !== '') return primary;
  const legacy = env[`TALKOPTIONS_WS_${suffix}`];
  if (legacy !== undefined && legacy.trim() !== '') return legacy;
  return primary;
}

export function loadLakshmiLiveConfig(env: NodeJS.ProcessEnv = process.env): LakshmiLiveConfig {
  // Tests should not open an outbound socket unless explicitly enabled.
  const testEnvironment = Boolean(env.VITEST) || env.NODE_ENV === 'test';
  const enabled = parseBooleanEnv(pickEnv(env, 'ENABLED'), !testEnvironment);
  const url = (pickEnv(env, 'URL') || 'wss://wssreact.talkoptions.in/').trim();
  // Deterministic non-guest connection identifier: auto-{appname} (spec §3.2).
  const token = (pickEnv(env, 'TOKEN') || '').trim() || 'auto-strategy-factory';
  const autoSubscribeDefaults = parseBooleanEnv(pickEnv(env, 'AUTO_SUBSCRIBE_DEFAULTS'), true);
  const autoAtmOptions = parseBooleanEnv(pickEnv(env, 'AUTO_ATM_OPTIONS'), false);
  const atmUnderlying = (pickEnv(env, 'ATM_UNDERLYING') || 'NIFTY').trim().toUpperCase();
  const atmExchangeRaw = Number(pickEnv(env, 'ATM_EXCHANGE') ?? 1);
  const atmExchange = [1, 2].includes(atmExchangeRaw) ? atmExchangeRaw : 1;
  const atmStrikeSteps = Math.min(5, Math.max(0, positiveIntEnv(pickEnv(env, 'ATM_STEPS'), 0) - 1));
  const reconnectDelaySeconds = positiveIntEnv(pickEnv(env, 'RECONNECT_DELAY_SECONDS'), 3);
  const staleAfterSeconds = positiveIntEnv(pickEnv(env, 'STALE_SECONDS'), 15);
  // 50 ms default keeps typical tick-to-UI latency well under 200 ms while
  // coalescing bursts of ticks into one snapshot frame.
  const streamCoalesceMs = Math.min(
    2000,
    Math.max(10, positiveIntEnv(pickEnv(env, 'STREAM_COALESCE_MS'), 50)),
  );
  const suryaDefinitionId = (env.SURYA_DEFINITION_ID || '1').trim() || '1';
  const atmTargets: AtmOptionTarget[] = [
    {
      underlying: atmUnderlying,
      exchange: atmExchange,
      definitionId: (pickEnv(env, 'ATM_DEFINITION_ID') || suryaDefinitionId).trim() || suryaDefinitionId,
      strikeSteps: atmStrikeSteps,
    },
  ];
  const bseAtmEnabled = parseBooleanEnv(pickEnv(env, 'ATM_BSE_ENABLED'), true);
  if (bseAtmEnabled) {
    const bseUnderlying = (pickEnv(env, 'ATM_BSE_UNDERLYING') || 'SENSEX').trim().toUpperCase();
    const bseExchangeRaw = Number(pickEnv(env, 'ATM_BSE_EXCHANGE') ?? 2);
    const bseExchange = [1, 2].includes(bseExchangeRaw) ? bseExchangeRaw : 2;
    const bseDefinitionId = (pickEnv(env, 'ATM_BSE_DEFINITION_ID') || '22').trim() || '22';
    const bseStrikeSteps = atmStepsEnv(pickEnv(env, 'ATM_BSE_STEPS'), atmStrikeSteps);
    if (!atmTargets.some((t) => t.underlying === bseUnderlying && t.exchange === bseExchange)) {
      atmTargets.push({
        underlying: bseUnderlying,
        exchange: bseExchange,
        definitionId: bseDefinitionId,
        strikeSteps: bseStrikeSteps,
      });
    }
  }
  let defaultSubscriptions = LAKSHMI_DEFAULT_SUBSCRIPTIONS.map((s) => ({ ...s }));
  const subscriptionsOverride = pickEnv(env, 'SUBSCRIPTIONS');
  if (subscriptionsOverride && subscriptionsOverride.trim() !== '') {
    try {
      const parsed = JSON.parse(subscriptionsOverride);
      if (Array.isArray(parsed)) {
        const validated: LakshmiSubscription[] = [];
        for (const item of parsed) {
          const v = validateLakshmiSubscription({ ...item, subscribe: true });
          if (v.ok && v.subscription) {
            validated.push({
              exchange: v.subscription.exchange,
              lvl: v.subscription.lvl,
              feedSegment: v.subscription.feedSegment,
              token: v.subscription.token,
            });
          }
        }
        if (validated.length > 0) defaultSubscriptions = validated;
      }
    } catch {
      // Keep defaults on malformed override; status exposes the effective list.
    }
  }
  return {
    enabled,
    url,
    token,
    autoSubscribeDefaults,
    autoAtmOptions,
    atmUnderlying,
    atmExchange,
    atmStrikeSteps,
    atmTargets,
    reconnectDelaySeconds,
    staleAfterSeconds,
    streamCoalesceMs,
    defaultSubscriptions,
  };
}

export function maskLakshmiUrl(baseUrl: string): string {
  try {
    const u = new URL(baseUrl);
    if (u.searchParams.has('token')) u.searchParams.set('token', '***');
    return u.toString();
  } catch {
    return baseUrl.replace(/token=[^&]*/i, 'token=***');
  }
}

export function buildLakshmiWsUrl(baseUrl: string, token: string): string {
  const u = new URL(baseUrl);
  if (!u.searchParams.has('token')) u.searchParams.set('token', token);
  return u.toString();
}

export function validateLakshmiSubscription(input: unknown):
  | { ok: true; subscription: LakshmiSubscription & { subscribe: boolean } }
  | { ok: false; code: string; message: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'Subscription request must be an object.' };
  }
  const raw = input as Record<string, unknown>;
  const exchangeRaw = raw.exchange === undefined || raw.exchange === null || raw.exchange === '' ? 1 : Number(raw.exchange);
  if (![1, 2, 3].includes(exchangeRaw)) {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'exchange must be 1 (NSE), 2 (BSE) or 3 (MCX).' };
  }
  const lvl = Number(raw.lvl);
  if (lvl !== 1 && lvl !== 2) {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'lvl must be 1 (Level 1) or 2 (Level 2).' };
  }
  const feedSegment = String(raw.feedSegment ?? '').trim().toUpperCase();
  if (!FEED_SEGMENTS.has(feedSegment)) {
    return { ok: false, code: 'UNKNOWN_SEGMENT', message: 'feedSegment must be IX_CM, CM, FO or CD.' };
  }
  const tokenRaw = raw.token;
  if (typeof tokenRaw !== 'string' && typeof tokenRaw !== 'number') {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'token is required (string or number).' };
  }
  const token = String(tokenRaw).trim();
  if (!token || token.length > 64) {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'token must be 1-64 characters.' };
  }
  if (typeof raw.subscribe !== 'boolean') {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'subscribe must be true or false.' };
  }
  if (lvl === 2 && feedSegment === 'IX_CM') {
    return { ok: false, code: 'INVALID_SUBSCRIPTION', message: 'Level 2 depth is not available for IX_CM indices.' };
  }
  if (exchangeRaw === 3 && feedSegment !== 'FO') {
    return { ok: false, code: 'UNKNOWN_SEGMENT', message: 'MCX supports the FO segment only.' };
  }
  if (feedSegment === 'CD' && exchangeRaw !== 1) {
    return { ok: false, code: 'UNKNOWN_SEGMENT', message: 'CD is available on NSE (exchange 1) only.' };
  }
  return {
    ok: true,
    subscription: {
      exchange: exchangeRaw,
      lvl,
      feedSegment,
      token,
      subscribe: raw.subscribe,
      ...(typeof raw.requestId === 'string' && raw.requestId.trim() ? { requestId: raw.requestId.trim() } : {}),
    },
  };
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value);
  return s.length > 0 ? s : null;
}

export function mapLakshmiTick(message: Record<string, unknown>, nowIso = new Date().toISOString()): LakshmiLiveTick | null {
  const type = Number(message.type);
  if (type !== 100 && type !== 101) return null;
  const exchange = toNumber(message.exchange) ?? 1;
  let payload: Record<string, unknown> | null = null;
  const rawData = message.data;
  try {
    if (typeof rawData === 'string') {
      const parsed = JSON.parse(rawData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>;
    } else if (rawData && typeof rawData === 'object' && !Array.isArray(rawData)) {
      payload = rawData as Record<string, unknown>;
    }
  } catch {
    payload = null;
  }
  if (!payload) return null;
  const tokenRaw = payload.Token ?? payload.token;
  if (tokenRaw === undefined || tokenRaw === null || String(tokenRaw).trim() === '') return null;
  const token = String(tokenRaw).trim();
  const feedSegment = String(payload.FeedSegment ?? payload.feedSegment ?? '').trim().toUpperCase();
  const sequenceRaw = toNumber(message.sequence);
  return {
    exchange,
    feedSegment,
    token,
    type: type as 100 | 101,
    sequence: sequenceRaw === null ? null : Math.trunc(sequenceRaw),
    feedTime: toStringOrNull(message.feedTime),
    receivedAt: toStringOrNull(message.receivedAt),
    ltt: toStringOrNull(payload.LTT ?? payload.Ltt),
    ltp: toNumber(payload.LTP ?? payload.Ltp),
    change: toNumber(payload.Change),
    changePer: toNumber(payload.ChangePer),
    volume: toNumber(payload.Volume),
    oi: toNumber(payload.OI),
    open: toNumber(payload.Open),
    high: toNumber(payload.High),
    low: toNumber(payload.Low),
    close: toNumber(payload.Close),
    pClose: toNumber(payload.PClose),
    payload,
    storedAtUtc: nowIso,
  };
}

export function parseLakshmiMessage(raw: string, nowIso = new Date().toISOString()): ParsedLakshmiMessage {
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch (error) {
    return { kind: 'invalid', error: error instanceof Error ? error.message : 'Invalid JSON' };
  }
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return { kind: 'invalid', error: 'Message must be a JSON object' };
  }
  const msg = message as Record<string, unknown>;
  const type = msg.type;
  if (typeof type === 'string') {
    switch (type.toLowerCase()) {
      case 'ping':
        return { kind: 'ping' };
      case 'hello':
        return {
          kind: 'hello',
          protocolVersion: toStringOrNull(msg.protocolVersion) ?? undefined,
          server: toStringOrNull(msg.server) ?? undefined,
          serverVersion: toStringOrNull(msg.serverVersion) ?? undefined,
          heartbeat: msg.heartbeat,
          exchanges: msg.exchanges,
        };
      case 'ack':
        return {
          kind: 'ack',
          requestId: toStringOrNull(msg.requestId) ?? undefined,
          action: toStringOrNull(msg.action) ?? undefined,
          success: typeof msg.success === 'boolean' ? msg.success : undefined,
          alreadySubscribed: typeof msg.alreadySubscribed === 'boolean' ? msg.alreadySubscribed : undefined,
          raw: msg,
        };
      case 'nack':
        return {
          kind: 'nack',
          requestId: toStringOrNull(msg.requestId) ?? undefined,
          action: toStringOrNull(msg.action) ?? undefined,
          success: typeof msg.success === 'boolean' ? msg.success : undefined,
          errorCode: toStringOrNull(msg.errorCode) ?? undefined,
          message: toStringOrNull(msg.message) ?? undefined,
          raw: msg,
        };
      case 'warning':
        return {
          kind: 'warning',
          code: toStringOrNull(msg.code) ?? undefined,
          message: toStringOrNull(msg.message) ?? undefined,
          graceSeconds: toNumber(msg.graceSeconds) ?? undefined,
          raw: msg,
        };
      case 'policy':
        return {
          kind: 'policy',
          requestId: toStringOrNull(msg.requestId) ?? undefined,
          heartbeat: msg.heartbeat,
          exchanges: msg.exchanges,
        };
      default:
        return { kind: 'ignored', rawType: type };
    }
  }
  if (typeof type === 'number' && (type === 100 || type === 101)) {
    const tick = mapLakshmiTick(msg, nowIso);
    if (tick) return { kind: 'tick', tick };
    return { kind: 'ignored', rawType: type };
  }
  return { kind: 'ignored', rawType: type };
}

export function mapTickToQuote(tick: LakshmiLiveTick, staleAfterSeconds = 15, nowMs = Date.now()): LakshmiLiveQuote | null {
  if (tick.ltp === null || tick.ltp === undefined) return null;
  const key = `${tick.exchange}:${tick.feedSegment}:${tick.token}`;
  const meta = INDEX_QUOTE_META[key];
  if (!meta) return null;
  const stamp = tick.receivedAt || tick.feedTime || tick.storedAtUtc;
  const parsed = Date.parse(stamp);
  const ageMs = Number.isFinite(parsed) ? Math.max(0, nowMs - parsed) : null;
  const ageSeconds = ageMs === null ? null : Math.round((ageMs / 1000) * 1000) / 1000;
  return {
    symbol: meta.symbol,
    name: meta.name,
    exchange: tick.exchange,
    feedSegment: tick.feedSegment,
    token: tick.token,
    price: tick.ltp,
    change: tick.change ?? 0,
    changePercent: tick.changePer ?? 0,
    open: tick.open ?? 0,
    high: tick.high ?? 0,
    low: tick.low ?? 0,
    prevClose: tick.pClose ?? tick.close ?? 0,
    volume: tick.volume ?? 0,
    updatedAt: stamp,
    feedTime: tick.feedTime,
    receivedAt: tick.receivedAt,
    sequence: tick.sequence,
    ageSeconds,
    stale: ageSeconds !== null && ageSeconds > staleAfterSeconds,
    source: 'LAKSHMI_WS',
  };
}

@Injectable()
export class LakshmiLiveService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LakshmiLiveService.name);
  private readonly config: LakshmiLiveConfig;
  private readonly suryaConfig: InstrumentMasterConfig | null;
  private readonly autoAtmAttempted = new Set<string>();

  private socket: any | null = null;
  private shouldConnect = false;
  private connected = false;
  private socketState = 'NOT_CONNECTED';
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private requestCounter = 0;

  private protocolVersion: string | null = null;
  private server: string | null = null;
  private serverVersion: string | null = null;
  private heartbeat: unknown = null;
  private exchanges: unknown = null;
  private lastConnectedUtc: string | null = null;
  private lastMessageUtc: string | null = null;
  private lastTickUtc: string | null = null;
  private lastError = '';
  private lastWarning: { code?: string; message?: string; graceSeconds?: number; atUtc: string } | null = null;
  private lastAck: { requestId?: string; action?: string; alreadySubscribed?: boolean; atUtc: string } | null = null;
  private lastNack: { requestId?: string; action?: string; errorCode?: string; message?: string; atUtc: string } | null = null;

  private messagesReceived = 0;
  private ticksReceived = 0;
  private ignoredMessages = 0;
  private invalidMessages = 0;

  private readonly subscriptions = new Map<string, LakshmiSubscription>();
  private readonly pendingRequests = new Map<string, { subscription: LakshmiSubscription; action: 'subscribe' | 'unsubscribe' }>();
  private readonly latestTicks = new Map<string, LakshmiLiveTick>();
  private readonly optionMeta = new Map<string, {
    underlying: string;
    expiry: string;
    strike: number;
    side: 'CE' | 'PE';
    lotSize: number | null;
    symbol: string;
  }>();
  private readonly streamStats = new Map<string, { lastFeedTimeMs: number | null; lastSequence: number | null; outOfOrder: number; duplicates: number }>();
  private readonly streamListeners = new Set<(frame: LakshmiStreamFrame) => void>();
  private streamTimer: ReturnType<typeof setTimeout> | null = null;
  private streamDirty = false;
  private streamSeq = 0;
  private streamFramesSent = 0;
  private streamLastSentUtc: string | null = null;

  constructor() {
    this.config = loadLakshmiLiveConfig();
    this.suryaConfig = loadInstrumentMasterConfig().config;
    if (this.config.autoSubscribeDefaults) {
      for (const sub of this.config.defaultSubscriptions) {
        this.subscriptions.set(this.subscriptionKey(sub), { ...sub });
      }
    }
  }

  onModuleInit(): void {
    if (!this.config.enabled) {
      this.logger.log('Lakshmi Algo WebSocket disabled (LAKSHMI_WS_ENABLED=false).');
      return;
    }
    this.connect();
  }

  onModuleDestroy(): void {
    this.shouldConnect = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.streamTimer) {
      clearTimeout(this.streamTimer);
      this.streamTimer = null;
    }
    this.streamListeners.clear();
    const socket = this.socket;
    this.socket = null;
    this.connected = false;
    this.socketState = 'CLOSED';
    try {
      socket?.close();
    } catch {
      // best effort on shutdown
    }
  }

  /** Public control used by tests/ops; starts or keeps the connection alive. */
  connect(): void {
    if (!this.config.enabled) {
      this.lastError = 'LAKSHMI_WS_DISABLED';
      return;
    }
    if (this.socket && (this.socket.readyState === 0 || this.socket.readyState === 1)) {
      this.shouldConnect = true;
      return;
    }
    this.shouldConnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const WebSocketCtor = (globalThis as any).WebSocket;
    if (typeof WebSocketCtor !== 'function') {
      this.lastError = 'WEBSOCKET_RUNTIME_UNAVAILABLE';
      this.logger.warn('Global WebSocket runtime is unavailable; live broadcast disabled.');
      return;
    }
    let url: string;
    try {
      url = buildLakshmiWsUrl(this.config.url, this.config.token);
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'INVALID_URL';
      this.logger.warn(`Invalid Lakshmi WebSocket URL: ${maskLakshmiUrl(this.config.url)}`);
      return;
    }
    try {
      this.socketState = 'CONNECTING';
      const socket = new WebSocketCtor(url);
      this.socket = socket;
      socket.addEventListener('open', () => this.handleOpen(socket));
      socket.addEventListener('message', (event: any) => this.handleSocketMessage(socket, event));
      socket.addEventListener('error', (event: any) => {
        this.lastError = event?.message || 'WEBSOCKET_ERROR';
        this.logger.warn(`Lakshmi Algo WebSocket error: ${this.lastError}`);
      });
      socket.addEventListener('close', (event: any) => this.handleClose(socket, event));
      this.logger.log(`Connecting to Lakshmi Algo WebSocket ${maskLakshmiUrl(url)}`);
    } catch (error) {
      this.socket = null;
      this.connected = false;
      this.socketState = 'CLOSED';
      this.lastError = error instanceof Error ? error.message : 'WEBSOCKET_CONNECT_FAILED';
      this.logger.warn(`Lakshmi Algo WebSocket connect failed: ${this.lastError}`);
      this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.shouldConnect = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connected = false;
    const socket = this.socket;
    this.socket = null;
    this.socketState = socket ? 'CLOSING' : 'NOT_CONNECTED';
    try {
      socket?.close();
    } catch {
      // ignore
    }
    this.socketState = 'CLOSED';
  }

  private handleOpen(socket: any): void {
    if (socket !== this.socket) return;
    this.connected = true;
    this.socketState = 'OPEN';
    this.lastConnectedUtc = new Date().toISOString();
    this.lastError = '';
    this.reconnectAttempts = 0;
    this.logger.log('Lakshmi Algo WebSocket connected.');
    this.sendPolicyRequest();
    for (const sub of this.subscriptions.values()) {
      this.sendSubscriptionRequest(sub, true);
    }
  }

  private handleSocketMessage(socket: any, event: any): void {
    if (socket !== this.socket) return;
    let raw: string;
    const data = event?.data;
    if (typeof data === 'string') raw = data;
    else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(data)) raw = data.toString('utf8');
    else raw = String(data ?? '');
    this.handleRawMessage(raw);
  }

  private handleClose(socket: any, event: any): void {
    if (socket !== this.socket) return;
    this.socket = null;
    this.connected = false;
    this.socketState = 'CLOSED';
    if (!this.lastError && event?.code && event.code !== 1000) {
      this.lastError = `WEBSOCKET_CLOSED_${event.code}`;
    }
    this.logger.warn(`Lakshmi Algo WebSocket closed (code=${event?.code ?? 'unknown'}).`);
    this.scheduleReconnect();
  }

  /**
   * Subscribe to coalesced SSE snapshot frames (Sprint 4). Returns an
   * unsubscribe function. Listeners are invoked at most once per
   * `streamCoalesceMs`, never inside tick parsing itself.
   */
  subscribeStream(listener: (frame: LakshmiStreamFrame) => void): () => void {
    this.streamListeners.add(listener);
    return () => {
      this.streamListeners.delete(listener);
    };
  }

  getStreamStats(): Record<string, unknown> {
    return {
      clients: this.streamListeners.size,
      framesSent: this.streamFramesSent,
      lastSentUtc: this.streamLastSentUtc,
      coalesceMs: this.config.streamCoalesceMs,
    };
  }

  private scheduleStreamFrame(): void {
    if (this.streamListeners.size === 0) return;
    this.streamDirty = true;
    if (this.streamTimer) return;
    this.streamTimer = setTimeout(() => {
      this.streamTimer = null;
      if (!this.streamDirty || this.streamListeners.size === 0) return;
      this.streamDirty = false;
      this.emitStreamFrame();
    }, this.config.streamCoalesceMs);
    (this.streamTimer as any).unref?.();
  }

  private emitStreamFrame(): void {
    const now = new Date();
    this.streamSeq += 1;
    const snapshot = this.getSnapshot(now.getTime()) as {
      capturedAtUtc: string;
      status: Record<string, unknown>;
      quotes: LakshmiLiveQuote[];
      options: Array<Record<string, unknown>>;
      ticks: LakshmiLiveTick[];
    };
    const frame: LakshmiStreamFrame = {
      ...snapshot,
      sentAtUtc: now.toISOString(),
      streamSeq: this.streamSeq,
    };
    this.streamFramesSent += 1;
    this.streamLastSentUtc = frame.sentAtUtc;
    for (const listener of Array.from(this.streamListeners)) {
      try {
        listener(frame);
      } catch {
        // A browser write failure must never break market-data ingestion.
      }
    }
  }

  private scheduleReconnect(): void {
    if (!this.shouldConnect || this.reconnectTimer) return;
    const delayMs = Math.max(1, this.config.reconnectDelaySeconds) * 1000;
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldConnect) this.connect();
    }, delayMs);
    (this.reconnectTimer as any).unref?.();
  }

  private sendPolicyRequest(): void {
    const requestId = this.nextRequestId('policy');
    this.sendRaw({ type: 'get_policy', requestId });
  }

  private sendRaw(payload: Record<string, unknown>): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== 1) return false;
    try {
      socket.send(JSON.stringify(payload));
      return true;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'WEBSOCKET_SEND_FAILED';
      return false;
    }
  }

  private nextRequestId(prefix: string): string {
    this.requestCounter += 1;
    return `sf-${prefix}-${this.requestCounter}`;
  }

  private subscriptionKey(sub: Pick<LakshmiSubscription, 'exchange' | 'lvl' | 'feedSegment' | 'token'>): string {
    return `${sub.exchange}:${sub.lvl}:${sub.feedSegment}:${sub.token}`;
  }

  private tickKey(exchange: number, feedSegment: string, token: string): string {
    return `${exchange}:${feedSegment.toUpperCase()}:${token}`;
  }

  private sendSubscriptionRequest(sub: LakshmiSubscription, subscribe: boolean): string | null {
    if (!this.connected) return null;
    const requestId = this.nextRequestId(subscribe ? 'sub' : 'unsub');
    this.pendingRequests.set(requestId, {
      subscription: { exchange: sub.exchange, lvl: sub.lvl, feedSegment: sub.feedSegment, token: sub.token },
      action: subscribe ? 'subscribe' : 'unsubscribe',
    });
    const sent = this.sendRaw({
      requestId,
      exchange: sub.exchange,
      lvl: sub.lvl,
      feedSegment: sub.feedSegment,
      token: sub.token,
      subscribe,
    });
    if (!sent) this.pendingRequests.delete(requestId);
    return sent ? requestId : null;
  }

  /** Handle one raw JSON frame from the WebSocket server (also used by tests). */
  handleRawMessage(raw: string, now: Date = new Date()): void {
    this.messagesReceived += 1;
    const nowIso = now.toISOString();
    this.lastMessageUtc = nowIso;
    const parsed = parseLakshmiMessage(raw, nowIso);
    switch (parsed.kind) {
      case 'ping':
        this.sendRaw({ type: 'pong' });
        return;
      case 'hello':
        this.protocolVersion = parsed.protocolVersion ?? this.protocolVersion;
        this.server = parsed.server ?? this.server;
        this.serverVersion = parsed.serverVersion ?? this.serverVersion;
        this.heartbeat = parsed.heartbeat ?? this.heartbeat;
        this.exchanges = parsed.exchanges ?? this.exchanges;
        this.logger.log(
          `Lakshmi Algo WebSocket hello: protocol=${this.protocolVersion ?? 'unknown'}${this.protocolVersion && this.protocolVersion !== EXPECTED_PROTOCOL_VERSION ? ` (expected=${EXPECTED_PROTOCOL_VERSION})` : ''}`,
        );
        return;
      case 'policy':
        this.heartbeat = parsed.heartbeat ?? this.heartbeat;
        this.exchanges = parsed.exchanges ?? this.exchanges;
        return;
      case 'ack': {
        this.lastAck = {
          requestId: parsed.requestId,
          action: parsed.action,
          alreadySubscribed: parsed.alreadySubscribed,
          atUtc: nowIso,
        };
        if (parsed.requestId) this.pendingRequests.delete(parsed.requestId);
        return;
      }
      case 'nack': {
        this.lastNack = {
          requestId: parsed.requestId,
          action: parsed.action,
          errorCode: parsed.errorCode,
          message: parsed.message,
          atUtc: nowIso,
        };
        const pending = parsed.requestId ? this.pendingRequests.get(parsed.requestId) : undefined;
        if (parsed.requestId) this.pendingRequests.delete(parsed.requestId);
        if (pending?.action === 'subscribe') {
          this.subscriptions.delete(this.subscriptionKey(pending.subscription));
        }
        this.logger.warn(
          `Lakshmi Algo WebSocket nack: action=${parsed.action ?? 'unknown'} code=${parsed.errorCode ?? 'UNKNOWN'} message=${parsed.message ?? ''}`,
        );
        return;
      }
      case 'warning':
        this.lastWarning = {
          code: parsed.code,
          message: parsed.message,
          graceSeconds: parsed.graceSeconds,
          atUtc: nowIso,
        };
        this.logger.warn(`Lakshmi Algo WebSocket warning: ${parsed.code ?? 'UNKNOWN'} ${parsed.message ?? ''}`);
        return;
      case 'tick': {
        const tick = parsed.tick;
        this.ticksReceived += 1;
        this.lastTickUtc = nowIso;
        this.latestTicks.set(this.tickKey(tick.exchange, tick.feedSegment, tick.token), tick);
        this.trackStreamOrder(tick);
        this.scheduleStreamFrame();
        if (
          this.config.autoAtmOptions &&
          tick.type === 100 &&
          tick.feedSegment === 'IX_CM' &&
          tick.ltp !== null
        ) {
          for (const target of this.config.atmTargets) {
            const indexToken =
              target.exchange === 1 && target.underlying === 'NIFTY' ? '4'
                : target.exchange === 1 && target.underlying === 'BANKNIFTY' ? '8'
                  : target.exchange === 2 && target.underlying === 'SENSEX' ? '1'
                    : null;
            if (!indexToken || tick.exchange !== target.exchange || tick.token !== indexToken) continue;
            const attemptKey = `${target.exchange}:${target.underlying}`;
            if (this.autoAtmAttempted.has(attemptKey)) continue;
            this.autoAtmAttempted.add(attemptKey);
            void this.subscribeAtmOptions({
              underlying: target.underlying,
              exchange: target.exchange,
              definitionId: target.definitionId,
              strikeSteps: target.strikeSteps,
            })
              .then((res) => {
                if (res.ok) this.logger.log(`Auto-subscribed ATM options ${res.underlying} (exchange ${res.exchange}) ${res.expiry} strike=${res.atmStrike} (${res.contracts?.length ?? 0} contracts).`);
                else this.logger.warn(`Auto ATM option subscription skipped for ${target.underlying}: ${res.code ?? 'UNKNOWN'} ${res.message ?? ''}`);
              })
              .catch((error) => this.logger.warn(`Auto ATM option subscription failed for ${target.underlying}: ${error instanceof Error ? error.message : 'unknown'}`));
          }
        }
        return;
      }
      case 'invalid':
        this.invalidMessages += 1;
        return;
      default:
        this.ignoredMessages += 1;
    }
  }

  private trackStreamOrder(tick: LakshmiLiveTick): void {
    const key = this.tickKey(tick.exchange, tick.feedSegment, tick.token);
    const existing = this.streamStats.get(key) ?? { lastFeedTimeMs: null, lastSequence: null, outOfOrder: 0, duplicates: 0 };
    const feedMs = tick.feedTime ? Date.parse(tick.feedTime) : NaN;
    if (Number.isFinite(feedMs) && feedMs > 0) {
      if (existing.lastFeedTimeMs !== null && feedMs < existing.lastFeedTimeMs) existing.outOfOrder += 1;
      else existing.lastFeedTimeMs = Math.max(existing.lastFeedTimeMs ?? 0, feedMs);
    }
    if (tick.sequence !== null) {
      if (existing.lastSequence !== null && tick.sequence <= existing.lastSequence) {
        if (tick.sequence === existing.lastSequence) existing.duplicates += 1;
        else existing.outOfOrder += 1;
      }
      existing.lastSequence = Math.max(existing.lastSequence ?? 0, tick.sequence);
    }
    this.streamStats.set(key, existing);
  }

  subscribe(input: unknown): LakshmiSubscribeResult {
    const validation = validateLakshmiSubscription(input);
    if (!validation.ok) {
      return { ok: false, code: validation.code, message: validation.message };
    }
    const { subscribe, ...normalized } = validation.subscription;
    const key = this.subscriptionKey(normalized);
    if (subscribe) {
      const existing = this.subscriptions.get(key);
      if (existing) {
        return {
          ok: true,
          accepted: true,
          alreadySubscribed: true,
          sent: false,
          requestId: null,
          subscription: { ...existing },
        };
      }
      if (this.subscriptions.size >= MAX_SUBSCRIPTIONS) {
        return {
          ok: false,
          code: 'SUBSCRIPTION_LIMIT_EXCEEDED',
          message: `Maximum ${MAX_SUBSCRIPTIONS} subscriptions per client reached.`,
        };
      }
      const subscription: LakshmiSubscription = { ...normalized };
      this.subscriptions.set(key, subscription);
      const requestId = this.sendSubscriptionRequest(subscription, true);
      return {
        ok: true,
        accepted: true,
        alreadySubscribed: false,
        sent: requestId !== null,
        requestId,
        subscription: { ...subscription },
      };
    }
    this.subscriptions.delete(key);
    const tickKey = this.tickKey(normalized.exchange, normalized.feedSegment, normalized.token);
    this.latestTicks.delete(tickKey);
    this.optionMeta.delete(tickKey);
    this.streamStats.delete(tickKey);
    const requestId = this.sendSubscriptionRequest(normalized, false);
    return {
      ok: true,
      accepted: true,
      alreadySubscribed: false,
      sent: requestId !== null,
      requestId,
      subscription: { ...normalized },
    };
  }

  /**
   * Resolve the nearest-expiry ATM CE/PE contracts from the configured Surya FO
   * contract master and subscribe them on the live WebSocket feed. Uses the
   * live underlying index tick for the ATM strike (never guesses).
   */
  async subscribeAtmOptions(params: {
    underlying?: string;
    exchange?: number;
    definitionId?: string;
    expiry?: string;
    strikeSteps?: number;
    spot?: number;
  } = {}): Promise<AtmOptionSubscriptionResult> {
    const surya = this.suryaConfig;
    if (!surya) {
      return { ok: false, code: 'SURYA_CONFIG_INVALID', message: 'SURYA_BASE_URL and SURYA_API_KEY are required for option token resolution.' };
    }
    const underlying = (params.underlying ?? this.config.atmUnderlying ?? 'NIFTY').trim().toUpperCase();
    const exchange = params.exchange ?? this.config.atmExchange ?? 1;
    const definitionId = (params.definitionId ?? (exchange === 2 ? '22' : surya.definitionId) ?? '1').trim() || '1';
    const steps = Math.min(5, Math.max(0, Math.trunc(params.strikeSteps ?? this.config.atmStrikeSteps ?? 0)));
    let spot = params.spot ?? null;
    if (spot === null || !Number.isFinite(spot) || spot <= 0) {
      const idxToken = underlying === 'NIFTY' ? '4' : underlying === 'BANKNIFTY' ? '8' : underlying === 'SENSEX' ? '1' : null;
      const idxTick = idxToken ? this.latestTicks.get(`${underlying === 'SENSEX' ? 2 : 1}:IX_CM:${idxToken}`) : null;
      spot = idxTick?.ltp ?? null;
    }
    if (spot === null || !Number.isFinite(spot) || spot <= 0) {
      return { ok: false, code: 'SPOT_UNAVAILABLE', message: `No live ${underlying} spot price available to choose ATM strike.` };
    }

    const rows: Record<string, unknown>[] = [];
    try {
      const pageSize = 20000;
      const symbolFilterKey = definitionId === '22' || exchange === 2 ? 'Symbol' : 'TckrSymb';
      for (let page = 1; page <= 10; page += 1) {
        const qs = new URLSearchParams({
          definitionId,
          page: String(page),
          pageSize: String(pageSize),
          [symbolFilterKey]: underlying,
        });
        const headers: Record<string, string> = { Accept: 'application/json', 'X-API-KEY': surya.apiKey };
        if (surya.clientCode) headers['X-CLIENT-CODE'] = surya.clientCode;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), surya.timeoutMs);
        try {
          const res = await fetch(`${surya.baseUrl}/api/v1/MasterData/data?${qs.toString()}`, { headers, signal: controller.signal });
          const text = await res.text();
          if (!res.ok) return { ok: false, code: `SURYA_HTTP_${res.status}`, message: 'Surya master data request failed.' };
          const body = text ? JSON.parse(text) : null;
          if (!body || body.success === false) return { ok: false, code: 'SURYA_API_ERROR', message: String(body?.message ?? 'Surya master data invalid.') };
          const pageRows = Array.isArray(body?.data?.rows) ? body.data.rows : [];
          rows.push(...(pageRows as Record<string, unknown>[]));
          const totalPages = Number(body?.data?.totalPages ?? 1);
          if (!Number.isFinite(totalPages) || page >= totalPages) break;
        } finally {
          clearTimeout(timer);
        }
      }
    } catch (error) {
      return { ok: false, code: 'SURYA_REQUEST_FAILED', message: error instanceof Error ? error.message : 'Surya request failed.' };
    }

    // Normalize both Surya contract master schemas:
    //  - NSE FO Contract (definitionId=1): FinInstrmId, TckrSymb, XpryDt, StrkPric, OptnTp, MinLot/NewBrdLotQty, StockNm
    //  - BSE F&O Contract (definitionId=22): Token, Symbol, ExpiryDate (DD-MMM-YYYY), StrikePrice, OptionType, LotSize
    const normalized = rows
      .map((r) => ({
        underlying: String(r.TckrSymb ?? r.Symbol ?? '').trim().toUpperCase(),
        expiry: normalizeSuryaExpiryDate(r.XpryDt ?? r.ExpiryDate),
        strike: Number(r.StrkPric ?? r.StrikePrice),
        side: String(r.OptnTp ?? r.OptionType ?? '').trim().toUpperCase(),
        token: String(r.FinInstrmId ?? r.Token ?? '').trim(),
        lotSize: Number(r.NewBrdLotQty ?? r.MinLot ?? r.LotSize),
        name: String(r.StockNm ?? '').trim(),
      }))
      .filter((r) => r.underlying === underlying && r.expiry && Number.isFinite(r.strike) && r.strike > 0);

    const expiries = [...new Set(normalized.map((r) => r.expiry))].sort();
    const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const requestedExpiry = normalizeSuryaExpiryDate(params.expiry);
    const expiry = requestedExpiry && expiries.includes(requestedExpiry)
      ? requestedExpiry
      : (expiries.find((d) => d >= todayIst) ?? expiries[0]);
    if (!expiry) {
      return { ok: false, code: 'SURYA_EXPIRY_UNAVAILABLE', message: `No ${underlying} expiry found in Surya contract master (definitionId ${definitionId}).` };
    }
    const chain = normalized.filter((r) => r.expiry === expiry && ['CE', 'PE'].includes(r.side));
    const strikes = [...new Set(chain.map((r) => r.strike))].sort((a, b) => a - b);
    if (strikes.length === 0) {
      return { ok: false, code: 'SURYA_STRIKES_UNAVAILABLE', message: `No strikes found for ${underlying} ${expiry}.` };
    }
    const atmIndex = strikes.reduce((best, s, index) => Math.abs(s - spot!) < Math.abs(strikes[best] - spot!) ? index : best, 0);
    const selectedIndexes = new Set<number>();
    for (let i = atmIndex - steps; i <= atmIndex + steps; i += 1) {
      if (i >= 0 && i < strikes.length) selectedIndexes.add(i);
    }
    const contracts: NonNullable<AtmOptionSubscriptionResult['contracts']> = [];
    for (const i of [...selectedIndexes].sort((a, b) => a - b)) {
      const strike = strikes[i];
      for (const side of ['CE', 'PE'] as const) {
        const match = chain.find((r) => r.strike === strike && r.side === side && /^\d+$/.test(r.token));
        if (!match) continue;
        const token = match.token;
        const result = this.subscribe({ exchange, lvl: 1, feedSegment: 'FO', token, subscribe: true });
        const constructedName = `${underlying}${expiry.replace(/-/g, '')}${strike}${side}`;
        const symbol = match.name || constructedName;
        const lotSize = Number.isFinite(match.lotSize) && match.lotSize > 0 ? Math.round(match.lotSize) : null;
        this.optionMeta.set(this.tickKey(exchange, 'FO', token), {
          underlying,
          expiry,
          strike,
          side,
          lotSize,
          symbol,
        });
        contracts.push({
          token,
          strike,
          side,
          expiry,
          lotSize,
          symbol,
          subscribed: result.ok,
          requestId: result.requestId ?? null,
        });
      }
    }
    return {
      ok: true,
      underlying,
      exchange,
      expiry,
      spot,
      atmStrike: strikes[atmIndex],
      strikes: [...selectedIndexes].sort((a, b) => a - b).map((i) => strikes[i]),
      contracts,
    };
  }

  getTicks(): LakshmiLiveTick[] {
    return Array.from(this.latestTicks.values()).sort((a, b) => {
      const ak = `${a.exchange}:${a.feedSegment}:${a.token}`;
      const bk = `${b.exchange}:${b.feedSegment}:${b.token}`;
      return ak.localeCompare(bk);
    });
  }

  getQuotes(nowMs = Date.now()): LakshmiLiveQuote[] {
    const quotes: LakshmiLiveQuote[] = [];
    for (const tick of this.latestTicks.values()) {
      if (tick.type !== 100) continue;
      const quote = mapTickToQuote(tick, this.config.staleAfterSeconds, nowMs);
      if (quote) quotes.push(quote);
    }
    quotes.sort((a, b) => {
      const ai = INDEX_QUOTE_ORDER.indexOf(a.symbol);
      const bi = INDEX_QUOTE_ORDER.indexOf(b.symbol);
      const av = ai === -1 ? 999 : ai;
      const bv = bi === -1 ? 999 : bi;
      return av !== bv ? av - bv : a.symbol.localeCompare(b.symbol);
    });
    return quotes;
  }

  getOptionQuotes(nowMs = Date.now()): Array<Record<string, unknown>> {
    const nowIso = new Date(nowMs).toISOString();
    const out: Array<Record<string, unknown>> = [];
    for (const tick of this.latestTicks.values()) {
      if (tick.type !== 100 || tick.feedSegment === 'IX_CM' || tick.ltp === null) continue;
      const key = this.tickKey(tick.exchange, tick.feedSegment, tick.token);
      const meta = this.optionMeta.get(key);
      const stamp = tick.receivedAt || tick.storedAtUtc;
      const parsed = Date.parse(stamp);
      const ageMs = Number.isFinite(parsed) ? Math.max(0, nowMs - parsed) : null;
      const ageSeconds = ageMs === null ? null : Math.round((ageMs / 1000) * 1000) / 1000;
      const payload = (tick.payload ?? {}) as Record<string, unknown>;
      const symbol = meta?.symbol
        ?? String(payload.TradingSymbol ?? payload.StockNm ?? payload.Symbol ?? payload.symbol ?? `${tick.feedSegment}:${tick.token}`);
      out.push({
        token: tick.token,
        exchange: tick.exchange,
        feedSegment: tick.feedSegment,
        symbol,
        underlying: meta?.underlying ?? null,
        expiry: meta?.expiry ?? null,
        strike: meta?.strike ?? null,
        side: meta?.side ?? null,
        lotSize: meta?.lotSize ?? null,
        price: tick.ltp,
        change: tick.change ?? 0,
        changePercent: tick.changePer ?? 0,
        oi: tick.oi ?? 0,
        volume: tick.volume ?? 0,
        open: tick.open ?? 0,
        high: tick.high ?? 0,
        low: tick.low ?? 0,
        prevClose: tick.pClose ?? tick.close ?? 0,
        updatedAt: stamp,
        feedTime: tick.feedTime,
        receivedAt: tick.receivedAt,
        sequence: tick.sequence,
        ageSeconds,
        stale: ageSeconds !== null && ageSeconds > this.config.staleAfterSeconds,
        source: 'LAKSHMI_WS' as const,
        capturedAtUtc: nowIso,
      });
    }
    out.sort((a, b) => {
      const ae = String(a.expiry ?? '');
      const be = String(b.expiry ?? '');
      if (ae !== be) return ae.localeCompare(be);
      const as = Number(a.strike ?? 0);
      const bs = Number(b.strike ?? 0);
      if (as !== bs) return as - bs;
      return String(a.side ?? '').localeCompare(String(b.side ?? ''));
    });
    return out;
  }

  getStatus(nowMs = Date.now()): Record<string, unknown> {
    const lastTickMs = this.lastTickUtc ? Date.parse(this.lastTickUtc) : NaN;
    const lastTickAgeSeconds = Number.isFinite(lastTickMs)
      ? Math.round(Math.max(0, (nowMs - lastTickMs) / 1000) * 1000) / 1000
      : null;
    const lastMessageMs = this.lastMessageUtc ? Date.parse(this.lastMessageUtc) : NaN;
    const lastMessageAgeSeconds = Number.isFinite(lastMessageMs)
      ? Math.round(Math.max(0, (nowMs - lastMessageMs) / 1000) * 1000) / 1000
      : null;
    return {
      feed: 'LAKSHMI_WS',
      apiVersion: 'v1.0',
      documentation: 'API Docs/Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.md',
      enabled: this.config.enabled,
      shouldConnect: this.shouldConnect,
      connected: this.connected,
      socketState: this.socket?.readyState === 1 ? 'OPEN' : this.socket?.readyState === 0 ? 'CONNECTING' : this.socketState,
      url: maskLakshmiUrl(this.config.url),
      protocolVersion: this.protocolVersion,
      expectedProtocolVersion: EXPECTED_PROTOCOL_VERSION,
      protocolAligned: this.protocolVersion === EXPECTED_PROTOCOL_VERSION,
      server: this.server,
      serverVersion: this.serverVersion,
      heartbeat: this.heartbeat,
      exchanges: this.exchanges,
      lastConnectedUtc: this.lastConnectedUtc,
      lastMessageUtc: this.lastMessageUtc,
      lastTickUtc: this.lastTickUtc,
      lastTickAgeSeconds,
      lastMessageAgeSeconds,
      messagesReceived: this.messagesReceived,
      ticksReceived: this.ticksReceived,
      ignoredMessages: this.ignoredMessages,
      invalidMessages: this.invalidMessages,
      latestTickCount: this.latestTicks.size,
      subscriptions: Array.from(this.subscriptions.values()).map((s) => ({
        exchange: s.exchange,
        lvl: s.lvl,
        feedSegment: s.feedSegment,
        token: s.token,
      })),
      pendingRequestCount: this.pendingRequests.size,
      lastError: this.lastError,
      lastWarning: this.lastWarning,
      lastAck: this.lastAck,
      lastNack: this.lastNack,
      reconnectAttempts: this.reconnectAttempts,
      reconnectDelaySeconds: this.config.reconnectDelaySeconds,
      autoSubscribeDefaults: this.config.autoSubscribeDefaults,
      autoAtmOptions: this.config.autoAtmOptions,
      atmUnderlying: this.config.atmUnderlying,
      atmStrikeSteps: this.config.atmStrikeSteps,
      atmTargets: this.config.atmTargets,
      suryaConfigured: this.suryaConfig !== null,
      staleAfterSeconds: this.config.staleAfterSeconds,
      stream: this.getStreamStats(),
    };
  }

  getSnapshot(nowMs = Date.now()): Record<string, unknown> {
    return {
      capturedAtUtc: new Date(nowMs).toISOString(),
      status: this.getStatus(nowMs),
      quotes: this.getQuotes(nowMs),
      options: this.getOptionQuotes(nowMs),
      ticks: this.getTicks(),
    };
  }
}
