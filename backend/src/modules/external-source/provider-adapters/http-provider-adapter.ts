import { ExternalAuthType } from '@prisma/client';
import {
  ProviderAdapter,
  ProviderCatalogResult,
  ProviderConnectionResult,
  ProviderContext,
  ProviderContractError,
  ProviderEndpointSpec,
  ProviderFetch,
  ProviderSignalEnvelope,
  ProviderSignalLeg,
  ProviderStrategy,
  parseDirection,
  requireString,
} from './provider-adapter';
import { asArray, asBoolean, asDate, asNumber, asString, dotGet } from './json-path';
import { providerTokenCacheKey } from './token-cache';
import { pinnedFetch, resolveSafeProviderTarget } from '../url-safety';

const DEFAULT_TIMEOUT_MS = 15_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_RETRY_ATTEMPTS = 2;
const DEFAULT_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 5_000;

interface HttpResult {
  status: number;
  ok: boolean;
  json: unknown;
  text: string;
  latencyMs: number;
}

class ProviderRequestError extends ProviderContractError {
  constructor(
    readonly statusCode: number | null,
    message: string,
    code = 'EXTERNAL-SRC-REQUEST-FAILED',
  ) {
    super(code, message);
    this.name = 'ProviderRequestError';
  }
}

/**
 * The single HTTP adapter used for every HTTP-based provider. It is deliberately
 * declarative: what to call and which JSON fields to read live in the connection
 * settings, because the specification forbids assuming one provider's API shape
 * applies to another (Part 15 rule 5).
 */
export class HttpProviderAdapter implements ProviderAdapter {
  readonly provider = 'HTTP';

  /** Cached provider access tokens, keyed by connection id + config fingerprint. */
  private readonly tokenCache = new Map<string, { token: string; expiresAt: number }>();
  private readonly tokenKeyBySource = new Map<string, string>();

  constructor(private readonly fetchImpl: ProviderFetch = pinnedFetch as unknown as typeof fetch) {}

  /**
   * The declarative adapter posts one signal per request, so a webhook body is
   * already a single payload. Providers that batch signals override the adapter
   * profile instead (see AalapProviderAdapter).
   */
  splitWebhookPayloads(_ctx: ProviderContext, payload: unknown): unknown[] {
    return [payload];
  }

  async testConnection(ctx: ProviderContext): Promise<ProviderConnectionResult> {
    const checkedAt = new Date().toISOString();
    const endpoint = ctx.settings.endpoints?.test;
    if (!endpoint?.path) {
      return {
        ok: false,
        code: 'EXTERNAL-SRC-ENDPOINT-NOT-CONFIGURED',
        message:
          'no connection-test endpoint is configured for this source; set ' +
          "settings.endpoints.test.path to the provider's documented health endpoint",
        checkedAt,
      };
    }

    try {
      const result = await this.request(ctx, endpoint);
      if (result.status === 401 || result.status === 403) {
        return {
          ok: false,
          code: 'EXTERNAL-SRC-AUTH-FAILED',
          message: `provider rejected the credentials (HTTP ${result.status})`,
          statusCode: result.status,
          latencyMs: result.latencyMs,
          checkedAt,
        };
      }
      return {
        ok: result.ok,
        code: result.ok ? undefined : 'EXTERNAL-SRC-CONNECTION-FAILED',
        message: result.ok ? 'connection succeeded' : `provider returned HTTP ${result.status}`,
        statusCode: result.status,
        latencyMs: result.latencyMs,
        checkedAt,
      };
    } catch (error) {
      return {
        ok: false,
        code: error instanceof ProviderContractError ? error.code : 'EXTERNAL-SRC-CONNECTION-FAILED',
        message: error instanceof Error ? error.message : 'connection failed',
        checkedAt,
      };
    }
  }

  async listStrategies(ctx: ProviderContext): Promise<ProviderCatalogResult> {
    const endpoint = ctx.settings.endpoints?.listStrategies;
    if (!endpoint?.path) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-ENDPOINT-NOT-CONFIGURED',
        'no strategy-catalog endpoint is configured for this source; set ' +
          "settings.endpoints.listStrategies.path to the provider's documented strategy list endpoint",
      );
    }

    const result = await this.request(ctx, endpoint);
    if (!result.ok) {
      throw new ProviderRequestError(
        result.status,
        `catalog sync failed: provider returned HTTP ${result.status}`,
        'EXTERNAL-SRC-CATALOG-FAILED',
      );
    }

    const items = endpoint.itemsPath
      ? asArray(dotGet(result.json, endpoint.itemsPath))
      : asArray(result.json);

    if (!items) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-CATALOG-INVALID',
        endpoint.itemsPath
          ? `catalog response has no array at "${endpoint.itemsPath}"`
          : 'catalog response is not an array; set settings.endpoints.listStrategies.itemsPath',
      );
    }

    const mapping = ctx.settings.catalogMapping ?? {};
    const strategies: ProviderStrategy[] = items.map((item, index) => {
      const read = (path: string | undefined, canonical: string) =>
        dotGet(item, path && path.length > 0 ? path : canonical);

      // Numeric ids are stringified; nothing is invented for a missing id or name.
      const externalStrategyId = asString(read(mapping.externalStrategyId, 'externalStrategyId'));
      const name = asString(read(mapping.name, 'name'));

      if (!externalStrategyId) {
        throw new ProviderContractError(
          'EXTERNAL-SRC-CATALOG-INVALID',
          `catalog item ${index} has no stable external strategy id; set ` +
            'settings.catalogMapping.externalStrategyId to the provider field that carries it',
        );
      }
      if (!name) {
        throw new ProviderContractError(
          'EXTERNAL-SRC-CATALOG-INVALID',
          `catalog item ${index} (${externalStrategyId}) has no name; set settings.catalogMapping.name`,
        );
      }

      return {
        externalStrategyId,
        name,
        description: asString(read(mapping.description, 'description')),
        strategyType: asString(read(mapping.strategyType, 'strategyType')),
        legStructure: read(mapping.legStructure, 'legStructure') ?? null,
        providerStatus: asString(read(mapping.providerStatus, 'providerStatus')),
        isTradable: asBoolean(read(mapping.isTradable, 'isTradable'), true),
        providerUpdatedAt: asDate(read(mapping.providerUpdatedAt, 'providerUpdatedAt')),
      };
    });

    // A single-page array is only treated as the complete catalog when the
    // operator says so; otherwise a paginated response would retire live strategies.
    return { strategies, complete: ctx.settings.catalogComplete === true };
  }

  async listSignals(ctx: ProviderContext): Promise<{ signals: unknown[]; complete: boolean }> {
    const endpoint = ctx.settings.endpoints?.listSignals;
    if (!endpoint?.path) {
      return { signals: [], complete: false };
    }

    const result = await this.request(ctx, endpoint);
    if (!result.ok) {
      throw new ProviderRequestError(
        result.status,
        `signal poll failed: provider returned HTTP ${result.status}`,
        'EXTERNAL-SRC-SIGNAL-POLL-FAILED',
      );
    }

    const items = endpoint.itemsPath
      ? asArray(dotGet(result.json, endpoint.itemsPath))
      : asArray(result.json);

    if (!items) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'signal response is not an array; set settings.endpoints.listSignals.itemsPath',
      );
    }

    return { signals: items, complete: true };
  }

  /**
   * Normalises a provider payload into the canonical envelope. Field paths come
   * from `settings.signalMapping`; unconfigured fields fall back to the documented
   * canonical names. Required identity fields (strategy id, trade reference,
   * direction, instrument) are never defaulted or guessed.
   */
  parseSignal(ctx: ProviderContext, payload: unknown): ProviderSignalEnvelope {
    const mapping = ctx.settings.signalMapping ?? {};
    const read = (field: keyof typeof mapping, canonical: string): unknown => {
      const path = mapping[field];
      return dotGet(payload, path && path.length > 0 ? path : canonical);
    };

    const externalStrategyId = requireString(
      read('externalStrategyId', 'externalStrategyId'),
      'externalStrategyId',
    );
    const externalTradeReferenceId = requireString(
      read('externalTradeReferenceId', 'externalTradeReferenceId'),
      'externalTradeReferenceId',
    );
    const direction = parseDirection(read('direction', 'direction'));
    const instrument = requireString(read('instrument', 'instrument'), 'instrument');

    const legsRaw = asArray(read('legs', 'legs')) ?? [];
    const legs: ProviderSignalLeg[] = legsRaw.map((leg, index) => {
      const action = requireString(dotGet(leg, 'action'), `legs[${index}].action`);
      const side = requireString(dotGet(leg, 'side'), `legs[${index}].side`);
      return {
        externalLegId: asString(dotGet(leg, 'externalLegId')),
        action: action.toUpperCase(),
        side: side.toUpperCase(),
        strikeMethod: asString(dotGet(leg, 'strikeMethod')) ?? undefined,
        strike: dotGet(leg, 'strike') as number | string | null | undefined,
        expiry: asString(dotGet(leg, 'expiry')),
        quantity: asNumber(dotGet(leg, 'quantity')) ?? undefined,
        lotSize: asNumber(dotGet(leg, 'lotSize')),
        lots: asNumber(dotGet(leg, 'lots')) ?? undefined,
        instrumentToken:
          asString(dotGet(leg, 'token')) ?? asString(dotGet(leg, 'instrumentToken')),
        orderType: asString(dotGet(leg, 'orderType'))?.toUpperCase() ?? null,
        limitPrice: asNumber(dotGet(leg, 'limitPrice')) ?? asNumber(dotGet(leg, 'price')),
        triggerPrice: asNumber(dotGet(leg, 'triggerPrice')) ?? asNumber(dotGet(leg, 'stopPrice')),
      };
    });

    const tradingDateRaw = read('tradingDate', 'tradingDate');
    const tradingDate = tradingDateRaw instanceof Date
      ? tradingDateRaw.toISOString().slice(0, 10)
      : asString(tradingDateRaw);

    return {
      externalStrategyId,
      externalTradeReferenceId,
      externalEntrySignalId: asString(read('externalEntrySignalId', 'externalEntrySignalId')),
      externalExitSignalId: asString(read('externalExitSignalId', 'externalExitSignalId')),
      externalSignalId: asString(read('externalSignalId', 'externalSignalId')),
      direction,
      instrument,
      underlying: asString(read('underlying', 'underlying')),
      exchange: asString(read('exchange', 'exchange')),
      segment: asString(read('segment', 'segment')),
      tradingDate,
      quantity: asNumber(read('quantity', 'quantity')),
      lots: asNumber(read('lots', 'lots')),
      capitalRequired: asNumber(read('capitalRequired', 'capitalRequired')),
      entryPrice: asNumber(read('entryPrice', 'entryPrice')),
      notes: asString(read('notes', 'notes')),
      legs,
      raw: payload,
    };
  }

  private async request(
    ctx: ProviderContext,
    endpoint: ProviderEndpointSpec,
    body?: Record<string, unknown>,
    isAuthEndpoint = false,
  ): Promise<HttpResult> {
    const method = endpoint.method ?? (body ? 'POST' : 'GET');
    const url = this.buildUrl(ctx.baseUrl, endpoint.path);
    // Sprint 6: validate URL + resolve DNS once and pin that exact public address
    // for the request socket (eliminates DNS-rebinding TOCTOU). The target is
    // re-resolved before every retry attempt below.
    const timeoutMs = clamp(
      ctx.settings.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      MIN_TIMEOUT_MS,
      MAX_TIMEOUT_MS,
    );
    const attempts = Math.max(
      1,
      Math.min(5, (ctx.settings.retryAttempts ?? DEFAULT_RETRY_ATTEMPTS) + 1),
    );
    const backoffMs = clamp(ctx.settings.retryBackoffMs ?? DEFAULT_BACKOFF_MS, 0, MAX_BACKOFF_MS);

    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const target = await resolveSafeProviderTarget(url, 'provider request URL');
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        // The token endpoint must not try to authenticate with the token it is
        // about to issue, otherwise acquiring a token recurses forever.
        const headers = isAuthEndpoint
          ? { accept: 'application/json' }
          : await this.buildHeaders(ctx);
        if (body) headers['content-type'] = 'application/json';

        const response = await this.fetchImpl(url, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
          redirect: 'error',
          pinnedAddress: target.address,
          pinnedFamily: target.family,
        } as any);

        if (response.status >= 300 && response.status < 400) {
          throw new ProviderContractError(
            'EXTERNAL-SRC-REDIRECT',
            `provider responded with a redirect (HTTP ${response.status}); redirects are not followed`,
          );
        }

        const text = await response.text();
        const latencyMs = Date.now() - startedAt;
        let json: unknown = null;
        if (text.length > 0) {
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
        }

        // Retry only transport-shaped failures; a 4xx is a contract or auth
        // problem and repeating it would hammer the provider.
        if ((response.status >= 500 || response.status === 429) && attempt < attempts) {
          lastError = new ProviderRequestError(
            response.status,
            `provider returned HTTP ${response.status}`,
          );
          await this.sleep(backoffMs * attempt);
          continue;
        }

        return { status: response.status, ok: response.ok, json, text, latencyMs };
      } catch (error) {
        if (error instanceof ProviderContractError) throw error;
        lastError = error;
        if (attempt < attempts) {
          await this.sleep(backoffMs * attempt);
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (lastError instanceof ProviderContractError) throw lastError;
    const reason = lastError instanceof Error ? lastError.message : 'network error';
    throw new ProviderRequestError(
      null,
      `could not reach the provider at ${endpoint.path} (${reason})`,
      'EXTERNAL-SRC-UNREACHABLE',
    );
  }

  private async buildHeaders(ctx: ProviderContext): Promise<Record<string, string>> {
    const headers: Record<string, string> = { accept: 'application/json' };
    const credentials = ctx.credentials;

    switch (ctx.authType) {
      case ExternalAuthType.API_KEY: {
        const value = credentials.apiKey ?? credentials.accessToken;
        if (value) headers[ctx.settings.apiKeyHeader ?? 'x-api-key'] = value;
        break;
      }
      case ExternalAuthType.BASIC: {
        const user = credentials.username ?? ctx.username ?? '';
        const password = credentials.password ?? '';
        if (user || password) {
          headers.authorization = `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;
        }
        break;
      }
      case ExternalAuthType.JWT_LOGIN:
      case ExternalAuthType.OAUTH2_CLIENT_CREDENTIALS: {
        const token = await this.accessToken(ctx);
        if (token) {
          const headerName = ctx.settings.authHeader ?? 'authorization';
          headers[headerName] = headerName === 'authorization' ? `Bearer ${token}` : token;
        }
        break;
      }
      case ExternalAuthType.HMAC_WEBHOOK:
      case ExternalAuthType.NONE:
      default:
        break;
    }

    return headers;
  }

  /** Exchanges configured credentials for an access token, cached until expiry. */
  private async accessToken(ctx: ProviderContext): Promise<string | null> {
    if (ctx.credentials.accessToken) return ctx.credentials.accessToken;
    if (
      ctx.authType !== ExternalAuthType.JWT_LOGIN &&
      ctx.authType !== ExternalAuthType.OAUTH2_CLIENT_CREDENTIALS
    ) {
      return null;
    }

    const cacheKey = providerTokenCacheKey(ctx);
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.token;

    const endpoint = ctx.settings.endpoints?.auth;
    if (!endpoint?.path) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AUTH-ENDPOINT-MISSING',
        'this source authenticates with a token but no token endpoint is configured; ' +
          'set settings.endpoints.auth.path or store an access token instead',
      );
    }

    const body =
      ctx.authType === ExternalAuthType.OAUTH2_CLIENT_CREDENTIALS
        ? {
            grant_type: 'client_credentials',
            client_id: ctx.clientId ?? ctx.credentials.username ?? ctx.username ?? '',
            client_secret: ctx.credentials.apiSecret ?? ctx.credentials.password ?? '',
          }
        : {
            username: ctx.credentials.username ?? ctx.username ?? '',
            password: ctx.credentials.password ?? '',
          };

    const result = await this.request(ctx, endpoint, body, true);
    if (!result.ok) {
      throw new ProviderRequestError(
        result.status,
        `token endpoint returned HTTP ${result.status}`,
        'EXTERNAL-SRC-AUTH-FAILED',
      );
    }

    const token = asString(
      dotGet(result.json, ctx.settings.authTokenPath ?? 'access_token') ??
        dotGet(result.json, 'token'),
    );
    if (!token) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AUTH-TOKEN-MISSING',
        'token endpoint succeeded but returned no access token; set settings.authTokenPath',
      );
    }

    const expiresIn = asNumber(dotGet(result.json, 'expires_in')) ?? 300;
    const previousKey = this.tokenKeyBySource.get(ctx.sourceId);
    if (previousKey && previousKey !== cacheKey) this.tokenCache.delete(previousKey);
    this.tokenKeyBySource.set(ctx.sourceId, cacheKey);
    this.tokenCache.set(cacheKey, {
      token,
      // Refresh 30s early so a token cannot expire in flight.
      expiresAt: Date.now() + Math.max(30, expiresIn - 30) * 1000,
    });
    return token;
  }

  private buildUrl(baseUrl: string, path: string): string {
    const base = baseUrl.replace(/\/+$/, '');
    const suffix = path.startsWith('/') ? path : `/${path}`;
    return `${base}${suffix}`;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
