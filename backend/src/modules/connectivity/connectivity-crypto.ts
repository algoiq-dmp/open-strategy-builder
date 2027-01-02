import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import {
  CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS,
  CONNECTIVITY_HEADERS,
} from './connectivity.types';

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Engine/application handshake canonical string (mirrors Kuber Alpha EngineHandshakeProtocol). */
export function buildEngineCanonical(
  method: string,
  path: string,
  body: string | Buffer | null | undefined,
  engineId: string,
  keyId: string,
  timestamp: string,
  nonce: string,
): string {
  const bodyBuffer = Buffer.isBuffer(body)
    ? body
    : Buffer.from(body ?? '', 'utf8');
  return [
    String(method || 'POST').trim().toUpperCase(),
    path || '',
    sha256Hex(bodyBuffer),
    String(engineId || '').trim(),
    String(keyId || '').trim(),
    String(timestamp || '').trim(),
    String(nonce || '').trim(),
  ].join('\n');
}

export function buildHandshakeResponseCanonical(
  engineId: string,
  keyId: string,
  serverTimestamp: string,
  requestNonce: string,
): string {
  return ['RESPONSE', String(engineId || '').trim(), String(keyId || '').trim(),
    String(serverTimestamp || '').trim(), String(requestNonce || '').trim()].join('\n');
}

/** Screener canonical string (mirrors Kuber Alpha ScreenerIdentityService). */
export function buildScreenerCanonical(
  method: string,
  path: string,
  body: string | Buffer | null | undefined,
  screenerId: string,
  keyId: string,
  strategyId: string,
  timestamp: string,
  nonce: string,
): string {
  const bodyBuffer = Buffer.isBuffer(body) ? body : Buffer.from(body ?? '', 'utf8');
  return [
    String(method || 'POST').trim().toUpperCase(),
    path || '',
    sha256Hex(bodyBuffer),
    String(screenerId || '').trim(),
    String(keyId || '').trim(),
    String(strategyId || '').trim(),
    String(timestamp || '').trim(),
    String(nonce || '').trim(),
  ].join('\n');
}

export function signCanonical(canonical: string, secret: string): string {
  return createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function verifyCanonicalSignature(
  canonical: string,
  providedSignature: string | null | undefined,
  secret: string,
): boolean {
  let provided = String(providedSignature ?? '').trim().toLowerCase();
  if (provided.startsWith('sha256=')) provided = provided.slice('sha256='.length);
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  const expected = signCanonical(canonical, secret);
  try {
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
  } catch {
    return false;
  }
}

export function newNonce(): string {
  return randomBytes(16).toString('hex');
}

export function newKeySecret(): string {
  return randomBytes(32).toString('base64url');
}

export function newKeyId(prefix: string): string {
  return `${prefix}${randomBytes(16).toString('hex')}`;
}

export function unixSeconds(now: Date = new Date()): string {
  return String(Math.floor(now.getTime() / 1000));
}

export function parseTimestampSeconds(raw: string | null | undefined): number | null {
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value > 1_000_000_000_000 ? Math.floor(value / 1000) : value;
}

export function isValidNonce(raw: string | null | undefined): boolean {
  return /^[A-Za-z0-9_-]{16,128}$/.test(String(raw ?? '').trim());
}

export function isValidSignatureFormat(raw: string | null | undefined): boolean {
  const value = String(raw ?? '').trim().toLowerCase().replace(/^sha256=/, '');
  return /^[a-f0-9]{64}$/.test(value);
}

export function isTimestampWithinTolerance(
  raw: string | null | undefined,
  toleranceSeconds = CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS,
  now: Date = new Date(),
): { ok: boolean; code?: string; seconds?: number } {
  const seconds = parseTimestampSeconds(raw);
  if (seconds === null) return { ok: false, code: 'TIMESTAMP_INVALID' };
  const effectiveTolerance =
    Number.isFinite(toleranceSeconds) && toleranceSeconds > 0
      ? toleranceSeconds
      : CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS;
  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (Math.abs(nowSeconds - seconds) > effectiveTolerance) return { ok: false, code: 'TIMESTAMP_EXPIRED', seconds };
  return { ok: true, seconds };
}

export function headerValue(headers: Record<string, any>, ...names: string[]): string {
  for (const name of names) {
    const value = headers[name] ?? headers[name.toLowerCase()] ?? headers[name.toUpperCase()];
    if (Array.isArray(value)) return String(value[0] ?? '').trim();
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

export function engineHeadersFromRequest(headers: Record<string, any>): {
  engineId: string; keyId: string; timestamp: string; nonce: string; signature: string;
} {
  return {
    engineId: headerValue(headers, CONNECTIVITY_HEADERS.ENGINE_ID, CONNECTIVITY_HEADERS.KA_ENGINE_ID),
    keyId: headerValue(headers, CONNECTIVITY_HEADERS.KEY_ID, CONNECTIVITY_HEADERS.KA_KEY_ID),
    timestamp: headerValue(headers, CONNECTIVITY_HEADERS.TIMESTAMP, CONNECTIVITY_HEADERS.KA_TIMESTAMP),
    nonce: headerValue(headers, CONNECTIVITY_HEADERS.NONCE, CONNECTIVITY_HEADERS.KA_NONCE),
    signature: headerValue(headers, CONNECTIVITY_HEADERS.SIGNATURE, CONNECTIVITY_HEADERS.KA_SIGNATURE),
  };
}

export function screenerHeadersFromRequest(headers: Record<string, any>): {
  screenerId: string; keyId: string; strategyId: string; timestamp: string; nonce: string; signature: string;
} {
  return {
    screenerId: headerValue(headers, CONNECTIVITY_HEADERS.SCREENER_ID, CONNECTIVITY_HEADERS.KA_SCREENER_ID),
    keyId: headerValue(headers, CONNECTIVITY_HEADERS.KEY_ID, CONNECTIVITY_HEADERS.KA_KEY_ID),
    strategyId: headerValue(headers, CONNECTIVITY_HEADERS.STRATEGY_ID, CONNECTIVITY_HEADERS.KA_STRATEGY_ID),
    timestamp: headerValue(headers, CONNECTIVITY_HEADERS.TIMESTAMP, CONNECTIVITY_HEADERS.KA_TIMESTAMP),
    nonce: headerValue(headers, CONNECTIVITY_HEADERS.NONCE, CONNECTIVITY_HEADERS.KA_NONCE),
    signature: headerValue(headers, CONNECTIVITY_HEADERS.SIGNATURE, CONNECTIVITY_HEADERS.KA_SIGNATURE),
  };
}

/** Standard outbound engine headers (Kuber Alpha uses X-KA-*). */
export function buildKuberAlphaHeaders(
  engineId: string,
  keyId: string,
  timestamp: string,
  nonce: string,
  signature: string,
): Record<string, string> {
  return {
    'X-KA-Engine-Id': engineId,
    'X-KA-Key-Id': keyId,
    'X-KA-Timestamp': timestamp,
    'X-KA-Nonce': nonce,
    'X-KA-Signature': signature,
  };
}

export function buildStrategyFactoryHeaders(
  engineId: string,
  keyId: string,
  timestamp: string,
  nonce: string,
  signature: string,
): Record<string, string> {
  return {
    'X-AI-Engine-Id': engineId,
    'X-AI-Key-Id': keyId,
    'X-AI-Timestamp': timestamp,
    'X-AI-Nonce': nonce,
    'X-AI-Signature': signature,
  };
}

export function maskKey(keyId: string, last4: string): string {
  return `${keyId.slice(0, 6)}••••••••${last4}`;
}

export function canonicalJsonString(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJsonString).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((k) => `${JSON.stringify(k)}:${canonicalJsonString(record[k])}`).join(',')}}`;
}
