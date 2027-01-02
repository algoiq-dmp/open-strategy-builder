import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import { buildServiceAuthSignature } from '../common/service-auth/service-auth';
import { RouteAReturnService, RETURN_CALLBACK_PATH } from '../modules/route-a/route-a-return.service';

/**
 * Route A Sprint 7 persistence integration tests (real PostgreSQL).
 *
 * Skipped unless TEST_DATABASE_URL is set. Never point it at a real database.
 * Exercises the Sprint 4/5 additive tables and RouteAReturnService against real
 * Prisma/PostgreSQL: sanitized return-event persistence, eventId dedupe, nonce
 * replay protection through IdempotencyRecord and RouteASourceEvent uniqueness.
 */

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

const RUN = randomUUID().slice(0, 8);
const NONCE_SCOPE = 'route-a-return-nonce';
const SIGNAL_MISSING = `SF-SIG-missing-${RUN}`;
const SOURCE_RUN = `SRC-IT-${RUN}`;

const ENV_KEYS = [
  'ROUTE_A_ENV',
  'ROUTE_A_PAPER_ONLY',
  'ROUTE_A_RETURN_CALLBACK_ENABLED',
  'ROUTE_A_SIGNAL_FEED_ENABLED',
  'ROUTE_A_RECONCILIATION_ENABLED',
  'ROUTE_A_SOURCE_INTAKE_ENABLED',
  'ROUTE_A_CANONICAL_PUSH_ENABLED',
  'KUBER_ALPHA_BASE_URL',
  'KUBER_ALPHA_SERVICE_ID',
  'KUBER_ALPHA_SERVICE_SECRET',
  'ROUTE_A_RETURN_CALLBACK_SECRET',
] as const;

function signedBody(body: unknown) {
  const raw = Buffer.from(JSON.stringify(body), 'utf8');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID().replace(/-/g, '');
  const signature = buildServiceAuthSignature({
    method: 'POST',
    path: RETURN_CALLBACK_PATH,
    rawBody: raw,
    timestamp,
    nonce,
    secret: 'it-route-a-secret',
  });
  return {
    raw,
    nonce,
    headers: {
      'x-service-id': 'kuber-alpha',
      'x-service-timestamp': timestamp,
      'x-service-nonce': nonce,
      'x-service-signature': signature,
    } as Record<string, unknown>,
  };
}

suite('Route A persistence (real PostgreSQL)', () => {
  let prisma: PrismaClient;
  let returnService: RouteAReturnService;

  beforeAll(async () => {
    process.env.ROUTE_A_ENV = 'PAPER';
    process.env.ROUTE_A_PAPER_ONLY = 'true';
    process.env.ROUTE_A_RETURN_CALLBACK_ENABLED = 'true';
    process.env.ROUTE_A_SIGNAL_FEED_ENABLED = 'false';
    process.env.ROUTE_A_RECONCILIATION_ENABLED = 'false';
    process.env.ROUTE_A_SOURCE_INTAKE_ENABLED = 'false';
    process.env.ROUTE_A_CANONICAL_PUSH_ENABLED = 'false';
    process.env.KUBER_ALPHA_BASE_URL = 'http://127.0.0.1:59999';
    process.env.KUBER_ALPHA_SERVICE_ID = 'strategy-factory';
    process.env.KUBER_ALPHA_SERVICE_SECRET = 'it-route-a-secret';
    process.env.ROUTE_A_RETURN_CALLBACK_SECRET = '';
    prisma = new PrismaClient();
    await prisma.$connect();
    returnService = new RouteAReturnService(
      prisma as any,
      { reconcileSignals: async () => ({}) } as any,
    );
  });

  afterAll(async () => {
    if (!prisma) return;
    const deadIds = [`evt-dead-${RUN}`, `evt-dead-dup-${RUN}`];
    await prisma.routeAReturnEvent.deleteMany({ where: { eventId: { in: deadIds } } });
    await prisma.routeAReturnEvent.deleteMany({ where: { eventId: { startsWith: `evt-group-${RUN}` } } });
    await prisma.routeASourceEvent.deleteMany({ where: { sourceId: SOURCE_RUN } });
    await prisma.idempotencyRecord.deleteMany({ where: { scope: NONCE_SCOPE, key: { contains: RUN } } });
    await prisma.$disconnect();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  it('persists signed unknown-signal return events as DEAD_LETTER, sanitizes payload, dedupes eventId and blocks nonce replay via PostgreSQL', async () => {
    const eventId = `evt-dead-${RUN}`;
    const req = signedBody({
      schemaVersion: '1.0',
      eventId,
      eventType: 'SIGNAL_ACCEPTED',
      sequence: 1,
      occurredAtUtc: '2027-01-02T04:00:00.000Z',
      signalId: SIGNAL_MISSING,
      password: 'should-not-be-stored',
      nested: { secretToken: 'also-hidden', keep: 'visible' },
    });

    const ack = await returnService.handleReturnEvent(req.raw, req.headers);
    expect(ack).toMatchObject({
      accepted: true,
      applied: false,
      duplicate: false,
      processingStatus: 'DEAD_LETTER',
      eventId,
      rejectionReason: 'ROUTE_A_RETURN_SIGNAL_NOT_FOUND',
    });

    const stored = await prisma.routeAReturnEvent.findUnique({ where: { eventId } });
    expect(stored).toBeTruthy();
    expect(stored!.processingStatus).toBe('DEAD_LETTER');
    expect(stored!.rejectionReason).toBe('ROUTE_A_RETURN_SIGNAL_NOT_FOUND');
    const payloadText = JSON.stringify(stored!.sanitizedPayload);
    expect(payloadText).not.toContain('should-not-be-stored');
    expect(payloadText).not.toContain('also-hidden');
    expect(payloadText).toContain('visible');

    // Same nonce replay with fresh eventId is rejected by the DB nonce record.
    const replay = signedBody({
      schemaVersion: '1.0',
      eventId: `evt-dead-dup-${RUN}`,
      eventType: 'SIGNAL_ACCEPTED',
      sequence: 1,
      occurredAtUtc: '2027-01-02T04:00:00.000Z',
      signalId: SIGNAL_MISSING,
    });
    replay.headers['x-service-nonce'] = req.nonce;
    const ts = String(replay.headers['x-service-timestamp']);
    replay.headers['x-service-signature'] = buildServiceAuthSignature({
      method: 'POST',
      path: RETURN_CALLBACK_PATH,
      rawBody: replay.raw,
      timestamp: ts,
      nonce: req.nonce,
      secret: 'it-route-a-secret',
    });
    await expect(returnService.handleReturnEvent(replay.raw, replay.headers)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const nonceRow = await prisma.idempotencyRecord.findUnique({
      where: { scope_key: { scope: NONCE_SCOPE, key: req.nonce } },
    });
    expect(nonceRow).toBeTruthy();

    // Duplicate eventId with a fresh nonce returns duplicate ack and does not create a second row.
    const dup = signedBody({
      schemaVersion: '1.0',
      eventId,
      eventType: 'SIGNAL_ACCEPTED',
      sequence: 2,
      occurredAtUtc: '2027-01-02T04:00:05.000Z',
      signalId: SIGNAL_MISSING,
    });
    const dupAck = await returnService.handleReturnEvent(dup.raw, dup.headers);
    expect(dupAck).toMatchObject({
      accepted: true,
      applied: false,
      duplicate: true,
      processingStatus: 'DEAD_LETTER',
      eventId,
    });
    const count = await prisma.routeAReturnEvent.count({ where: { eventId } });
    expect(count).toBe(1);

    // Clean up the successful nonce too.
    await prisma.idempotencyRecord.deleteMany({
      where: { scope: NONCE_SCOPE, key: { in: [req.nonce, dup.nonce] } },
    });
  });

  it('enforces RouteASourceEvent (sourceId,eventKey) uniqueness and supports RouteAReturnEvent processingStatus grouping', async () => {
    const sourceEvent = await prisma.routeASourceEvent.create({
      data: {
        sourceId: SOURCE_RUN,
        provider: 'AALAP',
        sourceType: 'AALAP_CALL',
        eventKey: 'webhook-1',
        status: 'HELD',
        reasonCode: 'ROUTE_A_SOURCE_MAPPING_NOT_FOUND',
      },
    });
    expect(sourceEvent.id).toBeTruthy();
    await expect(
      prisma.routeASourceEvent.create({
        data: {
          sourceId: SOURCE_RUN,
          provider: 'AALAP',
          eventKey: 'webhook-1',
          status: 'HELD',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    for (const [suffix, processingStatus] of [
      ['a', 'APPLIED'],
      ['b', 'GAP'],
      ['c', 'STALE'],
    ] as const) {
      await prisma.routeAReturnEvent.create({
        data: {
          eventId: `evt-group-${RUN}-${suffix}`,
          eventType: 'SIGNAL_ACCEPTED',
          sequence: 1,
          signalId: SIGNAL_MISSING,
          sanitizedPayload: { schemaVersion: '1.0' },
          processingStatus,
        },
      });
    }
    const grouped = await prisma.routeAReturnEvent.groupBy({
      by: ['processingStatus'],
      where: { eventId: { startsWith: `evt-group-${RUN}` } },
      _count: { _all: true },
    });
    const map = Object.fromEntries(
      grouped.map((g) => [g.processingStatus, typeof g._count === 'number' ? g._count : (g._count as any)._all]),
    );
    expect(map).toEqual({ APPLIED: 1, GAP: 1, STALE: 1 });
  });
});
