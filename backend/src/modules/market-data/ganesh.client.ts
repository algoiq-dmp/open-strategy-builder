/**
 * Ganesh Broadcast API client (documented in
 * API Docs/Ganesh_API_Integration_Documentation_12082026.md).
 *
 * Only documented endpoints are used:
 *   POST /api/Auth/Login
 *   POST /api/Broadcast/GetOHLC
 *
 * The client does not print or return credential values. It never invents
 * tokens or prices and fails closed on malformed envelopes.
 */

export interface GaneshClientConfig {
  baseUrl: string;
  username: string;
  password: string;
  xbypass: string;
  timeoutMs: number;
  maxPages: number;
  defaultMaxAgeMs: number;
}

export interface GaneshConfigState {
  configured: boolean;
  baseUrl?: string;
  error?: string;
}

export interface GaneshOhlcRequest {
  token: number;
  instrument: string;
  bucketSize: string;
  from: number;
  to: number;
  cursor?: number | null;
  pageSize?: number;
  algoIqToken?: number;
  strategy?: string;
}

export interface GaneshCandle {
  timestamp: number;
  token: number | null;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface GaneshOhlcPage {
  candles: GaneshCandle[];
  nextCursor: number | null;
  hasMore: boolean;
  rawCount: number;
}

export interface GaneshOhlcResult {
  candles: GaneshCandle[];
  pages: number;
  nextCursor: number | null;
  hasMore: boolean;
}

export type GaneshErrorCode =
  | 'GANESH_CONFIG_INVALID'
  | 'GANESH_INVALID_REQUEST'
  | 'GANESH_UNREACHABLE'
  | 'GANESH_TIMEOUT'
  | 'GANESH_AUTH_FAILED'
  | 'GANESH_HTTP_ERROR'
  | 'GANESH_API_ERROR'
  | 'GANESH_INVALID_RESPONSE'
  | 'GANESH_PAGINATION_LIMIT';

export class GaneshError extends Error {
  constructor(
    readonly code: GaneshErrorCode,
    message: string,
    readonly retryable: boolean = false,
    readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'GaneshError';
  }
}

interface HttpJsonResult {
  status: number;
  body: unknown;
  text: string;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function loadGaneshClientConfig(env: NodeJS.ProcessEnv = process.env): {
  state: GaneshConfigState;
  config: GaneshClientConfig | null;
} {
  const baseUrl = env.GANESH_BASE_URL?.trim() ?? '';
  const username = env.GANESH_USERNAME?.trim() ?? '';
  const password = env.GANESH_PASSWORD ?? '';
  const xbypass = env.GANESH_XBYPASS?.trim() ?? '';
  const missing = [
    baseUrl ? null : 'GANESH_BASE_URL',
    username ? null : 'GANESH_USERNAME',
    password ? null : 'GANESH_PASSWORD',
    xbypass ? null : 'GANESH_XBYPASS',
  ].filter(Boolean) as string[];

  if (missing.length > 0) {
    return {
      state: {
        configured: false,
        baseUrl: baseUrl || undefined,
        error: `GANESH_CONFIG_INVALID: missing ${missing.join(', ')}`,
      },
      config: null,
    };
  }
  if (!isHttpUrl(baseUrl)) {
    return {
      state: {
        configured: false,
        baseUrl,
        error: 'GANESH_CONFIG_INVALID: GANESH_BASE_URL must be an absolute http(s) URL',
      },
      config: null,
    };
  }

  const timeoutMs = clampNumber(env.GANESH_TIMEOUT_MS, 15000, 1000, 60000);
  const maxPages = clampNumber(env.GANESH_MAX_PAGES, 20, 1, 100);
  const maxAgeMinutes = clampNumber(env.GANESH_MAX_CANDLE_AGE_MINUTES, 15, 1, 1440);

  return {
    state: { configured: true, baseUrl },
    config: {
      baseUrl: baseUrl.replace(/\/+$/, ''),
      username,
      password,
      xbypass,
      timeoutMs,
      maxPages,
      defaultMaxAgeMs: Math.round(maxAgeMinutes * 60_000),
    },
  };
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export class GaneshClient {
  private readonly config: GaneshClientConfig | null;
  private readonly state: GaneshConfigState;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    config?: GaneshClientConfig | null,
    options?: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; now?: () => number },
  ) {
    if (config !== undefined) {
      this.config = config;
      this.state = config
        ? { configured: true, baseUrl: config.baseUrl }
        : { configured: false, error: 'GANESH_CONFIG_INVALID: missing Ganesh configuration' };
    } else {
      const loaded = loadGaneshClientConfig(options?.env ?? process.env);
      this.config = loaded.config;
      this.state = loaded.state;
    }
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.now = options?.now ?? (() => Date.now());
  }

  status(): GaneshConfigState & { maxAgeMs?: number } {
    return {
      ...this.state,
      ...(this.config ? { maxAgeMs: this.config.defaultMaxAgeMs } : {}),
    };
  }

  isConfigured(): boolean {
    return Boolean(this.config);
  }

  get defaultMaxAgeMs(): number {
    return this.config?.defaultMaxAgeMs ?? 15 * 60_000;
  }

  private requireConfig(): GaneshClientConfig {
    if (!this.config) {
      throw new GaneshError(
        'GANESH_CONFIG_INVALID',
        this.state.error ?? 'GANESH_CONFIG_INVALID: Ganesh is not configured',
        false,
      );
    }
    return this.config;
  }

  private async rawHttp(
    config: GaneshClientConfig,
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<HttpJsonResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      'x-bypass': config.xbypass,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const response = await this.fetchImpl(`${config.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      return { status: response.status, body: parsed, text };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new GaneshError(
          'GANESH_TIMEOUT',
          `Ganesh request timed out after ${config.timeoutMs} ms`,
          true,
        );
      }
      throw new GaneshError(
        'GANESH_UNREACHABLE',
        `Ganesh unreachable at ${config.baseUrl}: ${error instanceof Error ? error.message : 'network error'}`,
        true,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async login(): Promise<string> {
    const config = this.requireConfig();
    const result = await this.rawHttp(config, 'POST', '/api/Auth/Login', {
      UserName: config.username,
      Password: config.password,
    });
    const body = result.body as Record<string, unknown> | null;
    const resultObj =
      body && typeof body.Result === 'object' && body.Result !== null
        ? (body.Result as Record<string, unknown>)
        : null;
    const token =
      (typeof resultObj?.AccessToken === 'string' && resultObj.AccessToken) ||
      (typeof resultObj?.Token === 'string' && resultObj.Token) ||
      (typeof body?.AccessToken === 'string' && body.AccessToken) ||
      null;
    if (
      result.status < 200 ||
      result.status >= 300 ||
      !body ||
      body.Status !== true ||
      !token
    ) {
      const message =
        typeof body?.Message === 'string'
          ? body.Message
          : `HTTP ${result.status}; no access token`;
      throw new GaneshError(
        'GANESH_AUTH_FAILED',
        `Ganesh login failed: ${message}`,
        false,
        result.status,
      );
    }

    const now = this.now();
    let expiresAt = now + 10 * 60_000;
    const expiryRaw = resultObj?.TokenExpiryDatetime;
    if (typeof expiryRaw === 'string') {
      const parsed = Date.parse(expiryRaw);
      if (Number.isFinite(parsed)) expiresAt = parsed;
    } else {
      const seconds = Number(resultObj?.TokenExpiresIn);
      if (Number.isFinite(seconds) && seconds > 0) {
        expiresAt = now + seconds * 1000;
      }
    }
    this.token = { value: token, expiresAt: expiresAt - 60_000 };
    return token;
  }

  private async ensureToken(): Promise<string> {
    const now = this.now();
    if (this.token && this.token.expiresAt > now) return this.token.value;
    return this.login();
  }

  private async authedRequest(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<HttpJsonResult> {
    const config = this.requireConfig();
    let token = await this.ensureToken();
    let result = await this.rawHttp(config, method, path, body, token);
    if (result.status === 401) {
      this.token = null;
      token = await this.login();
      result = await this.rawHttp(config, method, path, body, token);
    }
    if (result.status < 200 || result.status >= 300) {
      const parsed = result.body as Record<string, unknown> | null;
      const message =
        typeof parsed?.Message === 'string'
          ? parsed.Message
          : `HTTP ${result.status}`;
      throw new GaneshError(
        'GANESH_HTTP_ERROR',
        `Ganesh HTTP ${result.status}: ${message}`,
        result.status >= 500 || result.status === 429,
        result.status,
      );
    }
    return result;
  }

  private validateRequest(request: GaneshOhlcRequest): Required<GaneshOhlcRequest> {
    if (!Number.isInteger(request.token) || request.token <= 0) {
      throw new GaneshError('GANESH_INVALID_REQUEST', 'token must be a positive integer');
    }
    if (!request.bucketSize || !request.bucketSize.trim()) {
      throw new GaneshError('GANESH_INVALID_REQUEST', 'bucketSize is required');
    }
    if (
      !Number.isFinite(request.from) ||
      !Number.isFinite(request.to) ||
      request.from >= request.to
    ) {
      throw new GaneshError('GANESH_INVALID_REQUEST', 'from and to must be epoch-ms with from < to');
    }
    const pageSize = request.pageSize ?? 500;
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 2000) {
      throw new GaneshError('GANESH_INVALID_REQUEST', 'pageSize must be an integer between 1 and 2000');
    }
    return {
      token: request.token,
      instrument: request.instrument ?? '',
      bucketSize: request.bucketSize,
      from: request.from,
      to: request.to,
      cursor: request.cursor ?? null,
      pageSize,
      algoIqToken: request.algoIqToken ?? 0,
      strategy: request.strategy ?? '',
    };
  }

  private parsePage(result: HttpJsonResult): GaneshOhlcPage {
    const body = result.body as Record<string, unknown> | null;
    if (!body || body.Status !== true) {
      const message =
        typeof body?.Message === 'string' ? body.Message : `HTTP ${result.status}`;
      throw new GaneshError(
        'GANESH_API_ERROR',
        `Ganesh API error: ${message}`,
        false,
        result.status,
      );
    }
    const resultObj =
      typeof body.Result === 'object' && body.Result !== null
        ? (body.Result as Record<string, unknown>)
        : null;
    const rawRows = resultObj?.Data;
    if (!Array.isArray(rawRows)) {
      throw new GaneshError(
        'GANESH_INVALID_RESPONSE',
        'Ganesh response Result.Data is not an array',
        false,
      );
    }
    const candles: GaneshCandle[] = rawRows.map((row, index) => {
      const record = (row ?? {}) as Record<string, unknown>;
      const timestamp = finiteNumber(record.Timestamp);
      const open = finiteNumber(record.Open);
      const high = finiteNumber(record.High);
      const low = finiteNumber(record.Low);
      const close = finiteNumber(record.Close);
      if (
        timestamp === null ||
        open === null ||
        high === null ||
        low === null ||
        close === null
      ) {
        throw new GaneshError(
          'GANESH_INVALID_RESPONSE',
          `Ganesh candle at index ${index} is missing numeric Timestamp/Open/High/Low/Close`,
          false,
        );
      }
      const token = finiteNumber(record.Token);
      const volume = finiteNumber(record.Volume ?? record.Vol ?? record.VolumeValue);
      return {
        timestamp,
        token: token === null ? null : token,
        open,
        high,
        low,
        close,
        ...(volume !== null ? { volume } : {}),
      };
    });
    const nextCursor = finiteNumber(resultObj?.NextCursor);
    const hasMore = resultObj?.HasMore === true;
    return {
      candles,
      nextCursor,
      hasMore,
      rawCount: rawRows.length,
    };
  }

  /** Fetches one page (single request) using the documented endpoint. */
  async getOhlcPage(request: GaneshOhlcRequest): Promise<GaneshOhlcPage> {
    const normalized = this.validateRequest(request);
    const result = await this.authedRequest('POST', '/api/Broadcast/GetOHLC', {
      token: normalized.token,
      from: normalized.from,
      to: normalized.to,
      cursor: normalized.cursor,
      pageSize: normalized.pageSize,
      bucketSize: normalized.bucketSize,
      instrument: normalized.instrument,
      AlgoIQToken: normalized.algoIqToken,
      Strategy: normalized.strategy,
    });
    return this.parsePage(result);
  }

  /**
   * Fetches all pages up to maxPages. Fails closed if pagination does not
   * advance or exceeds the configured page limit.
   */
  async getOhlc(
    request: GaneshOhlcRequest,
    options?: { maxPages?: number },
  ): Promise<GaneshOhlcResult> {
    const config = this.requireConfig();
    const normalized = this.validateRequest(request);
    const maxPages = clampNumber(
      options?.maxPages ?? config.maxPages,
      config.maxPages,
      1,
      100,
    );
    const all: GaneshCandle[] = [];
    let cursor = normalized.cursor;
    let pages = 0;
    let hasMore = false;
    let nextCursor: number | null = null;

    while (pages < maxPages) {
      const page = await this.getOhlcPage({ ...normalized, cursor });
      pages += 1;
      all.push(...page.candles);
      hasMore = page.hasMore;
      nextCursor = page.nextCursor;
      if (!page.hasMore) break;
      if (page.nextCursor === null || page.nextCursor === cursor) {
        throw new GaneshError(
          'GANESH_INVALID_RESPONSE',
          'Ganesh response indicated HasMore=true without a usable NextCursor',
          false,
        );
      }
      cursor = page.nextCursor;
      if (pages >= maxPages) {
        throw new GaneshError(
          'GANESH_PAGINATION_LIMIT',
          `Ganesh pagination exceeded maxPages=${maxPages}; narrow the requested range`,
          false,
        );
      }
    }

    return { candles: all, pages, nextCursor, hasMore };
  }
}
