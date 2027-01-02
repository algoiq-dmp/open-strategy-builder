import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  StrategySyncService,
  bumpPatchVersion,
  classifyImportStatus,
  computeBackoffSeconds,
  normalizeHash,
} from '../modules/strategy-sync/strategy-sync.service';

describe('strategy-sync helpers', () => {
  it('computes capped exponential backoff', () => {
    expect(computeBackoffSeconds(1)).toBe(2);
    expect(computeBackoffSeconds(2)).toBe(4);
    expect(computeBackoffSeconds(10)).toBe(300);
    expect(computeBackoffSeconds(0)).toBe(1);
  });

  it('classifies HTTP responses for retry decisions', () => {
    expect(classifyImportStatus(200)).toBe('SUCCESS');
    expect(classifyImportStatus(201)).toBe('SUCCESS');
    expect(classifyImportStatus(409)).toBe('PERMANENT');
    expect(classifyImportStatus(422)).toBe('PERMANENT');
    expect(classifyImportStatus(429)).toBe('RETRYABLE');
    expect(classifyImportStatus(503)).toBe('RETRYABLE');
  });

  it('normalizes hashes', () => {
    expect(normalizeHash('sha256:ABCD')).toBe('abcd');
    expect(normalizeHash('ABCD')).toBe('abcd');
    expect(normalizeHash(null)).toBe('');
  });
});

describe('Sprint 2 - sync status current vs historical summary', () => {
  it('currentSummary ignores superseded historical dead letters', async () => {
    const prisma: any = {
      strategySyncOutbox: {
        findMany: vi.fn(async () => [
          { id: 'new-1', strategyId: 's1', status: 'SENT', createdAt: new Date('2026-12-31T10:00:00Z') },
          { id: 'old-1', strategyId: 's1', status: 'DEAD_LETTER', createdAt: new Date('2026-12-18T10:00:00Z') },
          { id: 'new-2', strategyId: 's2', status: 'PENDING', createdAt: new Date('2026-12-31T09:00:00Z') },
        ]),
      },
      strategyImportLink: { findMany: vi.fn(async () => []) },
    };
    const service = new StrategySyncService(prisma);
    const status = await service.listStatus(50);
    expect(status.summary).toMatchObject({ sent: 1, deadLetter: 1, pending: 1 });
    expect(status.currentSummary).toMatchObject({ sent: 1, deadLetter: 0, pending: 1 });
  });
});

describe('Sprint 2 - sync version-conflict remediation', () => {
  it('bumps patch versions safely', () => {
    expect(bumpPatchVersion('1.0.1')).toBe('1.0.2');
    expect(bumpPatchVersion('1.1.2')).toBe('1.1.3');
    expect(bumpPatchVersion('2.9.9')).toBe('2.9.10');
    expect(bumpPatchVersion('')).toBe('1.0.0.1');
  });

  it('dry-run reports planned conflict remediations without mutating', async () => {
    const prisma: any = {
      strategy: {
        findMany: vi.fn(async () => [{ id: 's1', version: '1.1.0' }]),
      },
      strategySyncOutbox: {
        findMany: vi.fn(async () => [{
          id: 'dead-1', strategyId: 's1', status: 'DEAD_LETTER', lastErrorCode: 'STRATEGY_VERSION_CONFLICT',
          definitionVersion: '1.1.0', createdAt: new Date('2026-12-18T02:00:00Z'),
        }]),
      },
    };
    const service = new StrategySyncService(prisma);
    const out = await service.remediateVersionConflicts();
    expect(out.mode).toBe('DRY_RUN');
    expect(out.conflictsFound).toBe(1);
    expect(out.planned).toBe(1);
    expect(out.results[0]).toMatchObject({ strategyId: 's1', status: 'PLANNED', currentVersion: '1.1.0', nextVersion: '1.1.1', deadLetterOutboxId: 'dead-1' });
    expect(prisma.$transaction).toBeUndefined();
  });

  it('apply bumps patch version in a transaction, snapshots, audits and enqueues a fresh sync', async () => {
    const strategy = { id: 's1', version: '1.1.0', name: 'Strategy 1' };
    const tx = {
      strategy: {
        findUnique: vi.fn(async () => ({ ...strategy, legs: [] })),
        update: vi.fn(async ({ data }: any) => ({ ...strategy, version: data.version, legs: [], dna: null })),
      },
      strategyVersion: {
        findFirst: vi.fn(async () => ({ version: 7 })),
        create: vi.fn(async (args: any) => args),
      },
      auditLog: { create: vi.fn(async (args: any) => args) },
    };
    const prisma: any = {
      strategy: { findMany: vi.fn(async () => [strategy]) },
      strategySyncOutbox: {
        findMany: vi.fn(async () => [{
          id: 'dead-1', strategyId: 's1', status: 'DEAD_LETTER', lastErrorCode: 'STRATEGY_VERSION_CONFLICT',
          definitionVersion: '1.1.0', createdAt: new Date('2026-12-18T02:00:00Z'),
        }]),
      },
      $transaction: vi.fn(async (fn: any) => fn(tx)),
    };
    const service = new StrategySyncService(prisma);
    const enqueueSpy = vi.fn(async () => ({ id: 'new-outbox-1', definitionVersion: '1.1.1', status: 'PENDING' }));
    (service as any).enqueueStrategy = enqueueSpy;
    const out = await service.remediateVersionConflicts({ apply: true, actorId: 'admin-1' });
    expect(out.mode).toBe('APPLY');
    expect(out.bumped).toBe(1);
    expect(tx.strategy.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's1' }, data: { version: '1.1.1' } }));
    expect(tx.strategyVersion.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ strategyId: 's1', version: 8, createdBy: 'admin-1' }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ strategyId: 's1', action: 'strategy.version_bumped_for_sync', userId: 'admin-1' }),
    }));
    expect(enqueueSpy).toHaveBeenCalledWith('s1', 'STRATEGY_SAVED', 'admin-1');
    expect(out.results[0]).toMatchObject({ status: 'BUMPED', currentVersion: '1.1.0', nextVersion: '1.1.1', newOutboxId: 'new-outbox-1' });
  });
});

describe('StrategySyncService outbox worker (R-11)', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    process.env.KUBER_ALPHA_BASE_URL = 'http://127.0.0.1:5999';
    process.env.KUBER_ALPHA_USERNAME = 'u';
    process.env.KUBER_ALPHA_PASSWORD = 'p';
    delete process.env.KUBER_ALPHA_SERVICE_SECRET;
    delete process.env.KUBER_ALPHA_SERVICE_ID;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  function makeOutboxRow(overrides: Record<string, any> = {}) {
    return {
      id: 'outbox-1',
      strategyId: 'sf-strat-1',
      definitionVersion: '1.0.0',
      snapshotHash: 'sha256:abc',
      payloadHash: 'abc',
      eventType: 'STRATEGY_SAVED',
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: new Date(Date.now() - 1000),
      payload: {
        schemaVersion: '1.0',
        documentType: 'CANONICAL_STRATEGY_DEFINITION',
        snapshotHash: 'sha256:abc',
        definition: { strategyId: 'sf-strat-1', strategyFactoryId: 'sf-strat-1', strategyVersion: '1.0.0' },
      },
      ...overrides,
    };
  }

  it('retries a transient 503 with backoff, then sends and updates the import link', async () => {
    const rows: any[] = [makeOutboxRow()];
    const updates: any[] = [];
    const linkUpserts: any[] = [];
    const prisma: any = {
      strategySyncOutbox: {
        findMany: vi.fn(async () => rows.filter((r) => r.status === 'PENDING' || r.status === 'FAILED')),
        updateMany: vi.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id && r.status === where.status);
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          Object.assign(row, data);
          updates.push({ id: where.id, data });
          return row;
        }),
      },
      strategyImportLink: {
        upsert: vi.fn(async (args: any) => {
          linkUpserts.push(args);
          return args;
        }),
        update: vi.fn(async () => ({})),
      },
    };

    let importCalls = 0;
    const fetchMock = vi.fn(async (url: string, init?: any) => {
      if (String(url).endsWith('/api/auth/login')) {
        return new Response(JSON.stringify({ token: 'jwt-token' }), { status: 200 });
      }
      if (String(url).endsWith('/api/v1/strategy-imports')) {
        importCalls += 1;
        if (importCalls === 1) {
          return new Response(
            JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'temporary failure' } }),
            { status: 503 },
          );
        }
        return new Response(
          JSON.stringify({
            importId: 'import-row-1',
            status: 'IMPORTED',
            definition: { strategyId: 'sf-strat-1', strategyVersion: '1.0.0' },
          }),
          { status: 201 },
        );
      }
      throw new Error(`Unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const service = new StrategySyncService(prisma);

    const first = await service.processPending();
    expect(first.processed).toBe(1);
    expect(first.failed).toBe(1);
    expect(rows[0].status).toBe('FAILED');
    expect(rows[0].attempts).toBe(1);
    expect(rows[0].lastErrorCode).toBe('SERVICE_UNAVAILABLE');
    expect(rows[0].nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    const firstImportCall = fetchMock.mock.calls.find((c) => String(c[0]).endsWith('/v1/strategy-imports'));
    expect((firstImportCall?.[1]?.headers as any)['Idempotency-Key']).toBe('outbox-1');

    // Simulate retry becoming due again; second attempt succeeds.
    rows[0].nextAttemptAt = new Date(Date.now() - 1000);
    const second = await service.processPending();
    expect(second.sent).toBe(1);
    expect(rows[0].status).toBe('SENT');
    expect(rows[0].attempts).toBe(2);
    expect(rows[0].sentAt).toBeInstanceOf(Date);
    expect(linkUpserts.at(-1).update.lastImportStatus).toBe('IMPORTED');
    expect(linkUpserts.at(-1).update.kuberAlphaStrategyId).toBe('sf-strat-1');
    expect(linkUpserts.at(-1).update.importId).toBe('import-row-1');
  });

  it('uses service HMAC headers (no human login) when KUBER_ALPHA_SERVICE_SECRET is configured', async () => {
    process.env.KUBER_ALPHA_SERVICE_SECRET = 'test-service-secret-0123456789';
    process.env.KUBER_ALPHA_SERVICE_ID = 'strategy-factory';
    const rows: any[] = [makeOutboxRow({ id: 'outbox-hmac' })];
    const prisma: any = {
      strategySyncOutbox: {
        findMany: vi.fn(async () => rows.filter((r) => r.status === 'PENDING')),
        updateMany: vi.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id && r.status === where.status);
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      strategyImportLink: { upsert: vi.fn(async (args: any) => args) },
    };
    let captured: any = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: any) => {
        if (String(url).endsWith('/api/auth/login')) throw new Error('login must not be called with service auth');
        captured = { url: String(url), headers: init?.headers ?? {}, body: init?.body };
        return new Response(JSON.stringify({ status: 'IMPORTED', definition: { strategyId: 'sf-strat-1', strategyVersion: '1.0.0' } }), { status: 201 });
      }),
    );
    const service = new StrategySyncService(prisma);
    const out = await service.processPending();
    expect(out.sent).toBe(1);
    expect(captured.url).toContain('/api/v1/strategy-imports');
    expect(captured.headers['X-Service-Id']).toBe('strategy-factory');
    expect(captured.headers.Authorization).toBeUndefined();
    expect(captured.headers['X-Service-Nonce']).toMatch(/^[0-9a-f]{32}$/);
    expect(captured.headers['X-Service-Signature']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('marks permanent 4xx responses DEAD_LETTER without retry', async () => {
    const rows: any[] = [makeOutboxRow({ id: 'outbox-dead' })];
    const prisma: any = {
      strategySyncOutbox: {
        findMany: vi.fn(async () => rows.filter((r) => r.status === 'PENDING')),
        updateMany: vi.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id && r.status === where.status);
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      strategyImportLink: { upsert: vi.fn(async (args: any) => args) },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).endsWith('/api/auth/login')) {
          return new Response(JSON.stringify({ token: 't' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ error: { code: 'STRATEGY_VERSION_CONFLICT', message: 'version conflict' } }),
          { status: 409 },
        );
      }),
    );
    const service = new StrategySyncService(prisma);
    const out = await service.processPending();
    expect(out.deadLetter).toBe(1);
    expect(rows[0].status).toBe('DEAD_LETTER');
    expect(rows[0].lastErrorCode).toBe('STRATEGY_VERSION_CONFLICT');
  });

  it('reconcile reports drift and marks the link DRIFT without overwriting', async () => {
    const linkUpdates: any[] = [];
    const prisma: any = {
      strategyImportLink: {
        findMany: vi.fn(async () => [
          {
            strategyId: 'sf-strat-1',
            kuberAlphaStrategyId: 'sf-strat-1',
            kuberAlphaVersion: '1.0.0',
            lastImportedVersion: '1.0.0',
            lastSnapshotHash: 'sha256:abc',
            lastImportStatus: 'IMPORTED',
          },
        ]),
        update: vi.fn(async (args: any) => {
          linkUpdates.push(args);
          return { ...args.data };
        }),
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: any) => {
        if (String(url).endsWith('/api/auth/login')) {
          return new Response(JSON.stringify({ token: 't' }), { status: 200 });
        }
        expect(String(url)).toContain('/api/v1/strategy-sync/reconcile');
        const body = JSON.parse(init.body);
        expect(body.items[0]).toMatchObject({ strategyId: 'sf-strat-1', version: '1.0.0' });
        return new Response(
          JSON.stringify({
            clean: false,
            driftCount: 1,
            items: [
              {
                strategyId: 'sf-strat-1',
                version: '1.0.0',
                driftType: 'HASH_MISMATCH',
                message: 'Definition hash differs while ACTIVE',
              },
            ],
          }),
          { status: 200 },
        );
      }),
    );
    const service = new StrategySyncService(prisma);
    const result = await service.reconcileWithKuberAlpha();
    expect(result.clean).toBe(false);
    expect(result.driftCount).toBe(1);
    expect(result.updatedLinks).toBe(1);
    expect(linkUpdates[0].data.lastImportStatus).toBe('DRIFT');
    expect(linkUpdates[0].data.lastErrorCode).toBe('SYNC_DRIFT');
  });
});
