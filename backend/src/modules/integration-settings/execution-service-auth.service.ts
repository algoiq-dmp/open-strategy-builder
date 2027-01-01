import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { IntegrationSettingsService } from './integration-settings.service';

/**
 * Sprint 26 — service-identity authentication for the execution callback
 * endpoint (VEGA_ADAPTER_CONTRACT.md §8, Part 12).
 *
 * A service caller signs each request with a shared secret (never a human
 * credential):
 *
 *   canonical = METHOD \n PATH \n sha256_hex(rawBody) \n timestamp \n nonce
 *   x-service-signature = hex(HMAC-SHA256(EXECUTION_SERVICE_SECRET, canonical))
 *
 * - `x-service-timestamp`: unix seconds (or milliseconds), replay window 300 s
 *   (`EXECUTION_SERVICE_TOLERANCE_SECONDS`).
 * - `x-service-nonce`: single-use; replay is rejected using the durable
 *   IdempotencyRecord UNIQUE(scope, key) constraint so it holds across workers.
 * - The signature covers the exact raw request body bytes (not re-serialised
 *   JSON), so tampering with a single byte fails.
 * - If `EXECUTION_SERVICE_SECRET` is not configured the endpoint refuses
 *   requests (503) instead of accepting unsigned events.
 */

export interface ServiceAuthInput {
  method: string;
  path: string;
  rawBody: string | Buffer;
  headers: Record<string, unknown>;
  now?: number;
}

export interface ServiceAuthResult {
  ok: boolean;
  status?: number;
  code?: string;
  message?: string;
}

function headerValue(headers: Record<string, unknown>, name: string): string | null {
  const direct = headers[name] ?? headers[name.toLowerCase()];
  const value = Array.isArray(direct) ? direct[0] : direct;
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function buildServiceSignature(params: {
  method: string;
  path: string;
  rawBody: string | Buffer;
  timestamp: string;
  nonce: string;
  secret: string;
}): string {
  const body = Buffer.isBuffer(params.rawBody)
    ? params.rawBody
    : Buffer.from(params.rawBody, 'utf8');
  const bodyHash = createHash('sha256').update(body).digest('hex');
  const canonical = [
    params.method.toUpperCase(),
    params.path,
    bodyHash,
    params.timestamp,
    params.nonce,
  ].join('\n');
  return createHmac('sha256', params.secret).update(canonical).digest('hex');
}

@Injectable()
export class ExecutionServiceAuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly integration?: IntegrationSettingsService,
  ) {}

  private verificationSecrets(): string[] {
    const secrets: string[] = [];
    try {
      for (const value of this.integration?.getInboundVerificationSecrets?.() ?? []) {
        if (value && value.trim()) secrets.push(value.trim());
      }
    } catch {
      // Settings unavailable or unreadable: fall back to environment only.
    }
    const envSecret = process.env.EXECUTION_SERVICE_SECRET?.trim();
    if (envSecret) secrets.push(envSecret);
    return Array.from(new Set(secrets));
  }

  isConfigured(): boolean {
    return this.verificationSecrets().length > 0;
  }

  async verify(input: ServiceAuthInput): Promise<ServiceAuthResult> {
    const secrets = this.verificationSecrets();
    if (secrets.length === 0) {
      return {
        ok: false,
        status: 503,
        code: 'EXECUTION-SERVICE-AUTH-NOT-CONFIGURED',
        message:
          'No service signing key is configured (save the Kuber Alpha integration API key or set EXECUTION_SERVICE_SECRET); service-signed ingestion is disabled',
      };
    }

    const timestamp = headerValue(input.headers, 'x-service-timestamp');
    const nonce = headerValue(input.headers, 'x-service-nonce');
    const signature = headerValue(input.headers, 'x-service-signature');
    if (!timestamp || !nonce || !signature) {
      return {
        ok: false,
        status: 401,
        code: 'EXECUTION-SERVICE-AUTH-MISSING',
        message: 'x-service-timestamp, x-service-nonce and x-service-signature headers are required',
      };
    }
    if (nonce.length > 120) {
      return {
        ok: false,
        status: 401,
        code: 'EXECUTION-SERVICE-AUTH-INVALID',
        message: 'x-service-nonce is too long',
      };
    }

    const toleranceRaw = Number(process.env.EXECUTION_SERVICE_TOLERANCE_SECONDS ?? 300);
    const tolerance = Number.isFinite(toleranceRaw)
      ? Math.min(3600, Math.max(30, toleranceRaw))
      : 300;
    const tsNumber = Number(timestamp);
    if (!Number.isFinite(tsNumber)) {
      return {
        ok: false,
        status: 401,
        code: 'EXECUTION-SERVICE-AUTH-INVALID',
        message: 'x-service-timestamp must be a unix timestamp',
      };
    }
    const nowMs = input.now ?? Date.now();
    const tsSeconds = tsNumber > 1e12 ? Math.floor(tsNumber / 1000) : tsNumber;
    if (Math.abs(Math.floor(nowMs / 1000) - tsSeconds) > tolerance) {
      return {
        ok: false,
        status: 401,
        code: 'EXECUTION-SERVICE-AUTH-EXPIRED',
        message: `request timestamp is outside the ${tolerance}s replay window`,
      };
    }

    const receivedHex = signature.toLowerCase().replace(/^sha256=/, '');
    if (!/^[0-9a-f]{64}$/.test(receivedHex)) {
      return {
        ok: false,
        status: 401,
        code: 'EXECUTION-SERVICE-AUTH-INVALID',
        message: 'x-service-signature is malformed',
      };
    }
    const receivedBytes = Buffer.from(receivedHex, 'hex');
    const signatureMatches = secrets.some((secret) => {
      const expectedHex = buildServiceSignature({
        method: input.method,
        path: input.path,
        rawBody: input.rawBody,
        timestamp,
        nonce,
        secret,
      });
      return timingSafeEqual(Buffer.from(expectedHex, 'hex'), receivedBytes);
    });
    if (!signatureMatches) {
      return {
        ok: false,
        status: 401,
        code: 'EXECUTION-SERVICE-AUTH-INVALID',
        message: 'service signature does not match the request',
      };
    }

    // Single-use nonce: the DB UNIQUE(scope, key) decides across workers.
    const body = Buffer.isBuffer(input.rawBody)
      ? input.rawBody
      : Buffer.from(input.rawBody, 'utf8');
    const bodyHash = createHash('sha256').update(body).digest('hex');
    try {
      await this.prisma.idempotencyRecord.create({
        data: {
          scope: 'execution-service-nonce',
          key: nonce,
          requestHash: bodyHash,
          status: 'COMPLETED',
          expiresAt: new Date(nowMs + tolerance * 1000),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return {
          ok: false,
          status: 409,
          code: 'EXECUTION-SERVICE-NONCE-REPLAYED',
          message: 'x-service-nonce was already used; sign a fresh request',
        };
      }
      throw error;
    }

    // Best-effort cleanup of expired nonces (never blocks the request).
    void this.prisma.idempotencyRecord
      .deleteMany({
        where: { scope: 'execution-service-nonce', expiresAt: { lt: new Date(nowMs) } },
      })
      .catch(() => undefined);

    return { ok: true };
  }
}
