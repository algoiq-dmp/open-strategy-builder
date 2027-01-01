/**
 * P1-02: read-only Kuber Alpha execution-boundary probe for the daily morning
 * checklist `vega_connected` item.
 *
 * Strategy Factory never calls Vega directly (Stage 2 boundary). This probe
 * calls Kuber Alpha only:
 *   1. POST {baseUrl}/api/auth/login with sealed integration credentials
 *   2. GET  {baseUrl}/api/v2/vega/status with the returned bearer token
 *
 * It returns verified/connected only when Kuber Alpha reports the Vega
 * execution boundary ready (success + readiness.ready/authOk/healthOk/
 * orderPathReady/booksOk). Any missing config, auth failure, HTTP error,
 * timeout or unready response fails closed with an explicit error code; it
 * never reports a false green.
 */

export interface KaVegaBoundaryConfig {
  baseUrl?: string | null;
  username?: string | null;
  password?: string | null;
}

export interface KaVegaBoundaryProbeResult {
  verified: boolean;
  connected: boolean;
  state: 'READY' | 'NOT_READY' | 'NOT_VERIFIED';
  errorCode: string | null;
  detail: string;
  httpStatus: number | null;
  readiness: Record<string, any> | null;
  executionMode: Record<string, any> | null;
}

function trimSlash(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function safeReadinessView(readiness: any): Record<string, any> | null {
  if (!readiness || typeof readiness !== 'object') return null;
  return {
    hasProbed: Boolean(readiness.hasProbed),
    ready: Boolean(readiness.ready),
    authOk: Boolean(readiness.authOk),
    healthOk: Boolean(readiness.healthOk),
    orderPathReady: Boolean(readiness.orderPathReady),
    booksOk: Boolean(readiness.booksOk),
    contractVerified: Boolean(readiness.contractVerified),
    contractStatus: readiness.contractStatus ?? null,
    errorCode: readiness.errorCode ?? null,
    errorMessage: readiness.errorMessage ?? null,
    latencyMs: readiness.latencyMs ?? null,
    checkedUtc: readiness.checkedUtc ?? null,
    consecutiveFailures: readiness.consecutiveFailures ?? null,
  };
}

function safeExecutionModeView(mode: any): Record<string, any> | null {
  if (!mode || typeof mode !== 'object') return null;
  return {
    configuredMode: mode.configuredMode ?? null,
    effectiveMode: mode.effectiveMode ?? null,
    paperOnly: mode.paperOnly ?? null,
    liveTradingAllowed: mode.liveTradingAllowed ?? null,
    tradingAuthorized: mode.tradingAuthorized ?? null,
    killSwitchEngaged: mode.killSwitchEngaged ?? null,
    gate4Status: mode.gate4Status ?? mode.gate4 ?? null,
  };
}

function notVerified(errorCode: string, detail: string): KaVegaBoundaryProbeResult {
  return {
    verified: false,
    connected: false,
    state: 'NOT_VERIFIED',
    errorCode,
    detail: `NOT_VERIFIED: ${detail}`,
    httpStatus: null,
    readiness: null,
    executionMode: null,
  };
}

export async function probeKuberAlphaVegaBoundary(
  config: KaVegaBoundaryConfig | null | undefined,
  opts: { timeoutMs?: number } = {},
): Promise<KaVegaBoundaryProbeResult> {
  const timeoutMs = Math.min(Math.max(Number(opts.timeoutMs) || 2500, 250), 15000);
  const baseUrl = trimSlash(String(config?.baseUrl ?? ''));
  if (!baseUrl || !isValidHttpUrl(baseUrl)) {
    return notVerified('KUBER_ALPHA_BASE_URL_NOT_CONFIGURED', 'Kuber Alpha base URL is not configured; Vega execution boundary cannot be verified.');
  }
  const username = String(config?.username ?? '').trim();
  const password = String(config?.password ?? '');
  if (!username || !password) {
    return notVerified(
      'KUBER_ALPHA_CREDENTIALS_MISSING',
      'Kuber Alpha read-only credentials are not configured in sealed integration settings; cannot verify the Vega execution boundary.',
    );
  }

  let token: string | null = null;
  let loginStatus = 0;
  try {
    const loginRes = await fetchWithTimeout(
      `${baseUrl}/api/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ Username: username, Password: password }),
      },
      timeoutMs,
    );
    loginStatus = loginRes.status;
    const loginText = await loginRes.text();
    let loginBody: any = null;
    try { loginBody = loginText ? JSON.parse(loginText) : null; } catch { loginBody = null; }
    token = String(loginBody?.token ?? loginBody?.accessToken ?? loginBody?.data?.token ?? '').trim() || null;
    if (!loginRes.ok || !token) {
      return {
        verified: false,
        connected: false,
        state: 'NOT_READY',
        errorCode: loginRes.status === 401 || loginRes.status === 403 ? 'KUBER_ALPHA_AUTH_FAILED' : 'KUBER_ALPHA_LOGIN_FAILED',
        detail: `Kuber Alpha login failed (HTTP ${loginRes.status}); Vega execution boundary not verified.`,
        httpStatus: loginRes.status,
        readiness: null,
        executionMode: null,
      };
    }
  } catch (error: any) {
    const timedOut = String(error?.name || '') === 'AbortError';
    return {
      verified: false,
      connected: false,
      state: timedOut ? 'NOT_VERIFIED' : 'NOT_READY',
      errorCode: timedOut ? 'KUBER_ALPHA_LOGIN_TIMEOUT' : 'KUBER_ALPHA_UNREACHABLE',
      detail: timedOut
        ? `Kuber Alpha login timed out after ${timeoutMs}ms; Vega execution boundary not verified.`
        : `Kuber Alpha unreachable during login (${String(error?.message || error).slice(0, 200)}); Vega execution boundary not verified.`,
      httpStatus: loginStatus || null,
      readiness: null,
      executionMode: null,
    };
  }

  try {
    const statusRes = await fetchWithTimeout(
      `${baseUrl}/api/v2/vega/status`,
      {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      },
      timeoutMs,
    );
    const statusText = await statusRes.text();
    let body: any = null;
    try { body = statusText ? JSON.parse(statusText) : null; } catch { body = null; }
    if (statusRes.status === 401 || statusRes.status === 403) {
      return {
        verified: false,
        connected: false,
        state: 'NOT_READY',
        errorCode: 'KUBER_ALPHA_AUTH_FAILED',
        detail: `Kuber Alpha Vega status rejected credentials (HTTP ${statusRes.status}); Vega execution boundary not verified.`,
        httpStatus: statusRes.status,
        readiness: null,
        executionMode: null,
      };
    }
    if (!statusRes.ok || !body || body.success === false) {
      const code = String(body?.code || body?.error?.code || `KUBER_ALPHA_VEGA_STATUS_HTTP_${statusRes.status}`);
      const message = String(body?.error?.message || body?.message || `HTTP ${statusRes.status}`);
      return {
        verified: false,
        connected: false,
        state: 'NOT_READY',
        errorCode: code,
        detail: `Kuber Alpha Vega status unavailable (${code}: ${message.slice(0, 200)}); Vega execution boundary not verified.`,
        httpStatus: statusRes.status,
        readiness: safeReadinessView(body?.readiness),
        executionMode: safeExecutionModeView(body?.executionMode),
      };
    }

    const readiness = safeReadinessView(body?.readiness);
    const executionMode = safeExecutionModeView(body?.executionMode);
    const ready =
      Boolean(readiness) &&
      readiness!.ready === true &&
      readiness!.authOk === true &&
      readiness!.healthOk === true &&
      readiness!.orderPathReady === true &&
      readiness!.booksOk === true;
    if (!ready) {
      const readinessCode = readiness?.errorCode ? String(readiness.errorCode) : null;
      const code = readinessCode || 'KUBER_ALPHA_VEGA_BOUNDARY_NOT_READY';
      const parts = [
        `ready=${readiness?.ready ?? false}`,
        `authOk=${readiness?.authOk ?? false}`,
        `healthOk=${readiness?.healthOk ?? false}`,
        `orderPathReady=${readiness?.orderPathReady ?? false}`,
        `booksOk=${readiness?.booksOk ?? false}`,
        readiness?.errorMessage ? `message=${String(readiness.errorMessage).slice(0, 160)}` : null,
      ].filter(Boolean);
      return {
        verified: false,
        connected: false,
        state: 'NOT_READY',
        errorCode: code,
        detail: `Kuber Alpha Vega execution boundary not ready (${code}; ${parts.join(', ')}).`,
        httpStatus: statusRes.status,
        readiness,
        executionMode,
      };
    }

    return {
      verified: true,
      connected: true,
      state: 'READY',
      errorCode: null,
      detail: `Kuber Alpha Vega execution boundary READY (readiness.ready=true, authOk/healthOk/orderPathReady/booksOk=true; gate4=${executionMode?.gate4Status ?? 'unknown'}).`,
      httpStatus: statusRes.status,
      readiness,
      executionMode,
    };
  } catch (error: any) {
    const timedOut = String(error?.name || '') === 'AbortError';
    return {
      verified: false,
      connected: false,
      state: timedOut ? 'NOT_VERIFIED' : 'NOT_READY',
      errorCode: timedOut ? 'KUBER_ALPHA_VEGA_STATUS_TIMEOUT' : 'KUBER_ALPHA_UNREACHABLE',
      detail: timedOut
        ? `Kuber Alpha Vega status timed out after ${timeoutMs}ms; Vega execution boundary not verified.`
        : `Kuber Alpha Vega status probe failed (${String(error?.message || error).slice(0, 200)}); Vega execution boundary not verified.`,
      httpStatus: null,
      readiness: null,
      executionMode: null,
    };
  }
}
