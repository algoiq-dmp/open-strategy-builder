import { createHash, createHmac, randomUUID } from 'crypto';

/**
 * Shared service-to-service HMAC signing helpers.
 *
 * Canonical string (matches Kuber Alpha ServiceAuthMiddleware / S6 push):
 *
 *   canonical = METHOD \n PATH \n sha256_hex(rawBody) \n timestamp \n nonce
 *   signature = hex(HMAC-SHA256(secret, canonical))
 *
 * Headers: X-Service-Id, X-Service-Timestamp (unix seconds), X-Service-Nonce,
 * X-Service-Signature.
 *
 * This module is intentionally dependency-free so both outbound Route A/S6
 * clients and inbound callback verification can use the same exact scheme.
 */

export interface ServiceAuthSignInput {
  method: string;
  path: string;
  rawBody: string | Buffer;
  secret: string;
  serviceId: string;
  timestamp?: string;
  nonce?: string;
  nowMs?: number;
}

export function sha256HexBody(rawBody: string | Buffer): string {
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody ?? '', 'utf8');
  return createHash('sha256').update(body).digest('hex');
}

export function buildServiceAuthSignature(params: {
  method: string;
  path: string;
  rawBody: string | Buffer;
  timestamp: string;
  nonce: string;
  secret: string;
}): string {
  const canonical = [
    String(params.method ?? '').toUpperCase(),
    params.path,
    sha256HexBody(params.rawBody),
    params.timestamp,
    params.nonce,
  ].join('\n');
  return createHmac('sha256', params.secret).update(canonical).digest('hex');
}

export function buildServiceAuthHeaders(input: ServiceAuthSignInput): Record<string, string> {
  const secret = String(input.secret ?? '').trim();
  if (!secret) {
    throw new Error('SERVICE_AUTH_SECRET_REQUIRED');
  }
  const serviceId = String(input.serviceId ?? '').trim();
  if (!serviceId) {
    throw new Error('SERVICE_AUTH_SERVICE_ID_REQUIRED');
  }
  const timestamp =
    input.timestamp ?? String(Math.floor((input.nowMs ?? Date.now()) / 1000));
  const nonce = input.nonce ?? randomUUID().replace(/-/g, '');
  const signature = buildServiceAuthSignature({
    method: input.method,
    path: input.path,
    rawBody: input.rawBody,
    timestamp,
    nonce,
    secret,
  });
  return {
    'X-Service-Id': serviceId,
    'X-Service-Timestamp': timestamp,
    'X-Service-Nonce': nonce,
    'X-Service-Signature': signature,
  };
}

/**
 * Environment-backed convenience used by legacy sync, risk-governance and
 * strategies callers. Returns null when no service secret is configured so the
 * legacy JWT fallback remains untouched for those existing paths.
 */
export function buildKuberAlphaServiceHeadersFromEnv(
  env: NodeJS.ProcessEnv,
  method: string,
  path: string,
  rawBody: string,
  nowMs: number = Date.now(),
): Record<string, string> | null {
  const secret = env.KUBER_ALPHA_SERVICE_SECRET?.trim();
  if (!secret) return null;
  const serviceId = env.KUBER_ALPHA_SERVICE_ID?.trim() || 'strategy-factory';
  return buildServiceAuthHeaders({
    method,
    path,
    rawBody,
    secret,
    serviceId,
    nowMs,
  });
}
