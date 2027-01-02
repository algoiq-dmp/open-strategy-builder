import { describe, it, expect, vi, afterEach } from 'vitest';
import { randomUUID } from 'crypto';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { buildServiceAuthSignature } from '../common/service-auth/service-auth';
import {
  validateRouteAReturnEvent,
  ROUTE_A_RETURN_EVENT_TYPES,
} from '../modules/route-a/route-a-return.contract';
import {
  RouteAReturnService,
  RETURN_CALLBACK_PATH,
} from '../modules/route-a/route-a-return.service';

const SIGNAL_ID = 'SF-SIG-11111111-2222-4333-8444-555555555555';
const EXTERNAL_ID = 'SF-STRAT-strategy-1';
const CANONICAL_ID = 'STR-000001-K01-01';
const CORRELATION_ID = '11111111-2222-4333-8444-555555555555';

const BASE_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  ROUTE_A_ENV: 'PAPER',
  ROUTE_A_PAPER_ONLY: 'true',
  ROUTE_A_RETURN_CALLBACK_ENABLED: 'true',
  ROUTE_A_SIGNAL_FEED_ENABLED: 'false',
  ROUTE_A_RECONCILIATION_ENABLED: 'false',
  ROUTE_A_SOURCE_INTAKE_ENABLED: 'false',
  ROUTE_A_CANONICAL_PUSH_ENABLED: 'false',
  KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
  KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
  KUBER_ALPHA_SERVICE_SECRET: 'test-secret-value',
  ROUTE_A_RETURN_CALLBACK_SECRET: '',
};

function setEnv(overrides: Record<string, string | undefined> = {}) {
  for (const key of [
    'ROUTE_A_ENV', 'ROUTE_A_PAPER_ONLY', 'ROUTE_A_CANONICAL_PUSH_ENABLED', 'ROUTE_A_SIGNAL_FEED_ENABLED',
    'ROUTE_A_SOURCE_INTAKE_ENABLED', 'ROUTE_A_RETURN_CALLBACK_ENABLED', 'ROUTE_A_RECONCILIATION_ENABLED',
    'KUBER_ALPHA_BASE_URL', 'KUBER_ALPHA_SERVICE_ID', 'KUBER_ALPHA_SERVICE_SECRET',
    'ROUTE_A_RETURN_CALLBACK_SECRET', 'ROUTE_A_CALLBACK_TOLERANCE_SECONDS',
  ]) delete process.env[key];
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    if (value !== undefined) process.env[key] = value;
  }
}

afterEach(() => {
  for (const key of Object.keys(BASE_ENV)) delete process.env[key];
  delete process.env.ROUTE_A_CALLBACK_TOLERANCE_SECONDS;
});

function outboxRow(overrides: Record<string, any> = {}) {
  return {
    id: 'outbox-1',
    signalId: SIGNAL_ID,
    idempotencyKey: 'idem-1',
    status: 'PENDING_MAIN',
    mainStatus: 'PENDING',
    externalStrategyId: EXTERNAL_ID,
    canonicalStrategyId: CANONICAL_ID,
    ownerSubLogin: 'K01-01',
    sourceId: 'SRC-1',
    routeARequestId: null,
    acceptedAt: null,
    lastReturnSequence: 0,
    latestReturnStatus: null,
    latestReturnAt: null,
    returnFeedback: null,
    filledQuantity: null,
    averagePrice: null,
    reasonCode: null,
    reasonMessage: null,
    lastError: null,
    lastErrorCode: null,
    ...overrides,
  };
}

function makeReturnDb(outbox: any = outboxRow()) {
  const events: any[] = [];
  const outboxMap = new Map<string, any>([[outbox.signalId, outbox]]);
  const nonces = new Set<string>();
  const db: any = {
    routeASignalOutbox: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.signalId) return outboxMap.get(where.signalId) ?? null;
        if (where.id) return Array.from(outboxMap.values()).find((r) => r.id === where.id) ?? null;
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = Array.from(outboxMap.values()).find((r) => r.id === where.id);
        if (!row) throw new Error('outbox not found');
        Object.assign(row, data);
        return row;
      }),
    },
    routeAReturnEvent: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.eventId) return events.find((e) => e.eventId === where.eventId) ?? null;
        if (where.id) return events.find((e) => e.id === where.id) ?? null;
        return null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        if (Array.isArray(where?.OR)) {
          return events.find((e) => where.OR.some((c: any) => (c.id && e.id === c.id) || (c.eventId && e.eventId === c.eventId))) ?? null;
        }
        let rows = events.slice();
        if (where?.signalId) rows = rows.filter((e) => e.signalId === where.signalId);
        if ('clientOrderId' in (where || {})) rows = rows.filter((e) => (e.clientOrderId ?? null) === where.clientOrderId);
        if (where?.processingStatus?.in) rows = rows.filter((e) => where.processingStatus.in.includes(e.processingStatus));
        if (typeof where?.processingStatus === 'string') rows = rows.filter((e) => e.processingStatus === where.processingStatus);
        rows.sort((a, b) => Number(b.sequence) - Number(a.sequence));
        return rows[0] ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        if (events.some((e) => e.eventId === data.eventId)) {
          const error: any = new Error('unique');
          error.code = 'P2002';
          throw error;
        }
        const row = { id: `ret-${events.length + 1}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        events.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where, take, select }: any = {}) => {
        let rows = events.slice().reverse();
        if (where?.signalId) rows = rows.filter((e) => e.signalId === where.signalId);
        if (where?.eventType) rows = rows.filter((e) => e.eventType === where.eventType);
        if (where?.processingStatus) rows = rows.filter((e) => e.processingStatus === where.processingStatus);
        rows = rows.slice(0, take ?? 100);
        if (select) {
          return rows.map((row) => {
            const projected: Record<string, any> = {};
            for (const [key, include] of Object.entries(select)) {
              if (include) projected[key] = row[key];
            }
            return projected;
          });
        }
        return rows;
      }),
    },
    idempotencyRecord: {
      create: vi.fn(async ({ data }: any) => {
        const key = `${data.scope}|${data.key}`;
        if (nonces.has(key)) {
          const error: any = new Error('unique');
          error.code = 'P2002';
          throw error;
        }
        nonces.add(key);
        return { id: `idem-${nonces.size}`, ...data };
      }),
    },
    __events: events,
    __outbox: outboxMap.get(outbox.signalId),
    __nonces: nonces,
  };
  return db;
}

function eventInput(overrides: Record<string, any> = {}) {
  return {
    schemaVersion: '1.0',
    eventId: 'evt-1',
    eventType: 'SIGNAL_ACCEPTED',
    sequence: 1,
    occurredAtUtc: '2027-01-02T04:00:00.000Z',
    correlationId: CORRELATION_ID,
    signalId: SIGNAL_ID,
    routeARequestId: 'ra-1',
    externalStrategyId: EXTERNAL_ID,
    canonicalStrategyId: CANONICAL_ID,
    ownerSubLogin: 'K01-01',
    sourceId: 'SRC-1',
    status: 'ACCEPTED',
    ...overrides,
  };
}

function signedRequest(body: unknown, opts: { timestamp?: string; nonce?: string; secret?: string; serviceId?: string; rawOverride?: string } = {}) {
  const rawString = opts.rawOverride ?? JSON.stringify(body);
  const raw = Buffer.from(rawString, 'utf8');
  const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
  const nonce = opts.nonce ?? randomUUID().replace(/-/g, '');
  const secret = opts.secret ?? 'test-secret-value';
  const signature = buildServiceAuthSignature({
    method: 'POST',
    path: RETURN_CALLBACK_PATH,
    rawBody: raw,
    timestamp,
    nonce,
    secret,
  });
  return {
    raw,
    headers: {
      'x-service-id': opts.serviceId ?? 'kuber-alpha',
      'x-service-timestamp': timestamp,
      'x-service-nonce': nonce,
      'x-service-signature': signature,
    } as Record<string, unknown>,
    nonce,
  };
}

function makeService(db: any, dispatch?: any) {
  const dispatchMock = dispatch ?? {
    reconcileSignals: vi.fn(async () => ({ checked: 1, ok: 1, found: 1, notFound: 0, mismatches: 0, errors: 0, results: [{ outboxId: 'outbox-1', ok: true, remoteFound: true }] })),
  };
  return { service: new RouteAReturnService(db as any, dispatchMock as any), dispatchMock };
}

describe('Route A return event contract', () => {
  it('accepts all RC1 event types and normalises owner/eventType', () => {
    for (const eventType of ROUTE_A_RETURN_EVENT_TYPES) {
      const out = validateRouteAReturnEvent(eventInput({ eventType, ownerSubLogin: 'k01-01' }));
      expect(out.ok, eventType).toBe(true);
      if (out.ok) {
        expect(out.value.eventType).toBe(eventType);
        expect(out.value.ownerSubLogin).toBe('K01-01');
      }
    }
    const withExtras = validateRouteAReturnEvent(eventInput({ filledQuantity: 10, averagePrice: 12.5, position: { netQty: 10 }, extra: 'ignored' }));
    expect(withExtras.ok).toBe(true);
    if (withExtras.ok) {
      expect(withExtras.value.filledQuantity).toBe(10);
      expect(withExtras.value.position).toEqual({ netQty: 10 });
      expect((withExtras.value as any).extra).toBeUndefined();
    }
  });

  it('rejects invalid schema/eventType/sequence/timestamp/fields', () => {
    const cases: any[] = [
      eventInput({ schemaVersion: '2.0' }),
      eventInput({ eventId: '' }),
      eventInput({ eventType: 'UNKNOWN_EVENT' }),
      eventInput({ sequence: 0 }),
      eventInput({ sequence: 1.5 }),
      eventInput({ occurredAtUtc: 'not-a-date' }),
      eventInput({ signalId: '' }),
      eventInput({ ownerSubLogin: 'bad' }),
      eventInput({ filledQuantity: -1 }),
      eventInput({ averagePrice: 'abc' }),
      eventInput({ position: 'bad' }),
    ];
    for (const c of cases) expect(validateRouteAReturnEvent(c).ok).toBe(false);
  });
});

describe('Route A return callback authentication', () => {
  it('rejects callback when flag is disabled', async () => {
    setEnv({ ROUTE_A_RETURN_CALLBACK_ENABLED: 'false' });
    const db = makeReturnDb();
    const { service } = makeService(db);
    const { raw, headers } = signedRequest(eventInput());
    await expect(service.handleReturnEvent(raw, headers)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(db.__events).toHaveLength(0);
  });

  it('rejects missing headers, wrong service id, invalid signature, tampered body, expired timestamp and malformed signature', async () => {
    setEnv();
    const db = makeReturnDb();
    const { service } = makeService(db);
    const body = eventInput();
    const { raw, headers } = signedRequest(body);

    await expect(service.handleReturnEvent(raw, {})).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handleReturnEvent(raw, { ...headers, 'x-service-id': 'other-service' })).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handleReturnEvent(raw, { ...headers, 'x-service-signature': '0'.repeat(64) })).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handleReturnEvent(Buffer.from(JSON.stringify({ ...body, sequence: 2 })), headers)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handleReturnEvent(raw, { ...headers, 'x-service-signature': 'bad' })).rejects.toBeInstanceOf(UnauthorizedException);

    const oldTs = String(Math.floor(Date.now() / 1000) - 1000);
    const expired = signedRequest(body, { timestamp: oldTs });
    await expect(service.handleReturnEvent(expired.raw, expired.headers)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.__events).toHaveLength(0);
    expect(db.__nonces.size).toBe(0);
  });

  it('supports dedicated ROUTE_A_RETURN_CALLBACK_SECRET, does not accept shared-fallback signature when dedicated is set, and rejects nonce replay', async () => {
    setEnv({ ROUTE_A_RETURN_CALLBACK_SECRET: 'dedicated-callback-secret' });
    const db = makeReturnDb();
    const { service } = makeService(db);
    const nonce = 'fixed-nonce-1';
    const first = signedRequest(eventInput({ eventId: 'evt-nonce-1' }), { secret: 'dedicated-callback-secret', nonce });
    const ack = await service.handleReturnEvent(first.raw, first.headers);
    expect(ack.applied).toBe(true);
    expect(db.__events).toHaveLength(1);

    const replay = signedRequest(eventInput({ eventId: 'evt-nonce-2' }), { secret: 'dedicated-callback-secret', nonce });
    await expect(service.handleReturnEvent(replay.raw, replay.headers)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.__events).toHaveLength(1);

    // With a dedicated callback secret configured, the shared service secret must not be accepted.
    const sharedSigned = signedRequest(eventInput({ eventId: 'evt-shared-1' }), { secret: 'test-secret-value' });
    await expect(service.handleReturnEvent(sharedSigned.raw, sharedSigned.headers)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.__events).toHaveLength(1);
  });
});

describe('Route A return event processing', () => {
  it('applies SIGNAL_ACCEPTED, updates outbox read-only feedback, sanitizes payload and dedupes eventId', async () => {
    setEnv();
    const db = makeReturnDb();
    const { service } = makeService(db);
    const body = eventInput({ password: 'super-secret', nested: { secret: 'hidden' }, keep: 'ok' });
    const first = signedRequest(body);
    const ack = await service.handleReturnEvent(first.raw, first.headers);
    expect(ack).toMatchObject({
      accepted: true, applied: true, duplicate: false, processingStatus: 'APPLIED',
      eventId: 'evt-1', signalId: SIGNAL_ID, outboxId: 'outbox-1', eventType: 'SIGNAL_ACCEPTED', sequence: 1,
    });
    expect(db.__events).toHaveLength(1);
    const stored = db.__events[0];
    expect(stored.processingStatus).toBe('APPLIED');
    expect(stored.sanitizedPayload).not.toHaveProperty('password');
    expect(JSON.stringify(stored.sanitizedPayload)).not.toContain('super-secret');
    expect(JSON.stringify(stored.sanitizedPayload)).not.toContain('hidden');
    expect(stored.sanitizedPayload.keep).toBe('ok');
    const outbox = db.__outbox;
    expect(outbox.status).toBe('ACCEPTED');
    expect(outbox.mainStatus).toBe('ACCEPTED');
    expect(outbox.routeARequestId).toBe('ra-1');
    expect(outbox.acceptedAt).toBeInstanceOf(Date);
    expect(outbox.lastReturnSequence).toBe(1);
    expect(outbox.latestReturnStatus).toBe('ACCEPTED');
    expect(outbox.latestReturnAt).toBeInstanceOf(Date);
    expect(outbox.returnFeedback).toMatchObject({
      eventId: 'evt-1', eventType: 'SIGNAL_ACCEPTED', sequence: 1, status: 'ACCEPTED',
    });
    expect(outbox.lastError).toBeNull();

    // Duplicate eventId with a fresh nonce
    const dup = signedRequest(eventInput({ sequence: 5 }));
    const dupAck = await service.handleReturnEvent(dup.raw, dup.headers);
    expect(dupAck).toMatchObject({ accepted: true, applied: false, duplicate: true, processingStatus: 'APPLIED', eventId: 'evt-1' });
    expect(db.__events).toHaveLength(1);
    expect(db.__outbox.lastReturnSequence).toBe(1);
  });

  it('marks out-of-order events STALE without applying feedback, and sequence gaps GAP', async () => {
    setEnv();
    const db = makeReturnDb();
    const { service } = makeService(db);

    const first = signedRequest(eventInput({ eventId: 'evt-1', sequence: 1 }));
    expect((await service.handleReturnEvent(first.raw, first.headers)).applied).toBe(true);
    const feedbackBefore = JSON.stringify(db.__outbox.returnFeedback);

    const stale = signedRequest(eventInput({ eventId: 'evt-stale', sequence: 1, status: 'REJECTED' }));
    const staleAck = await service.handleReturnEvent(stale.raw, stale.headers);
    expect(staleAck).toMatchObject({ accepted: true, applied: false, processingStatus: 'STALE' });
    expect(staleAck.rejectionReason).toContain('ROUTE_A_RETURN_STALE_SEQUENCE:last=1');
    expect(db.__events.find((e: any) => e.eventId === 'evt-stale').processingStatus).toBe('STALE');
    expect(JSON.stringify(db.__outbox.returnFeedback)).toBe(feedbackBefore);
    expect(db.__outbox.lastReturnSequence).toBe(1);

    const gapDb = makeReturnDb();
    const { service: gapService } = makeService(gapDb);
    const gap = signedRequest(eventInput({ eventId: 'evt-gap', sequence: 3 }));
    const gapAck = await gapService.handleReturnEvent(gap.raw, gap.headers);
    expect(gapAck).toMatchObject({ accepted: true, applied: false, processingStatus: 'GAP' });
    expect(gapAck.rejectionReason).toContain('ROUTE_A_RETURN_SEQUENCE_GAP:expected=1');
    expect(gapDb.__events[0].processingStatus).toBe('GAP');
    expect(gapDb.__outbox.latestReturnStatus).toBeNull();
    expect(gapDb.__outbox.status).toBe('PENDING_MAIN');
  });

  it('does not let a GAP watermark poison delayed lower sequence; missing sequence applies and retried gap event applies', async () => {
    setEnv();
    const db = makeReturnDb(outboxRow({ status: 'ACCEPTED', mainStatus: 'ACCEPTED' }));
    const { service } = makeService(db);
    const base = { clientOrderId: 'CO-GAP', status: 'ACKNOWLEDGED' };
    const seq1 = signedRequest(eventInput({ ...base, eventId: 'evt-gap-1', eventType: 'ORDER_ACKNOWLEDGED', sequence: 1 }));
    expect(await service.handleReturnEvent(seq1.raw, seq1.headers)).toMatchObject({ applied: true, processingStatus: 'APPLIED' });
    const seq3 = signedRequest(eventInput({ ...base, eventId: 'evt-gap-3', eventType: 'ORDER_FILLED', sequence: 3, status: 'FILLED', filledQuantity: 65 }));
    expect(await service.handleReturnEvent(seq3.raw, seq3.headers)).toMatchObject({ applied: false, processingStatus: 'GAP' });
    expect(db.__outbox.filledQuantity).toBeNull();
    // Delayed lower sequence arrives: must apply (not be marked STALE because of the GAP).
    const seq2 = signedRequest(eventInput({ ...base, eventId: 'evt-gap-2', eventType: 'ORDER_PARTIALLY_FILLED', sequence: 2, status: 'PARTIAL', filledQuantity: 30 }));
    expect(await service.handleReturnEvent(seq2.raw, seq2.headers)).toMatchObject({ applied: true, processingStatus: 'APPLIED' });
    expect(db.__outbox.filledQuantity).toBe(30);
    // Retry of the gap event with a fresh eventId now applies once the watermark is 2.
    const retriedSeq3 = signedRequest(eventInput({ ...base, eventId: 'evt-gap-3-retry', eventType: 'ORDER_FILLED', sequence: 3, status: 'FILLED', filledQuantity: 65 }));
    expect(await service.handleReturnEvent(retriedSeq3.raw, retriedSeq3.headers)).toMatchObject({ applied: true, processingStatus: 'APPLIED' });
    expect(db.__outbox.filledQuantity).toBe(65);
    expect(db.__outbox.latestReturnStatus).toBe('FILLED');
  });

  it('dead-letters unknown signals and mismatched strategy/owner/source fields', async () => {
    setEnv();
    const db = makeReturnDb();
    const { service } = makeService(db);
    const unknown = signedRequest(eventInput({ eventId: 'evt-unknown', signalId: 'SF-SIG-unknown' }));
    const unknownAck = await service.handleReturnEvent(unknown.raw, unknown.headers);
    expect(unknownAck).toMatchObject({ accepted: true, applied: false, processingStatus: 'DEAD_LETTER' });
    expect(unknownAck.rejectionReason).toBe('ROUTE_A_RETURN_SIGNAL_NOT_FOUND');
    expect(db.__events[0]).toMatchObject({ eventId: 'evt-unknown', processingStatus: 'DEAD_LETTER', rejectionReason: 'ROUTE_A_RETURN_SIGNAL_NOT_FOUND' });

    const mismatch = signedRequest(eventInput({ eventId: 'evt-mismatch', externalStrategyId: 'SF-STRAT-other', ownerSubLogin: 'K99-99' }));
    const mismatchAck = await service.handleReturnEvent(mismatch.raw, mismatch.headers);
    expect(mismatchAck).toMatchObject({ accepted: true, applied: false, processingStatus: 'DEAD_LETTER' });
    expect(mismatchAck.rejectionReason).toContain('ROUTE_A_RETURN_SIGNAL_MISMATCH');
    expect(mismatchAck.rejectionReason).toContain('externalStrategyId');
    expect(mismatchAck.rejectionReason).toContain('ownerSubLogin');
    expect(db.__outbox.status).toBe('PENDING_MAIN');
    expect(db.__outbox.lastReturnSequence).toBe(0);
  });

  it('applies ORDER/TRADE/POSITION feedback without executing orders and SIGNAL_REJECTED updates outbox rejection', async () => {
    setEnv();
    const db = makeReturnDb(outboxRow({ status: 'ACCEPTED', mainStatus: 'ACCEPTED', lastReturnSequence: 1 }));
    const { service } = makeService(db);
    const orderAck = signedRequest(eventInput({
      eventId: 'evt-ord-1', eventType: 'ORDER_ACKNOWLEDGED', sequence: 1, clientOrderId: 'CO-1', status: 'ACKNOWLEDGED',
    }));
    expect((await service.handleReturnEvent(orderAck.raw, orderAck.headers)).applied).toBe(true);
    const orderFilled = signedRequest(eventInput({
      eventId: 'evt-ord-2', eventType: 'ORDER_FILLED', sequence: 2, clientOrderId: 'CO-1', vegaOrderId: 'VO-1',
      status: 'FILLED', filledQuantity: 65, averagePrice: 125.5,
    }));
    expect((await service.handleReturnEvent(orderFilled.raw, orderFilled.headers)).applied).toBe(true);
    expect(db.__outbox.status).toBe('ACCEPTED');
    expect(db.__outbox.latestReturnStatus).toBe('FILLED');
    expect(db.__outbox.filledQuantity).toBe(65);
    expect(db.__outbox.averagePrice).toBe(125.5);
    expect(db.__outbox.returnFeedback).toMatchObject({
      eventType: 'ORDER_FILLED', clientOrderId: 'CO-1', vegaOrderId: 'VO-1', filledQuantity: 65, averagePrice: 125.5,
    });
    const position = signedRequest(eventInput({
      eventId: 'evt-pos-1', eventType: 'POSITION', sequence: 1, status: 'OPEN', position: { netQty: 65, avgPrice: 125.5 },
    }));
    expect((await service.handleReturnEvent(position.raw, position.headers)).applied).toBe(true);
    expect(db.__outbox.returnFeedback.position).toEqual({ netQty: 65, avgPrice: 125.5 });

    const rejectDb = makeReturnDb();
    const { service: rejectService } = makeService(rejectDb);
    const rejected = signedRequest(eventInput({
      eventId: 'evt-reject', eventType: 'SIGNAL_REJECTED', sequence: 1, status: 'REJECTED',
      reasonCode: 'RISK_REJECTED', reasonMessage: 'Risk sentinel blocked',
    }));
    expect((await rejectService.handleReturnEvent(rejected.raw, rejected.headers)).applied).toBe(true);
    expect(rejectDb.__outbox).toMatchObject({
      status: 'REJECTED', mainStatus: 'REJECTED', reasonCode: 'RISK_REJECTED',
      reasonMessage: 'Risk sentinel blocked', latestReturnStatus: 'REJECTED',
    });
  });

  it('keeps a synchronously accepted outbox accepted using only Kuber current ORDER_* events (no SIGNAL_ACCEPTED/TRADE/POSITION required)', async () => {
    setEnv();
    // 202 ACCEPTED was handled synchronously by dispatch; no SIGNAL_ACCEPTED callback is sent.
    const db = makeReturnDb(outboxRow({ status: 'ACCEPTED', mainStatus: 'ACCEPTED', acceptedAt: new Date('2027-01-02T04:00:01Z'), routeARequestId: 'ra-1' }));
    const { service } = makeService(db);
    const events = [
      { eventId: 'evt-cur-1', eventType: 'ORDER_ACKNOWLEDGED', sequence: 1, clientOrderId: 'CO-CUR-1', status: 'ACKNOWLEDGED' },
      { eventId: 'evt-cur-2', eventType: 'ORDER_PARTIALLY_FILLED', sequence: 2, clientOrderId: 'CO-CUR-1', status: 'PARTIAL', filledQuantity: 30, averagePrice: 120 },
      { eventId: 'evt-cur-3', eventType: 'ORDER_FILLED', sequence: 3, clientOrderId: 'CO-CUR-1', status: 'FILLED', filledQuantity: 65, averagePrice: 121.5 },
    ];
    for (const evt of events) {
      const req = signedRequest(eventInput(evt));
      const ack = await service.handleReturnEvent(req.raw, req.headers);
      expect(ack).toMatchObject({ accepted: true, applied: true, eventType: evt.eventType });
    }
    expect(db.__events.map((e: any) => e.eventType)).toEqual(['ORDER_ACKNOWLEDGED', 'ORDER_PARTIALLY_FILLED', 'ORDER_FILLED']);
    expect(db.__outbox.status).toBe('ACCEPTED');
    expect(db.__outbox.mainStatus).toBe('ACCEPTED');
    expect(db.__outbox.acceptedAt).toBeInstanceOf(Date);
    expect(db.__outbox.latestReturnStatus).toBe('FILLED');
    expect(db.__outbox.filledQuantity).toBe(65);
    expect(db.__outbox.averagePrice).toBe(121.5);
  });

  it('rejects invalid JSON, invalid contract, and event-id/type header mismatches', async () => {
    setEnv();
    const db = makeReturnDb();
    const { service } = makeService(db);
    const invalidJson = signedRequest(null, { rawOverride: '{bad json' });
    await expect(service.handleReturnEvent(invalidJson.raw, invalidJson.headers)).rejects.toBeInstanceOf(BadRequestException);

    const invalid = signedRequest(eventInput({ eventType: 'UNKNOWN_EVENT' }));
    await expect(service.handleReturnEvent(invalid.raw, invalid.headers)).rejects.toBeInstanceOf(BadRequestException);

    const headerId = signedRequest(eventInput());
    await expect(service.handleReturnEvent(headerId.raw, { ...headerId.headers, 'x-service-event-id': 'different-event' })).rejects.toBeInstanceOf(BadRequestException);
    const headerType = signedRequest(eventInput());
    await expect(service.handleReturnEvent(headerType.raw, { ...headerType.headers, 'x-service-event-type': 'ORDER_FILLED' })).rejects.toBeInstanceOf(BadRequestException);
    expect(db.__events).toHaveLength(0);
  });

  it('lists/gets return events and supports reconciliation through dispatch reconcileSignals', async () => {
    setEnv();
    const db = makeReturnDb(outboxRow({ status: 'PENDING_MAIN' }));
    const { service, dispatchMock } = makeService(db);
    const req = signedRequest(eventInput({ eventId: 'evt-list-1' }));
    await service.handleReturnEvent(req.raw, req.headers);
    const list = await service.listReturnEvents(10);
    expect(list.count).toBe(1);
    expect(list.events[0]).toMatchObject({ eventId: 'evt-list-1', eventType: 'SIGNAL_ACCEPTED', processingStatus: 'APPLIED' });
    expect(list.events[0]).not.toHaveProperty('sanitizedPayload');
    const detail = await service.getReturnEvent('evt-list-1');
    expect(detail.sanitizedPayload).toBeTruthy();
    await expect(service.getReturnEvent('missing')).rejects.toBeInstanceOf(NotFoundException);

    // Reconciliation disabled by default
    await expect(service.reconcileNow()).rejects.toBeInstanceOf(ServiceUnavailableException);
    setEnv({ ROUTE_A_SIGNAL_FEED_ENABLED: 'true', ROUTE_A_RECONCILIATION_ENABLED: 'true' });
    const recon = await service.reconcileNow(10);
    expect(dispatchMock.reconcileSignals).toHaveBeenCalledWith(10);
    expect(recon).toMatchObject({ checked: 1, ok: 1, found: 1, notFound: 0, mismatches: 0, errors: 0 });
    expect(recon.generatedAt).toBeTruthy();
  });
});
