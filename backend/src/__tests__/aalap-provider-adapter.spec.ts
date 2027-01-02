import { describe, it, expect, vi } from 'vitest';
import { ExternalAuthType } from '@prisma/client';
import {
  AALAP_DEFAULT_PATHS,
  AalapProviderAdapter,
} from '../modules/external-source/provider-adapters/aalap-provider-adapter';
import {
  ProviderContext,
  ProviderContractError,
} from '../modules/external-source/provider-adapters/provider-adapter';

/**
 * Sprint 23A — Aalap connector contract tests. Every payload below is shaped
 * from `API Docs/Aalap_API_DOCUMENTATION.md` and the STRATEGY_ENTRY flow in
 * `Aalap_Trade_Call_Generation_Complete_Flow.docx`.
 */

const LOGIN_OK = {
  Status: true,
  StatusCode: 200,
  Message: 'Api Executed Successfully',
  Result: {
    AccessToken: 'jwt-token-1',
    TokenExpiresIn: 86400,
    SessionID: '0f8fad5b',
    LicenseToken: { LicensePlan: 'Pro' },
  },
};

const HEALTH_OK = {
  Status: 'Healthy',
  Timestamp: '2026-12-14T09:00:00Z',
  Environment: 'Production',
  Version: '1.0.0',
};

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as Response;
}

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return {
    sourceId: 'source-aalap-1',
    provider: 'AALAP',
    // Reserved test TLD (SSRF validation resolves real hostnames at request time).
    baseUrl: 'http://aalap.test:1120',
    authType: ExternalAuthType.JWT_LOGIN,
    clientId: null,
    username: null,
    credentials: {
      username: 'user@example.com',
      password: 'secret',
      apiKey: 'bypass-key',
      webhookSecret: 'whsec_test',
    },
    settings: { providerProfile: 'AALAP', aalap: { signalDate: '2026-12-14' } },
    ...overrides,
  };
}

/** A fake Aalap server: routes by pathname, records every request. */
function fakeAalap(routes: Record<string, (init: any) => Response>) {
  return vi.fn(async (url: string, init: any) => {
    const path = new URL(url).pathname;
    const handler = routes[path];
    if (!handler) return response(404, { Status: false, StatusCode: 404, Message: 'not found', Result: null });
    return handler(init);
  });
}

const pathOf = (call: any[]) => new URL(call[0]).pathname;
const initOf = (call: any[]) => call[1] as { method: string; headers: Record<string, string>; body?: string };

describe('AalapProviderAdapter — authentication', () => {
  it('logs in with the documented body and x-bypass header, then sends a Bearer token', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, {
          Status: true,
          StatusCode: 200,
          Result: [{ strategyCode: 'IVS', strategyName: 'IV Spread' }],
        }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    await adapter.listStrategies(context());

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const login = initOf(fetchMock.mock.calls[0]);
    expect(pathOf(fetchMock.mock.calls[0])).toBe('/api/Auth/Login');
    expect(login.method).toBe('POST');
    expect(login.headers['x-bypass']).toBe('bypass-key');
    expect(JSON.parse(login.body!)).toEqual({
      UserName: 'user@example.com',
      Password: 'secret',
      isBrokerLogin: false,
    });

    const data = initOf(fetchMock.mock.calls[1]);
    expect(data.headers.authorization).toBe('Bearer jwt-token-1');
    expect(data.headers['user-agent']).toContain('AlgoIQ-StrategyBuilder');
  });

  it('uses the same User-Agent on login and data calls (device binding)', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, { Status: true, StatusCode: 200, Result: [] }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    await adapter.listStrategies(context());

    const loginAgent = initOf(fetchMock.mock.calls[0]).headers['user-agent'];
    const dataAgent = initOf(fetchMock.mock.calls[1]).headers['user-agent'];
    expect(loginAgent).toBe(dataAgent);
    expect(loginAgent.length).toBeGreaterThan(0);
  });

  it('caches the token across calls and does not log in again', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, { Status: true, StatusCode: 200, Result: [{ strategyCode: 'IVS', strategyName: 'IV Spread' }] }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    await adapter.listStrategies(context());
    await adapter.listStrategies(context());

    const logins = fetchMock.mock.calls.filter((call) => pathOf(call) === '/api/Auth/Login');
    expect(logins).toHaveLength(1);
  });

  it('treats HTTP 200 with StatusCode 401 in the body as an authentication failure', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.health]: () => response(200, HEALTH_OK),
      [AALAP_DEFAULT_PATHS.login]: () =>
        response(200, { Status: false, StatusCode: 401, Message: 'Invalid UserName or Password', Result: null }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const result = await adapter.testConnection(context());

    expect(result.ok).toBe(false);
    expect(result.code).toBe('EXTERNAL-SRC-AUTH-FAILED');
    expect(result.message).toContain('Invalid UserName or Password');
  });

  it('reports a licence-plan denial (HTTP 200, StatusCode 403) with its own code', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, {
          Status: false,
          StatusCode: 403,
          Message: 'Access Denied: Your plan does not allow access to this endpoint.',
          Result: null,
        }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    await expect(adapter.listStrategies(context())).rejects.toMatchObject({
      code: 'EXTERNAL-SRC-PLAN-DENIED',
    });
  });

  it('fails fast with a clear code when the bypass key credential is missing', async () => {
    const fetchMock = fakeAalap({});
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    await expect(
      adapter.listStrategies(
        context({ credentials: { username: 'user@example.com', password: 'secret' } }),
      ),
    ).rejects.toMatchObject({ code: 'EXTERNAL-SRC-AALAP-BYPASS-MISSING' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('re-authenticates once when the cached token is rejected with HTTP 401', async () => {
    let dashboardCalls = 0;
    let loginCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === '/api/Auth/Login') {
        loginCalls += 1;
        return response(200, loginCalls === 1 ? LOGIN_OK : { ...LOGIN_OK, Result: { ...LOGIN_OK.Result, AccessToken: 'jwt-token-2' } });
      }
      if (path === '/api/AalapReports/GetSignalDashboardData') {
        dashboardCalls += 1;
        if (dashboardCalls === 1) return response(401, { status: false, statusCode: 401, message: 'Token has expired.' });
        return response(200, { Status: true, StatusCode: 200, Result: [{ strategyCode: 'IVS', strategyName: 'IV Spread' }] });
      }
      return response(404, {});
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const catalog = await adapter.listStrategies(context());

    expect(loginCalls).toBe(2);
    expect(dashboardCalls).toBe(2);
    expect(catalog.strategies[0].externalStrategyId).toBe('IVS');
    const retried = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
    expect(initOf(retried).headers.authorization).toBe('Bearer jwt-token-2');
  });
});

describe('AalapProviderAdapter — testConnection', () => {
  it('succeeds when the health endpoint is Healthy and login works', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.health]: () => response(200, HEALTH_OK),
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const result = await adapter.testConnection(context());

    expect(result.ok).toBe(true);
    expect(result.message).toContain('Production');
    expect(result.message).toContain('1.0.0');
  });

  it('fails when the health endpoint reports a non-Healthy status', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.health]: () => response(200, { ...HEALTH_OK, Status: 'Unhealthy' }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const result = await adapter.testConnection(context());

    expect(result.ok).toBe(false);
    expect(result.code).toBe('EXTERNAL-SRC-CONNECTION-FAILED');
    expect(result.message).toContain('Unhealthy');
  });

  it('fails when the health endpoint is unreachable', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const result = await adapter.testConnection(context({ settings: { retryAttempts: 0, providerProfile: 'AALAP' } }));

    expect(result.ok).toBe(false);
    expect(result.code).toBe('EXTERNAL-SRC-UNREACHABLE');
  });

  it('verifies a stored static access token with an authenticated call instead of logging in', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.health]: () => response(200, HEALTH_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, { Status: true, StatusCode: 200, Result: [] }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const result = await adapter.testConnection(
      context({ credentials: { accessToken: 'stored-jwt' } }),
    );

    expect(result.ok).toBe(true);
    expect(fetchMock.mock.calls.some((call) => pathOf(call) === '/api/Auth/Login')).toBe(false);
    const dataCall = fetchMock.mock.calls.find((call) => pathOf(call) === '/api/AalapReports/GetSignalDashboardData')!;
    expect(initOf(dataCall).headers.authorization).toBe('Bearer stored-jwt');
  });
});

describe('AalapProviderAdapter — catalog discovery', () => {
  it('derives distinct strategy codes from the signal dashboard and never claims completeness', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, {
          Status: true,
          StatusCode: 200,
          Result: [
            { strategyCode: 'IVS', strategyName: 'IV Spread', Unique_S_ID: 'IV-1' },
            { strategyCode: 'IVS', strategyName: 'IV Spread', Unique_S_ID: 'IV-2' },
            { strategyCode: 'SS', strategyName: 'Straddle', Unique_S_ID: 'SS-1' },
          ],
        }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const catalog = await adapter.listStrategies(context());

    expect(catalog.complete).toBe(false);
    expect(catalog.strategies.map((s) => s.externalStrategyId)).toEqual(['IVS', 'SS']);
    expect(catalog.strategies[0]).toMatchObject({ name: 'IV Spread', strategyType: 'IVS', isTradable: true });

    const dashboardCall = fetchMock.mock.calls.find((call) => pathOf(call) === '/api/AalapReports/GetSignalDashboardData')!;
    expect(JSON.parse(initOf(dashboardCall).body!)).toEqual({
      date: '2026-12-14',
      strategy: 'All',
      status: 'All',
      instrument: 'All',
    });
  });

  it('refuses a dashboard response whose rows carry no strategy code', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.signalDashboard]: () =>
        response(200, { Status: true, StatusCode: 200, Result: [{ strategyName: 'IV Spread' }] }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    await expect(adapter.listStrategies(context())).rejects.toMatchObject({
      code: 'EXTERNAL-SRC-CATALOG-INVALID',
    });
  });
});

// ── webhook shape (flow doc §19) ───────────────────────────────────────────

function leg(overrides: Record<string, unknown> = {}) {
  return {
    Id: 9001,
    Symbol: 'NIFTY',
    Expiry: '2026-12-17',
    Strike: 25000,
    SCP: 'CE',
    BuySell: 'Sell',
    Instrument: 'OPTIDX',
    Quantity: 2,
    Price: 120.5,
    Exchange: 'NFO',
    StopLoss: 0,
    TakeProfit: 0,
    Lot: 50,
    LegID: 'LEG-1',
    OToken: 1,
    FToken: 2,
    Calltype: 'IVS',
    CreatedOn: '2026-12-14T09:18:30',
    Unique_S_ID: 'IV-20261214091830-7',
    ...overrides,
  };
}

function webhookBody(rows: unknown[]) {
  return {
    statusCode: 200,
    success: true,
    message: 'Api Executed Successfully',
    action: 'STRATEGY_ENTRY',
    data: rows,
  };
}

describe('AalapProviderAdapter — STRATEGY_ENTRY webhook', () => {
  it('splits one push into one payload per strategy call, grouped by Unique_S_ID', async () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    const body = webhookBody([
      leg({ Unique_S_ID: 'IV-A', LegID: 'A-1', Id: 901 }),
      leg({ Unique_S_ID: 'IV-B', LegID: 'B-1', SCP: 'PE', BuySell: 'Buy', Id: 902 }),
      leg({ Unique_S_ID: 'IV-A', LegID: 'A-2', SCP: 'PE', BuySell: 'Buy', Id: 901 }),
    ]);

    const parts = adapter.splitWebhookPayloads(context(), body);

    expect(parts).toHaveLength(2);
    const groupA = (parts[0] as any).source;
    expect((parts[0] as any).aalapEvent).toBe('ENTRY');
    expect(groupA.tradeReference).toBe('IV-A');
    expect(groupA.strategyCode).toBe('IVS');
    expect(groupA.legs).toHaveLength(2);
    expect((parts[1] as any).source.tradeReference).toBe('IV-B');
  });

  it('maps webhook legs to the canonical envelope (action, side, strike, lots, lot size, leg id)', async () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    const parts = adapter.splitWebhookPayloads(
      context(),
      webhookBody([
        leg({ LegID: 'L-CE' }),
        leg({ LegID: 'L-PE', SCP: 'PE', BuySell: 'Buy', Strike: 24500, Expiry: '2026-12-17', Price: 80 }),
      ]),
    );

    const envelope = adapter.parseSignal(context(), parts[0]);

    expect(envelope.direction).toBe('ENTRY');
    expect(envelope.externalStrategyId).toBe('IVS');
    expect(envelope.externalTradeReferenceId).toBe('IV-20261214091830-7');
    expect(envelope.externalEntrySignalId).toBe('9001');
    expect(envelope.instrument).toBe('NIFTY');
    expect(envelope.exchange).toBe('NFO');
    expect(envelope.tradingDate).toBe('2026-12-14');
    expect(envelope.entryPrice).toBe(120.5);
    expect(envelope.legs).toEqual([
      { externalLegId: 'L-CE', action: 'SELL', side: 'CE', strike: 25000, expiry: '2026-12-17', lots: 2, lotSize: 50 },
      { externalLegId: 'L-PE', action: 'BUY', side: 'PE', strike: 24500, expiry: '2026-12-17', lots: 2, lotSize: 50 },
    ]);
  });

  it('accepts lowercase / snake_case field spellings from the C# serializer', async () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    const parts = adapter.splitWebhookPayloads(context(), {
      action: 'strategy_entry',
      data: [
        {
          id: 7,
          symbol: 'RELIANCE',
          expiry: '2026-12-24',
          strike: '1500',
          scp: 'ce',
          buysell: 'SELL',
          quantity: 1,
          price: 12.4,
          exchange: 'NFO',
          lot: 250,
          legid: 'RL-1',
          calltype: 'SS',
          createdon: '2026-12-14 09:18:30',
          unique_s_id: 'SS-1',
        },
      ],
    });

    const envelope = adapter.parseSignal(context(), parts[0]);

    expect(envelope.externalStrategyId).toBe('SS');
    expect(envelope.externalTradeReferenceId).toBe('SS-1');
    expect(envelope.instrument).toBe('RELIANCE');
    expect(envelope.legs[0]).toMatchObject({ action: 'SELL', side: 'CE', lots: 1, lotSize: 250, externalLegId: 'RL-1', strike: 1500 });
  });

  it('rejects a webhook leg without Unique_S_ID instead of inventing a trade reference', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    expect(() =>
      adapter.splitWebhookPayloads(context(), webhookBody([leg({ Unique_S_ID: '' })])),
    ).toThrowError(ProviderContractError);
    try {
      adapter.splitWebhookPayloads(context(), webhookBody([leg({ Unique_S_ID: '' })]));
    } catch (error) {
      expect((error as ProviderContractError).code).toBe('EXTERNAL-SRC-SIGNAL-INVALID');
    }
  });

  it('rejects an undocumented webhook action rather than assuming its meaning', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    const body = { ...webhookBody([leg()]), action: 'STRATEGY_EXIT' };
    expect(() => adapter.splitWebhookPayloads(context(), body)).toThrowError(/only STRATEGY_ENTRY is documented/);
  });

  it('rejects an unrecognised BuySell or SCP value', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    const badAction = adapter.splitWebhookPayloads(context(), webhookBody([leg({ BuySell: 'Hold' })]));
    expect(() => adapter.parseSignal(context(), badAction[0])).toThrowError(/BuySell "Hold"/);

    const badSide = adapter.splitWebhookPayloads(context(), webhookBody([leg({ SCP: 'FUT' })]));
    expect(() => adapter.parseSignal(context(), badSide[0])).toThrowError(/SCP "FUT"/);
  });

  it('rejects a strategy group with no Calltype instead of guessing a strategy id', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    const parts = adapter.splitWebhookPayloads(context(), webhookBody([leg({ Calltype: '' })]));
    expect(() => adapter.parseSignal(context(), parts[0])).toThrowError(/no strategy code/);
  });

  it('parses a single-strategy raw webhook body directly, but refuses a multi-strategy body', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);

    const single = adapter.parseSignal(context(), webhookBody([leg()]));
    expect(single.externalTradeReferenceId).toBe('IV-20261214091830-7');

    const multi = webhookBody([leg({ Unique_S_ID: 'IV-A' }), leg({ Unique_S_ID: 'IV-B' })]);
    expect(() => adapter.parseSignal(context(), multi)).toThrowError(/split into one signal per strategy/);
  });

  it('refuses payloads that are not Aalap shapes', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    expect(() => adapter.parseSignal(context(), { hello: 'world' })).toThrowError(
      /neither an Aalap STRATEGY_ENTRY webhook nor a polled Aalap signal row/,
    );
  });
});

describe('AalapProviderAdapter — exit signals from the closed-signals feed', () => {
  const closedRow = {
    OToken: 11,
    FToken: 12,
    StrategyName: 'IV Spread',
    ScripName: 'NIFTY',
    OExpiry: '2026-12-17',
    Strike: 25000,
    SCP: 'CE',
    ID: 4411,
    OBuySell: 'Sell',
    CreatedOn: '2026-12-14T09:18:30',
    StrategyStatus: 'Close',
    Target: 5000,
    Stoploss: 3000,
    M2M: 1200,
    Unique_S_ID: 'IV-20261214091830-7',
  };

  it('polls getCloseTradingCalls and maps each closed call to an EXIT for its Unique_S_ID', async () => {
    const fetchMock = fakeAalap({
      [AALAP_DEFAULT_PATHS.login]: () => response(200, LOGIN_OK),
      [AALAP_DEFAULT_PATHS.closedCalls]: () =>
        response(200, { Status: true, StatusCode: 200, Result: [closedRow] }),
    });
    const adapter = new AalapProviderAdapter(fetchMock as any, () => 1_000_000);

    const polled = await adapter.listSignals(context());
    expect(polled.signals).toHaveLength(1);

    const envelope = adapter.parseSignal(context(), polled.signals[0]);
    expect(envelope.direction).toBe('EXIT');
    expect(envelope.externalTradeReferenceId).toBe('IV-20261214091830-7');
    expect(envelope.externalExitSignalId).toBe('4411');
    expect(envelope.externalStrategyId).toBe('IV Spread');
    expect(envelope.instrument).toBe('NIFTY');
    expect(envelope.tradingDate).toBe('2026-12-14');
    expect(envelope.legs).toEqual([]);
  });

  it('skips closed-call polling when aalap.pollClosedCalls is false', async () => {
    const fetchMock = vi.fn();
    const adapter = new AalapProviderAdapter(fetchMock as any);

    const polled = await adapter.listSignals(
      context({ settings: { providerProfile: 'AALAP', aalap: { pollClosedCalls: false } } }),
    );

    expect(polled.signals).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a closed call without Unique_S_ID', () => {
    const adapter = new AalapProviderAdapter(vi.fn() as any);
    expect(() =>
      adapter.parseSignal(context(), { aalapEvent: 'EXIT', source: { ...closedRow, Unique_S_ID: '' } }),
    ).toThrowError(/missing Unique_S_ID/);
  });
});
