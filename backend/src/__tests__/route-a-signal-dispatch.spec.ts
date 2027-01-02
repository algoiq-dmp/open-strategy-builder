import { describe, it, expect, vi, afterEach } from 'vitest';
import * as http from 'http';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { buildServiceAuthSignature } from '../common/service-auth/service-auth';
import { loadRouteAConfig } from '../modules/route-a/route-a.config';
import { RouteASignalClient } from '../modules/route-a/route-a-signal.client';
import {
  classifySignalHttpStatus,
  extractRouteAError,
  parseRemoteSignalStatus,
  parseRouteASignalAck,
  RouteASignalDispatchService,
  signalDispatchBackoffSeconds,
} from '../modules/route-a/route-a-signal-dispatch.service';

const SIGNAL_ID = 'SF-SIG-11111111-2222-4333-8444-555555555555';
const IDEM_KEY = 'idem-stable-1';
const CORRELATION_ID = '11111111-2222-4333-8444-555555555555';
const STRATEGY_ID = 'strategy-1';

const BASE_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  ROUTE_A_ENV: 'PAPER',
  ROUTE_A_PAPER_ONLY: 'true',
  ROUTE_A_SIGNAL_FEED_ENABLED: 'true',
  ROUTE_A_CANONICAL_PUSH_ENABLED: 'false',
  KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
  KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
  KUBER_ALPHA_SERVICE_SECRET: 'test-secret-value',
  ROUTE_A_SIGNAL_MAX_ATTEMPTS: '5',
};

function setEnv(overrides: Record<string, string | undefined> = {}) {
  for (const key of [
    'ROUTE_A_ENV', 'ROUTE_A_PAPER_ONLY', 'ROUTE_A_CANONICAL_PUSH_ENABLED', 'ROUTE_A_SIGNAL_FEED_ENABLED',
    'ROUTE_A_SOURCE_INTAKE_ENABLED', 'ROUTE_A_RETURN_CALLBACK_ENABLED', 'ROUTE_A_RECONCILIATION_ENABLED',
    'KUBER_ALPHA_BASE_URL', 'KUBER_ALPHA_SERVICE_ID', 'KUBER_ALPHA_SERVICE_SECRET',
    'ROUTE_A_SIGNAL_PATH', 'ROUTE_A_STATUS_PATH', 'ROUTE_A_SIGNAL_MAX_ATTEMPTS', 'ROUTE_A_TIMEOUT_MS',
  ]) delete process.env[key];
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    if (value !== undefined) process.env[key] = value;
  }
}

afterEach(() => {
  for (const key of Object.keys(BASE_ENV)) delete process.env[key];
  delete process.env.ROUTE_A_SIGNAL_PATH;
  delete process.env.ROUTE_A_STATUS_PATH;
  delete process.env.ROUTE_A_TIMEOUT_MS;
  vi.unstubAllGlobals();
});

function makeRequestPayload(overrides: Record<string, any> = {}) {
  return {
    schemaVersion: '1.0',
    signalId: SIGNAL_ID,
    idempotencyKey: IDEM_KEY,
    correlationId: CORRELATION_ID,
    externalStrategyId: 'SF-STRAT-strategy-1',
    canonicalStrategyId: 'STR-000001-K01-01',
    externalStrategyVersion: '1.0.0',
    configVersion: 1,
    ownerSubLogin: 'K01-01',
    sourceId: 'SRC-1',
    sourceType: 'AALAP_CALL',
    generatedAtUtc: '2027-01-02T03:45:00.000Z',
    signal: {
      signalType: 'ENTRY', side: 'BUY', exchange: 'NSE', segment: 'FO', symbol: 'NIFTY', token: '44014',
      quantity: 65, orderType: 'MARKET', product: 'NRML', validity: 'DAY', price: 0,
    },
    strategyContext: { strategyName: 'Route A Test Strategy', signalReason: 'Breakout', ruleReference: 'r-1' },
    ...overrides,
  };
}

function makeRow(overrides: Record<string, any> = {}) {
  const now = new Date(Date.now() - 1000);
  return {
    id: 'outbox-row-1',
    signalId: SIGNAL_ID,
    idempotencyKey: IDEM_KEY,
    correlationId: CORRELATION_ID,
    strategyId: STRATEGY_ID,
    externalStrategyId: 'SF-STRAT-strategy-1',
    canonicalStrategyId: 'STR-000001-K01-01',
    externalStrategyVersion: '1.0.0',
    configVersion: 1,
    ownerSubLogin: 'K01-01',
    sourceId: 'SRC-1',
    sourceType: 'AALAP_CALL',
    signalType: 'ENTRY',
    requestPayload: makeRequestPayload(),
    requestHash: 'h'.repeat(64),
    payloadBytes: 500,
    status: 'PENDING',
    routeARequestId: null,
    mainStatus: null,
    reasonCode: null,
    reasonMessage: null,
    attempts: 0,
    nextAttemptAt: now,
    lastError: null,
    lastErrorCode: null,
    sentAt: null,
    acceptedAt: null,
    latestStatus: null,
    latestStatusAt: null,
    filledQuantity: null,
    averagePrice: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeDispatchDb(initial: any[]) {
  const rows = initial.map((r) => ({ ...r }));
  const matches = (row: any, where: any): boolean => {
    if (!where) return true;
    if (Array.isArray(where.OR)) return where.OR.some((clause: any) => matches(row, clause));
    for (const [key, expected] of Object.entries(where)) {
      const actual = row[key];
      if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
        const e: any = expected;
        if ('lte' in e && !(actual instanceof Date && actual.getTime() <= e.lte.getTime())) return false;
        if ('lt' in e && !(actual instanceof Date && actual.getTime() < e.lt.getTime())) return false;
        if ('in' in e && !e.in.includes(actual)) return false;
      } else if (expected instanceof Date) {
        if (!(actual instanceof Date) || actual.getTime() !== expected.getTime()) return false;
      } else if (actual !== expected) return false;
    }
    return true;
  };
  const findMany = vi.fn(async ({ where, take }: any = {}) => rows.filter((r) => matches(r, where)).slice(0, take ?? 100));
  const db: any = {
    routeASignalOutbox: {
      findMany,
      findFirst: vi.fn(async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        const row = rows.find((r) => r.id === where.id);
        if (!row) throw new Error('row not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const row = rows.find((r) => matches(r, where));
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
    __rows: rows,
  };
  return db;
}

function listen(handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void) {
  return new Promise<{
    url: string;
    requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }>;
    close: () => Promise<void>;
  }>((resolve) => {
    const requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }> = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        requests.push({ method: req.method || '', url: req.url || '', headers: req.headers, body });
        handler(req, body, res);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        requests,
        close: () => new Promise<void>((resClose) => server.close(() => resClose())),
      });
    });
  });
}

function sendJson(res: http.ServerResponse, status: number, body: any) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function verifySignature(req: { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }, pathOverride?: string) {
  const urlPath = (pathOverride ?? req.url).split('?')[0];
  const expected = buildServiceAuthSignature({
    method: req.method,
    path: urlPath,
    rawBody: req.body,
    timestamp: String(req.headers['x-service-timestamp']),
    nonce: String(req.headers['x-service-nonce']),
    secret: 'test-secret-value',
  });
  expect(req.headers['x-service-id']).toBe('strategy-factory');
  expect(req.headers['x-service-signature']).toBe(expected);
}

describe('Route A signal client/dispatch helpers', () => {
  it('classifies HTTP outcomes and backoff', () => {
    expect(classifySignalHttpStatus(202)).toBe('SUCCESS');
    expect(classifySignalHttpStatus(503)).toBe('UNKNOWN');
    expect(classifySignalHttpStatus(504)).toBe('UNKNOWN');
    expect(classifySignalHttpStatus(429)).toBe('RETRYABLE');
    expect(classifySignalHttpStatus(408)).toBe('RETRYABLE');
    expect(classifySignalHttpStatus(400)).toBe('PERMANENT');
    expect(classifySignalHttpStatus(422)).toBe('PERMANENT');
    expect(signalDispatchBackoffSeconds(1)).toBe(2);
    expect(signalDispatchBackoffSeconds(20)).toBe(300);
  });

  it('parses accept/replay ACKs and remote status envelopes', () => {
    const accepted = parseRouteASignalAck({
      success: true, requestId: 'req-1', schemaVersion: '1.0',
      data: { signalId: SIGNAL_ID, routeARequestId: 'ra-1', status: 'ACCEPTED', idempotentReplay: false, correlationId: CORRELATION_ID },
      error: null,
    });
    expect(accepted).toMatchObject({ status: 'ACCEPTED', routeARequestId: 'ra-1', idempotentReplay: false });
    const replay = parseRouteASignalAck({ success: true, data: { status: 'ACCEPTED', idempotentReplay: true, routeARequestId: 'ra-1' } });
    expect(replay.idempotentReplay).toBe(true);
    expect(parseRouteASignalAck({ data: { status: 'PENDING' } }).status).toBe('PENDING');
    expect(parseRouteASignalAck({ data: { status: 'REJECTED', reasonCode: 'STRATEGY_INACTIVE' } })).toMatchObject({ status: 'REJECTED', reasonCode: 'STRATEGY_INACTIVE' });
    expect(parseRouteASignalAck({ status: 'SOMETHING_ELSE' }).status).toBeNull();

    expect(parseRemoteSignalStatus({ success: true, data: { status: 'ACCEPTED', routeARequestId: 'ra-9' } }))
      .toMatchObject({ found: true, status: 'ACCEPTED', routeARequestId: 'ra-9' });
    expect(parseRemoteSignalStatus({ data: { status: 'PENDING' } }).status).toBe('PENDING_MAIN');
    expect(parseRemoteSignalStatus({ data: { status: 'VALIDATED' } })).toMatchObject({ status: 'PENDING_MAIN', rawStatus: 'VALIDATED' });
    for (const progressing of ['FILLED', 'PARTIALLY_FILLED', 'CANCELLED']) {
      expect(parseRemoteSignalStatus({ found: true, status: progressing }))
        .toMatchObject({ found: true, status: 'ACCEPTED', rawStatus: progressing });
    }
    expect(parseRemoteSignalStatus({ data: { status: 'REJECTED', reasonCode: 'RISK_REJECTED' } }))
      .toMatchObject({ found: true, status: 'REJECTED', reasonCode: 'RISK_REJECTED' });
    expect(parseRemoteSignalStatus({ found: true, status: 'UNKNOWN_RECONCILIATION_REQUIRED', reasonCode: 'VEGA_TIMEOUT', reasonMessage: 'ambiguous' }))
      .toMatchObject({ found: true, status: 'REJECTED', rawStatus: 'UNKNOWN_RECONCILIATION_REQUIRED', reasonCode: 'VEGA_TIMEOUT' });
    expect(parseRemoteSignalStatus({ data: { found: false } }).found).toBe(false);
    expect(extractRouteAError({ error: { code: 'AUTH_FAILED', message: 'bad signature' } }, 401)).toEqual({ code: 'AUTH_FAILED', message: 'bad signature' });
    expect(extractRouteAError({ code: 'STRATEGY_INACTIVE', message: 'inactive' }, 422).code).toBe('STRATEGY_INACTIVE');
  });
});

describe('Route A signal dispatch worker', () => {
  it('requires ROUTE_A_SIGNAL_FEED_ENABLED', async () => {
    setEnv({ ROUTE_A_SIGNAL_FEED_ENABLED: 'false' });
    const db = makeDispatchDb([makeRow()]);
    const service = new RouteASignalDispatchService(db as any);
    await expect(service.processPending()).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(db.__rows[0].status).toBe('PENDING');
  });

  it('POSTs with signed headers + stable Idempotency-Key and maps 202 ACCEPTED to ACCEPTED', async () => {
    const db = makeDispatchDb([makeRow()]);
    const fake = await listen((req, body, res) => {
      sendJson(res, 202, {
        success: true, requestId: 'req-1', serverTimeUtc: '2027-01-02T03:45:01Z', schemaVersion: '1.0',
        data: { signalId: SIGNAL_ID, routeARequestId: 'ra-1', status: 'ACCEPTED', idempotentReplay: false, correlationId: CORRELATION_ID },
        error: null,
      });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      const summary = await service.processPending(10);
      expect(summary).toMatchObject({ processed: 1, sent: 1, accepted: 1, failed: 0, rejected: 0 });
      expect(fake.requests).toHaveLength(1);
      const req = fake.requests[0];
      expect(req.method).toBe('POST');
      expect(req.url).toBe('/api/v2/route-a/signals');
      expect(req.headers['idempotency-key']).toBe(IDEM_KEY);
      expect(req.headers['x-correlation-id']).toBe(CORRELATION_ID);
      verifySignature(req);
      expect(JSON.parse(req.body).signalId).toBe(SIGNAL_ID);
      const row = db.__rows[0];
      expect(row.status).toBe('ACCEPTED');
      expect(row.mainStatus).toBe('ACCEPTED');
      expect(row.routeARequestId).toBe('ra-1');
      expect(row.idempotentReplay).toBe(false);
      expect(row.acceptedAt).toBeInstanceOf(Date);
      expect(row.lastError).toBeNull();
      expect(row.attempts).toBe(1);
    } finally { await fake.close(); }
  });

  it('maps 202 PENDING and 200 idempotent replay', async () => {
    // PENDING
    const db1 = makeDispatchDb([makeRow()]);
    const pending = await listen((_req, _body, res) => {
      sendJson(res, 202, { success: true, requestId: 'req-p', data: { signalId: SIGNAL_ID, routeARequestId: 'ra-p', status: 'PENDING', idempotentReplay: false } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: pending.url });
      const summary = await new RouteASignalDispatchService(db1 as any).processPending(10);
      expect(summary.pendingMain).toBe(1);
      expect(db1.__rows[0].status).toBe('PENDING_MAIN');
      expect(db1.__rows[0].mainStatus).toBe('PENDING');
      expect(db1.__rows[0].routeARequestId).toBe('ra-p');
      expect(db1.__rows[0].acceptedAt).toBeNull();
    } finally { await pending.close(); }

    // 200 replay
    const db2 = makeDispatchDb([makeRow()]);
    const replay = await listen((_req, _body, res) => {
      sendJson(res, 200, { success: true, requestId: 'req-r', data: { signalId: SIGNAL_ID, routeARequestId: 'ra-r', status: 'ACCEPTED', idempotentReplay: true } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: replay.url });
      const summary = await new RouteASignalDispatchService(db2 as any).processPending(10);
      expect(summary.accepted).toBe(1);
      expect(db2.__rows[0].status).toBe('ACCEPTED');
      expect(db2.__rows[0].idempotentReplay).toBe(true);
    } finally { await replay.close(); }
  });

  it('maps permanent 4xx errors to REJECTED with error catalogue code (no retry)', async () => {
    for (const [httpStatus, code, expectedReason] of [
      [400, 'INVALID_SIGNAL_REQUEST', 'INVALID_SIGNAL_REQUEST'],
      [401, 'AUTH_FAILED', 'AUTH_FAILED'],
      [403, 'OWNER_SUBLOGIN_NOT_ACTIVE', 'OWNER_SUBLOGIN_NOT_ACTIVE'],
      [409, 'IDEMPOTENCY_CONFLICT', 'IDEMPOTENCY_CONFLICT'],
      [422, 'STRATEGY_INACTIVE', 'STRATEGY_INACTIVE'],
    ] as Array<[number, string, string]>) {
      const db = makeDispatchDb([makeRow({ attempts: 0 })]);
      const fake = await listen((_req, _body, res) => {
        sendJson(res, httpStatus, { success: false, error: { code, message: `failure ${code}` } });
      });
      try {
        setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
        const summary = await new RouteASignalDispatchService(db as any).processPending(10);
        expect(summary.rejected, `HTTP ${httpStatus}`).toBe(1);
        expect(db.__rows[0].status).toBe('REJECTED');
        expect(db.__rows[0].reasonCode).toBe(expectedReason);
        expect(db.__rows[0].lastErrorCode).toBe(expectedReason);
        expect(db.__rows[0].attempts).toBe(1);
        expect(db.__rows[0].nextAttemptAt).toBeInstanceOf(Date);
      } finally { await fake.close(); }
    }
  });

  it('treats 429/500 as retryable FAILED and dead-letters after max attempts', async () => {
    const db = makeDispatchDb([makeRow()]);
    const fake = await listen((_req, _body, res) => {
      sendJson(res, 429, { success: false, error: { code: 'RATE_LIMITED', message: 'slow down' } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url, ROUTE_A_SIGNAL_MAX_ATTEMPTS: '2' });
      const service = new RouteASignalDispatchService(db as any);
      const first = await service.processPending(10);
      expect(first.failed).toBe(1);
      expect(db.__rows[0].status).toBe('FAILED');
      expect(db.__rows[0].attempts).toBe(1);
      expect(db.__rows[0].lastErrorCode).toBe('RATE_LIMITED');
      db.__rows[0].nextAttemptAt = new Date(Date.now() - 1000);
      const second = await service.processPending(10);
      expect(second.deadLetter).toBe(1);
      expect(db.__rows[0].status).toBe('DEAD_LETTER');
      expect(db.__rows[0].attempts).toBe(2);
    } finally { await fake.close(); }

    // 500 is retryable FAILED
    const db500 = makeDispatchDb([makeRow()]);
    const fake500 = await listen((_req, _body, res) => {
      sendJson(res, 500, { success: false, error: { code: 'ROUTE_A_INTERNAL', message: 'boom' } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake500.url });
      const summary = await new RouteASignalDispatchService(db500 as any).processPending(10);
      expect(summary.failed).toBe(1);
      expect(db500.__rows[0].status).toBe('FAILED');
    } finally { await fake500.close(); }
  });

  it('503 unknown queries status before resend and resolves ACCEPTED without a second POST', async () => {
    const db = makeDispatchDb([makeRow()]);
    const fake = await listen((req, body, res) => {
      if (req.method === 'POST') {
        sendJson(res, 503, { success: false, error: { code: 'ROUTE_A_UNAVAILABLE', message: 'temporarily unavailable' } });
        return;
      }
      if (req.method === 'GET' && req.url === `/api/v2/route-a/signals/${SIGNAL_ID}/status`) {
        sendJson(res, 200, { success: true, data: { signalId: SIGNAL_ID, routeARequestId: 'ra-unknown-1', status: 'ACCEPTED', correlationId: CORRELATION_ID } });
        return;
      }
      sendJson(res, 404, { success: false, error: { code: 'NOT_FOUND', message: 'wrong path' } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      const first = await service.processPending(10);
      expect(first.unknown).toBe(1);
      expect(db.__rows[0].status).toBe('UNKNOWN');
      expect(db.__rows[0].attempts).toBe(1);
      expect(fake.requests.filter((r) => r.method === 'POST')).toHaveLength(1);

      db.__rows[0].nextAttemptAt = new Date(Date.now() - 1000);
      const second = await service.processPending(10);
      expect(second.accepted).toBe(1);
      expect(second.reconciled).toBe(1);
      expect(db.__rows[0].status).toBe('ACCEPTED');
      expect(db.__rows[0].routeARequestId).toBe('ra-unknown-1');
      expect(fake.requests.filter((r) => r.method === 'POST')).toHaveLength(1);
      const statusReq = fake.requests.find((r) => r.method === 'GET')!;
      expect(statusReq.url).toBe(`/api/v2/route-a/signals/${SIGNAL_ID}/status`);
      verifySignature(statusReq);
    } finally { await fake.close(); }
  });

  it('503 unknown with status 404 requeues FAILED and retries with the SAME signalId/payload/Idempotency-Key', async () => {
    const db = makeDispatchDb([makeRow()]);
    let postCount = 0;
    const fake = await listen((req, body, res) => {
      if (req.method === 'POST') {
        postCount += 1;
        if (postCount === 1) {
          sendJson(res, 503, { success: false, error: { code: 'ROUTE_A_UNAVAILABLE', message: 'temporarily unavailable' } });
        } else {
          sendJson(res, 202, { success: true, requestId: 'req-2', data: { signalId: SIGNAL_ID, routeARequestId: 'ra-2', status: 'ACCEPTED', idempotentReplay: false } });
        }
        return;
      }
      sendJson(res, 404, { success: false, error: { code: 'SIGNAL_NOT_FOUND', message: 'not found' } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      await service.processPending(10);
      db.__rows[0].nextAttemptAt = new Date(Date.now() - 1000);
      const second = await service.processPending(10);
      expect(second.notFound).toBe(1);
      expect(db.__rows[0].status).toBe('FAILED');
      expect(db.__rows[0].lastErrorCode).toBe('ROUTE_A_STATUS_NOT_FOUND');

      db.__rows[0].nextAttemptAt = new Date(Date.now() - 1000);
      const third = await service.processPending(10);
      expect(third.accepted).toBe(1);
      expect(db.__rows[0].status).toBe('ACCEPTED');
      const posts = fake.requests.filter((r) => r.method === 'POST');
      expect(posts).toHaveLength(2);
      expect(posts[0].headers['idempotency-key']).toBe(IDEM_KEY);
      expect(posts[1].headers['idempotency-key']).toBe(IDEM_KEY);
      expect(posts[0].body).toBe(posts[1].body);
      expect(JSON.parse(posts[1].body).signalId).toBe(SIGNAL_ID);
    } finally { await fake.close(); }
  });

  it('manual retry resets the row and keeps the same signalId/idempotency key', async () => {
    const db = makeDispatchDb([makeRow({ status: 'REJECTED', attempts: 1, reasonCode: 'X', lastErrorCode: 'X', mainStatus: 'REJECTED' })]);
    setEnv();
    const service = new RouteASignalDispatchService(db as any);
    const retried = await service.retrySignal('outbox-row-1');
    expect(retried.status).toBe('PENDING');
    expect(retried.attempts).toBe(0);
    expect(retried.reasonCode).toBeNull();
    expect(retried.signalId).toBe(SIGNAL_ID);
    expect(retried.idempotencyKey).toBe(IDEM_KEY);
    await expect(service.retrySignal('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('timeout from client marks unknown when used by worker (client direct timeout test)', async () => {
    const delayed = await listen((_req, _body, res) => {
      setTimeout(() => sendJson(res, 202, { success: true, data: { status: 'ACCEPTED' } }), 250);
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: delayed.url });
      const cfg = { ...loadRouteAConfig(process.env), timeoutMs: 40 };
      const client = new RouteASignalClient();
      const outcome = await client.submitSignal(makeRow(), cfg as any);
      expect(outcome.timedOut).toBe(true);
      expect(outcome.httpStatus).toBeNull();
    } finally { await delayed.close(); }
  });
});

describe('Route A signal status reconciliation', () => {
  it('reconciles one signal from remote status and updates row', async () => {
    const db = makeDispatchDb([makeRow({ status: 'PENDING_MAIN', mainStatus: 'PENDING', attempts: 1, sentAt: new Date() })]);
    const fake = await listen((req, _body, res) => {
      if (req.method === 'GET' && req.url === `/api/v2/route-a/signals/${SIGNAL_ID}/status`) {
        sendJson(res, 200, { success: true, data: { signalId: SIGNAL_ID, routeARequestId: 'ra-rec-1', status: 'ACCEPTED', correlationId: CORRELATION_ID } });
      } else {
        sendJson(res, 404, { success: false, error: { code: 'NOT_FOUND', message: 'wrong' } });
      }
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      const result = await service.reconcileSignal(SIGNAL_ID);
      expect(result).toMatchObject({ ok: true, remoteFound: true, remoteStatus: 'ACCEPTED', mappedStatus: 'ACCEPTED', mismatch: true });
      expect(result.outbox.status).toBe('ACCEPTED');
      expect(result.outbox.routeARequestId).toBe('ra-rec-1');
      expect(fake.requests).toHaveLength(1);
      verifySignature(fake.requests[0]);
    } finally { await fake.close(); }
  });

  it('preserves raw Kuber progress status on reconcile for FILLED / PARTIALLY_FILLED / CANCELLED', async () => {
    for (const raw of ['FILLED', 'PARTIALLY_FILLED', 'CANCELLED']) {
      const db = makeDispatchDb([makeRow({ status: 'PENDING_MAIN', mainStatus: 'PENDING', attempts: 1, sentAt: new Date() })]);
      const fake = await listen((req, _body, res) => {
        sendJson(res, 200, { success: true, data: { signalId: SIGNAL_ID, routeARequestId: 'ra-rec-raw', status: raw, correlationId: CORRELATION_ID } });
      });
      try {
        setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
        const service = new RouteASignalDispatchService(db as any);
        const result = await service.reconcileSignal(SIGNAL_ID);
        expect(result, raw).toMatchObject({
          ok: true,
          remoteFound: true,
          remoteStatus: raw,
          mappedStatus: 'ACCEPTED',
          mismatch: true,
        });
        expect(result.outbox.status).toBe('ACCEPTED');
        expect(result.outbox.mainStatus, raw).toBe(raw);
        expect(result.outbox.latestStatus, raw).toBe(raw);
      } finally {
        await fake.close();
      }
    }
  });

  it('reconcile surfaces UNKNOWN_RECONCILIATION_REQUIRED as terminal REJECTED with raw status preserved', async () => {
    const db = makeDispatchDb([makeRow({ status: 'PENDING_MAIN', mainStatus: 'PENDING', attempts: 1, sentAt: new Date() })]);
    const fake = await listen((_req, _body, res) => {
      sendJson(res, 200, {
        success: true,
        data: { signalId: SIGNAL_ID, status: 'UNKNOWN_RECONCILIATION_REQUIRED', reasonCode: 'VEGA_TIMEOUT', reasonMessage: 'ambiguous venue state' },
      });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      const result = await service.reconcileSignal(SIGNAL_ID);
      expect(result).toMatchObject({
        ok: true,
        remoteFound: true,
        remoteStatus: 'UNKNOWN_RECONCILIATION_REQUIRED',
        mappedStatus: 'REJECTED',
      });
      expect(result.outbox.status).toBe('REJECTED');
      expect(result.outbox.mainStatus).toBe('UNKNOWN_RECONCILIATION_REQUIRED');
      expect(result.outbox.latestStatus).toBe('UNKNOWN_RECONCILIATION_REQUIRED');
      expect(result.outbox.reasonCode).toBe('VEGA_TIMEOUT');
    } finally {
      await fake.close();
    }
  });

  it('flags mismatch for accepted row when remote reports SIGNAL_NOT_FOUND without changing local status', async () => {
    const db = makeDispatchDb([makeRow({ status: 'ACCEPTED', mainStatus: 'ACCEPTED', attempts: 1 })]);
    const fake = await listen((_req, _body, res) => {
      sendJson(res, 404, { success: false, error: { code: 'SIGNAL_NOT_FOUND', message: 'not found' } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      const result = await service.reconcileSignal('outbox-row-1');
      expect(result).toMatchObject({ ok: true, remoteFound: false, mismatch: true });
      expect(db.__rows[0].status).toBe('ACCEPTED');
      await expect(service.reconcileSignal('missing')).rejects.toBeInstanceOf(NotFoundException);
    } finally { await fake.close(); }
  });

  it('reconcileSignals summarizes checked/found/notFound/mismatches/errors', async () => {
    const db = makeDispatchDb([
      makeRow({ id: 'r1', signalId: 'SF-SIG-a', status: 'PENDING_MAIN' }),
      makeRow({ id: 'r2', signalId: 'SF-SIG-b', status: 'ACCEPTED' }),
      makeRow({ id: 'r3', signalId: 'SF-SIG-c', status: 'UNKNOWN' }),
    ]);
    const fake = await listen((req, _body, res) => {
      if (req.url === '/api/v2/route-a/signals/SF-SIG-a/status') return sendJson(res, 200, { success: true, data: { status: 'ACCEPTED', routeARequestId: 'ra-a' } });
      if (req.url === '/api/v2/route-a/signals/SF-SIG-b/status') return sendJson(res, 404, { success: false, error: { code: 'SIGNAL_NOT_FOUND' } });
      return sendJson(res, 500, { success: false, error: { code: 'ROUTE_A_UNAVAILABLE', message: 'down' } });
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const service = new RouteASignalDispatchService(db as any);
      const out = await service.reconcileSignals(10);
      expect(out.checked).toBe(3);
      expect(out.found).toBe(1);
      expect(out.notFound).toBe(1);
      expect(out.errors).toBe(1);
      // r1 status changed PENDING_MAIN -> ACCEPTED and r2 was locally ACCEPTED but remote 404
      expect(out.mismatches).toBe(2);
      expect(out.results).toHaveLength(3);
    } finally { await fake.close(); }
  });
});
