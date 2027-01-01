/**
 * Route A configuration and safety flags (Sprint 1 - canonical push).
 *
 * All flags default OFF. Enabling any flag requires PAPER mode, non-production
 * and the required Main Kuber Alpha service-auth configuration. Status helpers
 * never return secret values.
 */

export const ROUTE_A_DEFAULT_SIGNAL_PATH = '/api/v2/route-a/signals';
export const ROUTE_A_DEFAULT_STATUS_PATH = '/api/v2/route-a/signals/{signalId}/status';
export const ROUTE_A_DEFAULT_CALLBACK_PATH =
  '/api/integration/kuber-alpha/route-a/return-events';

export const OWNER_SUB_LOGIN_PATTERN = /^K[0-9]{2}-[0-9]{2}$/;
/** Kuber Alpha canonical Strategy ID namespace (`STR-XXXXXX-Kxx-yy`). */
export const CANONICAL_STRATEGY_ID_PATTERN = /^STR-[A-Z0-9]{6}-K[0-9]{2}-[0-9]{2}$/;
export const ROUTE_A_CONTRACT_STATUSES = ['TBD', 'DRAFT', 'SIGNED', 'PAPER_APPROVED'] as const;

export function isValidCanonicalStrategyId(value: unknown): value is string {
  return typeof value === 'string' && CANONICAL_STRATEGY_ID_PATTERN.test(value.trim());
}

/** Canonical ID suffix must belong to the mapped owner Sub Login (Kxx-yy). */
export function canonicalStrategyIdMatchesOwner(canonicalStrategyId: unknown, ownerSubLogin: unknown): boolean {
  if (!isValidCanonicalStrategyId(canonicalStrategyId)) return false;
  const owner = normalizeOwnerSubLogin(ownerSubLogin);
  return Boolean(owner) && canonicalStrategyId.trim().endsWith(`-${owner}`);
}

export type RouteAEnvironment = 'DISABLED' | 'PAPER';
export type RouteAContractStatus = (typeof ROUTE_A_CONTRACT_STATUSES)[number];

export interface RouteAHealthReport {
  status: 'DISABLED' | 'READY' | 'CONFIG_INVALID';
  generatedAt: string;
  flagsEnabledCount: number;
  configurationErrors: string[];
  blockers: string[];
  config: PublicRouteAConfig;
}

export interface RouteAConfig {
  environment: RouteAEnvironment;
  paperOnly: boolean;
  contractStatus: string;
  canonicalPushEnabled: boolean;
  signalFeedEnabled: boolean;
  sourceIntakeEnabled: boolean;
  returnCallbackEnabled: boolean;
  reconciliationEnabled: boolean;
  anyFlagEnabled: boolean;
  baseUrl: string;
  serviceId: string;
  serviceSecret: string;
  hasServiceSecret: boolean;
  returnCallbackSecret: string;
  hasReturnCallbackSecret: boolean;
  signalPath: string;
  statusPath: string;
  callbackPath: string;
  timeoutMs: number;
  callbackToleranceSeconds: number;
  paperStrategyAllowlist: string[];
  sourceIds: string[];
  defaultOwnerSubLogin: string;
  pushIntervalMs: number;
  signalIntervalMs: number;
  reconcileIntervalMs: number;
  sourcePollIntervalMs: number;
}

export interface PublicRouteAConfig {
  environment: RouteAEnvironment;
  paperOnly: boolean;
  contractStatus: string;
  flags: {
    canonicalPush: boolean;
    signalFeed: boolean;
    sourceIntake: boolean;
    returnCallback: boolean;
    reconciliation: boolean;
  };
  baseUrl: string;
  serviceId: string;
  hasServiceSecret: boolean;
  hasReturnCallbackSecret: boolean;
  signalPath: string;
  statusPath: string;
  callbackPath: string;
  timeoutMs: number;
  callbackToleranceSeconds: number;
  paperStrategyAllowlistCount: number;
  sourceIdsCount: number;
  defaultOwnerSubLoginConfigured: boolean;
  pushIntervalMs: number;
  signalIntervalMs: number;
  reconcileIntervalMs: number;
  sourcePollIntervalMs: number;
}

export function parseBooleanFlag(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null) return fallback;
  const raw = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(raw)) return true;
  if (['0', 'false', 'no', 'off'].includes(raw)) return false;
  return fallback;
}

function parsePositiveInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function parseCsv(value: unknown): string[] {
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function normalizeOwnerSubLogin(value: unknown): string {
  const normalized = String(value ?? '').trim().toUpperCase();
  return OWNER_SUB_LOGIN_PATTERN.test(normalized) ? normalized : '';
}

export function isValidOwnerSubLogin(value: unknown): boolean {
  return normalizeOwnerSubLogin(value).length > 0;
}

export function loadRouteAConfig(env: NodeJS.ProcessEnv = process.env): RouteAConfig {
  const canonicalPushEnabled = parseBooleanFlag(env.ROUTE_A_CANONICAL_PUSH_ENABLED, false);
  const signalFeedEnabled = parseBooleanFlag(env.ROUTE_A_SIGNAL_FEED_ENABLED, false);
  const sourceIntakeEnabled = parseBooleanFlag(env.ROUTE_A_SOURCE_INTAKE_ENABLED, false);
  const returnCallbackEnabled = parseBooleanFlag(env.ROUTE_A_RETURN_CALLBACK_ENABLED, false);
  const reconciliationEnabled = parseBooleanFlag(env.ROUTE_A_RECONCILIATION_ENABLED, false);
  const environmentRaw = String(env.ROUTE_A_ENV ?? 'DISABLED').trim().toUpperCase();
  const environment: RouteAEnvironment = environmentRaw === 'PAPER' ? 'PAPER' : 'DISABLED';
  const paperOnly = parseBooleanFlag(env.ROUTE_A_PAPER_ONLY, true);
  const contractStatus = String(env.ROUTE_A_CONTRACT_STATUS ?? 'TBD').trim().toUpperCase() || 'TBD';
  const baseUrl = String(env.KUBER_ALPHA_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const serviceId = String(env.KUBER_ALPHA_SERVICE_ID ?? 'strategy-factory').trim() || 'strategy-factory';
  const serviceSecret = String(env.KUBER_ALPHA_SERVICE_SECRET ?? '').trim();
  const returnCallbackSecret = String(env.ROUTE_A_RETURN_CALLBACK_SECRET ?? '').trim();
  const defaultOwnerRaw = String(env.ROUTE_A_DEFAULT_OWNER_SUB_LOGIN ?? '').trim();

  return {
    environment,
    paperOnly,
    contractStatus,
    canonicalPushEnabled,
    signalFeedEnabled,
    sourceIntakeEnabled,
    returnCallbackEnabled,
    reconciliationEnabled,
    anyFlagEnabled:
      canonicalPushEnabled ||
      signalFeedEnabled ||
      sourceIntakeEnabled ||
      returnCallbackEnabled ||
      reconciliationEnabled,
    baseUrl,
    serviceId,
    serviceSecret,
    hasServiceSecret: serviceSecret.length > 0,
    returnCallbackSecret,
    hasReturnCallbackSecret: returnCallbackSecret.length > 0,
    signalPath: String(env.ROUTE_A_SIGNAL_PATH ?? ROUTE_A_DEFAULT_SIGNAL_PATH).trim() || ROUTE_A_DEFAULT_SIGNAL_PATH,
    statusPath:
      String(env.ROUTE_A_STATUS_PATH ?? ROUTE_A_DEFAULT_STATUS_PATH).trim() ||
      ROUTE_A_DEFAULT_STATUS_PATH,
    callbackPath:
      String(env.ROUTE_A_CALLBACK_PATH ?? ROUTE_A_DEFAULT_CALLBACK_PATH).trim() ||
      ROUTE_A_DEFAULT_CALLBACK_PATH,
    timeoutMs: parsePositiveInt(env.ROUTE_A_TIMEOUT_MS, 10000, 1000, 60000),
    callbackToleranceSeconds: parsePositiveInt(
      env.ROUTE_A_CALLBACK_TOLERANCE_SECONDS,
      300,
      30,
      3600,
    ),
    paperStrategyAllowlist: parseCsv(env.ROUTE_A_PAPER_STRATEGY_ALLOWLIST),
    sourceIds: parseCsv(env.ROUTE_A_SOURCE_IDS),
    defaultOwnerSubLogin: defaultOwnerRaw ? defaultOwnerRaw.toUpperCase() : '',
    pushIntervalMs: parsePositiveInt(env.ROUTE_A_PUSH_INTERVAL_MS, 15000, 1000, 3600000),
    signalIntervalMs: parsePositiveInt(env.ROUTE_A_SIGNAL_INTERVAL_MS, 10000, 1000, 3600000),
    reconcileIntervalMs: parsePositiveInt(env.ROUTE_A_RECONCILE_INTERVAL_MS, 60000, 5000, 86400000),
    sourcePollIntervalMs: parsePositiveInt(env.ROUTE_A_SOURCE_POLL_INTERVAL_MS, 60000, 5000, 86400000),
  };
}

export function isLoopbackHostname(hostname: string): boolean {
  const host = String(hostname ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0';
}

export function validateRouteAConfig(env: NodeJS.ProcessEnv = process.env): string[] {
  const config = loadRouteAConfig(env);
  const errors: string[] = [];

  if (!config.anyFlagEnabled) return errors;

  if (String(env.NODE_ENV ?? '').trim().toLowerCase() === 'production') {
    errors.push('ROUTE_A_PRODUCTION_FORBIDDEN: Route A flags cannot be enabled in production');
  }
  if (config.environment !== 'PAPER') {
    errors.push('ROUTE_A_ENV_PAPER_REQUIRED: ROUTE_A_ENV must be PAPER when a Route A flag is enabled');
  }
  if (!config.paperOnly) {
    errors.push('ROUTE_A_PAPER_ONLY_REQUIRED: ROUTE_A_PAPER_ONLY must remain true');
  }
  if (!config.baseUrl) {
    errors.push('KUBER_ALPHA_BASE_URL_REQUIRED: Main Kuber Alpha base URL is required');
  } else {
    try {
      const parsed = new URL(config.baseUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.push('KUBER_ALPHA_BASE_URL_INVALID: base URL must use http(s)');
      } else if (parsed.protocol === 'http:' && !isLoopbackHostname(parsed.hostname)) {
        errors.push('ROUTE_A_HTTPS_REQUIRED: Main Kuber Alpha must use HTTPS outside loopback');
      }
    } catch {
      errors.push('KUBER_ALPHA_BASE_URL_INVALID: base URL is not a valid absolute URL');
    }
  }
  if (!config.hasServiceSecret) {
    errors.push('KUBER_ALPHA_SERVICE_SECRET_REQUIRED: service secret is required when a Route A flag is enabled');
  }
  if (config.serviceId !== 'strategy-factory') {
    errors.push('ROUTE_A_SERVICE_ID_INVALID: KUBER_ALPHA_SERVICE_ID must be strategy-factory');
  }
  if (config.defaultOwnerSubLogin && !isValidOwnerSubLogin(config.defaultOwnerSubLogin)) {
    errors.push('ROUTE_A_DEFAULT_OWNER_SUB_LOGIN_INVALID: must match ^K[0-9]{2}-[0-9]{2}$');
  }
  for (const pathName of ['signalPath', 'statusPath', 'callbackPath'] as const) {
    if (!config[pathName].startsWith('/api/')) {
      errors.push(`ROUTE_A_PATH_INVALID: ${pathName} must start with /api/`);
    }
  }
  if (config.callbackPath !== ROUTE_A_DEFAULT_CALLBACK_PATH) {
    errors.push(
      `ROUTE_A_CALLBACK_PATH_FROZEN: inbound callback controller and signature use ${ROUTE_A_DEFAULT_CALLBACK_PATH}`,
    );
  }
  if (config.reconciliationEnabled && !config.signalFeedEnabled) {
    errors.push('ROUTE_A_RECONCILIATION_REQUIRES_SIGNAL_FEED: ROUTE_A_SIGNAL_FEED_ENABLED must be enabled for reconciliation');
  }
  if (!(ROUTE_A_CONTRACT_STATUSES as readonly string[]).includes(config.contractStatus)) {
    errors.push(
      `ROUTE_A_CONTRACT_STATUS_INVALID: must be one of ${ROUTE_A_CONTRACT_STATUSES.join('|')}`,
    );
  }
  return errors;
}

/**
 * Strip embedded credentials from the Main Kuber Alpha base URL before it is
 * returned by any status/health read model. Secrets never appear in responses.
 */
export function sanitizeRouteABaseUrlForDisplay(baseUrl: string): string {
  const raw = String(baseUrl ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) {
      parsed.username = '';
      parsed.password = '';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return raw
      .replace(/\/\/[^/@]+@/, '//')
      .replace(/\b[^/\s:@]+:[^/\s@]+@/, '');
  }
}

export function buildRouteAHealthReport(env: NodeJS.ProcessEnv = process.env): RouteAHealthReport {
  const config = loadRouteAConfig(env);
  const configurationErrors = validateRouteAConfig(env);
  const publicConfig = toPublicRouteAConfig(config);
  const blockers: string[] = [...configurationErrors];
  const flagsEnabledCount = Object.values(publicConfig.flags).filter(Boolean).length;
  if (flagsEnabledCount === 0) {
    blockers.push('ROUTE_A_FLAGS_DISABLED: all Route A feature flags are OFF');
  }
  if (
    flagsEnabledCount > 0 &&
    !['SIGNED', 'PAPER_APPROVED'].includes(config.contractStatus)
  ) {
    blockers.push(
      `ROUTE_A_CONTRACT_NOT_SIGNED: ROUTE_A_CONTRACT_STATUS is ${config.contractStatus}`,
    );
  }
  if (flagsEnabledCount > 0 && config.returnCallbackEnabled && !config.hasReturnCallbackSecret) {
    blockers.push(
      'ROUTE_A_RETURN_CALLBACK_SECRET_SHARED: using KUBER_ALPHA_SERVICE_SECRET fallback; dedicated ROUTE_A_RETURN_CALLBACK_SECRET recommended',
    );
  }
  return {
    status:
      configurationErrors.length > 0
        ? 'CONFIG_INVALID'
        : flagsEnabledCount === 0
          ? 'DISABLED'
          : 'READY',
    generatedAt: new Date().toISOString(),
    flagsEnabledCount,
    configurationErrors,
    blockers,
    config: publicConfig,
  };
}

export function assertRouteAConfigOrThrow(env: NodeJS.ProcessEnv = process.env): RouteAConfig {
  const errors = validateRouteAConfig(env);
  if (errors.length > 0) {
    throw new Error(`Route A configuration invalid: ${errors.join('; ')}`);
  }
  return loadRouteAConfig(env);
}

export function toPublicRouteAConfig(config: RouteAConfig): PublicRouteAConfig {
  return {
    environment: config.environment,
    paperOnly: config.paperOnly,
    contractStatus: config.contractStatus,
    flags: {
      canonicalPush: config.canonicalPushEnabled,
      signalFeed: config.signalFeedEnabled,
      sourceIntake: config.sourceIntakeEnabled,
      returnCallback: config.returnCallbackEnabled,
      reconciliation: config.reconciliationEnabled,
    },
    baseUrl: sanitizeRouteABaseUrlForDisplay(config.baseUrl),
    serviceId: config.serviceId,
    hasServiceSecret: config.hasServiceSecret,
    hasReturnCallbackSecret: config.hasReturnCallbackSecret,
    signalPath: config.signalPath,
    statusPath: config.statusPath,
    callbackPath: config.callbackPath,
    timeoutMs: config.timeoutMs,
    callbackToleranceSeconds: config.callbackToleranceSeconds,
    paperStrategyAllowlistCount: config.paperStrategyAllowlist.length,
    sourceIdsCount: config.sourceIds.length,
    defaultOwnerSubLoginConfigured: Boolean(config.defaultOwnerSubLogin),
    pushIntervalMs: config.pushIntervalMs,
    signalIntervalMs: config.signalIntervalMs,
    reconcileIntervalMs: config.reconcileIntervalMs,
    sourcePollIntervalMs: config.sourcePollIntervalMs,
  };
}
