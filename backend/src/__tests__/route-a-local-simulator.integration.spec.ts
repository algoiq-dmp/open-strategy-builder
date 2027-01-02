import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as http from 'http';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { buildServiceAuthSignature } from '../common/service-auth/service-auth';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';
import { computeStrategyTestingHash } from '../modules/strategy-testing/testing-engine';

/**
 * Route A Sprint 9B - Local two-service PAPER-like simulator rehearsal.
 *
 * Starts a real Strategy Factory HTTP app (compiled from AppModule) against an
 * isolated scratch database and a local mock Main Kuber Alpha HTTP server that
 * implements the S6 push + Route A signal/status contracts and sends signed
 * return callbacks. Exercises positive path + failure drills over real HTTP.
 *
 * INTERNAL SIMULATION ONLY - not PAPER E2E evidence, does not close findings.
 * Skipped unless TEST_DATABASE_URL is set. Never point at an application DB.
 */

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;
const PREFIX = `sim-r9b-${crypto.randomUUID().slice(0, 8)}`;
const SERVICE_SECRET = 'local-sim-service-secret-not-real';
const CALLBACK_SECRET = 'local-sim-callback-secret-not-real';
const OWNER = 'K01-01';
const SOURCE_ID = 'SRC-LOCAL-SIM';
const SIM_PASSWORD = 'SimRehearsal123!';
const SIM_ADMIN_EMAIL = `${PREFIX}-admin@sim.test`;
const STRATEGY_NAME_PREFIX = `SIM Rehearsal ${PREFIX}`;
const ISOLATED_INTEGRATION_SETTINGS_PATH = path.join(os.tmpdir(), `${PREFIX}-integration-settings.json`);

if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

interface MockMainState {
  calls: Array<{ method: string; path: string }>;
  signalPosts: Array<{ signalId: string | null; idempotencyKey: string | null; outcome: string }>;
  statusQueries: Array<{ signalId: string; found: boolean }>;
  strategies: Map<string, { canonicalStrategyId: string; configVersion: number; fingerprint: string }>;
  signals: Map<string, { status: string; routeARequestId: string }>;
}

function verifyServiceAuth(req: http.IncomingMessage, raw: string, urlPath: string, secret: string): boolean {
  const header = (name: string): string => String((req.headers as any)[name] ?? '').trim();
  const serviceId = header('x-service-id');
  const timestamp = header('x-service-timestamp');
  const nonce = header('x-service-nonce');
  const signature = header('x-service-signature');
  if (serviceId !== 'strategy-factory' || !timestamp || !nonce || !signature) return false;
  const expected = buildServiceAuthSignature({
    method: req.method || 'GET',
    path: urlPath,
    rawBody: raw,
    timestamp,
    nonce,
    secret,
  });
  return signature.toLowerCase() === expected.toLowerCase();
}

function jsonResponse(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function startMockMain(): Promise<{
  url: string;
  state: MockMainState;
  close: () => Promise<void>;
}> {
  const state: MockMainState = {
    calls: [],
    signalPosts: [],
    statusQueries: [],
    strategies: new Map(),
    signals: new Map(),
  };
  let configVersion = 0;
  let signalSeq = 0;

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString('utf8');
    const urlPath = String(req.url || '').split('?')[0];
    const method = (req.method || 'GET').toUpperCase();
    state.calls.push({ method, path: urlPath });

    if (!verifyServiceAuth(req, raw, urlPath, SERVICE_SECRET)) {
      jsonResponse(res, 401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid service signature' } });
      return;
    }

    if (method === 'GET' && urlPath === '/api/v2/strategy-factory/health') {
      jsonResponse(res, 200, { service: 'strategy-factory', success: true, pushEnabled: true, canonicalOnly: false, status: 'READY' });
      return;
    }

    const s6Post = urlPath === '/api/v2/strategy-factory/strategies' && method === 'POST';
    const s6PutMatch = method === 'PUT' ? urlPath.match(/^\/api\/v2\/strategy-factory\/strategies\/([^/]+)$/) : null;
    if (s6Post || s6PutMatch) {
      const body = JSON.parse(raw || '{}');
      const externalStrategyId = String(body.externalStrategyId || '');
      if (!externalStrategyId) {
        jsonResponse(res, 400, { success: false, error: { code: 'STRATEGY_FACTORY_SCHEMA_INVALID', message: 'externalStrategyId required' } });
        return;
      }
      if (s6PutMatch && decodeURIComponent(s6PutMatch[1]) !== externalStrategyId) {
        jsonResponse(res, 400, { success: false, error: { code: 'STRATEGY_FACTORY_SCHEMA_INVALID', message: 'path/body id mismatch' } });
        return;
      }
      const existing = state.strategies.get(externalStrategyId);
      configVersion = existing ? existing.configVersion + 1 : 1;
      const canonicalStrategyId = existing?.canonicalStrategyId || `STR-000001-${OWNER}`;
      const fingerprint = `sim-fp-${configVersion}`;
      state.strategies.set(externalStrategyId, { canonicalStrategyId, configVersion, fingerprint });
      jsonResponse(res, 200, {
        success: true,
        ack: 'ACCEPTED',
        externalStrategyId,
        canonicalStrategyId,
        configVersion,
        status: 'REGISTERED_INACTIVE',
        approvalStatus: body.approvalStatus,
        idempotentReplay: Boolean(s6PutMatch),
        reasonCode: null,
        reasons: [],
      });
      return;
    }

    const s6StatusMatch = method === 'GET'
      ? urlPath.match(/^\/api\/v2\/strategy-factory\/strategies\/([^/]+)\/status$/)
      : null;
    if (s6StatusMatch) {
      const externalStrategyId = decodeURIComponent(s6StatusMatch[1]);
      const stored = state.strategies.get(externalStrategyId);
      if (!stored) {
        jsonResponse(res, 200, { success: true, found: false });
        return;
      }
      jsonResponse(res, 200, {
        success: true,
        found: true,
        externalStrategyId,
        canonicalStrategyId: stored.canonicalStrategyId,
        configVersion: stored.configVersion,
        strategyStatus: 'REGISTERED_INACTIVE',
        mapStatus: 'REGISTERED_INACTIVE',
        fingerprint: stored.fingerprint,
        externalStrategyVersion: '1.0.0',
      });
      return;
    }

    if (method === 'POST' && urlPath === '/api/v2/route-a/signals') {
      const idem = String((req.headers as any)['idempotency-key'] ?? '').trim();
      const body = JSON.parse(raw || '{}');
      const signalId = body?.signalId ? String(body.signalId) : null;
      const signalReason = String(body?.strategyContext?.signalReason || '');
      if (!idem || !signalId) {
        jsonResponse(res, 400, { status: 'REJECTED', error: { code: 'ROUTE_A_SIGNAL_INVALID', message: 'signalId and Idempotency-Key required' } });
        return;
      }
      const existing = state.signals.get(signalId);
      if (existing && existing.status === 'ACCEPTED') {
        state.signalPosts.push({ signalId, idempotencyKey: idem, outcome: 'idempotent_replay' });
        jsonResponse(res, 200, { success: true, status: 'ACCEPTED', routeARequestId: existing.routeARequestId, idempotentReplay: true });
        return;
      }
      if (signalReason.includes('SIM_REJECT')) {
        state.signalPosts.push({ signalId, idempotencyKey: idem, outcome: 'rulebook_rejected' });
        jsonResponse(res, 422, { success: false, error: { code: 'RULEBOOK_RISK_REJECTED', message: 'Simulated Rulebook/Risk rejection (local mock)' } });
        return;
      }
      signalSeq += 1;
      const routeARequestId = `ra-sim-${signalSeq}`;
      state.signals.set(signalId, { status: 'ACCEPTED', routeARequestId });
      if (signalReason.includes('SIM_503')) {
        state.signalPosts.push({ signalId, idempotencyKey: idem, outcome: 'unknown_503' });
        jsonResponse(res, 503, { success: false, error: { code: 'MAIN_TEMPORARILY_UNAVAILABLE', message: 'Simulated 503 after accept' } });
        return;
      }
      state.signalPosts.push({ signalId, idempotencyKey: idem, outcome: 'accepted_202' });
      jsonResponse(res, 202, { success: true, status: 'ACCEPTED', routeARequestId, idempotentReplay: false });
      return;
    }

    const statusMatch = method === 'GET'
      ? urlPath.match(/^\/api\/v2\/route-a\/signals\/([^/]+)\/status$/)
      : null;
    if (statusMatch) {
      const signalId = decodeURIComponent(statusMatch[1]);
      const stored = state.signals.get(signalId);
      state.statusQueries.push({ signalId, found: Boolean(stored) });
      if (!stored) {
        jsonResponse(res, 404, { success: false, found: false, error: { code: 'SIGNAL_NOT_FOUND', message: 'Signal not found in local mock' } });
        return;
      }
      jsonResponse(res, 200, {
        success: true,
        found: true,
        signalId,
        status: stored.status,
        routeARequestId: stored.routeARequestId,
        reasonCode: null,
        reasonMessage: null,
      });
      return;
    }

    jsonResponse(res, 404, { success: false, error: { code: 'NOT_FOUND', message: `Unhandled local mock path ${method} ${urlPath}` } });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise<void>((resolve) => {
      (server as any).closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}

async function seedStrategy(prisma: PrismaClient, suffix: string, opts: { approved?: boolean } = { approved: true }) {
  const strategy = await prisma.strategy.create({
    data: {
      name: `${STRATEGY_NAME_PREFIX} ${suffix}`,
      description: 'Local Route A simulator rehearsal strategy',
      family: 'SHORT_STRADDLE',
      category: 'INTRADAY',
      version: '1.0.0',
      riskProfile: 'MEDIUM',
      objective: 'INCOME',
      tags: ['SIM', 'REHEARSAL'],
      status: 'READY',
      creationMode: 'MANUAL',
      marketSelection: {
        indices: ['NIFTY'],
        stocks: [],
        expiry: ['WEEKLY'],
        tradingHours: { start: '09:15', end: '15:30' },
        customSessions: [],
      },
      eligibility: [],
      positionSizing: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 5, multiplier: 1, maxPosition: 2 },
      entryRules: {
        groups: [
          {
            id: 'g-1',
            operator: 'AND',
            enabled: true,
            priority: 1,
            rules: [{ id: 'r-1', field: 'price', operator: '>', value: 25000, category: 'PRICE', label: 'Above 25000' }],
          },
        ],
        maxRules: 20,
      },
      exitConfig: {
        type: 'TARGET_PERCENT',
        enabled: true,
        value: 30,
        percentage: 50,
        trailingActivation: 10,
        trailDistance: 5,
        partialExit: [],
        timeExit: 0,
        target: 'ENTIRE_PORTFOLIO',
        targetLegIds: [],
        parameters: {},
      },
      stopLossConfig: {
        type: 'COMBINED_PREMIUM',
        enabled: true,
        value: 1500,
        initialStop: 1500,
        trailingStop: 0,
        timeBasedStop: 0,
        adaptiveStop: false,
        conditionalStop: null,
        emergencyStop: 2500,
        parameters: {},
      },
      portfolioRules: {
        maxMargin: 100000,
        maxCapital: 50000,
        maxDelta: 250,
        maxGamma: 0,
        maxVega: 0,
        maxTheta: 0,
        maxTrades: 5,
        maxPositions: 2,
        maxCorrelation: 0,
        circuitBreaker: 10,
        strategyDisableRules: null,
      },
      adjustments: [],
      legs: {
        create: [
          { legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true },
          { legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true },
        ],
      },
    },
    include: { legs: { orderBy: { legNumber: 'asc' } } },
  });

  if (opts.approved) {
    const safety = deriveDefaultSafetyConfig(strategy as any, strategy.legs as any[], strategy.id);
    const configHash = computeStrategyTestingHash(strategy as any, strategy.legs as any[], safety);
    await prisma.strategyReleaseApproval.create({
      data: {
        strategyId: strategy.id,
        strategyVersion: strategy.version,
        configHash,
        releaseStatus: 'LIVE_APPROVED',
        releaseApprovedBy: 'local-simulator',
        releaseApprovedAt: new Date('2027-01-01T09:00:00.000Z'),
      },
    });
  }
  return strategy;
}

suite('Route A local two-service PAPER-like simulator rehearsal (internal simulation only)', () => {
  let prisma: PrismaClient;
  let app: any;
  let mockMain: Awaited<ReturnType<typeof startMockMain>>;
  let base = '';
  let token = '';
  let approvedStrategyId = '';
  let allowlistStrategyId = '';
  const trackedNonces: string[] = [];

  async function api(method: string, apiPath: string, body?: unknown, opts: { auth?: boolean } = { auth: true }) {
    const res = await fetch(base + apiPath, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.auth !== false && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, body: json, text };
  }

  async function signedCallback(body: Record<string, any>, opts: { nonce?: string; timestamp?: string; secret?: string; signatureOverride?: string } = {}) {
    const raw = Buffer.from(JSON.stringify(body), 'utf8');
    const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
    const nonce = opts.nonce ?? crypto.randomUUID().replace(/-/g, '');
    const secret = opts.secret ?? CALLBACK_SECRET;
    const signature = opts.signatureOverride ?? buildServiceAuthSignature({
      method: 'POST',
      path: '/api/integration/kuber-alpha/route-a/return-events',
      rawBody: raw,
      timestamp,
      nonce,
      secret,
    });
    if (!trackedNonces.includes(nonce)) trackedNonces.push(nonce);
    const res = await fetch(base + '/api/integration/kuber-alpha/route-a/return-events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Id': 'kuber-alpha',
        'X-Service-Timestamp': timestamp,
        'X-Service-Nonce': nonce,
        'X-Service-Signature': signature,
      },
      body: raw,
    });
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, body: json, raw, headers: { 'X-Service-Id': 'kuber-alpha', 'X-Service-Timestamp': timestamp, 'X-Service-Nonce': nonce, 'X-Service-Signature': signature } };
  }

  beforeAll(async () => {
    if (!TEST_DB) return;
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
    await prisma.$connect();

    // Seed two strategies before boot: one approved (mapped/pushed in test), one unapproved.
    const approved = await seedStrategy(prisma, 'approved', { approved: true });
    approvedStrategyId = approved.id;
    allowlistStrategyId = approved.id;
    await seedStrategy(prisma, 'unapproved', { approved: false });

    mockMain = await startMockMain();

    process.env.JWT_SECRET = process.env.JWT_SECRET || 'local-simulator-jwt-secret';
    process.env.ALLOW_REGISTRATION = 'false';
    process.env.ROUTE_A_ENV = 'PAPER';
    process.env.ROUTE_A_PAPER_ONLY = 'true';
    process.env.ROUTE_A_CONTRACT_STATUS = 'PAPER_APPROVED';
    process.env.ROUTE_A_CANONICAL_PUSH_ENABLED = 'true';
    process.env.ROUTE_A_SIGNAL_FEED_ENABLED = 'true';
    process.env.ROUTE_A_SOURCE_INTAKE_ENABLED = 'true';
    process.env.ROUTE_A_RETURN_CALLBACK_ENABLED = 'true';
    process.env.ROUTE_A_RECONCILIATION_ENABLED = 'true';
    process.env.ROUTE_A_WORKER_DISABLED = 'true';
    process.env.ROUTE_A_PAPER_STRATEGY_ALLOWLIST = allowlistStrategyId;
    process.env.ROUTE_A_SOURCE_IDS = SOURCE_ID;
    process.env.ROUTE_A_DEFAULT_OWNER_SUB_LOGIN = OWNER;
    process.env.ROUTE_A_RETURN_CALLBACK_SECRET = CALLBACK_SECRET;
    process.env.KUBER_ALPHA_BASE_URL = mockMain.url;
    process.env.KUBER_ALPHA_SERVICE_ID = 'strategy-factory';
    process.env.KUBER_ALPHA_SERVICE_SECRET = SERVICE_SECRET;
    process.env.ROUTE_A_TIMEOUT_MS = '5000';
    process.env.ROUTE_A_CALLBACK_TOLERANCE_SECONDS = '300';
    // Isolate IntegrationSettingsService from any saved local integration settings
    // so it seeds from this test's env and writes only to a disposable temp file.
    try { fs.unlinkSync(ISOLATED_INTEGRATION_SETTINGS_PATH); } catch { /* ignore */ }
    process.env.INTEGRATION_SETTINGS_PATH = ISOLATED_INTEGRATION_SETTINGS_PATH;

    // Seed role/user for JWT login.
    await prisma.role.upsert({
      where: { name: 'admin' },
      update: {},
      create: { name: 'admin', displayName: 'Admin', permissions: ['strategies:read', 'strategies:write', 'users:read', 'users:write', 'roles:read', 'roles:write'], level: 100, isSystem: true },
    });
    const hash = await bcrypt.hash(SIM_PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: SIM_ADMIN_EMAIL },
      update: { password: hash, role: 'admin', isActive: true, tokenVersion: 0 },
      create: { email: SIM_ADMIN_EMAIL, name: 'Local Simulator Admin', password: hash, role: 'admin', desk: 'SIM' },
    });

    const { AppModule } = await import('../app.module');
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true } as any);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    const { parseCookies } = await import('../common/auth/auth-cookies');
    app.use((req: any, _res: any, next: () => void) => {
      req.cookies = parseCookies(req.headers?.cookie);
      next();
    });
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    base = `http://127.0.0.1:${typeof address === 'object' ? address.port : 0}`;

    const login = await api('POST', '/api/auth/login', { loginId: SIM_ADMIN_EMAIL, password: SIM_PASSWORD }, { auth: false });
    expect(login.status).toBe(201);
    token = login.body?.token;
    expect(token).toBeTruthy();
  }, 300000);

  afterAll(async () => {
    try { if (app) await app.close(); } catch { /* ignore */ }
    try { if (mockMain) await mockMain.close(); } catch { /* ignore */ }
    try { fs.unlinkSync(ISOLATED_INTEGRATION_SETTINGS_PATH); } catch { /* ignore */ }
    if (prisma) {
      try {
        await prisma.routeAReturnEvent.deleteMany({ where: { eventId: { startsWith: PREFIX } } });
        await prisma.routeASourceEvent.deleteMany({ where: { sourceId: { startsWith: PREFIX } } });
        if (trackedNonces.length > 0) {
          await prisma.idempotencyRecord.deleteMany({ where: { scope: 'route-a-return-nonce', key: { in: trackedNonces } } });
        }
        await prisma.strategy.deleteMany({ where: { name: { startsWith: STRATEGY_NAME_PREFIX } } });
        await prisma.user.deleteMany({ where: { email: SIM_ADMIN_EMAIL } });
      } catch { /* best effort cleanup on scratch */ }
      await prisma.$disconnect();
    }
  });

  it('rehearses canonical push, signal, signed return callback, reconciliation and failure drills over real HTTP against local mock Main', async () => {
    expect(TEST_DB).toBeTruthy();

    // 1. Explicit mapping via API.
    const mapping = await api('PUT', `/api/route-a/strategies/${approvedStrategyId}/mapping`, { ownerSubLogin: OWNER, sourceId: SOURCE_ID });
    expect(mapping.status).toBe(200);
    const externalStrategyId = mapping.body.externalStrategyId;
    expect(externalStrategyId).toBe(`SF-STRAT-${approvedStrategyId}`);

    // 2. Canonical push enqueue + process against mock S6 (service-auth verified server-side).
    const pushEnqueue = await api('POST', `/api/route-a/canonical-push/strategies/${approvedStrategyId}/enqueue`, { notes: '9B local simulator rehearsal' });
    expect([200, 201]).toContain(pushEnqueue.status);
    const pushProcess = await api('POST', '/api/route-a/canonical-push/process');
    expect([200, 201]).toContain(pushProcess.status);
    expect(pushProcess.body?.sent).toBeGreaterThanOrEqual(1);
    const mappingsAfter = await api('GET', '/api/route-a/mappings');
    const pushedMapping = (mappingsAfter.body ?? []).find((row: any) => row.strategyId === approvedStrategyId);
    expect(pushedMapping).toMatchObject({ canonicalStrategyId: `STR-000001-${OWNER}`, configVersion: 1, kuberStrategyStatus: 'REGISTERED_INACTIVE' });
    const canonicalStrategyId = pushedMapping.canonicalStrategyId;
    const refresh = await api('POST', `/api/route-a/canonical-push/strategies/${approvedStrategyId}/refresh-status`);
    expect([200, 201]).toContain(refresh.status);

    // 3. Positive signal via PAPER-labelled test source -> outbox -> signed dispatch to mock Main.
    const signalBody = {
      strategyId: approvedStrategyId,
      sourceId: SOURCE_ID,
      sourceType: 'MANUAL',
      signalReason: 'Local simulator rehearsal ENTRY (not PAPER evidence)',
      signal: {
        signalType: 'ENTRY', side: 'BUY', exchange: 'NSE', segment: 'FO', symbol: 'NIFTY', token: '58626',
        quantity: 65, orderType: 'LIMIT', product: 'NRML', validity: 'DAY', price: 125.5,
      },
    };
    const testSource = await api('POST', '/api/route-a/test-source/events', signalBody);
    expect([200, 201]).toContain(testSource.status);
    expect(testSource.body.testOnly).toBe(true);
    const outboxRow = testSource.body.outbox;
    const signalId = outboxRow.signalId;
    expect(signalId).toMatch(/^SF-SIG-/);
    expect(outboxRow.status).toBe('PENDING');

    const processSignal = await api('POST', '/api/route-a/signals/process');
    expect([200, 201]).toContain(processSignal.status);
    const afterAccept = await api('GET', `/api/route-a/signals/${signalId}`);
    expect(afterAccept.status).toBe(200);
    expect(afterAccept.body.status).toBe('ACCEPTED');
    expect(afterAccept.body.routeARequestId).toMatch(/^ra-sim-/);
    expect(mockMain.state.signalPosts.some((p) => p.signalId === signalId && p.outcome === 'accepted_202')).toBe(true);

    // 4. Mock Main sends signed return events (read-only feedback in SF).
    const occurredAtUtc = '2027-01-02T04:00:01.000Z';
    const eventBase = {
      schemaVersion: '1.0',
      occurredAtUtc,
      correlationId: outboxRow.correlationId,
      signalId,
      routeARequestId: afterAccept.body.routeARequestId,
      externalStrategyId,
      canonicalStrategyId,
      ownerSubLogin: OWNER,
      sourceId: SOURCE_ID,
    };
    const acceptedEventId = `${PREFIX}-accepted`;
    const acceptedRes = await signedCallback({ ...eventBase, eventId: acceptedEventId, eventType: 'SIGNAL_ACCEPTED', sequence: 1, status: 'ACCEPTED' });
    expect(acceptedRes.status).toBe(200);
    expect(acceptedRes.body).toMatchObject({ accepted: true, applied: true, duplicate: false, processingStatus: 'APPLIED', eventId: acceptedEventId });

    for (const event of [
      { eventId: `${PREFIX}-ack`, eventType: 'ORDER_ACKNOWLEDGED', sequence: 1, clientOrderId: 'CO-SIM-1', status: 'ACKNOWLEDGED' },
      { eventId: `${PREFIX}-fill`, eventType: 'ORDER_FILLED', sequence: 2, clientOrderId: 'CO-SIM-1', status: 'FILLED', filledQuantity: 65, averagePrice: 125.5, tradeId: 'TR-SIM-1' },
      { eventId: `${PREFIX}-trade`, eventType: 'TRADE', sequence: 2, status: 'TRADE_CONFIRMED', tradeId: 'TR-SIM-1', filledQuantity: 65, averagePrice: 125.5 },
      { eventId: `${PREFIX}-position`, eventType: 'POSITION', sequence: 3, status: 'OPEN', position: { netQty: 65, averagePrice: 125.5 } },
    ]) {
      const res = await signedCallback({ ...eventBase, ...event });
      expect(res.status, event.eventType).toBe(200);
      expect(res.body, event.eventType).toMatchObject({ accepted: true, applied: true, processingStatus: 'APPLIED' });
    }
    const afterFeedback = await api('GET', `/api/route-a/signals/${signalId}`);
    expect(afterFeedback.body).toMatchObject({
      status: 'ACCEPTED',
      latestReturnStatus: 'OPEN',
      filledQuantity: 65,
      averagePrice: 125.5,
      lastReturnSequence: 3,
    });
    expect(afterFeedback.body.returnFeedback).toMatchObject({ eventType: 'POSITION', position: { netQty: 65, averagePrice: 125.5 } });

    // 5. Callback failure drills: nonce replay, duplicate eventId, stale, gap, invalid signature.
    const replayAccepted = await fetch(base + '/api/integration/kuber-alpha/route-a/return-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...acceptedRes.headers },
      body: acceptedRes.raw,
    });
    expect(replayAccepted.status).toBe(401);
    expect((await replayAccepted.json())?.error).toBe('NONCE_REPLAY');

    const duplicate = await signedCallback({ ...eventBase, eventId: acceptedEventId, eventType: 'SIGNAL_ACCEPTED', sequence: 1, status: 'ACCEPTED' });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toMatchObject({ accepted: true, applied: false, duplicate: true, processingStatus: 'APPLIED' });

    const stale = await signedCallback({ ...eventBase, eventId: `${PREFIX}-stale`, eventType: 'ORDER_ACKNOWLEDGED', sequence: 1, clientOrderId: 'CO-SIM-1', status: 'ACKNOWLEDGED' });
    expect(stale.status).toBe(200);
    expect(stale.body).toMatchObject({ accepted: true, applied: false, processingStatus: 'STALE' });
    expect(stale.body.rejectionReason).toContain('ROUTE_A_RETURN_STALE_SEQUENCE');

    const gap = await signedCallback({ ...eventBase, eventId: `${PREFIX}-gap`, eventType: 'ORDER_CANCELLED', sequence: 9, clientOrderId: 'CO-SIM-1', status: 'CANCELLED' });
    expect(gap.status).toBe(200);
    expect(gap.body).toMatchObject({ accepted: true, applied: false, processingStatus: 'GAP' });
    expect(gap.body.rejectionReason).toContain('ROUTE_A_RETURN_SEQUENCE_GAP');

    const badSignature = await signedCallback({ ...eventBase, eventId: `${PREFIX}-badsig`, eventType: 'POSITION', sequence: 4, status: 'OPEN' }, { signatureOverride: '0'.repeat(64) });
    expect(badSignature.status).toBe(401);

    const rejectedReturn = await signedCallback({
      ...eventBase,
      eventId: `${PREFIX}-unknown`,
      eventType: 'SIGNAL_ACCEPTED',
      sequence: 1,
      signalId: `SF-SIG-${PREFIX}-missing`,
      status: 'ACCEPTED',
    });
    expect(rejectedReturn.status).toBe(200);
    expect(rejectedReturn.body).toMatchObject({ accepted: true, applied: false, processingStatus: 'DEAD_LETTER', rejectionReason: 'ROUTE_A_RETURN_SIGNAL_NOT_FOUND' });

    // 6. Reconciliation against signed mock status.
    const reconcile = await api('POST', '/api/route-a/signals/reconcile');
    expect([200, 201]).toContain(reconcile.status);
    expect(reconcile.body.mismatches).toBe(0);
    expect(reconcile.body.checked).toBeGreaterThanOrEqual(1);
    expect(mockMain.state.statusQueries.some((q) => q.signalId === signalId && q.found)).toBe(true);

    // 7. Unknown 503 -> status query resolves ACCEPTED without a second POST.
    const unknownSignal = await api('POST', '/api/route-a/test-source/events', {
      ...signalBody,
      signalReason: 'Local simulator rehearsal SIM_503 unknown path',
      idempotencyKey: `${PREFIX}-unknown-503`,
    });
    expect([200, 201]).toContain(unknownSignal.status);
    const unknownSignalId = unknownSignal.body.outbox.signalId;
    const processUnknown = await api('POST', '/api/route-a/signals/process');
    expect([200, 201]).toContain(processUnknown.status);
    const unknownPending = await api('GET', `/api/route-a/signals/${unknownSignalId}`);
    expect(unknownPending.body.status).toBe('UNKNOWN');
    // Signed status reconciliation resolves the UNKNOWN row without a second POST.
    const reconcileUnknown = await api('POST', '/api/route-a/signals/reconcile');
    expect([200, 201]).toContain(reconcileUnknown.status);
    const unknownAfter = await api('GET', `/api/route-a/signals/${unknownSignalId}`);
    expect(unknownAfter.body.status).toBe('ACCEPTED');
    expect(unknownAfter.body.routeARequestId).toMatch(/^ra-sim-/);
    const unknownPosts = mockMain.state.signalPosts.filter((p) => p.signalId === unknownSignalId);
    expect(unknownPosts.filter((p) => p.outcome === 'unknown_503')).toHaveLength(1);
    expect(unknownPosts.filter((p) => p.outcome === 'accepted_202')).toHaveLength(0);
    expect(mockMain.state.statusQueries.some((q) => q.signalId === unknownSignalId && q.found)).toBe(true);

    // 8. Rulebook/Risk reject 422 -> REJECTED, no retry.
    const rejectSignal = await api('POST', '/api/route-a/test-source/events', {
      ...signalBody,
      signalReason: 'Local simulator rehearsal SIM_REJECT rulebook drill',
      idempotencyKey: `${PREFIX}-reject`,
    });
    expect([200, 201]).toContain(rejectSignal.status);
    const rejectSignalId = rejectSignal.body.outbox.signalId;
    await api('POST', '/api/route-a/signals/process');
    const rejectAfter = await api('GET', `/api/route-a/signals/${rejectSignalId}`);
    expect(rejectAfter.body.status).toBe('REJECTED');
    expect(rejectAfter.body.reasonCode).toBe('RULEBOOK_RISK_REJECTED');
    expect(mockMain.state.signalPosts.filter((p) => p.signalId === rejectSignalId)).toHaveLength(1);

    // 9. Duplicate delivery of source event returns the same outbox row (idempotent).
    const duplicateSource = await api('POST', '/api/route-a/test-source/events', { ...signalBody, idempotencyKey: outboxRow.idempotencyKey, signalId });
    expect([200, 201]).toContain(duplicateSource.status);
    expect(duplicateSource.body.outbox.signalId).toBe(signalId);
    const signalCount = await prisma.routeASignalOutbox.count({ where: { idempotencyKey: outboxRow.idempotencyKey } });
    expect(signalCount).toBe(1);

    // 10. Ineligible drills: invalid owner, unapproved strategy, approved-but-unmapped strategy.
    const ownerMismatch = await api('POST', '/api/route-a/signals/enqueue', {
      ...signalBody,
      ownerSubLogin: 'K99-99',
      strategyContext: { signalReason: 'Owner mismatch drill' },
    });
    expect(ownerMismatch.status).toBe(409);
    expect(ownerMismatch.body.error).toBe('ROUTE_A_OWNER_MISMATCH');

    const strategies = await prisma.strategy.findMany({ where: { name: { startsWith: STRATEGY_NAME_PREFIX } } });
    const unapproved = strategies.find((s) => s.id !== approvedStrategyId)!;
    const unapprovedRes = await api('POST', '/api/route-a/signals/enqueue', {
      strategyId: unapproved.id,
      sourceId: SOURCE_ID,
      sourceType: 'MANUAL',
      signal: signalBody.signal,
      strategyContext: { signalReason: 'Unapproved drill' },
    });
    expect(unapprovedRes.status).toBe(409);
    expect(unapprovedRes.body.error).toBe('ROUTE_A_APPROVAL_REQUIRED');

    const unmappedApproved = await seedStrategy(prisma, 'unmapped', { approved: true });
    const unmappedRes = await api('POST', '/api/route-a/signals/enqueue', {
      strategyId: unmappedApproved.id,
      sourceId: SOURCE_ID,
      sourceType: 'MANUAL',
      signal: signalBody.signal,
      strategyContext: { signalReason: 'Unmapped drill' },
    });
    expect(unmappedRes.status).toBe(409);
    expect(unmappedRes.body.error).toBe('ROUTE_A_MAPPING_REQUIRED');

    // 11. No direct fallback / unexpected outbound calls from SF: all mock Main calls are S6/Route A only.
    const allowedPrefixes = ['/api/v2/strategy-factory/', '/api/v2/route-a/signals'];
    for (const call of mockMain.state.calls) {
      expect(allowedPrefixes.some((prefix) => call.path.startsWith(prefix)), `${call.method} ${call.path}`).toBe(true);
    }
    // All mock Main requests passed service-auth verification (handled by server; 401 would have rejected flow).

    // 12. Read-only status model reflects rehearsal state and no secrets.
    const status = await api('GET', '/api/route-a/status');
    expect(status.status).toBe(200);
    expect(status.text).not.toContain(SERVICE_SECRET);
    expect(status.text).not.toContain(CALLBACK_SECRET);
    expect(status.body.routeA.returns.summary.deadLetter).toBeGreaterThanOrEqual(1);
  }, 240000);
});
