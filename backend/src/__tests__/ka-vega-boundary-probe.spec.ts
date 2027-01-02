import { describe, it, expect, afterEach } from 'vitest';
import * as http from 'http';
import { probeKuberAlphaVegaBoundary } from '../modules/strategy-testing/ka-vega-boundary-probe';
import { evaluateDailyChecklist } from '../modules/strategy-testing/daily-checklist';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';

interface FakeKa {
  url: string;
  requests: Array<{ method: string; path: string; auth?: string }>;
  close: () => Promise<void>;
}

async function startFakeKa(handler: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void | Promise<void>): Promise<FakeKa> {
  const requests: FakeKa['requests'] = [];
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const pathOnly = String(req.url || '').split('?')[0];
    requests.push({ method: String(req.method || 'GET').toUpperCase(), path: pathOnly, auth: String((req.headers as any).authorization || '') });
    await handler(req, res, Buffer.concat(chunks).toString('utf8'));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => { (server as any).closeAllConnections?.(); server.close(() => resolve()); }),
  };
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const servers: FakeKa[] = [];
afterEach(async () => {
  while (servers.length) {
    const s = servers.pop()!;
    await s.close();
  }
});

function healthyStatus(overrides: Record<string, any> = {}) {
  return {
    success: true,
    readiness: { hasProbed: true, ready: true, authOk: true, healthOk: true, orderPathReady: true, booksOk: true, contractVerified: true, errorCode: null, errorMessage: null, ...overrides.readiness },
    executionMode: { configuredMode: 'PAPER', effectiveMode: 'PAPER', paperOnly: true, liveTradingAllowed: false, tradingAuthorized: false, killSwitchEngaged: false, gate4Status: 'NOT_SIGNED', ...overrides.executionMode },
  };
}

describe('P1-02 Kuber Alpha Vega execution-boundary probe', () => {
  it('passes only when Kuber Alpha reports readiness ready/auth/health/orderPath/books all true; never calls Vega directly', async () => {
    const fake = await startFakeKa((req, res, body) => {
      if (req.method === 'POST' && req.url === '/api/auth/login') {
        expect(JSON.parse(body)).toEqual({ Username: 'probe-user', Password: 'probe-pass' });
        json(res, 200, { token: 'probe-jwt' });
        return;
      }
      if (req.method === 'GET' && req.url === '/api/v2/vega/status') {
        expect((req.headers as any).authorization).toBe('Bearer probe-jwt');
        json(res, 200, healthyStatus());
        return;
      }
      json(res, 404, { error: 'unexpected' });
    });
    servers.push(fake);

    const result = await probeKuberAlphaVegaBoundary({ baseUrl: fake.url, username: 'probe-user', password: 'probe-pass' }, { timeoutMs: 1000 });
    expect(result).toMatchObject({ verified: true, connected: true, state: 'READY', errorCode: null });
    expect(result.detail).toMatch(/READY/);
    expect(result.readiness).toMatchObject({ ready: true, authOk: true, healthOk: true, orderPathReady: true, booksOk: true });
    expect(fake.requests.map((r) => r.path)).toEqual(['/api/auth/login', '/api/v2/vega/status']);
    expect(fake.requests.some((r) => r.path.includes('orders') || r.path.includes('strategy/action') || r.path.includes('activate'))).toBe(false);
  });

  it('fails closed when Kuber Alpha health is reachable but Vega readiness is not ready (no false green)', async () => {
    const fake = await startFakeKa((req, res) => {
      if (req.url === '/api/health') {
        json(res, 200, { status: 'Healthy' });
        return;
      }
      if (req.url === '/api/auth/login') {
        json(res, 200, { token: 'probe-jwt' });
        return;
      }
      if (req.url === '/api/v2/vega/status') {
        json(res, 200, healthyStatus({ readiness: { ready: false, authOk: true, healthOk: true, orderPathReady: true, booksOk: false, errorCode: 'VEGA_BOOKS_UNAVAILABLE', errorMessage: 'Vega books snapshot unavailable' } }));
        return;
      }
      json(res, 404, {});
    });
    servers.push(fake);

    const result = await probeKuberAlphaVegaBoundary({ baseUrl: fake.url, username: 'u', password: 'p' }, { timeoutMs: 1000 });
    expect(result).toMatchObject({ verified: false, connected: false, state: 'NOT_READY', errorCode: 'VEGA_BOOKS_UNAVAILABLE' });
    expect(result.detail).toContain('booksOk=false');
    expect(result.detail).toContain('VEGA_BOOKS_UNAVAILABLE');
    // Probe calls Kuber Alpha auth + vega status only; never the health proxy as a green substitute.
    expect(fake.requests.some((r) => r.path === '/api/health')).toBe(false);
  });

  it('fails with KUBER_ALPHA_VEGA_BOUNDARY_NOT_READY when readiness flags are false without an explicit code', async () => {
    const fake = await startFakeKa((req, res) => {
      if (req.url === '/api/auth/login') return json(res, 200, { token: 't' });
      if (req.url === '/api/v2/vega/status') return json(res, 200, healthyStatus({ readiness: { ready: false, authOk: true, healthOk: true, orderPathReady: false, booksOk: true, errorCode: null } }));
      json(res, 404, {});
    });
    servers.push(fake);
    const result = await probeKuberAlphaVegaBoundary({ baseUrl: fake.url, username: 'u', password: 'p' });
    expect(result).toMatchObject({ verified: false, connected: false, state: 'NOT_READY', errorCode: 'KUBER_ALPHA_VEGA_BOUNDARY_NOT_READY' });
  });

  it('fails closed for login 401, status 503, unreachable server and timeout', async () => {
    const authFail = await startFakeKa((req, res) => {
      if (req.url === '/api/auth/login') return json(res, 401, { message: 'bad credentials' });
      json(res, 500, {});
    });
    servers.push(authFail);
    const authRes = await probeKuberAlphaVegaBoundary({ baseUrl: authFail.url, username: 'u', password: 'wrong' }, { timeoutMs: 1000 });
    expect(authRes).toMatchObject({ verified: false, connected: false, errorCode: 'KUBER_ALPHA_AUTH_FAILED' });
    expect(authFail.requests.some((r) => r.path === '/api/v2/vega/status')).toBe(false);

    const statusFail = await startFakeKa((req, res) => {
      if (req.url === '/api/auth/login') return json(res, 200, { token: 't' });
      if (req.url === '/api/v2/vega/status') return json(res, 503, { success: false, code: 'VEGA_HTTP_TRANSPORT_INACTIVE', error: 'transport inactive' });
      json(res, 404, {});
    });
    servers.push(statusFail);
    const statusRes = await probeKuberAlphaVegaBoundary({ baseUrl: statusFail.url, username: 'u', password: 'p' }, { timeoutMs: 1000 });
    expect(statusRes).toMatchObject({ verified: false, connected: false, state: 'NOT_READY', errorCode: 'VEGA_HTTP_TRANSPORT_INACTIVE', httpStatus: 503 });

    // Unreachable (closed port): reserve a port then close it.
    const closed = await startFakeKa((_req, res) => json(res, 200, {}));
    await closed.close();
    const unreachable = await probeKuberAlphaVegaBoundary({ baseUrl: closed.url, username: 'u', password: 'p' }, { timeoutMs: 500 });
    expect(unreachable).toMatchObject({ verified: false, connected: false, errorCode: 'KUBER_ALPHA_UNREACHABLE' });

    const slow = await startFakeKa(async (req, res) => {
      if (req.url === '/api/auth/login') return json(res, 200, { token: 't' });
      await new Promise((resolve) => setTimeout(resolve, 600));
      json(res, 200, healthyStatus());
    });
    servers.push(slow);
    const timeoutRes = await probeKuberAlphaVegaBoundary({ baseUrl: slow.url, username: 'u', password: 'p' }, { timeoutMs: 250 });
    expect(timeoutRes).toMatchObject({ verified: false, connected: false, errorCode: 'KUBER_ALPHA_VEGA_STATUS_TIMEOUT', state: 'NOT_VERIFIED' });
  });

  it('returns NOT_VERIFIED when base URL or sealed credentials are missing (fail closed)', async () => {
    await expect(probeKuberAlphaVegaBoundary({ baseUrl: '', username: 'u', password: 'p' })).resolves.toMatchObject({
      verified: false, connected: false, state: 'NOT_VERIFIED', errorCode: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED',
    });
    await expect(probeKuberAlphaVegaBoundary({ baseUrl: 'http://127.0.0.1:1', username: 'u', password: '' })).resolves.toMatchObject({
      verified: false, connected: false, state: 'NOT_VERIFIED', errorCode: 'KUBER_ALPHA_CREDENTIALS_MISSING',
    });
    await expect(probeKuberAlphaVegaBoundary({ baseUrl: 'not-a-url', username: 'u', password: 'p' })).resolves.toMatchObject({
      state: 'NOT_VERIFIED', errorCode: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED',
    });
  });

  it('daily checklist exposes the explicit probe error code and keeps 20 items when vega boundary fails', () => {
    const strategy: any = {
      id: 's1', name: 'Probe', version: '1.0.0', family: 'CUSTOM', riskProfile: 'MEDIUM',
      marketSelection: {}, entryRules: { groups: [] }, positionSizing: { unit: 'LOTS', value: 1, maxPosition: 1 },
      stopLossConfig: { initialStop: 1000, enabled: true }, exitConfig: {}, portfolioRules: {},
      adjustments: [], legs: [{ id: 'l1', legNumber: 1, action: 'BUY', side: 'CE', strikeMethod: 'ATM', quantity: 1, enabled: true }],
    };
    const safety = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
    const now = Date.now();
    const probes: any = {
      strategyConfigLoaded: true, strategyIdVersionVerified: true, marketDataConnected: true, marketDataTimestampMs: now,
      brokerApiConnected: true, kuberAlphaConnected: true, vegaProcessorConnected: false,
      vegaDetail: 'Kuber Alpha Vega execution boundary not ready (VEGA_BOOKS_UNAVAILABLE; booksOk=false).',
      vegaProbeErrorCode: 'VEGA_BOOKS_UNAVAILABLE',
      openPositionsReconciled: true, pendingOrdersReconciled: true, previousDayChecked: true,
      quantityLotValidated: true, riskLimitsLoaded: true, entryExitConditionsValidated: true,
      duplicateProtectionActive: true, loopPreventionSelfTestPassed: true, tradingTimeRestrictionsValidated: true,
      emergencyStopOperational: true, logsAndAlertsOperational: true, unresolvedCriticalBugs: 0,
      approvalStatusVerified: true, nowMs: now,
    };
    const outcome = evaluateDailyChecklist(strategy, safety, probes);
    expect(outcome.totalCount).toBe(20);
    const vega = outcome.items.find((i) => i.key === 'vega_connected')!;
    expect(vega.passed).toBe(false);
    expect(vega.errorLog).toBe('VEGA_BOOKS_UNAVAILABLE');
    expect(vega.detail).toContain('booksOk=false');
    expect(outcome.activationAllowed).toBe(false);

    const passing = evaluateDailyChecklist(strategy, safety, { ...probes, vegaProcessorConnected: true, vegaProbeErrorCode: undefined });
    const vegaPass = passing.items.find((i) => i.key === 'vega_connected')!;
    expect(vegaPass.passed).toBe(true);
  });
});
