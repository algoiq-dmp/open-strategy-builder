import { createHash } from 'crypto';
import type { ProviderContext } from './provider-adapter';

/**
 * Cache key for provider access tokens. Includes a fingerprint of the source
 * URL, auth configuration and credentials so rotating credentials or changing
 * the base URL/auth mode cannot reuse a token acquired for the previous
 * configuration.
 */
export function providerTokenCacheKey(ctx: ProviderContext): string {
  const credentialRecord = (ctx.credentials ?? {}) as Record<string, unknown>;
  const credentialKeys = Object.keys(credentialRecord).sort();
  const credentials = credentialKeys.map((key) => [key, credentialRecord[key]]);
  const fingerprint = JSON.stringify({
    baseUrl: ctx.baseUrl,
    authType: ctx.authType,
    clientId: ctx.clientId ?? null,
    username: ctx.username ?? null,
    credentials,
    authHeader: ctx.settings.authHeader ?? null,
    authTokenPath: ctx.settings.authTokenPath ?? null,
    authEndpoint: ctx.settings.endpoints?.auth ?? null,
    aalap: ctx.settings.aalap ?? null,
  });
  return `${ctx.sourceId}:${createHash('sha256').update(fingerprint).digest('hex').slice(0, 32)}`;
}
