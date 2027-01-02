import { describe, it, expect, vi, afterEach } from 'vitest';
import { randomUUID } from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import { buildServiceAuthSignature } from '../common/service-auth/service-auth';
import { RouteAReturnService, RETURN_CALLBACK_PATH } from '../modules/route-a/route-a-return.service';
import { ROUTE_A_RETURN_EVENT_TYPES } from '../modules/route-a/route-a-return.contract';

/**
 * Sprint 7 contract matrix (WP6 internal verification).
 *
 * Complements the per-sprint suites with explicit end-to-end matrix cells:
 *  - raw-body exactness on the signed callback (pretty-printed vs re-serialised),
 *  - every RC1 return event type applied in order with read-only feedback,
 *  - replay/duplicate/sequence scope behaviour across signal vs order identities.
 *
 * All values are test fixtures; no real credentials or external calls exist here.
 */

const SIGNAL_ID = 'SF-SIG-matrix-1111';
const EXTERNAL_ID = 'SF-STRAT-matrix-1';
const CANONICAL_ID = 'STR-000001-K01-01';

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
  KUBER_ALPHA_SERVICE_SECRET: 'matrix-test-secret',
  ROUTE_A_RETURN_CALLBACK_SECRET: '',
};

function setEnv(overrides: Record<string, string> = {}) {
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    process.env[key] = value;
  }
}

afterEach(() => {
  for (const key of Object.keys(BASE_ENV)) delete process.env[key];
});

function outboxRow(overrides: Record<string, any> = {}) {
  return {
    id: 'outbox-matrix-1',
    signalId: SIGNAL_ID,
    idempotencyKey: 'idem-matrix-1',
    status: 'ACCEPTED',
    mainStatus: 'ACCEPTED',
    externalStrategyId: EXTERNAL_ID,
    canonicalStrategyId: CANONICAL_ID,
    ownerSubLogin: 'K01-01',
    sourceId: 'SRC-MATRIX',
    routeARequestId: 'ra-matrix-1',
    acceptedAt: new Date('2027-01-02T04:00:00.000Z'),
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

function makeMatrixDb(outbox: any = outboxRow()) {
  const events: any[] = [];
  const nonces = new Set<string>();
  const outboxMap = new Map<string, any>([[outbox.signalId, outbox]]);
  const db: any = {
    routeASignalOutbox: {
      findUnique: vi.fn(async ({ where }: any) => outboxMap.get(where.signalId) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        const row = Array.from(outboxMap.values()).find((r) => r.id === where.id);
        if (!row) throw new Error('outbox not found');
        Object.assign(row, data);
        return row;
      }),
    },
    routeAReturnEvent: {
      findUnique: vi.fn(async ({ where }: any) =>
        events.find((e) => (where.eventId ? e.eventId === where.eventId : e.id === where.id)) ?? null,
      ),
      findFirst: vi.fn(async ({ where }: any) => {
        if (Array.isArray(where?.OR)) {
          return events.find((e) =>
            where.OR.some((c: any) => (c.id && e.id === c.id) || (c.eventId && e.eventId === c.eventId)),
          ) ?? null;
        }
        let rows = events.slice();
        if (where?.signalId) rows = rows.filter((e) => e.signalId === where.signalId);
        if ('clientOrderId' in (where || {})) rows = rows.filter((e) => (e.clientOrderId ?? null) === where.clientOrderId);
        if (where?.processingStatus?.in) rows = rows.filter((e) => where.processingStatus.in.includes(e.processingStatus));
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
            for (const [key, include] of Object.entries(select)) if (include) projected[key] = row[key];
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

function envelope(overrides: Record<string, any> = {}) {
  return {
    schemaVersion: '1.0',
    eventId: `evt-${randomUUID()}`,
    eventType: 'SIGNAL_ACCEPTED',
    sequence: 1,
    occurredAtUtc: '2027-01-02T04:00:01.000Z',
    correlationId: '11111111-2222-4333-8444-555555555555',
    signalId: SIGNAL_ID,
    routeARequestId: 'ra-matrix-1',
    externalStrategyId: EXTERNAL_ID,
    canonicalStrategyId: CANONICAL_ID,
    ownerSubLogin: 'K01-01',
    sourceId: 'SRC-MATRIX',
    ...overrides,
  };
}

function signed(rawString: string, opts: { secret?: string; nonce?: string; timestamp?: string } = {}) {
  const raw = Buffer.from(rawString, 'utf8');
  const timestamp = opts.timestamp ?? String(Math.floor(Date.now() / 1000));
  const nonce = opts.nonce ?? randomUUID().replace(/-/g, '');
  const secret = opts.secret ?? 'matrix-test-secret';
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
      'x-service-id': 'kuber-alpha',
      'x-service-timestamp': timestamp,
      'x-service-nonce': nonce,
      'x-service-signature': signature,
    } as Record<string, unknown>,
  };
}

describe('Route A contract matrix (Sprint 7)', () => {
  it('verifies the callback signature over the exact raw body, not a re-serialised JSON object', async () => {
    setEnv();
    const db = makeMatrixDb();
    const service = new RouteAReturnService(db as any, { reconcileSignals: vi.fn() } as any);
    const pretty = JSON.stringify(envelope({ eventId: 'evt-raw-1', status: 'ACCEPTED' }), null, 2);
    const signedPretty = signed(pretty);

    const ack = await service.handleReturnEvent(signedPretty.raw, signedPretty.headers);
    expect(ack).toMatchObject({ accepted: true, applied: true, processingStatus: 'APPLIED', eventId: 'evt-raw-1' });
    expect(db.__outbox.latestReturnStatus).toBe('ACCEPTED');
    expect(db.__events).toHaveLength(1);

    // Same semantic payload compacted differently must NOT verify with the original signature.
    const compactSameBody = JSON.stringify(JSON.parse(pretty));
    expect(compactSameBody).not.toBe(pretty);
    await expect(service.handleReturnEvent(compactSameBody, signedPretty.headers)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(db.__events).toHaveLength(1);
  });

  it('applies all 10 RC1 return event types in valid sequence as read-only feedback only', async () => {
    setEnv();
    const db = makeMatrixDb();
    const service = new RouteAReturnService(db as any, { reconcileSignals: vi.fn() } as any);

    const events: Array<Record<string, any>> = [
      // signal-level sequence (clientOrderId null): seq 1
      { eventType: 'SIGNAL_ACCEPTED', sequence: 1, status: 'ACCEPTED' },
      // order-level sequence for client CO-MATRIX-1: seq 1..6
      { eventType: 'ORDER_ACKNOWLEDGED', sequence: 1, clientOrderId: 'CO-MATRIX-1', status: 'ACKNOWLEDGED' },
      { eventType: 'ORDER_PARTIALLY_FILLED', sequence: 2, clientOrderId: 'CO-MATRIX-1', status: 'PARTIALLY_FILLED', filledQuantity: 35, averagePrice: 121 },
      { eventType: 'ORDER_FILLED', sequence: 3, clientOrderId: 'CO-MATRIX-1', status: 'FILLED', filledQuantity: 65, averagePrice: 120.5, tradeId: 'TR-MATRIX-1' },
      { eventType: 'ORDER_MODIFIED', sequence: 4, clientOrderId: 'CO-MATRIX-1', status: 'MODIFIED' },
      { eventType: 'ORDER_CANCELLED', sequence: 5, clientOrderId: 'CO-MATRIX-1', status: 'CANCELLED' },
      { eventType: 'ORDER_REJECTED', sequence: 6, clientOrderId: 'CO-MATRIX-1', status: 'REJECTED', reasonCode: 'VENUE_REJECTED', reasonMessage: 'Test rejection (read-only feedback)' },
      // signal-level sequence continues: seq 2..3
      { eventType: 'TRADE', sequence: 2, status: 'TRADE_CONFIRMED', tradeId: 'TR-MATRIX-1', filledQuantity: 65, averagePrice: 120.5 },
      { eventType: 'POSITION', sequence: 3, status: 'OPEN', position: { netQty: 65, averagePrice: 120.5 } },
    ];

    // All contract event types are represented; add one more distinct signal-scope check keeping seq order.
    const covered = new Set(events.map((event) => event.eventType));
    for (const type of ROUTE_A_RETURN_EVENT_TYPES) {
      if (!covered.has(type)) {
        // SIGNAL_REJECTED is applied on a separate signal in the next test.
        expect(type).toBe('SIGNAL_REJECTED');
      }
    }

    for (const event of events) {
      const payload = envelope({
        eventId: `evt-matrix-${event.eventType}-${event.sequence}`,
        ...event,
      });
      const req = signed(JSON.stringify(payload));
      const ack = await service.handleReturnEvent(req.raw, req.headers);
      expect(ack, event.eventType).toMatchObject({
        accepted: true,
        applied: true,
        duplicate: false,
        processingStatus: 'APPLIED',
        eventType: event.eventType,
        signalId: SIGNAL_ID,
      });
    }

    expect(db.__events).toHaveLength(events.length);
    expect(db.__events.every((e: any) => e.processingStatus === 'APPLIED')).toBe(true);
    // Signal outbox intake status stays ACCEPTED (no execution/order state mutated here).
    expect(db.__outbox.status).toBe('ACCEPTED');
    expect(db.__outbox.latestReturnStatus).toBe('OPEN');
    expect(db.__outbox.filledQuantity).toBe(65);
    expect(db.__outbox.averagePrice).toBe(120.5);
    expect(db.__outbox.lastReturnSequence).toBe(6);
    expect(db.__outbox.returnFeedback).toMatchObject({
      eventType: 'POSITION',
      status: 'OPEN',
      position: { netQty: 65, averagePrice: 120.5 },
    });

    // Duplicate eventId replay returns duplicate ack with no second row / no reapply.
    const dupReq = signed(JSON.stringify(envelope({ eventId: 'evt-matrix-ORDER_FILLED-3', eventType: 'ORDER_FILLED', sequence: 3, clientOrderId: 'CO-MATRIX-1', status: 'FILLED' })));
    const dupAck = await service.handleReturnEvent(dupReq.raw, dupReq.headers);
    expect(dupAck).toMatchObject({ accepted: true, applied: false, duplicate: true, processingStatus: 'APPLIED' });
    expect(db.__events).toHaveLength(events.length);
  });

  it('keeps SIGNAL_REJECTED feedback read-only and scopes order sequence per clientOrderId', async () => {
    setEnv();
    const rejectDb = makeMatrixDb(outboxRow({ status: 'PENDING_MAIN', mainStatus: 'PENDING' }));
    const rejectService = new RouteAReturnService(rejectDb as any, { reconcileSignals: vi.fn() } as any);
    const rejected = signed(JSON.stringify(envelope({
      eventId: 'evt-matrix-reject',
      eventType: 'SIGNAL_REJECTED',
      sequence: 1,
      status: 'REJECTED',
      reasonCode: 'RULEBOOK_REJECTED',
      reasonMessage: 'Rulebook rejected in test matrix',
    })));
    const ack = await rejectService.handleReturnEvent(rejected.raw, rejected.headers);
    expect(ack).toMatchObject({ accepted: true, applied: true, eventType: 'SIGNAL_REJECTED' });
    expect(rejectDb.__outbox).toMatchObject({
      status: 'REJECTED',
      mainStatus: 'REJECTED',
      latestReturnStatus: 'REJECTED',
      reasonCode: 'RULEBOOK_REJECTED',
    });

    // Two orders under the same signal each start at sequence 1 independently.
    const scopedDb = makeMatrixDb();
    const scopedService = new RouteAReturnService(scopedDb as any, { reconcileSignals: vi.fn() } as any);
    for (const [eventId, clientOrderId] of [
      ['evt-scope-a1', 'CO-A'],
      ['evt-scope-b1', 'CO-B'],
    ] as const) {
      const req = signed(JSON.stringify(envelope({
        eventId,
        eventType: 'ORDER_ACKNOWLEDGED',
        sequence: 1,
        clientOrderId,
        status: 'ACKNOWLEDGED',
      })));
      expect((await scopedService.handleReturnEvent(req.raw, req.headers)).applied).toBe(true);
    }
    // Stale replay of CO-A seq 1 with new eventId is rejected as STALE.
    const stale = signed(JSON.stringify(envelope({
      eventId: 'evt-scope-a-stale',
      eventType: 'ORDER_ACKNOWLEDGED',
      sequence: 1,
      clientOrderId: 'CO-A',
      status: 'ACKNOWLEDGED',
    })));
    const staleAck = await scopedService.handleReturnEvent(stale.raw, stale.headers);
    expect(staleAck).toMatchObject({ accepted: true, applied: false, processingStatus: 'STALE' });
  });
});
