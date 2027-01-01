import { SignalDirection } from '@prisma/client';
import {
  ProviderAdapter,
  ProviderCatalogResult,
  ProviderConnectionResult,
  ProviderContext,
  ProviderContractError,
  ProviderFetch,
  ProviderSignalEnvelope,
  ProviderSignalLeg,
  ProviderStrategy,
} from './provider-adapter';
import { asArray, asNumber, asRecord, asString } from './json-path';
import { providerTokenCacheKey } from './token-cache';
import { pinnedFetch, resolveSafeProviderTarget } from '../url-safety';

/**
 * Sprint 23A — the real Aalap connector (Mode 1).
 *
 * Every endpoint, header and field below is taken from in-repo Aalap
 * documentation, not guessed:
 *   - `API Docs/Aalap_API_DOCUMENTATION.md` — base URL, `POST /api/Auth/Login`
 *     with `x-bypass`, JWT Bearer (24 h, no refresh), `GET /api/Health`,
 *     `POST /api/AalapReports/GetSignalDashboardData` (RPT-23) and
 *     `POST /api/AalapToTalkStrategies/getCloseTradingCalls` (TALK-01).
 *   - `API Docs/Aalap_Trade_Call_Generation_Complete_Flow.docx` — §19
 *     `StrategyWebHooksClass.PushTradeOnWebHooks`: Aalap pushes the morning
 *     scan's new OPEN calls to a broker webhook as
 *     `{ action: "STRATEGY_ENTRY", data: [WebHookTradeLeg, ...] }` with an
 *     `X-Webhook-Secret` header, and archives closed calls that TALK-01 returns.
 *
 * Provider semantics this adapter relies on:
 *   - `Unique_S_ID`  → the strategy call's unique id = external trade reference
 *     (Part 4.3). Two entries on the same instrument and day differ here.
 *   - `Calltype`     → the strategy code (`IVS`, `SS`, `OH`, `OL`, `Cont_PS`,
 *     `Cont_NS`) = the stable external strategy identifier (Part 3.2).
 *   - `BuySell`      → BUY / SELL; `SCP` → CE / PE.
 *   - `Quantity`     → number of lots (flow doc: "Qty = request.LotMultiplier
 *     // 2 lots"), `Lot` → market lot size. Both are mapped verbatim; the
 *     single place to change this reading is `mapLeg`.
 *   - `LegID`        → provider leg identifier used by leg / partial exits.
 *
 * Response envelope: every Aalap endpoint answers `{ Status, StatusCode, Message,
 * Result }` (some errors use lowercase). Aalap returns **HTTP 200** with
 * `StatusCode: 401` for bad credentials and `StatusCode: 403` when the licence
 * plan denies an endpoint, so the body is always inspected, never only the HTTP
 * status.
 *
 * Device binding (doc §4.4): outside Development Aalap checks that the
 * User-Agent matches the one captured at login. Every request sends the same
 * constant User-Agent (`settings.aalap.userAgent`, default below).
 */

export const AALAP_DEFAULT_PATHS = {
  health: '/api/Health',
  login: '/api/Auth/Login',
  signalDashboard: '/api/AalapReports/GetSignalDashboardData',
  closedCalls: '/api/AalapToTalkStrategies/getCloseTradingCalls',
} as const;

export const AALAP_DEFAULT_USER_AGENT = 'AlgoIQ-StrategyBuilder/1.0 (Aalap connector)';
export const AALAP_WEBHOOK_ACTION_ENTRY = 'STRATEGY_ENTRY';

const DEFAULT_TIMEOUT_MS = 15_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_RETRY_ATTEMPTS = 2;
const DEFAULT_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 5_000;
/** Refresh the token this long before `TokenExpiresIn` elapses. */
const TOKEN_REFRESH_MARGIN_SECONDS = 60;

type JsonObject = Record<string, unknown>;

interface AalapHttpResult {
  status: number;
  ok: boolean;
  json: unknown;
  text: string;
  latencyMs: number;
}

interface RequestOptions {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  /** false for /api/Health and /api/Auth/Login. Default true. */
  auth?: boolean;
  headers?: Record<string, string>;
}

/** Lowercase, alphanumerics only: `Unique_S_ID` and `uniqueSId` compare equal. */
function normaliseKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Case- and separator-insensitive field read. Aalap mixes PascalCase DTOs,
 * lowercase request models and snake_case ids (`Unique_S_ID`), and the C#
 * serializer spelling of the webhook leg is not documented, so `BuySell`,
 * `buy_sell` and `buySell` must all resolve to the same field.
 */
function field(source: unknown, ...names: string[]): unknown {
  const obj = asRecord(source);
  if (!obj) return undefined;
  const wanted = new Set(names.map(normaliseKey));
  for (const key of Object.keys(obj)) {
    if (wanted.has(normaliseKey(key))) return obj[key];
  }
  return undefined;
}

/** `YYYY-MM-DD` prefix of an Aalap datetime string, or null. */
function isoDatePrefix(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : null;
}

/** Calendar date in Asia/Kolkata, the exchange's timezone. */
export function todayInIndia(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

function mapBuySell(raw: unknown, legIndex: number): 'BUY' | 'SELL' {
  const value = asString(raw)?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
  if (value.startsWith('buy') || value === 'b' || value === 'long') return 'BUY';
  if (value.startsWith('sell') || value === 's' || value === 'short') return 'SELL';
  throw new ProviderContractError(
    'EXTERNAL-SRC-SIGNAL-INVALID',
    `Aalap leg ${legIndex} has BuySell "${String(raw)}"; expected Buy or Sell`,
  );
}

function mapSide(raw: unknown, legIndex: number): 'CE' | 'PE' {
  const value = asString(raw)?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
  if (value === 'ce' || value === 'call' || value === 'c') return 'CE';
  if (value === 'pe' || value === 'put' || value === 'p') return 'PE';
  throw new ProviderContractError(
    'EXTERNAL-SRC-SIGNAL-INVALID',
    `Aalap leg ${legIndex} has SCP "${String(raw)}"; expected CE or PE`,
  );
}

export class AalapProviderAdapter implements ProviderAdapter {
  readonly provider = 'AALAP';

  /** Access tokens per connection + config fingerprint, cached until shortly before expiry. */
  private readonly tokenCache = new Map<string, { token: string; expiresAt: number }>();
  private readonly tokenKeyBySource = new Map<string, string>();

  constructor(
    private readonly fetchImpl: ProviderFetch = pinnedFetch as unknown as typeof fetch,
    private readonly now: () => number = Date.now,
  ) {}

  // ── connection ────────────────────────────────────────────────────────────

  async testConnection(ctx: ProviderContext): Promise<ProviderConnectionResult> {
    const checkedAt = new Date().toISOString();
    const startedAt = this.now();

    try {
      const health = await this.request(ctx, {
        method: 'GET',
        path: ctx.settings.endpoints?.test?.path ?? AALAP_DEFAULT_PATHS.health,
        auth: false,
      });

      if (!health.ok) {
        return {
          ok: false,
          code: health.status === 401 || health.status === 403
            ? 'EXTERNAL-SRC-AUTH-FAILED'
            : 'EXTERNAL-SRC-CONNECTION-FAILED',
          message: `Aalap health endpoint returned HTTP ${health.status}`,
          statusCode: health.status,
          latencyMs: health.latencyMs,
          checkedAt,
        };
      }

      const healthBody = asRecord(health.json);
      const healthStatus = asString(field(healthBody, 'Status'))?.toLowerCase();
      if (!healthBody || (healthStatus !== undefined && healthStatus !== 'healthy')) {
        return {
          ok: false,
          code: 'EXTERNAL-SRC-CONNECTION-FAILED',
          message: `Aalap health status is "${String(field(healthBody, 'Status'))}", not Healthy`,
          statusCode: health.status,
          latencyMs: health.latencyMs,
          checkedAt,
        };
      }

      // A healthy endpoint proves reachability, not credentials.
      const hasLogin = Boolean((ctx.credentials.username ?? ctx.username) && ctx.credentials.password);
      if (!hasLogin && ctx.credentials.accessToken) {
        // Static-token mode: prove the stored token with one authenticated call.
        await this.fetchRows(
          ctx,
          ctx.settings.endpoints?.listStrategies?.path ?? AALAP_DEFAULT_PATHS.signalDashboard,
          this.signalDashboardBody(ctx),
          'EXTERNAL-SRC-AUTH-FAILED',
        );
      } else {
        this.evictToken(ctx);
        await this.accessToken(ctx, true);
      }

      const environment = asString(field(healthBody, 'Environment')) ?? 'unknown';
      const version = asString(field(healthBody, 'Version')) ?? 'unknown';
      return {
        ok: true,
        message: `Aalap connected (environment ${environment}, version ${version})`,
        statusCode: health.status,
        latencyMs: this.now() - startedAt,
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

  // ── discovery ─────────────────────────────────────────────────────────────

  /**
   * Aalap has no documented static "list strategies" endpoint. The stable
   * strategy identifiers are the `strategyCode`s (`IVS`, `SS`, `OH`, `OL`,
   * `Cont_PS`, `Cont_NS`) that appear on signal-dashboard rows (RPT-23), so the
   * catalog is derived from that report. It therefore only grows from observed
   * strategies and never retires an unseen one (`complete: false`).
   */
  async listStrategies(ctx: ProviderContext): Promise<ProviderCatalogResult> {
    const rows = await this.fetchRows(
      ctx,
      ctx.settings.endpoints?.listStrategies?.path ?? AALAP_DEFAULT_PATHS.signalDashboard,
      this.signalDashboardBody(ctx),
      'EXTERNAL-SRC-CATALOG-FAILED',
    );

    const byCode = new Map<string, ProviderStrategy>();
    let rowsWithoutCode = 0;

    for (const row of rows) {
      const code = asString(field(row, 'strategyCode', 'Calltype'));
      const name = asString(field(row, 'strategyName'));
      if (!code) {
        rowsWithoutCode += 1;
        continue;
      }
      if (!byCode.has(code)) {
        byCode.set(code, {
          externalStrategyId: code,
          name: name ?? code,
          description: null,
          strategyType: code,
          legStructure: null,
          providerStatus: null,
          isTradable: true,
          providerUpdatedAt: null,
        });
      }
    }

    if (rows.length > 0 && byCode.size === 0 && rowsWithoutCode > 0) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-CATALOG-INVALID',
        'Aalap signal-dashboard rows carry no strategyCode; cannot derive a stable strategy identifier',
      );
    }

    return { strategies: [...byCode.values()], complete: false };
  }

  // ── signals ───────────────────────────────────────────────────────────────

  /**
   * Aalap delivers entries by webhook push (STRATEGY_ENTRY). The pull feed is
   * the closed-signals report (TALK-01 `getCloseTradingCalls`), which yields
   * EXIT signals for calls Aalap has archived. Poll therefore returns exits;
   * entries arrive on `POST /external-sources/:id/webhook`.
   */
  async listSignals(ctx: ProviderContext): Promise<{ signals: unknown[]; complete: boolean }> {
    if (ctx.settings.aalap?.pollClosedCalls === false) {
      return { signals: [], complete: false };
    }

    const rows = await this.fetchRows(
      ctx,
      ctx.settings.endpoints?.listSignals?.path ?? AALAP_DEFAULT_PATHS.closedCalls,
      {},
      'EXTERNAL-SRC-SIGNAL-POLL-FAILED',
    );

    return {
      signals: rows.map((row) => ({ aalapEvent: 'EXIT', source: row })),
      complete: false,
    };
  }

  /**
   * Splits an Aalap STRATEGY_ENTRY body into one payload per strategy call.
   * Aalap pushes every new OPEN call of the 09:18–09:22 scan in ONE body; each
   * leg row carries `Unique_S_ID` (the trade reference), so legs are grouped by
   * it. Anything that is not an Aalap webhook envelope passes through untouched
   * for the generic adapters.
   */
  splitWebhookPayloads(ctx: ProviderContext, payload: unknown): unknown[] {
    if (!this.isWebhookEnvelope(payload)) return [payload];

    // Direction is validated once for the whole body; every group is an ENTRY.
    this.parseAction(field(payload, 'action'));
    const rows = asArray(field(payload, 'data')) ?? [];
    if (rows.length === 0) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap webhook body carries no legs in "data"',
      );
    }

    const groups = new Map<string, JsonObject>();
    for (const row of rows) {
      const tradeReference = asString(field(row, 'Unique_S_ID'));
      if (!tradeReference) {
        throw new ProviderContractError(
          'EXTERNAL-SRC-SIGNAL-INVALID',
          'Aalap webhook leg is missing Unique_S_ID; without a trade reference the entry cannot be mapped or exited',
        );
      }

      let group = groups.get(tradeReference);
      if (!group) {
        group = {
          action: AALAP_WEBHOOK_ACTION_ENTRY,
          strategyCode: asString(field(row, 'Calltype')) ?? '',
          tradeReference,
          legs: [] as unknown[],
        };
        groups.set(tradeReference, group);
      }
      (group.legs as unknown[]).push(row);
    }

    return [...groups.values()].map((source) => ({ aalapEvent: 'ENTRY', source }));
  }

  parseSignal(ctx: ProviderContext, payload: unknown): ProviderSignalEnvelope {
    const wrapper = asRecord(payload);
    const event = asString(field(wrapper, 'aalapEvent'))?.toUpperCase();

    if (wrapper && event) {
      const source = field(wrapper, 'source');
      if (event === 'ENTRY') return this.parseEntryGroup(source, payload);
      if (event === 'EXIT') return this.parseClosedCall(source, payload);
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        `Aalap signal event "${event}" is not ENTRY or EXIT`,
      );
    }

    if (this.isWebhookEnvelope(payload)) {
      const groups = this.splitWebhookPayloads(ctx, payload);
      if (groups.length !== 1) {
        throw new ProviderContractError(
          'EXTERNAL-SRC-AALAP-BATCH-REQUIRES-WEBHOOK',
          `Aalap webhook body carries ${groups.length} strategies; deliver it to ` +
            'POST /external-sources/:id/webhook so it is split into one signal per strategy',
        );
      }
      return this.parseSignal(ctx, groups[0]);
    }

    throw new ProviderContractError(
      'EXTERNAL-SRC-AALAP-PAYLOAD-UNSUPPORTED',
      'payload is neither an Aalap STRATEGY_ENTRY webhook nor a polled Aalap signal row',
    );
  }

  // ── payload mapping ───────────────────────────────────────────────────────

  private parseAction(raw: unknown): SignalDirection {
    const action = asString(raw)?.toUpperCase().replace(/[\s-]+/g, '_');
    if (action === AALAP_WEBHOOK_ACTION_ENTRY) return SignalDirection.ENTRY;
    throw new ProviderContractError(
      'EXTERNAL-SRC-AALAP-ACTION-UNSUPPORTED',
      `Aalap webhook action "${String(raw)}" is not supported; only ${AALAP_WEBHOOK_ACTION_ENTRY} is documented`,
    );
  }

  private parseEntryGroup(group: unknown, rawPayload: unknown): ProviderSignalEnvelope {
    const groupObj = asRecord(group);
    if (!groupObj) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap entry signal has no strategy group',
      );
    }

    this.parseAction(field(groupObj, 'action'));

    const externalStrategyId = asString(field(groupObj, 'strategyCode'));
    if (!externalStrategyId) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap entry signal has no strategy code (Calltype); cannot match a saved rule template',
      );
    }

    const externalTradeReferenceId = asString(field(groupObj, 'tradeReference'));
    if (!externalTradeReferenceId) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap entry signal has no trade reference (Unique_S_ID)',
      );
    }

    const legRows = asArray(field(groupObj, 'legs')) ?? [];
    if (legRows.length === 0) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap entry signal has no legs',
      );
    }

    const legs: ProviderSignalLeg[] = legRows.map((row, index) => this.mapLeg(row, index));
    const first = legRows[0];

    const instrument = asString(field(first, 'Symbol', 'ScripName'));
    if (!instrument) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap webhook leg is missing Symbol; the instrument cannot be derived',
      );
    }

    const createdOn = asString(field(first, 'CreatedOn'));
    const strategyRowId = asString(field(first, 'Id'));

    return {
      externalStrategyId,
      externalTradeReferenceId,
      externalEntrySignalId: strategyRowId,
      externalExitSignalId: null,
      externalSignalId: null,
      direction: SignalDirection.ENTRY,
      instrument,
      underlying: instrument,
      exchange: asString(field(first, 'Exchange')),
      segment: null,
      tradingDate: isoDatePrefix(createdOn),
      quantity: null,
      lots: null,
      capitalRequired: null,
      entryPrice: asNumber(field(first, 'Price')),
      notes: `Aalap ${AALAP_WEBHOOK_ACTION_ENTRY} (${externalStrategyId})`,
      legs,
      raw: rawPayload,
    };
  }

  private mapLeg(row: unknown, index: number): ProviderSignalLeg {
    const action = mapBuySell(field(row, 'BuySell'), index);
    const side = mapSide(field(row, 'SCP', 'OptionType'), index);

    const strikeRaw = field(row, 'Strike', 'StrikePrice');
    const strike = asNumber(strikeRaw) ?? asString(strikeRaw);
    // Only forwarded when the provider actually sent them; never synthesised.
    const instrumentToken = asString(field(row, 'Token', 'InstrumentToken', 'ScripToken'));
    const limitPrice = asNumber(field(row, 'OrderPrice', 'LimitPrice'));
    const triggerPrice = asNumber(field(row, 'TriggerPrice', 'StopPrice'));

    return {
      externalLegId: asString(field(row, 'LegID')),
      action,
      side,
      strike,
      expiry: asString(field(row, 'Expiry', 'ExpiryDate')),
      // Aalap webhook `Quantity` is the number of lots (flow doc §9), `Lot` is
      // the market lot size. These are the only fields the sizing depends on.
      lots: asNumber(field(row, 'Quantity')) ?? undefined,
      lotSize: asNumber(field(row, 'Lot')),
      ...(instrumentToken ? { instrumentToken } : {}),
      ...(limitPrice !== null ? { limitPrice } : {}),
      ...(triggerPrice !== null ? { triggerPrice } : {}),
    };
  }

  /**
   * A row from TALK-01 `getCloseTradingCalls`. A closed call is an EXIT signal
   * for the trade reference `Unique_S_ID`; it never creates an instance, and it
   * carries no legs because a full exit closes every open leg of the instance.
   */
  private parseClosedCall(row: unknown, rawPayload: unknown): ProviderSignalEnvelope {
    const externalTradeReferenceId = asString(field(row, 'Unique_S_ID'));
    if (!externalTradeReferenceId) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap closed call is missing Unique_S_ID; the original strategy instance cannot be identified',
      );
    }

    const instrument = asString(field(row, 'ScripName', 'Symbol'));
    if (!instrument) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-SIGNAL-INVALID',
        'Aalap closed call is missing ScripName',
      );
    }

    // Resolution uses the trade reference only (Part 4.4); the strategy name is
    // carried for the audit trail.
    const externalStrategyId =
      asString(field(row, 'StrategyName')) ?? asString(field(row, 'StrategyCode')) ?? 'AALAP';

    const closedOn = asString(field(row, 'CreatedOn'));
    const strategyStatus = asString(field(row, 'StrategyStatus'));

    return {
      externalStrategyId,
      externalTradeReferenceId,
      externalEntrySignalId: null,
      externalExitSignalId: asString(field(row, 'ID')),
      externalSignalId: null,
      direction: SignalDirection.EXIT,
      instrument,
      underlying: instrument,
      exchange: asString(field(row, 'Exchange')),
      segment: null,
      tradingDate: isoDatePrefix(closedOn),
      quantity: null,
      lots: null,
      capitalRequired: null,
      entryPrice: null,
      notes: `Aalap closed call${strategyStatus ? ` (${strategyStatus})` : ''}`,
      legs: [],
      raw: rawPayload,
    };
  }

  // ── transport ─────────────────────────────────────────────────────────────

  private isWebhookEnvelope(payload: unknown): payload is JsonObject {
    const obj = asRecord(payload);
    return obj !== null && field(obj, 'action') !== undefined && asArray(field(obj, 'data')) !== null;
  }

  private signalDashboardBody(ctx: ProviderContext): JsonObject {
    // SignalDashboardRequest deliberately uses lowercase property names (RPT-23).
    return {
      date: ctx.settings.aalap?.signalDate ?? todayInIndia(new Date(this.now())),
      strategy: 'All',
      status: 'All',
      instrument: 'All',
    };
  }

  private async fetchRows(
    ctx: ProviderContext,
    path: string,
    body: JsonObject,
    failureCode: string,
  ): Promise<unknown[]> {
    const result = await this.request(ctx, { method: 'POST', path, body });
    const payload = this.unwrap(result, failureCode);
    const rows = asArray(payload);
    if (!rows) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AALAP-RESPONSE-INVALID',
        `Aalap ${path} returned no result array`,
      );
    }
    return rows;
  }

  /**
   * Validates the Aalap envelope. HTTP 200 with `Status: false` / `StatusCode >=
   * 400` is a failure (plan denial and bad credentials both arrive that way).
   */
  private unwrap(result: AalapHttpResult, failureCode: string): unknown {
    if (result.status === 401) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AUTH-FAILED',
        'Aalap rejected the access token (HTTP 401); the token is invalid or expired',
      );
    }
    if (!result.ok) {
      throw new ProviderContractError(failureCode, `Aalap returned HTTP ${result.status}`);
    }

    const body = asRecord(result.json);
    if (!body) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AALAP-RESPONSE-INVALID',
        'Aalap response body is not a JSON object',
      );
    }

    const status = field(body, 'Status');
    const statusCode = asNumber(field(body, 'StatusCode'));
    const message = asString(field(body, 'Message')) ?? '';
    const statusFailed =
      status === false || (typeof status === 'string' && ['false', 'error'].includes(status.toLowerCase()));
    const failed = statusFailed || (statusCode !== null && statusCode >= 400);

    if (failed) {
      if (statusCode === 401) {
        throw new ProviderContractError(
          'EXTERNAL-SRC-AUTH-FAILED',
          `Aalap rejected the credentials: ${message || 'StatusCode 401'}`,
        );
      }
      if (statusCode === 403) {
        throw new ProviderContractError(
          'EXTERNAL-SRC-PLAN-DENIED',
          `Aalap licence plan denied this request: ${message || 'StatusCode 403'}`,
        );
      }
      throw new ProviderContractError(
        failureCode,
        `Aalap returned StatusCode ${statusCode ?? '?'}: ${message || 'request failed'}`,
      );
    }

    return field(body, 'Result');
  }

  /** One request, re-authenticating once if the cached token was rejected. */
  private async request(ctx: ProviderContext, opts: RequestOptions): Promise<AalapHttpResult> {
    const first = await this.send(ctx, opts);
    if (first.status === 401 && opts.auth !== false) {
      const hasLogin = Boolean((ctx.credentials.username ?? ctx.username) && ctx.credentials.password);
      if (hasLogin) {
        this.evictToken(ctx);
        await this.accessToken(ctx, true);
        return this.send(ctx, opts);
      }
    }
    return first;
  }

  private async send(ctx: ProviderContext, opts: RequestOptions): Promise<AalapHttpResult> {
    const url = this.buildUrl(ctx.baseUrl, opts.path);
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
      // Sprint 6: resolve and pin the validated public address for this attempt.
      const target = await resolveSafeProviderTarget(url, 'provider request URL');
      const startedAt = this.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        // Headers are rebuilt per attempt so a re-acquired token is picked up.
        const headers = await this.buildHeaders(ctx, opts);
        const response = await this.fetchImpl(url, {
          method: opts.method,
          headers,
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: controller.signal,
          redirect: 'error',
          pinnedAddress: target.address,
          pinnedFamily: target.family,
        } as any);

        if (response.status >= 300 && response.status < 400) {
          throw new ProviderContractError(
            'EXTERNAL-SRC-REDIRECT',
            `Aalap responded with a redirect (HTTP ${response.status}); redirects are not followed`,
          );
        }

        const text = await response.text();
        const latencyMs = this.now() - startedAt;
        let json: unknown = null;
        if (text.length > 0) {
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
        }

        // Retry only transport-shaped failures; a 4xx is contract/auth and
        // repeating it would hammer the provider.
        if ((response.status >= 500 || response.status === 429) && attempt < attempts) {
          lastError = new ProviderContractError(
            'EXTERNAL-SRC-REQUEST-FAILED',
            `Aalap returned HTTP ${response.status}`,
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
    throw new ProviderContractError(
      'EXTERNAL-SRC-UNREACHABLE',
      `could not reach Aalap at ${opts.path} (${reason})`,
    );
  }

  private async buildHeaders(
    ctx: ProviderContext,
    opts: RequestOptions,
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      // Device binding: must stay identical for the lifetime of the token.
      'user-agent': ctx.settings.aalap?.userAgent ?? AALAP_DEFAULT_USER_AGENT,
      ...(opts.headers ?? {}),
    };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';

    if (opts.auth !== false) {
      const token = await this.accessToken(ctx);
      headers.authorization = `Bearer ${token}`;
    }

    return headers;
  }

  /**
   * Returns a usable access token: a static credential token if stored,
   * otherwise a cached JWT, otherwise a fresh `POST /api/Auth/Login`.
   */
  private async accessToken(ctx: ProviderContext, force = false): Promise<string> {
    const username = ctx.credentials.username ?? ctx.username ?? '';
    const password = ctx.credentials.password ?? '';
    const hasLogin = Boolean(username && password);
    // A stored access token is used as-is unless a login pair is available and
    // a fresh token was explicitly requested (re-auth after a 401).
    if (ctx.credentials.accessToken && (!force || !hasLogin)) return ctx.credentials.accessToken;

    const cacheKey = providerTokenCacheKey(ctx);
    const cached = this.tokenCache.get(cacheKey);
    if (!force && cached && cached.expiresAt > this.now()) return cached.token;

    if (!username || !password) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AUTH-FAILED',
        'Aalap login requires username and password credentials',
      );
    }

    // The Auth controller sits behind Aalap's BypassPolicy and requires the
    // internal bypass key. It is a secret, so it lives in credentials.apiKey.
    const bypassKey = ctx.credentials.apiKey;
    const bypassHeader = ctx.settings.aalap?.bypassHeader ?? 'x-bypass';
    if (!bypassKey) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AALAP-BYPASS-MISSING',
        'Aalap login requires the internal bypass key; store it in the source apiKey credential ' +
          `(sent as the ${bypassHeader} header)`,
      );
    }

    const loginPath = ctx.settings.endpoints?.auth?.path ?? AALAP_DEFAULT_PATHS.login;
    const result = await this.send(ctx, {
      method: 'POST',
      path: loginPath,
      body: { UserName: username, Password: password, isBrokerLogin: false },
      auth: false,
      headers: { [bypassHeader]: bypassKey },
    });

    const payload = this.unwrap(result, 'EXTERNAL-SRC-AUTH-FAILED');
    const resultObject = asRecord(payload);
    const token = asString(field(resultObject, 'AccessToken', 'Token'));
    if (!token) {
      throw new ProviderContractError(
        'EXTERNAL-SRC-AUTH-TOKEN-MISSING',
        'Aalap login succeeded but Result.AccessToken is missing',
      );
    }

    const expiresIn = asNumber(field(resultObject, 'TokenExpiresIn')) ?? 86_400;
    const previousKey = this.tokenKeyBySource.get(ctx.sourceId);
    if (previousKey && previousKey !== cacheKey) this.tokenCache.delete(previousKey);
    this.tokenKeyBySource.set(ctx.sourceId, cacheKey);
    this.tokenCache.set(cacheKey, {
      token,
      expiresAt: this.now() + Math.max(30, expiresIn - TOKEN_REFRESH_MARGIN_SECONDS) * 1000,
    });
    return token;
  }

  private evictToken(ctx: ProviderContext): void {
    const cacheKey = providerTokenCacheKey(ctx);
    this.tokenCache.delete(cacheKey);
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
