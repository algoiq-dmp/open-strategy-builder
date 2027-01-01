import { Injectable } from '@nestjs/common';
import { getEngine, ENGINE_IDS } from './engine-catalog';
import {
  ConnectivityCheckStep,
  EngineConnectivityResult,
  EngineConnectivityStatus,
  EngineDescriptor,
  EngineId,
} from './engine-registry.types';

const DEFAULT_TIMEOUT_MS = 6000;

interface ProbeOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

interface HttpResult {
  status: number | null;
  latencyMs: number;
  text: string;
  json: unknown;
  networkError: string | null;
}

function cleanBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/** Strips credentials, query and hash (the TalkOptions token lives in `?token=`). */
function maskWebSocketUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '[invalid-url]';
  }
}

function readToken(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  for (const key of ['AccessToken', 'accessToken', 'token', 'Token', 'jwt', 'JWT']) {
    if (typeof record[key] === 'string' && record[key].length > 20) {
      return record[key] as string;
    }
  }
  for (const nested of Object.values(record)) {
    const token = readToken(nested);
    if (token) return token;
  }
  return null;
}

function isTruthyBody(result: HttpResult): boolean {
  const trimmed = result.text.trim();
  if (trimmed === 'true') return true;
  if (result.json && typeof result.json === 'object') {
    const obj = result.json as Record<string, unknown>;
    if (obj.Status === true || obj.status === true || obj.ok === true) return true;
    if (obj.Status === false || obj.status === false) return false;
    if (obj.success === true) return true;
    if (obj.success === false) return false;
  }
  return false;
}

@Injectable()
export class EngineConnectivityService {
  /**
   * Runs live, read-only connectivity probes. It never places orders, never
   * starts strategies and never returns credential values.
   */
  async checkAll(options: ProbeOptions = {}, ids?: string[]): Promise<EngineConnectivityResult[]> {
    const requested = ids && ids.length > 0 ? ids : ENGINE_IDS;
    const unique = Array.from(new Set(requested));
    return Promise.all(
      unique.map(async (id) => {
        if (!ENGINE_IDS.includes(id as EngineId)) {
          return {
            engineId: id as EngineId,
            engineName: id,
            checkedAt: (options.now?.() ?? new Date()).toISOString(),
            status: 'NOT_IMPLEMENTED' as EngineConnectivityStatus,
            reachable: false,
            authenticated: false,
            configured: false,
            baseUrl: null,
            latencyMs: null,
            detail: `Unknown engine id "${id}". Known ids: ${ENGINE_IDS.join(', ')}`,
            checks: [],
          };
        }
        return this.check(id as EngineId, options);
      }),
    );
  }

  async check(id: EngineId, options: ProbeOptions = {}): Promise<EngineConnectivityResult> {
    const descriptor = getEngine(id);
    if (!descriptor) {
      throw new Error(`Unknown engine id: ${id}`);
    }
    const startedAt = Date.now();
    const base = this.createBase(descriptor, options);
    try {
      const result = await this.dispatch(id, descriptor, base);
      return {
        ...result,
        engineId: id,
        engineName: descriptor.name,
        checkedAt: (options.now?.() ?? new Date()).toISOString(),
        latencyMs: result.latencyMs ?? Date.now() - startedAt,
      };
    } catch (error) {
      return {
        engineId: id,
        engineName: descriptor.name,
        checkedAt: (options.now?.() ?? new Date()).toISOString(),
        status: 'UNREACHABLE',
        reachable: false,
        authenticated: false,
        configured: false,
        baseUrl: null,
        latencyMs: Date.now() - startedAt,
        detail: `Probe failed unexpectedly: ${error instanceof Error ? error.message : 'unknown error'}`,
        checks: [],
      };
    }
  }

  private createBase(
    descriptor: EngineDescriptor,
    options: ProbeOptions,
  ): {
    env: NodeJS.ProcessEnv;
    fetchImpl: typeof fetch;
    timeoutMs: number;
    request: (
      baseUrl: string,
      method: 'GET' | 'POST',
      path: string,
      init?: { body?: unknown; headers?: Record<string, string> },
    ) => Promise<HttpResult>;
  } {
    const env = options.env ?? process.env;
    const fetchImpl = options.fetchImpl ?? fetch;
    const timeoutMs =
      options.timeoutMs ??
      (Number.isFinite(Number(env.ENGINE_PROBE_TIMEOUT_MS))
        ? Math.min(30000, Math.max(1000, Number(env.ENGINE_PROBE_TIMEOUT_MS)))
        : DEFAULT_TIMEOUT_MS);

    const request = async (
      baseUrl: string,
      method: 'GET' | 'POST',
      path: string,
      init?: { body?: unknown; headers?: Record<string, string> },
    ): Promise<HttpResult> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const started = Date.now();
      try {
        const headers: Record<string, string> = {
          Accept: 'application/json, text/plain, */*',
          ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(init?.headers ?? {}),
        };
        const response = await fetchImpl(`${cleanBaseUrl(baseUrl)}${path}`, {
          method,
          headers,
          body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
          signal: controller.signal,
        });
        const text = await response.text();
        let json: unknown = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        return {
          status: response.status,
          latencyMs: Date.now() - started,
          text,
          json,
          networkError: null,
        };
      } catch (error) {
        const aborted = error instanceof Error && error.name === 'AbortError';
        return {
          status: null,
          latencyMs: Date.now() - started,
          text: '',
          json: null,
          networkError: aborted
            ? `timed out after ${timeoutMs} ms`
            : error instanceof Error
              ? error.message
              : 'network error',
        };
      } finally {
        clearTimeout(timer);
      }
    };

    void descriptor;
    return { env, fetchImpl, timeoutMs, request };
  }

  private async dispatch(
    id: EngineId,
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ): Promise<Omit<EngineConnectivityResult, 'engineId' | 'engineName' | 'checkedAt'>> {
    switch (id) {
      case 'ganesh':
        return this.checkGanesh(descriptor, base);
      case 'surya':
        return this.checkSurya(descriptor, base);
      case 'suchak':
        return this.checkSuchak(descriptor, base);
      case 'talkdelta':
        return this.checkTalkDelta(descriptor, base);
      case 'talkoptions':
        return this.checkTalkOptions(descriptor, base);
      case 'greeks':
        return this.checkGreeks(descriptor, base);
      case 'aalap':
        return this.checkAalap(descriptor, base);
      case 'kuber-alpha':
        return this.checkKuberAlpha(descriptor, base);
      case 'vega':
        return this.checkVega(descriptor, base);
      case 'lakshmi':
        return this.checkLakshmiWs(descriptor, base);
      case 'kavach':
      case 'garuda':
        return this.checkSourceOnly(descriptor, base);
      default:
        return this.result('NOT_IMPLEMENTED', false, false, false, null, null, 'No probe implemented', []);
    }
  }

  private result(
    status: EngineConnectivityStatus,
    reachable: boolean,
    authenticated: boolean,
    configured: boolean,
    baseUrl: string | null,
    latencyMs: number | null,
    detail: string,
    checks: ConnectivityCheckStep[],
  ): Omit<EngineConnectivityResult, 'engineId' | 'engineName' | 'checkedAt'> {
    return { status, reachable, authenticated, configured, baseUrl, latencyMs, detail, checks };
  }

  private async checkGanesh(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.GANESH_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const username = env.GANESH_USERNAME?.trim() ?? '';
    const password = env.GANESH_PASSWORD ?? '';
    const xbypass = env.GANESH_XBYPASS?.trim() ?? '';
    const missing = [
      username ? null : 'GANESH_USERNAME',
      password ? null : 'GANESH_PASSWORD',
      xbypass ? null : 'GANESH_XBYPASS',
      env.GANESH_BASE_URL?.trim() ? null : 'GANESH_BASE_URL',
    ].filter(Boolean) as string[];
    const checks: ConnectivityCheckStep[] = [];

    if (missing.length > 0) {
      // Public/unauth reachability probe only; no credential is guessed.
      const probe = await base.request(baseUrl, 'GET', '/api/Broadcast/test-auth');
      const reachable = probe.networkError === null;
      checks.push({
        name: 'http-reachability',
        ok: reachable,
        status: probe.status,
        latencyMs: probe.latencyMs,
        detail: reachable
          ? `endpoint responded HTTP ${probe.status}; authenticated login not attempted`
          : `network error: ${probe.networkError}`,
      });
      return this.result(
        reachable ? 'BLOCKED_CONFIG' : 'UNREACHABLE',
        reachable,
        false,
        false,
        baseUrl,
        probe.latencyMs,
        reachable
          ? `Ganesh endpoint reachable (HTTP ${probe.status}) but configuration is incomplete: missing ${missing.join(', ')}`
          : `Ganesh endpoint unreachable at ${baseUrl}: ${probe.networkError}; missing ${missing.join(', ')}`,
        checks,
      );
    }

    const login = await base.request(baseUrl, 'POST', '/api/Auth/Login', {
      headers: { 'x-bypass': xbypass },
      body: { UserName: username, Password: password },
    });
    const token = readToken(login.json);
    checks.push({
      name: 'login',
      ok: login.status === 200 && Boolean(token),
      status: login.status,
      latencyMs: login.latencyMs,
      detail:
        login.networkError
          ? `network error: ${login.networkError}`
          : login.status === 200 && token
            ? 'login responded 200 with an access token'
            : `login failed (HTTP ${login.status})`,
    });
    if (login.networkError || !token) {
      const status: EngineConnectivityStatus = login.networkError ? 'UNREACHABLE' : 'BLOCKED_AUTH';
      return this.result(
        status,
        login.networkError === null,
        false,
        true,
        baseUrl,
        login.latencyMs,
        login.networkError
          ? `Ganesh unreachable at ${baseUrl}: ${login.networkError}`
          : `Ganesh login failed (HTTP ${login.status}); no token returned`,
        checks,
      );
    }

    const auth = await base.request(baseUrl, 'GET', '/api/Broadcast/test-auth', {
      headers: { 'x-bypass': xbypass, Authorization: `Bearer ${token}` },
    });
    const ok = auth.status === 200 && isTruthyBody(auth);
    checks.push({
      name: 'test-auth',
      ok,
      status: auth.status,
      latencyMs: auth.latencyMs,
      detail: auth.networkError
        ? `network error: ${auth.networkError}`
        : ok
          ? 'Bearer token accepted by /api/Broadcast/test-auth'
          : `unexpected test-auth response (HTTP ${auth.status})`,
    });
    return this.result(
      ok ? 'READY' : 'DEGRADED',
      true,
      Boolean(ok),
      true,
      baseUrl,
      login.latencyMs + auth.latencyMs,
      ok
        ? 'Ganesh login and test-auth succeeded (OHLC data quality is a separate probe)'
        : `Ganesh login succeeded but test-auth was not successful (HTTP ${auth.status})`,
      checks,
    );
  }

  private async checkSurya(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.SURYA_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const apiKey = env.SURYA_API_KEY?.trim() ?? '';
    const clientCode = env.SURYA_CLIENT_CODE?.trim() ?? '';
    const checks: ConnectivityCheckStep[] = [];
    const health = await base.request(baseUrl, 'GET', '/health');
    const healthOk = health.networkError === null && health.status !== null && health.status >= 200 && health.status < 300;
    checks.push({
      name: 'health',
      ok: healthOk,
      status: health.status,
      latencyMs: health.latencyMs,
      detail: health.networkError
        ? `network error: ${health.networkError}`
        : healthOk
          ? `public health HTTP ${health.status}`
          : `health returned HTTP ${health.status}`,
    });
    if (health.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        false,
        baseUrl,
        health.latencyMs,
        `Surya unreachable at ${baseUrl}: ${health.networkError}`,
        checks,
      );
    }

    if (!apiKey) {
      return this.result(
        'BLOCKED_CONFIG',
        true,
        false,
        false,
        baseUrl,
        health.latencyMs,
        `Surya health is reachable (HTTP ${health.status}) but SURYA_API_KEY is missing; master-data requests require X-API-KEY`,
        checks,
      );
    }

    const headers: Record<string, string> = { 'X-API-KEY': apiKey };
    if (clientCode) headers['X-CLIENT-CODE'] = clientCode;
    const lookup = await base.request(
      baseUrl,
      'GET',
      '/api/v1/MasterData/data?definitionId=1&page=1&pageSize=1',
      { headers },
    );
    const lookupOk = lookup.status !== null && lookup.status >= 200 && lookup.status < 300;
    checks.push({
      name: 'master-data',
      ok: lookupOk,
      status: lookup.status,
      latencyMs: lookup.latencyMs,
      detail: lookup.networkError
        ? `network error: ${lookup.networkError}`
        : lookupOk
          ? 'master-data responded 2xx'
          : `master-data returned HTTP ${lookup.status}`,
    });
    const status: EngineConnectivityStatus =
      lookup.networkError ? 'UNREACHABLE' : lookupOk ? 'READY' : lookup.status === 401 || lookup.status === 403 ? 'BLOCKED_AUTH' : 'DEGRADED';
    return this.result(
      status,
      true,
      lookupOk,
      true,
      baseUrl,
      health.latencyMs + lookup.latencyMs,
      lookupOk
        ? 'Surya health and authenticated master-data probe succeeded'
        : lookup.networkError
          ? `Surya master-data probe failed: ${lookup.networkError}`
          : lookup.status === 401 || lookup.status === 403
            ? 'Surya rejected X-API-KEY (HTTP 401/403)'
            : `Surya master-data returned HTTP ${lookup.status}`,
      checks,
    );
  }

  private async checkSuchak(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.SUCHAK_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const username = env.SUCHAK_USERNAME?.trim() ?? '';
    const password = env.SUCHAK_PASSWORD ?? '';
    const configured = Boolean(env.SUCHAK_BASE_URL?.trim() || username || password);
    const checks: ConnectivityCheckStep[] = [];
    const statusProbe = await base.request(baseUrl, 'GET', '/status');
    if (statusProbe.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        configured,
        baseUrl,
        statusProbe.latencyMs,
        `Suchak unreachable at ${baseUrl}: ${statusProbe.networkError}`,
        [
          {
            name: 'status',
            ok: false,
            status: null,
            latencyMs: statusProbe.latencyMs,
            detail: `network error: ${statusProbe.networkError}`,
          },
        ],
      );
    }
    checks.push({
      name: 'status',
      ok: statusProbe.status !== null && statusProbe.status >= 200 && statusProbe.status < 300,
      status: statusProbe.status,
      latencyMs: statusProbe.latencyMs,
      detail: `HTTP ${statusProbe.status}`,
    });

    if (!username || !password) {
      return this.result(
        'BLOCKED_CONFIG',
        true,
        false,
        configured,
        baseUrl,
        statusProbe.latencyMs,
        `Suchak endpoint responded HTTP ${statusProbe.status}, but SUCHAK_USERNAME/SUCHAK_PASSWORD are not configured`,
        checks,
      );
    }

    const login = await base.request(baseUrl, 'POST', '/auth/login', {
      body: { username, password },
    });
    const token = readToken(login.json);
    checks.push({
      name: 'login',
      ok: login.status === 200 && Boolean(token),
      status: login.status,
      latencyMs: login.latencyMs,
      detail: login.networkError
        ? `network error: ${login.networkError}`
        : login.status === 200 && token
          ? 'login responded 200 with token'
          : `login failed (HTTP ${login.status})`,
    });
    if (login.networkError || !token) {
      return this.result(
        login.networkError ? 'UNREACHABLE' : 'BLOCKED_AUTH',
        login.networkError === null,
        false,
        true,
        baseUrl,
        login.latencyMs,
        login.networkError
          ? `Suchak login failed: ${login.networkError}`
          : `Suchak login failed (HTTP ${login.status})`,
        checks,
      );
    }
    const authed = await base.request(baseUrl, 'GET', '/status', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const ok = authed.status !== null && authed.status >= 200 && authed.status < 300;
    checks.push({
      name: 'authenticated-status',
      ok,
      status: authed.status,
      latencyMs: authed.latencyMs,
      detail: authed.networkError ? `network error: ${authed.networkError}` : `HTTP ${authed.status}`,
    });
    return this.result(
      ok ? 'READY' : 'DEGRADED',
      true,
      ok,
      true,
      baseUrl,
      checks.reduce((sum, step) => sum + (step.latencyMs ?? 0), 0),
      ok ? 'Suchak login and authenticated /status succeeded' : `Suchak authenticated /status returned HTTP ${authed.status}`,
      checks,
    );
  }

  private async checkTalkDelta(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.TALK_DELTA_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const configured = Boolean(env.TALK_DELTA_BASE_URL?.trim());
    const probe = await base.request(baseUrl, 'GET', '/portfolio');
    if (probe.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        configured,
        baseUrl,
        probe.latencyMs,
        `TalkDelta unreachable at ${baseUrl}: ${probe.networkError}`,
        [
          {
            name: 'portfolio',
            ok: false,
            status: null,
            latencyMs: probe.latencyMs,
            detail: `network error: ${probe.networkError}`,
          },
        ],
      );
    }
    const ok = probe.status === 200 && Boolean(probe.json && typeof probe.json === 'object');
    const body = probe.json as Record<string, unknown> | null;
    const envelopeOk = Boolean(body && (body.s === 'success' || body.portfolios !== undefined || body.data !== undefined));
    const status: EngineConnectivityStatus = ok && envelopeOk ? 'READY' : 'DEGRADED';
    return this.result(
      status,
      true,
      false,
      configured,
      baseUrl,
      probe.latencyMs,
      status === 'READY'
        ? 'TalkDelta /portfolio responded with the documented success/portfolio envelope'
        : `port reachable but /portfolio returned HTTP ${probe.status}${probe.status === 200 ? ' without the documented envelope' : ''}`,
      [
        {
          name: 'portfolio',
          ok: status === 'READY',
          status: probe.status,
          latencyMs: probe.latencyMs,
          detail:
            status === 'READY'
              ? 'documented /portfolio envelope received'
              : `HTTP ${probe.status}; documented endpoint not confirmed`,
        },
      ],
    );
  }

  private async checkTalkOptions(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.TALKOPTIONS_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const username = env.TALKOPTIONS_USERNAME?.trim() ?? '';
    const password = env.TALKOPTIONS_PASSWORD ?? '';
    const xbypass = env.TALKOPTIONS_XBYPASS?.trim() ?? '';
    const checks: ConnectivityCheckStep[] = [];
    const root = await base.request(baseUrl, 'GET', '/');
    checks.push({
      name: 'edge-root',
      ok: root.networkError === null,
      status: root.status,
      latencyMs: root.latencyMs,
      detail: root.networkError ? `network error: ${root.networkError}` : `HTTP ${root.status}`,
    });
    if (root.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        false,
        baseUrl,
        root.latencyMs,
        `TalkOptions host unreachable: ${root.networkError}`,
        checks,
      );
    }
    if (!username || !password || !xbypass) {
      const missing = [
        username ? null : 'TALKOPTIONS_USERNAME',
        password ? null : 'TALKOPTIONS_PASSWORD',
        xbypass ? null : 'TALKOPTIONS_XBYPASS',
      ].filter(Boolean);
      return this.result(
        'BLOCKED_CONFIG',
        true,
        false,
        false,
        baseUrl,
        root.latencyMs,
        `TalkOptions edge reachable (HTTP ${root.status}) but authenticated probe is missing ${missing.join(', ')}`,
        checks,
      );
    }
    const login = await base.request(baseUrl, 'POST', '/api/Auth/Login', {
      headers: { 'x-bypass': xbypass },
      body: { UserName: username, Password: password, isBrokerLogin: false },
    });
    const token = readToken(login.json);
    checks.push({
      name: 'login',
      ok: login.status === 200 && Boolean(token),
      status: login.status,
      latencyMs: login.latencyMs,
      detail: login.networkError
        ? `network error: ${login.networkError}`
        : login.status === 200 && token
          ? 'login responded 200 with token'
          : `login failed (HTTP ${login.status})`,
    });
    if (login.networkError || !token) {
      return this.result(
        login.networkError ? 'UNREACHABLE' : 'BLOCKED_AUTH',
        login.networkError === null,
        false,
        true,
        baseUrl,
        login.latencyMs,
        login.networkError
          ? `TalkOptions login failed: ${login.networkError}`
          : `TalkOptions login failed (HTTP ${login.status})`,
        checks,
      );
    }
    const read = await base.request(baseUrl, 'GET', '/api/NSEContracts/GetExpiries?Symbol=NIFTY', {
      headers: { 'x-bypass': xbypass, Authorization: `Bearer ${token}` },
    });
    const ok = read.status !== null && read.status >= 200 && read.status < 300;
    checks.push({
      name: 'contracts-expiries',
      ok,
      status: read.status,
      latencyMs: read.latencyMs,
      detail: read.networkError ? `network error: ${read.networkError}` : `HTTP ${read.status}`,
    });
    return this.result(
      ok ? 'READY' : 'DEGRADED',
      true,
      ok,
      true,
      baseUrl,
      checks.reduce((sum, step) => sum + (step.latencyMs ?? 0), 0),
      ok
        ? 'TalkOptions login and a documented read-only contract endpoint succeeded'
        : `TalkOptions login succeeded but read endpoint returned HTTP ${read.status}`,
      checks,
    );
  }

  private async checkGreeks(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.GREEKS_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const configured = Boolean(env.GREEKS_BASE_URL?.trim());
    const probe = await base.request(
      baseUrl,
      'GET',
      '/api/greeks/delta-call?spot=100&interest=0.05&strike=100&expiryDays=365&iv=0.20&dividend=0',
    );
    if (probe.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        configured,
        baseUrl,
        probe.latencyMs,
        `Greek engine unreachable at ${baseUrl}: ${probe.networkError}`,
        [
          {
            name: 'v1-delta-call',
            ok: false,
            status: null,
            latencyMs: probe.latencyMs,
            detail: `network error: ${probe.networkError}`,
          },
        ],
      );
    }
    const numeric = probe.text.trim().length > 0 && Number.isFinite(Number(probe.text.trim()));
    const ok = probe.status === 200 && numeric;
    return this.result(
      ok ? 'READY' : 'DEGRADED',
      true,
      false,
      configured,
      baseUrl,
      probe.latencyMs,
      ok
        ? 'Greek engine v1 compatibility endpoint returned a numeric result'
        : `port reachable but documented Greek endpoint returned HTTP ${probe.status}`,
      [
        {
          name: 'v1-delta-call',
          ok,
          status: probe.status,
          latencyMs: probe.latencyMs,
          detail: ok ? 'numeric Greek value received' : `HTTP ${probe.status}; documented endpoint not confirmed`,
        },
      ],
    );
  }

  private async checkAalap(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.AALAP_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const probe = await base.request(baseUrl, 'GET', '/api/Health');
    if (probe.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        Boolean(env.AALAP_BASE_URL?.trim()),
        baseUrl,
        probe.latencyMs,
        `Aalap API unreachable at ${baseUrl}: ${probe.networkError}`,
        [
          {
            name: 'health',
            ok: false,
            status: null,
            latencyMs: probe.latencyMs,
            detail: `network error: ${probe.networkError}`,
          },
        ],
      );
    }
    const body = probe.json as Record<string, unknown> | null;
    const healthy =
      probe.status === 200 &&
      Boolean(body && String(body.Status ?? '').toLowerCase() === 'healthy');
    return this.result(
      healthy ? 'READY' : 'DEGRADED',
      true,
      false,
      Boolean(env.AALAP_BASE_URL?.trim()),
      baseUrl,
      probe.latencyMs,
      healthy
        ? 'Aalap public /api/Health is Healthy (authenticated connector requires a registered ExternalSourceConnection; not exercised here)'
        : `Aalap /api/Health returned HTTP ${probe.status} without Healthy status`,
      [
        {
          name: 'health',
          ok: healthy,
          status: probe.status,
          latencyMs: probe.latencyMs,
          detail: healthy ? 'Status=Healthy' : `HTTP ${probe.status}`,
        },
      ],
    );
  }

  private async checkKuberAlpha(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.KUBER_ALPHA_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const username = env.KUBER_ALPHA_USERNAME?.trim() ?? '';
    const password = env.KUBER_ALPHA_PASSWORD ?? '';
    const checks: ConnectivityCheckStep[] = [];
    const health = await base.request(baseUrl, 'GET', '/api/health');
    if (health.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        false,
        baseUrl,
        health.latencyMs,
        `Kuber Alpha Gateway unreachable at ${baseUrl}: ${health.networkError}`,
        [
          {
            name: 'health',
            ok: false,
            status: null,
            latencyMs: health.latencyMs,
            detail: `network error: ${health.networkError}`,
          },
        ],
      );
    }
    const healthBody = health.json as Record<string, unknown> | null;
    const healthOk = health.status === 200 && String(healthBody?.status ?? '').toLowerCase() === 'healthy';
    checks.push({
      name: 'health',
      ok: healthOk,
      status: health.status,
      latencyMs: health.latencyMs,
      detail: healthOk ? 'status=Healthy' : `HTTP ${health.status}`,
    });
    if (!username || !password) {
      return this.result(
        'BLOCKED_CONFIG',
        true,
        false,
        false,
        baseUrl,
        health.latencyMs,
        `Kuber Alpha gateway health is${healthOk ? '' : ' not'} Healthy (HTTP ${health.status}) but KUBER_ALPHA_USERNAME/KUBER_ALPHA_PASSWORD (and optionally KUBER_ALPHA_BASE_URL) are not configured for Strategy Factory`,
        checks,
      );
    }
    const login = await base.request(baseUrl, 'POST', '/api/auth/login', {
      body: { Username: username, Password: password },
    });
    const token = readToken(login.json);
    checks.push({
      name: 'login',
      ok: login.status === 200 && Boolean(token),
      status: login.status,
      latencyMs: login.latencyMs,
      detail: login.networkError
        ? `network error: ${login.networkError}`
        : login.status === 200 && token
          ? 'login responded 200 with token'
          : `login failed (HTTP ${login.status})`,
    });
    if (login.networkError || !token) {
      return this.result(
        login.networkError ? 'UNREACHABLE' : 'BLOCKED_AUTH',
        login.networkError === null,
        false,
        true,
        baseUrl,
        login.latencyMs,
        login.networkError
          ? `Kuber Alpha login failed: ${login.networkError}`
          : `Kuber Alpha login failed (HTTP ${login.status})`,
        checks,
      );
    }
    const engines = await base.request(baseUrl, 'GET', '/api/engines/status', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const enginesOk = engines.status !== null && engines.status >= 200 && engines.status < 300;
    const engineBody = engines.json as { engines?: Array<{ engineName?: string; status?: string }> } | null;
    const active = Array.isArray(engineBody?.engines)
      ? engineBody!.engines.filter((e) => String(e.status).toLowerCase() === 'active').length
      : null;
    checks.push({
      name: 'engines-status',
      ok: enginesOk,
      status: engines.status,
      latencyMs: engines.latencyMs,
      detail: enginesOk
        ? `HTTP ${engines.status}${active !== null ? `; ${active} reported Active (in-process status only)` : ''}`
        : `HTTP ${engines.status}`,
    });
    return this.result(
      healthOk && enginesOk ? 'READY' : 'DEGRADED',
      true,
      healthOk && enginesOk,
      true,
      baseUrl,
      checks.reduce((sum, step) => sum + (step.latencyMs ?? 0), 0),
      healthOk && enginesOk
        ? 'Kuber Alpha health, login and /api/engines/status succeeded (reported Active engines are not proof of upstream connectivity)'
        : 'Kuber Alpha authenticated probe was not fully successful',
      checks,
    );
  }

  private async checkVega(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const baseUrl = cleanBaseUrl(
      env.VEGA_BASE_URL?.trim() || descriptor.connectivity.documentedBaseUrl || '',
    );
    const username = env.VEGA_USERNAME?.trim() ?? '';
    const password = env.VEGA_PASSWORD ?? '';
    const checks: ConnectivityCheckStep[] = [];
    const health = await base.request(baseUrl, 'GET', '/api/messaging/health');
    if (health.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        Boolean(env.VEGA_BASE_URL?.trim() || username),
        baseUrl,
        health.latencyMs,
        `Vega/TalkStrategy unreachable at ${baseUrl}: ${health.networkError}`,
        [
          {
            name: 'messaging-health',
            ok: false,
            status: null,
            latencyMs: health.latencyMs,
            detail: `network error: ${health.networkError}`,
          },
        ],
      );
    }
    const hbody = health.json as Record<string, unknown> | null;
    const healthOk = health.status === 200 && hbody?.success !== false;
    checks.push({
      name: 'messaging-health',
      ok: healthOk,
      status: health.status,
      latencyMs: health.latencyMs,
      detail: healthOk ? 'messaging health OK' : `HTTP ${health.status}`,
    });
    if (!username || !password) {
      return this.result(
        healthOk ? 'BLOCKED_CONFIG' : 'DEGRADED',
        true,
        false,
        false,
        baseUrl,
        health.latencyMs,
        `Vega health endpoint is${healthOk ? '' : ' not'} OK (HTTP ${health.status}) but VEGA_USERNAME/VEGA_PASSWORD (and VEGA_BASE_URL) are not configured`,
        checks,
      );
    }
    const login = await base.request(baseUrl, 'POST', '/api/auth/login', {
      body: { username, password },
    });
    const token = readToken(login.json);
    checks.push({
      name: 'login',
      ok: login.status === 200 && Boolean(token),
      status: login.status,
      latencyMs: login.latencyMs,
      detail: login.networkError
        ? `network error: ${login.networkError}`
        : login.status === 200 && token
          ? 'login responded 200 with token'
          : `login failed (HTTP ${login.status})`,
    });
    if (login.networkError || !token) {
      return this.result(
        login.networkError ? 'UNREACHABLE' : 'BLOCKED_AUTH',
        login.networkError === null,
        false,
        true,
        baseUrl,
        login.latencyMs,
        login.networkError ? `Vega login failed: ${login.networkError}` : `Vega login failed (HTTP ${login.status})`,
        checks,
      );
    }
    return this.result(
      'READY',
      true,
      true,
      true,
      baseUrl,
      health.latencyMs + login.latencyMs,
      'Vega/TalkStrategy messaging health and login succeeded (no order placed)',
      checks,
    );
  }

  private async checkLakshmiWs(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const configuredUrl =
      env.LAKSHMI_WS_URL?.trim() || env.TALKOPTIONS_WS_URL?.trim() || '';
    const rawUrl = configuredUrl || descriptor.connectivity.documentedBaseUrl || '';
    const maskedUrl = maskWebSocketUrl(rawUrl);
    const configured = Boolean(configuredUrl);
    let httpBase = '';
    try {
      const parsed = new URL(rawUrl);
      parsed.protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      parsed.search = '';
      parsed.pathname = '/';
      parsed.hash = '';
      httpBase = parsed.toString().replace(/\/+$/, '');
    } catch {
      return this.result(
        'BLOCKED_CONFIG',
        false,
        false,
        configured,
        null,
        null,
        `Invalid WebSocket URL configured: ${rawUrl ? 'value is not a valid URL' : 'empty'}`,
        [],
      );
    }
    const probe = await base.request(httpBase, 'GET', '/');
    if (probe.networkError) {
      return this.result(
        'UNREACHABLE',
        false,
        false,
        configured,
        maskedUrl,
        probe.latencyMs,
        `WebSocket host not reachable over HTTP/TLS: ${probe.networkError}`,
        [
          {
            name: 'tls-http-reachability',
            ok: false,
            status: null,
            latencyMs: probe.latencyMs,
            detail: `network error: ${probe.networkError}`,
          },
        ],
      );
    }
    return this.result(
      'DEGRADED',
      true,
      false,
      configured,
      maskedUrl,
      probe.latencyMs,
      `Lakshmi Algo WebSocket host TLS/HTTP edge reachable (HTTP ${probe.status}); authenticated WebSocket handshake, subscription and heartbeats are NOT verified by this HTTPS probe`,
      [
        {
          name: 'tls-http-reachability',
          ok: true,
          status: probe.status,
          latencyMs: probe.latencyMs,
          detail: `HTTP ${probe.status} from WebSocket host`,
        },
      ],
    );
  }

  private async checkSourceOnly(
    descriptor: EngineDescriptor,
    base: ReturnType<EngineConnectivityService['createBase']>,
  ) {
    const env = base.env;
    const envName = descriptor.connectivity.env[0];
    const configuredUrl = envName ? env[envName]?.trim() : '';
    if (!configuredUrl) {
      return this.result(
        'NOT_IMPLEMENTED',
        false,
        false,
        false,
        null,
        null,
        `${descriptor.name}: no standalone API contract is documented in API Docs and ${envName ?? 'base URL'} is not configured. Source exists, but it is not running or not proven reachable; do not treat Kuber Alpha in-process health as ${descriptor.name} connectivity.`,
        [],
      );
    }
    const baseUrl = cleanBaseUrl(configuredUrl);
    const probe = await base.request(baseUrl, 'GET', '/health');
    if (probe.networkError) {
      const maybeStatus = await base.request(baseUrl, 'GET', '/status');
      if (maybeStatus.networkError) {
        return this.result(
          'UNREACHABLE',
          false,
          false,
          true,
          baseUrl,
          probe.latencyMs + maybeStatus.latencyMs,
          `${descriptor.name} unreachable at configured base URL: ${maybeStatus.networkError}`,
          [
            {
              name: 'health-or-status',
              ok: false,
              status: null,
              latencyMs: probe.latencyMs + maybeStatus.latencyMs,
              detail: `network error: ${maybeStatus.networkError}`,
            },
          ],
        );
      }
      return this.result(
        'DEGRADED',
        true,
        false,
        true,
        baseUrl,
        probe.latencyMs + maybeStatus.latencyMs,
        `${descriptor.name} responded on /status (HTTP ${maybeStatus.status}) but no documented external contract exists to validate capabilities`,
        [
          {
            name: 'status',
            ok: maybeStatus.status !== null && maybeStatus.status >= 200 && maybeStatus.status < 300,
            status: maybeStatus.status,
            latencyMs: maybeStatus.latencyMs,
            detail: `HTTP ${maybeStatus.status}`,
          },
        ],
      );
    }
    const reachable = probe.status !== null && probe.status >= 200 && probe.status < 300;
    return this.result(
      reachable ? 'DEGRADED' : 'UNREACHABLE',
      reachable,
      false,
      true,
      baseUrl,
      probe.latencyMs,
      reachable
        ? `${descriptor.name} /health responded HTTP ${probe.status}; capability contract is not documented, so readiness is not certified`
        : `${descriptor.name} /health returned HTTP ${probe.status}`,
      [
        {
          name: 'health',
          ok: reachable,
          status: probe.status,
          latencyMs: probe.latencyMs,
          detail: `HTTP ${probe.status}`,
        },
      ],
    );
  }
}
