import { ExternalAuthType, SignalDirection } from '@prisma/client';

/**
 * Sprint 22 — Part 3.1/3.2 provider adapter contract.
 *
 * Providers do not share an API. Nothing here assumes a provider's shape:
 * endpoint paths, response field paths and signal field paths are configuration
 * (`settings` on the connection), and the adapter refuses to act when they are
 * missing. `parseSignal` never guesses a trade reference, instrument or
 * direction — an incomplete payload is rejected with a code.
 *
 * Sprint 23A — two adapters now exist behind this contract:
 *   - `HttpProviderAdapter`: the declarative adapter for any provider whose paths
 *     are configured on the connection (profile `GENERIC`, the default).
 *   - `AalapProviderAdapter`: the built-in connector for the documented Aalap
 *     Trade Connector API (`API Docs/Aalap_API_DOCUMENTATION.md`), selected by
 *     `settings.providerProfile = 'AALAP'`.
 */

/** Injection token for the active adapter (resolved per request by the router). */
export const PROVIDER_ADAPTER = 'PROVIDER_ADAPTER';

/** Aalap connector options. Read only when providerProfile is 'AALAP'. */
export interface AalapProviderSettings {
  /** Header carrying Aalap's internal bypass key on login. Default `x-bypass`. */
  bypassHeader?: string;
  /**
   * Stable User-Agent. Aalap binds the token to the User-Agent captured at
   * login (device binding), so this must not change for the lifetime of a token.
   */
  userAgent?: string;
  /** YYYY-MM-DD filter for the signal-dashboard poll. Default: today (Asia/Kolkata). */
  signalDate?: string;
  /**
   * Poll Aalap's closed-signals feed (`getCloseTradingCalls`) for exits.
   * Default true. Entries are delivered by Aalap's STRATEGY_ENTRY webhook.
   */
  pollClosedCalls?: boolean;
}

export interface ProviderCredentials {
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  username?: string;
  password?: string;
  webhookSecret?: string;
}

export interface ProviderEndpointSpec {
  method?: 'GET' | 'POST';
  /** Appended to the connection's apiBaseUrl, e.g. `/api/v1/strategies`. */
  path: string;
  /** Dot path to the array in the response body, e.g. `data.items`. */
  itemsPath?: string;
}

export interface ProviderRouteAExecutionDefaults {
  orderType?: 'LIMIT' | 'MARKET' | 'SL' | 'SL-M';
  product?: 'NRML' | 'MIS' | 'CNC';
  validity?: 'DAY' | 'IOC';
  exchange?: 'NSE' | 'BSE';
  segment?: 'FO' | 'CM' | 'CD' | 'MCX';
}

export interface ProviderRouteASettings {
  enabled?: boolean;
  sourceId?: string;
  sourceType?: string;
  ownerSubLogin?: string;
  strategyAllowlist?: string[];
  paperTestSource?: boolean;
  pollingEnabled?: boolean;
  executionDefaults?: ProviderRouteAExecutionDefaults;
}

export interface ProviderSettings {
  timeoutMs?: number;
  retryAttempts?: number;
  retryBackoffMs?: number;
  /**
   * Built-in adapter profile. `GENERIC` (default) uses the declarative HTTP
   * adapter; `AALAP` selects the Aalap connector whose endpoint paths and
   * payload shapes come from Aalap's own documentation.
   */
  providerProfile?: 'GENERIC' | 'AALAP';
  /** Options for the Aalap connector (providerProfile `AALAP` only). */
  aalap?: AalapProviderSettings;
  endpoints?: {
    /** Token endpoint for JWT_LOGIN / OAUTH2_CLIENT_CREDENTIALS. */
    auth?: ProviderEndpointSpec;
    test?: ProviderEndpointSpec;
    listStrategies?: ProviderEndpointSpec;
    listSignals?: ProviderEndpointSpec;
  };
  /** Dot path to the access token in the auth response. Defaults to `access_token`. */
  authTokenPath?: string;
  /** Header used for token auth. Defaults to `Authorization: Bearer <token>`. */
  authHeader?: string;
  /** Header used for API_KEY auth. Defaults to `x-api-key`. */
  apiKeyHeader?: string;
  /** Field paths inside each catalog item. */
  catalogMapping?: {
    externalStrategyId?: string;
    name?: string;
    description?: string;
    strategyType?: string;
    providerStatus?: string;
    providerUpdatedAt?: string;
    legStructure?: string;
    isTradable?: string;
  };
  /** Field paths inside each signal payload. */
  signalMapping?: {
    externalStrategyId?: string;
    externalTradeReferenceId?: string;
    externalEntrySignalId?: string;
    externalExitSignalId?: string;
    externalSignalId?: string;
    direction?: string;
    instrument?: string;
    underlying?: string;
    exchange?: string;
    segment?: string;
    tradingDate?: string;
    legs?: string;
    quantity?: string;
    lots?: string;
    capitalRequired?: string;
    entryPrice?: string;
    notes?: string;
  };
  webhook?: {
    /**
     * `HMAC` (default): HMAC-SHA256 over `<timestamp>.<raw body>`.
     * `SHARED_SECRET`: static header equality, which is how Aalap signs its
     * STRATEGY_ENTRY push (`X-Webhook-Secret`). Never weaker than a configured
     * secret: the header is still mandatory and compared in constant time.
     */
    mode?: 'HMAC' | 'SHARED_SECRET';
    /** Header carrying the shared secret when mode is SHARED_SECRET. Default `x-webhook-secret`. */
    secretHeader?: string;
    signatureHeader?: string;
    timestampHeader?: string;
    toleranceSeconds?: number;
    /** Force HMAC verification (SHARED_SECRET is rejected when true). */
    requireSignature?: boolean;
    /** SHARED_SECRET mode: require a fresh timestamp header as well. */
    requireTimestamp?: boolean;
    /** SHARED_SECRET mode: optional caller IP allow-list (exact IP or IPv4 CIDR). */
    allowedIps?: string[];
  };
  /**
   * Set true only when the provider's catalog response is a complete list.
   * When false (default) a sync never retires strategies it did not see, because
   * a paginated response would otherwise disable half the catalog.
   */
  catalogComplete?: boolean;
  /** Optional allow-list so an unexpected provider strategy is held, not traded. */
  allowedExternalStrategyIds?: string[];
  /** Route A (Sprint 4) source binding and execution defaults (non-secret). */
  routeA?: ProviderRouteASettings;
}

export interface ProviderContext {
  sourceId: string;
  provider: string;
  baseUrl: string;
  authType: ExternalAuthType;
  clientId?: string | null;
  username?: string | null;
  credentials: ProviderCredentials;
  settings: ProviderSettings;
}

export interface ProviderConnectionResult {
  ok: boolean;
  message: string;
  code?: string;
  statusCode?: number;
  latencyMs?: number;
  checkedAt: string;
}

export interface ProviderStrategy {
  externalStrategyId: string;
  name: string;
  description: string | null;
  strategyType: string | null;
  legStructure: unknown;
  providerStatus: string | null;
  isTradable: boolean;
  providerUpdatedAt: Date | null;
}

export interface ProviderCatalogResult {
  strategies: ProviderStrategy[];
  /** True when the response is the provider's complete list, so absent rows can be retired. */
  complete: boolean;
}

export interface ProviderSignalLeg {
  externalLegId?: string | null;
  action: string;
  side: string;
  strikeMethod?: string;
  strike?: number | string | null;
  expiry?: string | null;
  quantity?: number;
  lotSize?: number | null;
  lots?: number;
  /** Execution fields the provider supplied verbatim (never guessed). */
  instrumentToken?: string | null;
  orderType?: string | null;
  limitPrice?: number | null;
  triggerPrice?: number | null;
}

export interface ProviderSignalEnvelope {
  externalStrategyId: string;
  externalTradeReferenceId: string;
  externalEntrySignalId: string | null;
  externalExitSignalId: string | null;
  /** Provider's own event id, when it supplies one. */
  externalSignalId: string | null;
  direction: SignalDirection;
  instrument: string;
  underlying: string | null;
  exchange: string | null;
  segment: string | null;
  tradingDate: string | null;
  quantity: number | null;
  lots: number | null;
  capitalRequired: number | null;
  entryPrice: number | null;
  notes: string | null;
  legs: ProviderSignalLeg[];
  raw: unknown;
}

export class ProviderContractError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderContractError';
  }
}

/** Injectable fetch, so adapter tests never touch the network. */
export type ProviderFetch = typeof fetch;

export interface ExternalProviderAdapter {
  readonly provider: string;
  testConnection(ctx: ProviderContext): Promise<ProviderConnectionResult>;
  listStrategies(ctx: ProviderContext): Promise<ProviderCatalogResult>;
  listSignals(ctx: ProviderContext): Promise<{ signals: unknown[]; complete: boolean }>;
  parseSignal(ctx: ProviderContext, payload: unknown): ProviderSignalEnvelope;
}

/**
 * The adapter surface the signal pipeline injects. Identical to
 * ExternalProviderAdapter plus webhook batch splitting: most providers post one
 * signal per request (`[payload]`), while Aalap posts every new strategy of the
 * morning scan in one STRATEGY_ENTRY body and expects one signal per strategy.
 */
export interface ProviderAdapter extends ExternalProviderAdapter {
  splitWebhookPayloads(ctx: ProviderContext, payload: unknown): unknown[];
}

const VALID_DIRECTIONS = new Set<string>(Object.values(SignalDirection));

export function parseDirection(raw: unknown): SignalDirection {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[\s-]+/g, '_') : '';
  if (!VALID_DIRECTIONS.has(value)) {
    throw new ProviderContractError(
      'EXTERNAL-SRC-SIGNAL-DIRECTION-INVALID',
      `signal direction "${String(raw)}" is not one of ${[...VALID_DIRECTIONS].join(', ')}`,
    );
  }
  return value as SignalDirection;
}

export function requireString(
  value: unknown,
  field: string,
  code = 'EXTERNAL-SRC-SIGNAL-INVALID',
): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) {
    throw new ProviderContractError(code, `signal is missing required field "${field}"`);
  }
  return text;
}
