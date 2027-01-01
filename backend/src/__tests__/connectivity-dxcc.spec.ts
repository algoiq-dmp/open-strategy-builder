import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as http from 'http';
import { CredentialVaultService } from '../modules/external-source/credential-vault.service';
import { ConnectivityStore } from '../modules/connectivity/connectivity.store';
import { ConnectivityService } from '../modules/connectivity/connectivity.service';
import { ConnectivityDocumentationService } from '../modules/connectivity/connectivity-documentation.service';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'connectivity-dxcc-test-secret';
process.env.NODE_ENV = 'test';

const ACTOR = { id: 'admin-1', role: 'admin', email: 'admin@test.local' };
const READ_KEY = 'dxcc-read-only-secret-key-1234567890';

interface FakeDxccServer {
  baseUrl: string;
  close: () => Promise<void>;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders }>;
  setHandler: (fn: (req: http.IncomingMessage, res: http.ServerResponse) => void) => void;
}

async function startFakeDxcc(): Promise<FakeDxccServer> {
  const requests: FakeDxccServer['requests'] = [];
  let handler = (_req: http.IncomingMessage, res: http.ServerResponse) => { res.statusCode = 404; res.end('{}'); };
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method || 'GET', url: req.url || '/', headers: req.headers });
    handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    setHandler: (fn) => { handler = fn; },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function v1Payload() {
  return {
    success: true,
    source: 'dxcc',
    schemaVersion: '1.0',
    generatedAtUtc: '2026-12-21T17:00:00.000Z',
    thresholds: { liveSeconds: 15, delayedSeconds: 45, staleSeconds: 90 },
    dataFreshness: { policy: 'heartbeat-age', notes: [] },
    engines: [
      {
        engineId: 'engine:kuber-alpha',
        engineName: 'Kuber Alpha',
        category: 'Execution',
        layer: 'Application',
        networkZone: 'LAN',
        status: 'LIVE',
        lastHeartbeatUtc: '2026-12-21T16:59:55.000Z',
        heartbeatAgeSeconds: 5,
        averageLatencyMs: 12.5,
        connectionLatencyMs: 10,
        apiStatus: 'CONNECTED',
        websocketStatus: 'CONNECTED',
        workerStatus: 'RUNNING',
        activeAlerts: 0,
        registry: { identityKey: 'engine:kuber-alpha', identityType: 'engine', identityStatus: 'active', ecosystemObject: true, connectivityIdentity: true, ecosystemEnabled: true },
        monitoring: { configured: true, api: { monitored: true, status: 'CONNECTED', connectionCount: 2 }, websocket: { monitored: true, status: 'CONNECTED' }, worker: { monitored: true, status: 'RUNNING' }, healthProbe: { monitored: true, status: 'HEALTHY', latencyMs: 4, httpStatus: 200 } },
        connectionSummary: { total: 2, worstStatus: 'ACTIVE' },
        connections: [
          { connectionId: 'conn-kuber-alpha-vega', name: 'Kuber Alpha -> Vega', protocol: 'REST', mode: 'TWO_WAY', status: 'ACTIVE', authStatus: 'AUTHENTICATED', averageLatencyMs: 12, connectionRole: 'SOURCE', lastHeartbeatAt: '2026-12-21T16:59:55.000Z' },
          { connectionId: 'conn-kuber-alpha-dxcc', name: 'Kuber Alpha -> DXCC', protocol: 'REST', mode: 'TWO_WAY', status: 'ACTIVE', authStatus: 'AUTHENTICATED', averageLatencyMs: 20, connectionRole: 'SOURCE', lastHeartbeatAt: '2026-12-21T16:59:50.000Z' },
        ],
        dashboardPath: '/departments/engines',
        alerts: [],
      },
      {
        engineId: 'engine:lakshmi',
        engineName: 'Lakshmi Market Data',
        category: 'Market Data',
        layer: 'Engine',
        status: 'DEGRADED',
        lastHeartbeatUtc: '2026-12-21T16:59:10.000Z',
        heartbeatAgeSeconds: 50,
        averageLatencyMs: 45,
        apiStatus: 'DEGRADED',
        activeAlerts: 1,
        registry: { identityKey: 'engine:lakshmi', identityType: 'engine', identityStatus: 'active' },
        alerts: [{ alertId: 'alt-1', source: 'dxcc', engineId: 'engine:lakshmi', severity: 'warning', status: 'open', title: 'Lakshmi latency elevated', message: 'Feed delay > 40s', createdAt: '2026-12-21T16:59:00.000Z' }],
        connections: [{ connectionId: 'conn-lakshmi-ws', name: 'Lakshmi WS', protocol: 'WebSocket', mode: 'ONE_WAY', status: 'DEGRADED', authStatus: 'AUTHENTICATED', averageLatencyMs: 45 }],
        dashboardPath: '/engines/lakshmi',
      },
      {
        engineId: 'engine:ganesh',
        engineName: 'Ganesh OHLC',
        category: 'Market Data',
        status: 'DISCONNECTED',
        lastHeartbeatUtc: null,
        heartbeatAgeSeconds: null,
        activeAlerts: 0,
        connections: [{ connectionId: 'conn-ganesh-rest', name: 'Ganesh REST', protocol: 'REST', mode: 'ONE_WAY', status: 'DISCONNECTED' }],
      },
      {
        engineId: 'engine:vega',
        engineName: 'Vega OMS',
        category: 'Execution',
        status: 'NOT_CONFIGURED',
        activeAlerts: 0,
      },
    ],
  };
}

describe('DXCC engine information & live status + Strategy Factory boundary', () => {
  let tempDir: string;
  let store: ConnectivityStore;
  let service: ConnectivityService;
  let docs: ConnectivityDocumentationService;
  const servers: FakeDxccServer[] = [];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-connectivity-dxcc-'));
    process.env.CONNECTIVITY_DATA_DIR = tempDir;
    process.env.CONNECTIVITY_MONITOR_DISABLED = 'true';
    delete process.env.DXCC_READ_ONLY_API_KEY;
    delete process.env.DXCC_READ_API_KEY;
    delete process.env.DXCC_API_KEY;
    store = new ConnectivityStore(new CredentialVaultService());
    service = new ConnectivityService(store, {} as any, undefined, undefined);
    docs = new ConnectivityDocumentationService(store);
  });

  afterEach(async () => {
    try { service?.onModuleDestroy(); } catch { /* ignore */ }
    try { await (store as any)?.flush?.(); } catch { /* ignore */ }
    while (servers.length) await servers.pop()!.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  async function makeServer() {
    const server = await startFakeDxcc();
    servers.push(server);
    service.updateConnection('conn-strategy-factory-dxcc', {
      baseUrl: server.baseUrl,
      endpoints: { engines: '/api/v1/engines/connectivity' },
    }, ACTOR);
    return server;
  }

  it('catalog exposes the Stage 2 boundary, read-only DXCC source and Vega informational-outputs-only mode', () => {
    const catalog = service.getCatalog();
    expect(catalog.boundary).toMatchObject({
      liveTrading: false, orderPlacement: false, positions: false, tradeImports: false,
      executionOwner: 'kuber-alpha',
      dxccMode: 'READ_ONLY_ENGINE_INFORMATION_AND_LIVE_STATUS',
      vegaMode: 'INFORMATIONAL_OUTPUTS_ONLY_READ_ONLY',
    });
    const dxcc = catalog.components.find((c: any) => c.id === 'dxcc')!;
    expect(dxcc!.description).toMatch(/engine information/i);
    expect(dxcc!.capabilities).toEqual(expect.arrayContaining(['engine-information', 'engine-live-status']));
    expect(dxcc!.endpoints.engines).toBe('/api/v1/engines/connectivity');
    const vega = catalog.components.find((c: any) => c.id === 'vega')!;
    expect(vega!.direction).toBe('ONE_WAY');
    expect(vega!.description).toMatch(/informational outputs/i);
    expect(vega.description).toMatch(/does not trade|does not place orders/i);
    expect(vega!.capabilities).not.toContain('order-execution');
    expect(vega.capabilities).not.toContain('positions');
    expect(JSON.stringify(vega!.docs)).toMatch(/no live trading, no positions, no trade imports/i);
    expect(catalog.components.find((c: any) => c.id === 'strategy-factory')!.description).toBeTruthy();
  });

  it('requires a sealed DXCC read-only API key before reading engine information and never exposes the secret', async () => {
    const server = await makeServer();
    const initial = service.getDxccEngineConnectivitySnapshot();
    expect(initial.credentialConfigured).toBe(false);
    expect(initial.errorCode).toBe('DXCC_READ_CREDENTIAL_NOT_CONFIGURED');
    expect(initial.available).toBe(false);
    expect(server.requests.length).toBe(0);

    const imported = service.importConnectionReadCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-read-01', secret: READ_KEY, scopes: ['connectivity:read'] }, ACTOR);
    expect(imported.readCredential!.keyId).toBe('dxcc-read-01');
    expect(imported.readCredential!.scopes).toEqual(['connectivity:read']);
    store.flushSync();
    const rawStore = fs.readFileSync(store.path, 'utf8');
    expect(rawStore).not.toContain(READ_KEY);
    const connection = service.getConnection('conn-strategy-factory-dxcc');
    expect(connection.credential).toBeNull();
    expect(connection.readCredential).toBeTruthy();
    expect(JSON.stringify(connection)).not.toContain(READ_KEY);
  });

  it('reads DXCC v1 engine information/live status, normalizes rows/summary/mapping, and records read-only credential use', async () => {
    const server = await makeServer();
    server.setHandler((req, res) => {
      expect(req.method).toBe('GET');
      expect(req.url).toBe('/api/v1/engines/connectivity');
      expect(req.headers['x-api-key']).toBe(READ_KEY);
      res.setHeader('ETag', '"dxcc-etag-1"');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(v1Payload()));
    });
    service.importConnectionReadCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-read-01', secret: READ_KEY }, ACTOR);

    const snapshot = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(snapshot.success).toBe(true);
    expect(snapshot.available).toBe(true);
    expect(snapshot.stale).toBe(false);
    expect(snapshot.source).toBe('dxcc');
    expect(snapshot.apiMode).toBe('v1');
    expect(snapshot.credentialConfigured).toBe(true);
    expect(snapshot.credentialSource).toMatch(/dxcc-read-01/);
    expect(snapshot.etag).toBe('"dxcc-etag-1"');
    expect(snapshot.summary).toMatchObject({
      totalEngines: 4, live: 1, degraded: 1, disconnected: 1, notConfigured: 1,
      stale: 0, unavailable: 0, activeAlerts: 1, totalConnections: 4, activeConnections: 2, degradedConnections: 1,
    });
    const rows = snapshot.engines;
    const ka = rows.find((e) => e.engineId === 'engine:kuber-alpha')!;
    expect(ka.mappedEngineId).toBe('kuber-alpha');
    expect(ka.engineMappingStatus).toBe('mapped');
    expect(ka.status).toBe('LIVE');
    expect(ka.averageLatencyMs).toBe(12.5);
    expect(ka.dashboardUrl).toBe(`${server.baseUrl}/departments/engines`);
    const lakshmi = rows.find((e) => e.engineId === 'engine:lakshmi')!;
    expect(lakshmi.mappedEngineId).toBe('lakshmi');
    expect(lakshmi.status).toBe('DEGRADED');
    expect(lakshmi.activeAlerts).toBe(1);
    expect(lakshmi.alerts[0].title).toBe('Lakshmi latency elevated');
    expect(lakshmi.dashboardPath).toBe('/engines/lakshmi');
    const vega = rows.find((e) => e.engineId === 'engine:vega')!;
    expect(vega.mappedEngineId).toBe('vega');
    expect(vega.status).toBe('NOT_CONFIGURED');

    const single = service.getDxccEngine('kuber-alpha');
    expect(single.engine.engineId).toBe('engine:kuber-alpha');
    expect(single.available).toBe(true);

    const storedConnection = service.getConnection('conn-strategy-factory-dxcc');
    expect(storedConnection.readCredential!.useCount).toBe(1);
    expect(storedConnection.readCredential!.lastUsedAtUtc).toBeTruthy();
    expect(service.recentAudit(20).some((a: any) => a.operation === 'DXCC_ENGINE_CONNECTIVITY_REFRESHED' && a.result === 'SUCCESS')).toBe(true);
  });

  it('handles 304 Not Modified without losing the cached DXCC snapshot', async () => {
    const server = await makeServer();
    let call = 0;
    server.setHandler((req, res) => {
      call += 1;
      if (call === 1) {
        res.setHeader('ETag', '"dxcc-etag-2"');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(v1Payload()));
      } else {
        expect(req.headers['if-none-match']).toBe('"dxcc-etag-2"');
        res.statusCode = 304;
        res.end();
      }
    });
    service.importConnectionReadCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-read-01', secret: READ_KEY }, ACTOR);
    const first = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(first.success).toBe(true);
    const second = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(second.success).toBe(true);
    expect(second.available).toBe(true);
    expect(second.stale).toBe(false);
    expect(second.summary.totalEngines).toBe(4);
    expect(second.engines.length).toBe(4);
    expect(second.consecutiveFailures).toBe(0);
  });

  it('preserves the last successful DXCC snapshot marked STALE on failure and reports exact error codes', async () => {
    const server = await makeServer();
    let failMode: 'ok' | '503' | '401' = 'ok';
    server.setHandler((_req, res) => {
      if (failMode === 'ok') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(v1Payload()));
      } else if (failMode === '503') {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: { code: 'DXCC_UNAVAILABLE', message: 'DXCC backend maintenance' } }));
      } else {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'bad key' } }));
      }
    });
    service.importConnectionReadCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-read-01', secret: READ_KEY }, ACTOR);
    const ok = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(ok.success).toBe(true);
    const lastOkSync = ok.lastSuccessfulSyncUtc;

    failMode = '503';
    const stale = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(stale.success).toBe(false);
    expect(stale.available).toBe(false);
    expect(stale.stale).toBe(true);
    expect(stale.error).toContain('DXCC backend maintenance');
    expect(stale.errorCode).toBe('DXCC_UNAVAILABLE');
    expect(stale.lastSuccessfulSyncUtc).toBe(lastOkSync);
    expect(stale.consecutiveFailures).toBe(1);
    expect(stale.summary.totalEngines).toBe(4);
    expect(stale.summary.stale).toBe(4);
    expect(stale.summary.live).toBe(0);
    expect(stale.engines.every((e) => e.status === 'STALE' && e.stale === true && e.available === false)).toBe(true);
    expect(stale.message).toMatch(/STALE/i);

    failMode = '401';
    const authFailed = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(authFailed.errorCode).toBe('DXCC_AUTH_REJECTED');
    expect(authFailed.stale).toBe(true);
    expect(authFailed.consecutiveFailures).toBe(2);
    const auditJson = JSON.stringify(service.recentAudit(20));
    expect(auditJson).not.toContain(READ_KEY);
  });

  it('overview and generated documentation include DXCC engine snapshot and the no-live-trading boundary', async () => {
    const server = await makeServer();
    server.setHandler((_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(v1Payload()));
    });
    service.importConnectionReadCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-read-01', secret: READ_KEY }, ACTOR);
    await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });

    const overview = service.getOverview();
    expect(overview.boundary).toMatchObject({ liveTrading: false, positions: false, tradeImports: false });
    expect(overview.dxccEngineConnectivity.available).toBe(true);
    expect(overview.dxccEngineConnectivity.summary.totalEngines).toBe(4);
    expect(overview.totals).toMatchObject({ dxccAvailable: 1, dxccEnginesTotal: 4, dxccEnginesLive: 1, dxccEnginesDegraded: 1, dxccActiveAlerts: 1 });

    const overviewMd = docs.generateOverviewMarkdown();
    expect(overviewMd).toMatch(/No live trading/i);
    expect(overviewMd).toMatch(/No positions/i);
    expect(overviewMd).toMatch(/Vega.*informational outputs/i);
    expect(overviewMd).toMatch(/DXCC engine information & live status snapshot/i);
    expect(overviewMd).toContain('engine:kuber-alpha');
    expect(overviewMd).toMatch(/LIVE/);

    const dxccMd = docs.generateEngineMarkdown('dxcc');
    expect(dxccMd).toMatch(/read-only API key/i);
    expect(dxccMd).toMatch(/api\/v1\/engines\/connectivity/);
    expect(dxccMd).toMatch(/No live trading/i);
    expect(dxccMd).toMatch(/DXCC_READ_CREDENTIAL_NOT_CONFIGURED/);

    const vegaMd = docs.generateEngineMarkdown('vega');
    expect(vegaMd).toMatch(/informational outputs/i);
    expect(vegaMd).toMatch(/no live trading, no positions, no trade imports/i);
    expect(vegaMd).not.toMatch(/order-execution, fills, positions/);

    const pdf = docs.buildPdf('DXCC', overviewMd);
    expect(pdf.subarray(0, 8).toString('ascii')).toBe('%PDF-1.4');
  });

  it('supports DXCC legacy read-only session fallback (connections + identities + alerts) when v1 is not deployed', async () => {
    const server = await makeServer();
    const recentHeartbeat = new Date(Date.now() - 5_000).toISOString();
    const shortExpiry = new Date(Date.now() + 3600_000).toISOString();
    server.setHandler((req, res) => {
      const url = req.url || '/';
      if (url.startsWith('/api/v1/engines/connectivity')) {
        res.statusCode = 404;
        res.end();
        return;
      }
      if (url === '/api/auth/login' && req.method === 'POST') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Set-Cookie', 'dxcc_session=session-cookie-value; Path=/; HttpOnly');
        res.end(JSON.stringify({ expiresAt: shortExpiry }));
        return;
      }
      if (url.startsWith('/api/connectivity/connections')) {
        expect(String(req.headers.cookie || '')).toContain('dxcc_session=session-cookie-value');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ items: [
          { connectionId: 'conn-dxcc-kuber-alpha', name: 'Kuber Alpha -> DXCC', sourceIdentityKey: 'engine:kuber-alpha', sourceName: 'Kuber Alpha', destinationIdentityKey: 'app:dxcc', destinationName: 'DXCC Portal', mode: 'TWO_WAY', protocol: 'REST', status: 'ACTIVE', authStatus: 'AUTHENTICATED', lastHeartbeatAt: recentHeartbeat, averageLatencyMs: 18.5 },
          { connectionId: 'conn-dxcc-lakshmi', name: 'Lakshmi -> DXCC', sourceIdentityKey: 'engine:lakshmi', sourceName: 'Lakshmi', destinationIdentityKey: 'app:dxcc', destinationName: 'DXCC Portal', mode: 'ONE_WAY', protocol: 'WebSocket', status: 'DEGRADED', authStatus: 'AUTHENTICATED', lastHeartbeatAt: recentHeartbeat, averageLatencyMs: 45, wsUrl: 'ws://dxcc/lakshmi' },
          { connectionId: 'conn-dxcc-ganesh', name: 'Ganesh -> DXCC', sourceIdentityKey: 'engine:ganesh', sourceName: 'Ganesh', destinationIdentityKey: 'app:dxcc', destinationName: 'DXCC Portal', mode: 'ONE_WAY', protocol: 'REST', status: 'DISCONNECTED', authStatus: 'AUTH_FAILED', lastHeartbeatAt: null },
        ] }));
        return;
      }
      if (url.startsWith('/api/connectivity/identities')) {
        expect(String(req.headers.cookie || '')).toContain('dxcc_session=session-cookie-value');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ items: [
          { identityKey: 'engine:kuber-alpha', identityType: 'engine', name: 'Kuber Alpha', ownerUserId: 'user-1', clientId: 'client-A', status: 'active' },
          { identityKey: 'engine:lakshmi', identityType: 'engine', name: 'Lakshmi', status: 'active' },
          { identityKey: 'engine:ganesh', identityType: 'engine', name: 'Ganesh', status: 'active' },
          { identityKey: 'engine:vega', identityType: 'engine', name: 'Vega', status: 'active' },
          { identityKey: 'app:dxcc', identityType: 'application', name: 'DXCC', status: 'active' },
        ] }));
        return;
      }
      if (url.startsWith('/api/alerts')) {
        expect(url).toContain('sourceType=connectivity');
        expect(String(req.headers.cookie || '')).toContain('dxcc_session=session-cookie-value');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ items: [
          { alertId: 'alt-legacy-1', sourceType: 'connectivity', sourceId: 'conn-dxcc-lakshmi', severity: 'warning', status: 'open', title: 'Lakshmi degraded', message: 'Latency high', createdAt: recentHeartbeat },
        ] }));
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });

    const imported = service.importConnectionReadCredential('conn-strategy-factory-dxcc', {
      username: 'dxcc-read-only-user', secret: 'dxcc-read-only-password-12345',
    }, ACTOR);
    expect(imported.readCredential!.authMode).toBe('SESSION');
    expect(imported.readCredential!.username).toBe('dxcc-read-only-user');
    store.flushSync();
    expect(fs.readFileSync(store.path, 'utf8')).not.toContain('dxcc-read-only-password-12345');

    const snapshot = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(snapshot.success).toBe(true);
    expect(snapshot.available).toBe(true);
    expect(snapshot.apiMode).toBe('legacy');
    expect(snapshot.schemaVersion).toBe('legacy');
    expect(snapshot.legacyFallback).toBe(false);
    expect(snapshot.alertsAvailable).toBe(true);
    expect(snapshot.summary).toMatchObject({ totalEngines: 4, live: 1, degraded: 1, disconnected: 1, notConfigured: 1, activeAlerts: 1 });
    const ka = snapshot.engines.find((e) => e.engineId === 'engine:kuber-alpha')!;
    expect(ka.mappedEngineId).toBe('kuber-alpha');
    expect(ka.status).toBe('LIVE');
    expect(ka.averageLatencyMs).toBe(18.5);
    expect(ka.connectionsTotal).toBe(1);
    const lakshmi = snapshot.engines.find((e) => e.engineId === 'engine:lakshmi')!;
    expect(lakshmi.status).toBe('DEGRADED');
    expect(lakshmi.activeAlerts).toBe(1);
    expect(lakshmi.alerts[0].title).toBe('Lakshmi degraded');
    const ganesh = snapshot.engines.find((e) => e.engineId === 'engine:ganesh')!;
    expect(ganesh.status).toBe('DISCONNECTED');
    const vega = snapshot.engines.find((e) => e.engineId === 'engine:vega')!;
    expect(vega.status).toBe('NOT_CONFIGURED');
    expect(vega.notes).toContain('No DXCC connection');
    expect(vega.mappedEngineId).toBe('vega');
    expect(server.requests.some((r) => r.url === '/api/auth/login')).toBe(true);
    expect(server.requests.some((r) => r.url.startsWith('/api/connectivity/connections'))).toBe(true);
    expect(service.getConnection('conn-strategy-factory-dxcc').readCredential!.useCount).toBe(1);
  });

  it('reports DXCC_V1_NOT_DEPLOYED honestly when v1 is missing and only an x-api-key is configured (no legacy session)', async () => {
    const server = await makeServer();
    server.setHandler((_req, res) => { res.statusCode = 404; res.end('{}'); });
    service.importConnectionReadCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-read-api', secret: READ_KEY }, ACTOR);
    const snapshot = await service.refreshDxccEngineConnectivity(ACTOR, { manual: true });
    expect(snapshot.success).toBe(false);
    expect(snapshot.available).toBe(false);
    expect(snapshot.errorCode).toBe('DXCC_V1_NOT_DEPLOYED');
    expect(snapshot.error).toMatch(/legacy read-only username\/password is not configured/i);
  });
});
