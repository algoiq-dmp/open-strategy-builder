import { ExecutionContext, SetMetadata } from '@nestjs/common';
import type { ThrottlerOptions } from '@nestjs/throttler';

/**
 * Sprint 30 — rate-limit settings.
 *
 * The global default throttle stays at 60 requests/min per IP, but provider
 * webhook routes get their own bucket (default 600/min) instead of sharing the
 * interactive 60/min bucket: a morning signal burst must not be throttled, and
 * webhook traffic must not exhaust the operator UI quota.
 *
 * The dedicated webhook throttler only applies to handlers marked with
 * `@WebhookRoute()` (which are also `@SkipThrottle({ default: true })`); every
 * other route keeps the default bucket only. Both buckets remain active — the
 * exemption is not an unthrottled endpoint.
 */

export const WEBHOOK_ROUTE_META = 'algoiq:webhook-route';

/** Marks a handler as a provider webhook for the dedicated throttle bucket. */
export const WebhookRoute = () => SetMetadata(WEBHOOK_ROUTE_META, true);

export interface ThrottleSettings {
  apiLimit: number;
  apiTtlMs: number;
  webhookLimit: number;
  webhookTtlMs: number;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 1) return fallback;
  return parsed;
}

export function loadThrottleSettings(env: NodeJS.ProcessEnv = process.env): ThrottleSettings {
  return {
    apiLimit: positiveInt(env.API_THROTTLE_LIMIT, 60),
    apiTtlMs: positiveInt(env.API_THROTTLE_TTL_MS, 60000),
    webhookLimit: positiveInt(env.WEBHOOK_THROTTLE_LIMIT, 600),
    webhookTtlMs: positiveInt(env.WEBHOOK_THROTTLE_TTL_MS, 60000),
  };
}

export function isWebhookThrottledRoute(context: ExecutionContext): boolean {
  try {
    const handler = context.getHandler();
    const controller = context.getClass();
    return (
      Reflect.getMetadata(WEBHOOK_ROUTE_META, handler) === true ||
      Reflect.getMetadata(WEBHOOK_ROUTE_META, controller) === true
    );
  } catch {
    return false;
  }
}

/** Options array for `ThrottlerModule.forRoot(...)`. */
export function buildThrottlerOptions(env: NodeJS.ProcessEnv = process.env): ThrottlerOptions[] {
  const settings = loadThrottleSettings(env);
  return [
    {
      name: 'default',
      ttl: settings.apiTtlMs,
      limit: settings.apiLimit,
    },
    {
      name: 'webhook',
      ttl: settings.webhookTtlMs,
      limit: settings.webhookLimit,
      skipIf: (context) => !isWebhookThrottledRoute(context),
    },
  ];
}
