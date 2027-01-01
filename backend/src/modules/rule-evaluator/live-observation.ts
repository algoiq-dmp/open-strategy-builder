import type { MarketObservationInput } from './rule-evaluator.types';

/**
 * Builds an observe-only MarketObservationInput from the live Lakshmi Algo
 * WebSocket snapshot (quotes + ATM option quotes). Pure function so every
 * mapping rule and fail-closed check is unit-testable without network I/O.
 *
 * Honest field mapping:
 *  - underlying price/open/high/low/volume from the live index quote
 *  - previous close from the quote (used as previous-bar reference for CROSSES_*)
 *  - option_premium from a selected live option quote (token or underlying+side)
 *  - days_to_expiry computed from the option expiry (IST date) when available
 *  - Greeks / IV / indicator series are NOT present in this feed and are left
 *    missing (the evaluator reports INSUFFICIENT_DATA instead of guessing).
 */

export interface LiveObservationRequest {
  underlying?: string;
  token?: string;
  side?: 'CE' | 'PE';
  daysToExpiry?: number;
  allowStale?: boolean;
  positionPnl?: number;
  positionPnlPct?: number;
  highestPnl?: number;
  elapsedMinutes?: number;
  entryPremium?: number;
  indicatorSettings?: MarketObservationInput['indicatorSettings'];
}

export interface LiveSnapshotLike {
  capturedAtUtc?: string;
  status?: Record<string, unknown> | null;
  quotes?: Array<Record<string, unknown>>;
  options?: Array<Record<string, unknown>>;
}

export interface LiveObservationMeta {
  feed: 'LAKSHMI_WS';
  connected: boolean;
  socketState: string | null;
  underlyingRequested: string;
  quoteSymbol: string;
  quoteUpdatedAt: string;
  quoteAgeSeconds: number | null;
  quoteStale: boolean;
  optionToken: string | null;
  optionSide: string | null;
  optionExpiry: string | null;
  optionStrike: number | null;
  optionPrice: number | null;
}

export type LiveObservationBuildResult =
  | { ok: true; observation: MarketObservationInput & Record<string, unknown>; meta: LiveObservationMeta }
  | { ok: false; code: 'LIVE_MARKET_DATA_UNAVAILABLE' | 'LIVE_MARKET_DATA_STALE' | 'LIVE_FEED_NOT_CONNECTED'; message: string };

const SYMBOL_ALIASES: Record<string, string> = {
  'NIFTY 50': 'NIFTY',
  NIFTY50: 'NIFTY',
  'NIFTY BANK': 'BANKNIFTY',
  'BANK NIFTY': 'BANKNIFTY',
  'BSE SENSEX': 'SENSEX',
  'INDIA VIX': 'INDIAVIX',
  'BSE 100': 'BSE100',
  'BSE 500': 'BSE500',
  'BSE BANKEX': 'BANKEX',
  'BSE IT': 'BSEIT',
};

export function normalizeUnderlying(value: unknown): string {
  const raw = String(value ?? '').trim().toUpperCase();
  if (!raw) return '';
  return SYMBOL_ALIASES[raw] || raw.replace(/\s+/g, '');
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function positiveNumber(value: unknown): number | undefined {
  const n = finiteNumber(value);
  return n !== undefined && n > 0 ? n : undefined;
}

/** Primary underlying configured on the strategy (marketSelection.indices[0]). */
export function defaultUnderlyingFromStrategy(strategy: any): string {
  const ms = strategy?.marketSelection;
  let indices: unknown = null;
  if (ms && typeof ms === 'object' && !Array.isArray(ms)) indices = (ms as any).indices;
  if (typeof ms === 'string') {
    try {
      const parsed = JSON.parse(ms);
      if (parsed && typeof parsed === 'object') indices = parsed.indices;
    } catch {
      /* ignore malformed JSON */
    }
  }
  const list = Array.isArray(indices) ? indices : [];
  for (const item of list) {
    const normalized = normalizeUnderlying(item);
    if (normalized) return normalized;
  }
  return 'NIFTY';
}

function daysBetweenIstDates(fromIso: string, expiry: string): number | undefined {
  const from = /^(\d{4})-(\d{2})-(\d{2})/.exec(fromIso);
  const exp = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(expiry ?? ''));
  if (!from || !exp) return undefined;
  const fromUtc = Date.UTC(Number(from[1]), Number(from[2]) - 1, Number(from[3]));
  const expUtc = Date.UTC(Number(exp[1]), Number(exp[2]) - 1, Number(exp[3]));
  const diff = Math.round((expUtc - fromUtc) / 86_400_000);
  return diff >= 0 ? diff : undefined;
}

function istDateString(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function buildLiveObservationFromSnapshot(
  snapshot: LiveSnapshotLike | null | undefined,
  request: LiveObservationRequest = {},
  now: Date = new Date(),
): LiveObservationBuildResult {
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, code: 'LIVE_MARKET_DATA_UNAVAILABLE', message: 'Live market-data snapshot is unavailable.' };
  }
  const status = snapshot.status && typeof snapshot.status === 'object' ? snapshot.status : null;
  const connected = status ? status.connected === true : true;
  if (status && status.connected !== true) {
    return {
      ok: false,
      code: 'LIVE_FEED_NOT_CONNECTED',
      message: `Lakshmi Algo WebSocket is not connected (socketState=${String(status.socketState ?? 'unknown')}${status.lastError ? `, error=${String(status.lastError)}` : ''}).`,
    };
  }
  const requested = normalizeUnderlying(request.underlying) || 'NIFTY';
  const quotes = Array.isArray(snapshot.quotes) ? snapshot.quotes : [];
  const quote = quotes.find((q) => normalizeUnderlying(q?.symbol) === requested);
  if (!quote) {
    const available = quotes
      .map((q) => String(q?.symbol ?? ''))
      .filter(Boolean)
      .join(', ');
    return {
      ok: false,
      code: 'LIVE_MARKET_DATA_UNAVAILABLE',
      message: `No live quote for ${requested}${available ? ` (available: ${available})` : ''}.`,
    };
  }
  const price = finiteNumber(quote.price);
  if (price === undefined) {
    return { ok: false, code: 'LIVE_MARKET_DATA_UNAVAILABLE', message: `Live quote for ${requested} has no LTP.` };
  }
  const stale = quote.stale === true;
  if (stale && request.allowStale !== true) {
    return {
      ok: false,
      code: 'LIVE_MARKET_DATA_STALE',
      message: `Live quote for ${requested} is stale (${quote.updatedAt ? `updated ${String(quote.updatedAt)}` : 'no timestamp'}). Pass allowStale=true only for diagnostics.`,
    };
  }

  const quoteAt = String(quote.updatedAt || snapshot.capturedAtUtc || now.toISOString());
  const capturedMs = Date.parse(String(snapshot.capturedAtUtc || ''));
  const quoteMs = Date.parse(quoteAt);
  const computedAgeSeconds =
    Number.isFinite(capturedMs) && Number.isFinite(quoteMs)
      ? Math.max(0, Math.round(((capturedMs - quoteMs) / 1000) * 1000) / 1000)
      : null;
  const ageSeconds =
    finiteNumber(quote.ageSeconds) !== undefined ? finiteNumber(quote.ageSeconds)! : computedAgeSeconds;

  // Option quote selection: exact token > underlying+side > underlying.
  const options = Array.isArray(snapshot.options) ? snapshot.options : [];
  let option: Record<string, unknown> | undefined;
  if (request.token) {
    option = options.find((o) => String(o?.token ?? '') === String(request.token).trim());
  }
  if (!option) {
    const matching = options.filter((o) => {
      const sameUnderlying = normalizeUnderlying(o?.underlying) === requested;
      if (!sameUnderlying) return false;
      if (request.side) return String(o?.side ?? '').toUpperCase() === request.side;
      return true;
    });
    if (matching.length > 0) {
      matching.sort((a, b) => {
        const ae = String(a.expiry ?? '9999-99-99');
        const be = String(b.expiry ?? '9999-99-99');
        if (ae !== be) return ae.localeCompare(be);
        const as = Math.abs((finiteNumber(a.strike) ?? price) - price);
        const bs = Math.abs((finiteNumber(b.strike) ?? price) - price);
        return as - bs;
      });
      option = matching[0];
    }
  }
  const optionPrice = option ? positiveNumber(option.price) : undefined;
  const optionExpiry = option && typeof option.expiry === 'string' && option.expiry.trim() ? option.expiry.trim() : null;
  const optionStrike = option ? finiteNumber(option.strike) : undefined;
  const optionSide = option && typeof option.side === 'string' ? option.side.toUpperCase() : null;
  const optionToken = option && option.token !== undefined && option.token !== null ? String(option.token) : null;

  const asOfIso = quoteAt;
  const asOfDate = Number.isFinite(Date.parse(asOfIso)) ? new Date(asOfIso) : now;
  const daysToExpiry =
    finiteNumber(request.daysToExpiry) !== undefined
      ? Math.trunc(finiteNumber(request.daysToExpiry)!)
      : optionExpiry
        ? daysBetweenIstDates(istDateString(asOfDate), optionExpiry)
        : undefined;

  const observation: MarketObservationInput & Record<string, unknown> = {
    asOf: asOfIso,
    symbol: String(quote.symbol ?? requested),
    price,
    close: price,
    ...(positiveNumber(quote.open) !== undefined ? { open: positiveNumber(quote.open) } : {}),
    ...(positiveNumber(quote.high) !== undefined ? { high: positiveNumber(quote.high) } : {}),
    ...(positiveNumber(quote.low) !== undefined ? { low: positiveNumber(quote.low) } : {}),
    ...(positiveNumber(quote.volume) !== undefined ? { volume: positiveNumber(quote.volume) } : {}),
    ...(positiveNumber(quote.prevClose) !== undefined
      ? { previous: { price: positiveNumber(quote.prevClose), close: positiveNumber(quote.prevClose) } }
      : {}),
    ...(optionPrice !== undefined ? { optionPremium: optionPrice } : {}),
    ...(daysToExpiry !== undefined ? { daysToExpiry } : {}),
    ...(finiteNumber(request.positionPnl) !== undefined ? { positionPnl: finiteNumber(request.positionPnl) } : {}),
    ...(finiteNumber(request.positionPnlPct) !== undefined ? { positionPnlPct: finiteNumber(request.positionPnlPct) } : {}),
    ...(finiteNumber(request.highestPnl) !== undefined ? { highestPnl: finiteNumber(request.highestPnl) } : {}),
    ...(finiteNumber(request.elapsedMinutes) !== undefined ? { elapsedMinutes: finiteNumber(request.elapsedMinutes) } : {}),
    ...(finiteNumber(request.entryPremium) !== undefined ? { entryPremium: finiteNumber(request.entryPremium) } : {}),
    ...(request.indicatorSettings ? { indicatorSettings: request.indicatorSettings } : {}),
    source: 'LAKSHMI_WS',
    liveObservation: true,
  };

  const meta: LiveObservationMeta = {
    feed: 'LAKSHMI_WS',
    connected,
    socketState: status && status.socketState !== undefined ? String(status.socketState) : null,
    underlyingRequested: requested,
    quoteSymbol: String(quote.symbol ?? requested),
    quoteUpdatedAt: quoteAt,
    quoteAgeSeconds: ageSeconds ?? null,
    quoteStale: stale,
    optionToken,
    optionSide,
    optionExpiry,
    optionStrike: optionStrike ?? null,
    optionPrice: optionPrice ?? null,
  };

  return { ok: true, observation, meta };
}
