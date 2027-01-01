import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import * as http from 'http';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import {
  buildKuberAlphaServiceHeadersFromEnv,
  buildServiceAuthHeaders,
  buildServiceAuthSignature,
} from '../common/service-auth/service-auth';
import { StrategySyncService, buildKuberAlphaServiceHeaders } from '../modules/strategy-sync/strategy-sync.service';
import {
  assertRouteAConfigOrThrow,
  isValidOwnerSubLogin,
  loadRouteAConfig,
  normalizeOwnerSubLogin,
  toPublicRouteAConfig,
  validateRouteAConfig,
} from '../modules/route-a/route-a.config';
import {
  buildRouteACanonicalPushPayload,
  buildExternalStrategyId,
  classifyS6HttpStatus,
  computeRouteAFingerprint,
  RouteACanonicalPushService,
  routeAPushBackoffSeconds,
} from '../modules/route-a/route-a-canonical-push.service';
import {
  mapReleaseStatusToRouteAApprovalStatus,
  resolveRouteAApprovalContext,
} from '../modules/route-a/route-a-approval';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';
import { computeStrategyTestingHash } from '../modules/strategy-testing/testing-engine';
import { canonicalJson } from '../modules/strategies/canonical-strategy';

const BASE_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  ROUTE_A_ENV: 'PAPER',
  ROUTE_A_PAPER_ONLY: 'true',
  ROUTE_A_CANONICAL_PUSH_ENABLED: 'true',
  KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
  KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
  KUBER_ALPHA_SERVICE_SECRET: 'test-secret-value',
  ROUTE_A_PUSH_MAX_ATTEMPTS: '2',
};

function setEnv(overrides: Record<string, string | undefined> = {}) {
  for (const key of [
    'ROUTE_A_ENV',
    'ROUTE_A_PAPER_ONLY',
    'ROUTE_A_CONTRACT_STATUS',
    'ROUTE_A_CANONICAL_PUSH_ENABLED',
    'ROUTE_A_SIGNAL_FEED_ENABLED',
    'ROUTE_A_SOURCE_INTAKE_ENABLED',
    'ROUTE_A_RETURN_CALLBACK_ENABLED',
    'ROUTE_A_RECONCILIATION_ENABLED',
    'KUBER_ALPHA_BASE_URL',
    'KUBER_ALPHA_SERVICE_ID',
    'KUBER_ALPHA_SERVICE_SECRET',
    'ROUTE_A_DEFAULT_OWNER_SUB_LOGIN',
    'ROUTE_A_PUSH_MAX_ATTEMPTS',
  ]) {
    delete process.env[key];
  }
  const merged = { ...BASE_ENV, ...overrides };
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined) process.env[key] = value;
  }
}

function clearEnv() {
  for (const key of Object.keys(BASE_ENV)) delete process.env[key];
  delete process.env.ROUTE_A_DEFAULT_OWNER_SUB_LOGIN;
  delete process.env.ROUTE_A_SIGNAL_FEED_ENABLED;
  delete process.env.ROUTE_A_SOURCE_INTAKE_ENABLED;
  delete process.env.ROUTE_A_RETURN_CALLBACK_ENABLED;
  delete process.env.ROUTE_A_RECONCILIATION_ENABLED;
  delete process.env.ROUTE_A_CONTRACT_STATUS;
}

function fixtureStrategy(overrides: Record<string, any> = {}) {
  return {
    id: '3f1c9f1e-1111-4222-8333-444455556666',
    name: 'NIFTY Short Straddle',
    description: 'Sell ATM CE + PE intraday',
    family: 'SHORT_STRADDLE',
    category: 'INTRADAY',
    version: '1.0.0',
    riskProfile: 'MEDIUM',
    objective: 'INCOME',
    tags: ['NIFTY', 'MASTER'],
    status: 'READY',
    creationMode: 'MANUAL',
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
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
      type: 'TARGET_PERCENT', enabled: true, value: 30, percentage: 50,
      trailingActivation: 10, trailDistance: 5, partialExit: [{ percentage: 50, target: 25 }],
      timeExit: 0, target: 'ENTIRE_PORTFOLIO', targetLegIds: [], parameters: {},
    },
    stopLossConfig: {
      type: 'COMBINED_PREMIUM', enabled: true, value: 1500, initialStop: 1500, trailingStop: 0,
      timeBasedStop: 0, adaptiveStop: false, conditionalStop: null, emergencyStop: 2500, parameters: {},
    },
    portfolioRules: {
      maxMargin: 100000, maxCapital: 50000, maxDelta: 250, maxGamma: 0, maxVega: 0, maxTheta: 0,
      maxTrades: 5, maxPositions: 2, maxCorrelation: 0, circuitBreaker: 10, strategyDisableRules: null,
    },
    adjustments: [],
    legs: [
      {
        id: 'leg-1', legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0,
        expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
      {
        id: 'leg-2', legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0,
        expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
    ],
    ...overrides,
  };
}

function fixtureTemplate() {
  return {
    templateCode: 'MANUAL-NIFTY-STRADDLE-001',
    riskConfig: {
      overallStopLoss: 1500,
      overallTarget: 500,
      maxLots: 5,
      maxOpenPositions: 2,
      maxCapital: 50000,
      quantityMultiplier: 1,
      allowedInstruments: ['NIFTY'],
      executionPolicy: { defaultOrderType: 'MARKET' },
    },
  };
}

function makeFakeDb(strategy: any, opts: { approvalStatus?: string | null; mapping?: any | null; template?: any } = {}) {
  const approvals: any[] = [];
  const legs = strategy.legs ?? [];
  const safety = deriveDefaultSafetyConfig(strategy, legs, strategy.id);
  const configHash = computeStrategyTestingHash(strategy, legs, safety);
  if (opts.approvalStatus !== null) {
    approvals.push({
      id: 'approval-1',
      strategyId: strategy.id,
      configHash,
      releaseStatus: opts.approvalStatus ?? 'LIVE_APPROVED',
      releaseApprovedAt: new Date('2027-01-01T09:00:00.000Z'),
      updatedAt: new Date('2027-01-01T09:00:00.000Z'),
      createdAt: new Date('2027-01-01T09:00:00.000Z'),
    });
  }
  const mappings = new Map<string, any>();
  if (opts.mapping) mappings.set(strategy.id, { ...opts.mapping });
  const outbox = new Map<string, any>();
  const outboxKey = (strategyId: string, sha: string, op: string) => `${strategyId}|${sha}|${op}`;
  let outboxSeq = 0;

  const db: any = {
    strategy: {
      findUnique: vi.fn(async ({ where }: any) => (where.id === strategy.id ? { ...strategy, legs } : null)),
    },
    strategyRuleTemplate: {
      findFirst: vi.fn(async () => opts.template === undefined ? fixtureTemplate() : opts.template),
    },
    strategyTestingSafetyConfig: { findUnique: vi.fn(async () => null) },
    strategyReleaseApproval: {
      findFirst: vi.fn(async ({ where }: any) =>
        approvals.filter((a) => a.strategyId === where.strategyId && a.configHash === where.configHash).slice(-1)[0] ?? null,
      ),
    },
    routeAStrategyMapping: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.strategyId) return mappings.get(where.strategyId) ?? null;
        return null;
      }),
      findMany: vi.fn(async () => Array.from(mappings.values())),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: 'map-1', canonicalStrategyId: null, ...data };
        mappings.set(data.strategyId, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = { ...(mappings.get(where.strategyId) || {}), ...data };
        mappings.set(where.strategyId, row);
        return row;
      }),
    },
    routeACanonicalPushOutbox: {
      findMany: vi.fn(async () => Array.from(outbox.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())),
      findUnique: vi.fn(async ({ where }: any) => {
        const k = where.strategyId_definitionSha256_operation;
        if (k) return outbox.get(outboxKey(k.strategyId, k.definitionSha256, k.operation)) ?? null;
        if (where.id) return Array.from(outbox.values()).find((r) => r.id === where.id) ?? null;
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        outboxSeq += 1;
        const row = {
          id: `outbox-${outboxSeq}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        outbox.set(outboxKey(data.strategyId, data.definitionSha256, data.operation), row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = Array.from(outbox.values()).find((r) => r.id === where.id);
        if (!row) throw new Error('outbox row not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const row = Array.from(outbox.values()).find((r) => r.id === where.id);
        if (!row) return { count: 0 };
        if (where.status && row.status !== where.status) return { count: 0 };
        Object.assign(row, data, { updatedAt: new Date() });
        return { count: 1 };
      }),
    },
    __configHash: configHash,
    __mappings: mappings,
    __outbox: outbox,
    __approvals: approvals,
  };
  return db;
}

function listen(handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void) {
  return new Promise<{ url: string; close: () => Promise<void>; requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }> }>((resolve) => {
    const requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }> = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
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

afterEach(() => {
  clearEnv();
  vi.unstubAllGlobals();
});

describe('Route A shared service auth signer', () => {
  it('produces the exact canonical HMAC headers and remains compatible with buildKuberAlphaServiceHeaders', () => {
    const env = { KUBER_ALPHA_SERVICE_SECRET: 'secret-1', KUBER_ALPHA_SERVICE_ID: 'strategy-factory' };
    const headers = buildServiceAuthHeaders({
      method: 'post',
      path: '/api/v2/strategy-factory/strategies',
      rawBody: '{"a":1}',
      secret: 'secret-1',
      serviceId: 'strategy-factory',
      nowMs: 1_700_000_000_000,
      nonce: 'fixed-nonce',
    });
    expect(headers['X-Service-Id']).toBe('strategy-factory');
    expect(headers['X-Service-Timestamp']).toBe('1700000000');
    expect(headers['X-Service-Nonce']).toBe('fixed-nonce');
    const expected = buildServiceAuthSignature({
      method: 'POST',
      path: '/api/v2/strategy-factory/strategies',
      rawBody: '{"a":1}',
      timestamp: '1700000000',
      nonce: 'fixed-nonce',
      secret: 'secret-1',
    });
    expect(headers['X-Service-Signature']).toBe(expected);
    expect(headers['X-Service-Signature']).toMatch(/^[0-9a-f]{64}$/);

    const legacy = buildKuberAlphaServiceHeaders(env as any, 'POST', '/api/v2/strategy-factory/strategies', '{"a":1}', 1_700_000_000_000)!;
    expect(legacy['X-Service-Id']).toBe('strategy-factory');
    expect(legacy['X-Service-Timestamp']).toBe('1700000000');
    expect(legacy['X-Service-Signature']).toHaveLength(64);
    expect(buildKuberAlphaServiceHeaders({} as any, 'GET', '/x', '')).toBeNull();
    expect(buildKuberAlphaServiceHeadersFromEnv({} as any, 'GET', '/x', '')).toBeNull();
  });

  it('StrategySyncService legacy helper still behaves identically', () => {
    const headers = buildKuberAlphaServiceHeaders(
      { KUBER_ALPHA_SERVICE_SECRET: 'secret-1', KUBER_ALPHA_SERVICE_ID: 'strategy-factory' } as any,
      'POST',
      '/api/v1/strategy-imports',
      '{"x":2}',
      1_700_000_000_000,
    )!;
    expect(headers['X-Service-Id']).toBe('strategy-factory');
    expect(headers['X-Service-Timestamp']).toBe('1700000000');
    expect(headers['X-Service-Signature']).toMatch(/^[0-9a-f]{64}$/);
    // Legacy service still constructible with minimal prisma
    expect(new StrategySyncService({} as any)).toBeTruthy();
  });
});

describe('Route A config and safety flags', () => {
  it('defaults all Route A flags OFF and validates with no errors', () => {
    const cfg = loadRouteAConfig({} as any);
    expect(cfg.canonicalPushEnabled).toBe(false);
    expect(cfg.signalFeedEnabled).toBe(false);
    expect(cfg.sourceIntakeEnabled).toBe(false);
    expect(cfg.returnCallbackEnabled).toBe(false);
    expect(cfg.reconciliationEnabled).toBe(false);
    expect(cfg.environment).toBe('DISABLED');
    expect(validateRouteAConfig({} as any)).toEqual([]);
    expect(toPublicRouteAConfig(cfg).hasServiceSecret).toBe(false);
  });

  it('requires PAPER env, non-production, HTTPS/loopback base URL and service secret when enabled', () => {
    const enabled = {
      ROUTE_A_CANONICAL_PUSH_ENABLED: 'true',
      ROUTE_A_ENV: 'PAPER',
      ROUTE_A_PAPER_ONLY: 'true',
      KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
      KUBER_ALPHA_SERVICE_SECRET: 'secret-1',
      KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
    };
    expect(validateRouteAConfig({ ...enabled, NODE_ENV: 'production' } as any).join(' ')).toContain('ROUTE_A_PRODUCTION_FORBIDDEN');
    expect(validateRouteAConfig({ ...enabled, ROUTE_A_ENV: 'DISABLED' } as any).join(' ')).toContain('ROUTE_A_ENV_PAPER_REQUIRED');
    expect(validateRouteAConfig({ ...enabled, ROUTE_A_PAPER_ONLY: 'false' } as any).join(' ')).toContain('ROUTE_A_PAPER_ONLY_REQUIRED');
    expect(validateRouteAConfig({ ...enabled, KUBER_ALPHA_BASE_URL: 'http://192.168.1.10:5002' } as any).join(' ')).toContain('ROUTE_A_HTTPS_REQUIRED');
    expect(validateRouteAConfig({ ...enabled, KUBER_ALPHA_SERVICE_SECRET: '' } as any).join(' ')).toContain('KUBER_ALPHA_SERVICE_SECRET_REQUIRED');
    expect(validateRouteAConfig({ ...enabled, KUBER_ALPHA_SERVICE_ID: 'other' } as any).join(' ')).toContain('ROUTE_A_SERVICE_ID_INVALID');
    expect(validateRouteAConfig({ ...enabled, ROUTE_A_DEFAULT_OWNER_SUB_LOGIN: 'bad' } as any).join(' ')).toContain('ROUTE_A_DEFAULT_OWNER_SUB_LOGIN_INVALID');
    expect(validateRouteAConfig(enabled as any)).toEqual([]);
    expect(() => assertRouteAConfigOrThrow({ ...enabled, NODE_ENV: 'production' } as any)).toThrow(/ROUTE_A_PRODUCTION_FORBIDDEN/);
    expect(() => assertRouteAConfigOrThrow(enabled as any)).not.toThrow();
    const pub = toPublicRouteAConfig(loadRouteAConfig(enabled as any));
    expect(pub.hasServiceSecret).toBe(true);
    expect(JSON.stringify(pub)).not.toContain('secret-1');
  });

  it('accepts all implemented Route A flags and requires signal feed for reconciliation', () => {
    const base = {
      ROUTE_A_ENV: 'PAPER',
      ROUTE_A_PAPER_ONLY: 'true',
      KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
      KUBER_ALPHA_SERVICE_SECRET: 'secret-1',
      KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
    };
    expect(validateRouteAConfig({ ...base, ROUTE_A_SIGNAL_FEED_ENABLED: 'true' } as any)).toEqual([]);
    expect(validateRouteAConfig({ ...base, ROUTE_A_SOURCE_INTAKE_ENABLED: 'true' } as any)).toEqual([]);
    expect(validateRouteAConfig({ ...base, ROUTE_A_RETURN_CALLBACK_ENABLED: 'true' } as any)).toEqual([]);
    expect(validateRouteAConfig({ ...base, ROUTE_A_RECONCILIATION_ENABLED: 'true' } as any).join(' '))
      .toContain('ROUTE_A_RECONCILIATION_REQUIRES_SIGNAL_FEED');
    expect(validateRouteAConfig({
      ...base,
      ROUTE_A_SIGNAL_FEED_ENABLED: 'true',
      ROUTE_A_RECONCILIATION_ENABLED: 'true',
      ROUTE_A_RETURN_CALLBACK_ENABLED: 'true',
      ROUTE_A_SOURCE_INTAKE_ENABLED: 'true',
      ROUTE_A_CANONICAL_PUSH_ENABLED: 'true',
    } as any)).toEqual([]);
  });

  it('normalizes and validates ownerSubLogin and externalStrategyId', () => {
    expect(isValidOwnerSubLogin('k01-01')).toBe(true);
    expect(normalizeOwnerSubLogin(' k01-01 ')).toBe('K01-01');
    expect(isValidOwnerSubLogin('K1-01')).toBe(false);
    expect(isValidOwnerSubLogin('K01-1')).toBe(false);
    expect(buildExternalStrategyId('abc')).toBe('SF-STRAT-abc');
  });
});

describe('Route A S6 payload builder and approval mapping', () => {
  it('maps SF release status to S6 approvalStatus', () => {
    expect(mapReleaseStatusToRouteAApprovalStatus('LIVE_APPROVED')).toBe('APPROVED');
    expect(mapReleaseStatusToRouteAApprovalStatus('PAPER_APPROVED')).toBe('APPROVED');
    expect(mapReleaseStatusToRouteAApprovalStatus('TESTING')).toBe('PENDING');
    expect(mapReleaseStatusToRouteAApprovalStatus('BLOCKED')).toBe('REJECTED');
    expect(mapReleaseStatusToRouteAApprovalStatus(null)).toBe('PENDING');
  });

  it('resolves the current config hash and latest approval without creating rows', async () => {
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy);
    const ctx = await resolveRouteAApprovalContext(db, strategy.id);
    expect(ctx).not.toBeNull();
    expect(ctx!.configHash).toBe(db.__configHash);
    expect(ctx!.approvalStatus).toBe('APPROVED');
    expect(ctx!.approvalEvidenceRef).toContain('sf-release-approval:approval-1:');
    expect(db.__approvals).toHaveLength(1);
    expect(ctx!.effectiveFromUtc).toBe('2027-01-01T09:00:00.000Z');
  });

  it('builds the strict S6 push payload with exact root keys and hashes', () => {
    const definition = { strategyId: 's1', legs: [{ legNumber: 1, action: 'SELL' }], nested: { b: 2, a: 1 } };
    const built = buildRouteACanonicalPushPayload({
      externalStrategyId: 'SF-STRAT-s1',
      ownerSubLogin: 'K01-01',
      sourceId: 'SRC-1',
      approvalStatus: 'APPROVED',
      approvalEvidenceRef: 'sf-release-approval:a:123456789012',
      definition,
      strategyName: 'Strategy 1',
      version: '1.0.0',
      effectiveFromUtc: '2027-01-01T09:00:00.000Z',
      notes: 'paper test',
    });
    expect(Object.keys(built.payload).sort()).toEqual([
      'approvalEvidenceRef',
      'approvalStatus',
      'canonicalDefinition',
      'definitionSha256',
      'effectiveFromUtc',
      'externalStrategyId',
      'name',
      'notes',
      'originModule',
      'ownerSubLogin',
      'sourceId',
      'version',
    ]);
    expect(built.definitionSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(built.payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(built.fingerprint).toBe(
      computeRouteAFingerprint('1.0.0', built.definitionSha256, canonicalJson(definition)),
    );
    // deterministic fingerprint independent of input object key order
    const rebuilt = buildRouteACanonicalPushPayload({
      externalStrategyId: 'SF-STRAT-s1',
      ownerSubLogin: 'K01-01',
      approvalStatus: 'APPROVED',
      definition: { nested: { a: 1, b: 2 }, legs: [{ action: 'SELL', legNumber: 1 }], strategyId: 's1' },
      strategyName: 'Strategy 1',
      version: '1.0.0',
      effectiveFromUtc: '2027-01-01T09:00:00.000Z',
    });
    expect(rebuilt.fingerprint).toBe(built.fingerprint);
    expect(rebuilt.payload.sourceId).toBeUndefined();
    expect(rebuilt.payload.approvalEvidenceRef).toBeUndefined();
    expect(rebuilt.payload.notes).toBeUndefined();
  });

  it('classifies S6 HTTP statuses and computes capped backoff', () => {
    expect(classifyS6HttpStatus(200)).toBe('SUCCESS');
    expect(classifyS6HttpStatus(409)).toBe('PERMANENT');
    expect(classifyS6HttpStatus(401)).toBe('PERMANENT');
    expect(classifyS6HttpStatus(422)).toBe('PERMANENT');
    expect(classifyS6HttpStatus(429)).toBe('RETRYABLE');
    expect(classifyS6HttpStatus(503)).toBe('RETRYABLE');
    expect(routeAPushBackoffSeconds(1)).toBe(2);
    expect(routeAPushBackoffSeconds(20)).toBe(300);
  });
});

describe('Route A mapping and canonical push enqueue', () => {
  it('validates ownerSubLogin, prevents externalStrategyId change after canonical mapping, and sets mapping', async () => {
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy);
    const service = new RouteACanonicalPushService(db as any);
    await expect(service.upsertMapping(strategy.id, { ownerSubLogin: 'bad' })).rejects.toThrow();
    const mapping = await service.upsertMapping(strategy.id, { ownerSubLogin: 'k01-01', sourceId: 'SRC-1' });
    expect(mapping.ownerSubLogin).toBe('K01-01');
    expect(mapping.externalStrategyId).toBe(`SF-STRAT-${strategy.id}`);
    db.__mappings.get(strategy.id).canonicalStrategyId = 'STR-000001-K01-01';
    await expect(
      service.upsertMapping(strategy.id, { ownerSubLogin: 'K01-01', externalStrategyId: 'SF-STRAT-OTHER' }),
    ).rejects.toThrow(/externalStrategyId cannot change/);
  });

  it('requires the canonical push flag and approved+mapped strategy before enqueue', async () => {
    const strategy = fixtureStrategy();
    clearEnv();
    const db = makeFakeDb(strategy);
    let service = new RouteACanonicalPushService(db as any);
    await expect(service.enqueueStrategy(strategy.id)).rejects.toBeInstanceOf(ServiceUnavailableException);

    setEnv();
    service = new RouteACanonicalPushService(db as any);
    // No mapping and no default owner -> conflict
    await expect(service.enqueueStrategy(strategy.id)).rejects.toBeInstanceOf(ConflictException);

    // Add mapping but set approval TESTING -> conflict
    db.__mappings.set(strategy.id, { id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`, ownerSubLogin: 'K01-01', canonicalStrategyId: null });
    db.__approvals.length = 0;
    db.__approvals.push({ id: 'approval-1', strategyId: strategy.id, configHash: db.__configHash, releaseStatus: 'TESTING' });
    await expect(service.enqueueStrategy(strategy.id)).rejects.toMatchObject({ response: { error: 'ROUTE_A_APPROVAL_REQUIRED' } });
  });

  it('enqueues approved+mapped strategy once and is idempotent for the same definition', async () => {
    const strategy = fixtureStrategy();
    setEnv();
    const db = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', sourceId: 'SRC-1', canonicalStrategyId: null,
      },
    });
    const service = new RouteACanonicalPushService(db as any);
    const first = await service.enqueueStrategy(strategy.id, { notes: 'paper test' });
    expect(first.status).toBe('PENDING');
    expect(first.operation).toBe('POST');
    expect(first.payload.externalStrategyId).toBe(`SF-STRAT-${strategy.id}`);
    expect(first.payload.approvalStatus).toBe('APPROVED');
    expect(first.payload.ownerSubLogin).toBe('K01-01');
    expect(first.payload.sourceId).toBe('SRC-1');
    expect(first.payload.definitionSha256).toMatch(/^[0-9a-f]{64}$/);
    const second = await service.enqueueStrategy(strategy.id, { notes: 'paper test' });
    expect(second.id).toBe(first.id);
    expect(db.__outbox.size).toBe(1);

    // Once a canonical id exists, a subsequent push uses PUT.
    db.__mappings.get(strategy.id).canonicalStrategyId = 'STR-000001-K01-01';
    const third = await service.enqueueStrategy(strategy.id);
    expect(third.operation).toBe('PUT');
    expect(third.payload.version).toBe('1.0.0');
    expect(db.__outbox.size).toBe(2);
  });

  it('uses ROUTE_A_DEFAULT_OWNER_SUB_LOGIN to create mapping when default is configured', async () => {
    const strategy = fixtureStrategy();
    setEnv({ ROUTE_A_DEFAULT_OWNER_SUB_LOGIN: 'K02-03' });
    const db = makeFakeDb(strategy);
    const service = new RouteACanonicalPushService(db as any);
    const row = await service.enqueueStrategy(strategy.id);
    expect(row.status).toBe('PENDING');
    expect(db.__mappings.get(strategy.id).ownerSubLogin).toBe('K02-03');
  });
});

describe('Route A canonical push HTTP client, status and worker', () => {
  it('keeps canonicalStrategyId immutable and owner-consistent across mapping, ACK and refresh', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', canonicalStrategyId: 'STR-000001-K01-01', configVersion: 1,
      },
    });
    const service = new RouteACanonicalPushService(db as any);
    // Owner change after canonical ID assignment must be rejected.
    await expect(service.upsertMapping(strategy.id, { ownerSubLogin: 'K02-02' }))
      .rejects.toMatchObject({ response: { error: 'ROUTE_A_OWNER_IMMUTABLE_AFTER_CANONICAL' } });
    // Canonical ID cannot change to another value for the same strategy.
    await db.routeACanonicalPushOutbox.create({
      data: {
        id: 'push-existing', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        operation: 'PUT', definitionVersion: strategy.version, definitionSha256: 'sha',
        fingerprint: 'fp', payload: {}, payloadHash: 'ph', status: 'PENDING', attempts: 0, nextAttemptAt: new Date(),
      },
    });
    const changed = await listen((_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true, ack: 'ACCEPTED', canonicalStrategyId: 'STR-000002-K01-01', configVersion: 2,
        status: 'REGISTERED_INACTIVE', externalStrategyId: `SF-STRAT-${strategy.id}`, version: strategy.version,
      }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: changed.url });
      const summary = await service.processPending(10);
      expect(summary.rejected).toBe(1);
      const row = db.__outbox.get(Array.from(db.__outbox.keys())[0]) as any;
      expect(row.status).toBe('ACK_REJECTED');
      expect(row.reasonCode).toBe('ROUTE_A_CANONICAL_ID_IMMUTABLE');
      expect(db.__mappings.get(strategy.id).canonicalStrategyId).toBe('STR-000001-K01-01');
    } finally {
      await changed.close();
    }
    // Owner suffix mismatch on refresh is rejected.
    const wrongOwner = await listen((_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, found: true, canonicalStrategyId: 'STR-000001-K02-02' }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: wrongOwner.url });
      await expect(service.refreshStatus(strategy.id)).rejects.toMatchObject({
        response: { error: 'ROUTE_A_CANONICAL_ID_IMMUTABLE' },
      });
    } finally {
      await wrongOwner.close();
    }
  });

  it('rejects invalid or owner-mismatched canonicalStrategyId in ACK fail-closed without storing it', async () => {
    setEnv();
    for (const [incoming, expectedCode] of [
      ['NOT-A-CANONICAL-ID', 'ROUTE_A_CANONICAL_ID_INVALID'],
      ['STR-000001-K02-02', 'ROUTE_A_CANONICAL_ID_OWNER_MISMATCH'],
    ] as const) {
      const strategy = fixtureStrategy();
      const db = makeFakeDb(strategy, {
        mapping: {
          id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
          ownerSubLogin: 'K01-01', canonicalStrategyId: null, configVersion: 1,
        },
      });
      const service = new RouteACanonicalPushService(db as any);
      await service.enqueueStrategy(strategy.id);
      const fake = await listen((_req, _body, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true, ack: 'ACCEPTED', canonicalStrategyId: incoming, configVersion: 2,
          status: 'REGISTERED_INACTIVE', externalStrategyId: `SF-STRAT-${strategy.id}`, version: strategy.version,
        }));
      });
      try {
        setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
        const summary = await service.processPending(10);
        expect(summary.rejected, incoming).toBe(1);
        const row = db.__outbox.get(Array.from(db.__outbox.keys())[0]) as any;
        expect(row.status).toBe('ACK_REJECTED');
        expect(row.reasonCode).toBe(expectedCode);
        expect(row.canonicalStrategyId).toBeNull();
        expect(db.__mappings.get(strategy.id).canonicalStrategyId).toBeNull();
        expect(db.__mappings.get(strategy.id).lastErrorCode).toBe(expectedCode);
      } finally {
        await fake.close();
      }
    }
  });

  it('POSTs approved payload with signed headers, maps ACK ACCEPTED to SENT and stores canonical mapping', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', canonicalStrategyId: null,
      },
    });
    const service = new RouteACanonicalPushService(db as any);
    await service.enqueueStrategy(strategy.id);

    const fake = await listen((req, body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        correlationId: 'corr-1',
        ack: 'ACCEPTED',
        reasonCode: 'REGISTERED_INACTIVE',
        message: 'Approved strategy registered as REGISTERED_INACTIVE; no activation/deployment/order was performed.',
        canonicalStrategyId: 'STR-000001-K01-01',
        externalStrategyId: `SF-STRAT-${strategy.id}`,
        version: '1.0.0',
        status: 'REGISTERED_INACTIVE',
        configVersion: 1,
        idempotentReplay: false,
        reasons: ['REGISTERED_INACTIVE'],
      }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const summary = await service.processPending(10);
      expect(summary).toMatchObject({ processed: 1, sent: 1, failed: 0, rejected: 0 });
      expect(fake.requests).toHaveLength(1);
      const req = fake.requests[0];
      expect(req.method).toBe('POST');
      expect(req.url).toBe('/api/v2/strategy-factory/strategies');
      expect(req.headers['x-service-id']).toBe('strategy-factory');
      expect(req.headers['x-service-signature']).toMatch(/^[0-9a-f]{64}$/);
      expect(req.headers['idempotency-key']).toMatch(/^route-a-push-/);
      const expectedSig = buildServiceAuthSignature({
        method: 'POST',
        path: '/api/v2/strategy-factory/strategies',
        rawBody: req.body,
        timestamp: String(req.headers['x-service-timestamp']),
        nonce: String(req.headers['x-service-nonce']),
        secret: 'test-secret-value',
      });
      expect(req.headers['x-service-signature']).toBe(expectedSig);
      const sent = db.__outbox.get(Array.from(db.__outbox.keys())[0]);
      expect(sent.status).toBe('SENT');
      expect(sent.ack).toBe('ACCEPTED');
      expect(sent.canonicalStrategyId).toBe('STR-000001-K01-01');
      const mapping = db.__mappings.get(strategy.id);
      expect(mapping.canonicalStrategyId).toBe('STR-000001-K01-01');
      expect(mapping.configVersion).toBe(1);
      expect(mapping.kuberStrategyStatus).toBe('REGISTERED_INACTIVE');
      expect(mapping.lastPushedVersion).toBe('1.0.0');
    } finally {
      await fake.close();
    }
  });

  it('uses PUT for version updates and handles idempotent replay ACK', async () => {
    setEnv();
    const strategy = fixtureStrategy({ version: '1.0.1' });
    const db = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', canonicalStrategyId: 'STR-000001-K01-01', configVersion: 1,
      },
    });
    const service = new RouteACanonicalPushService(db as any);
    await service.enqueueStrategy(strategy.id);
    const fake = await listen((req, body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true, ack: 'ACCEPTED', reasonCode: 'IDEMPOTENT_REPLAY', canonicalStrategyId: 'STR-000001-K01-01',
        externalStrategyId: `SF-STRAT-${strategy.id}`, version: '1.0.1', status: 'REGISTERED_INACTIVE', configVersion: 2,
        idempotentReplay: true, reasons: ['IDEMPOTENT_REPLAY'],
      }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const summary = await service.processPending(10);
      expect(summary.sent).toBe(1);
      expect(fake.requests[0].method).toBe('PUT');
      expect(fake.requests[0].url).toBe(`/api/v2/strategy-factory/strategies/SF-STRAT-${strategy.id}`);
      const row: any = Array.from(db.__outbox.values())[0];
      expect(row.idempotentReplay).toBe(true);
      expect(row.configVersion).toBe(2);
      expect(row.status).toBe('SENT');
    } finally {
      await fake.close();
    }
  });

  it('handles ACK PENDING, ACK REJECTED, permanent HTTP errors and retryable failures', async () => {
    setEnv();
    const strategy = fixtureStrategy();

    // ACK PENDING
    const db1 = makeFakeDb(strategy, { mapping: { id: 'm', strategyId: strategy.id, externalStrategyId: 'SF-STRAT-x', ownerSubLogin: 'K01-01', canonicalStrategyId: null } });
    const s1 = new RouteACanonicalPushService(db1 as any);
    await s1.enqueueStrategy(strategy.id);
    const pending = await listen((_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, ack: 'PENDING', reasonCode: 'FACTORY_APPROVAL_PENDING', message: 'pending' }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: pending.url });
      const sum = await s1.processPending(10);
      expect(sum.pendingAck).toBe(1);
      expect((Array.from(db1.__outbox.values())[0] as any).status).toBe('ACK_PENDING');
    } finally { await pending.close(); }

    // ACK REJECTED
    const db2 = makeFakeDb(strategy, { mapping: { id: 'm', strategyId: strategy.id, externalStrategyId: 'SF-STRAT-x', ownerSubLogin: 'K01-01', canonicalStrategyId: null } });
    const s2 = new RouteACanonicalPushService(db2 as any);
    await s2.enqueueStrategy(strategy.id);
    const rejected = await listen((_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, ack: 'REJECTED', reasonCode: 'EXTERNAL_VERSION_CONFLICT', message: 'version conflict', canonicalStrategyId: 'STR-000001-K01-01', configVersion: 1 }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: rejected.url });
      const sum = await s2.processPending(10);
      expect(sum.rejected).toBe(1);
      const row = Array.from(db2.__outbox.values())[0] as any;
      expect(row.status).toBe('ACK_REJECTED');
      expect(row.reasonCode).toBe('EXTERNAL_VERSION_CONFLICT');
      expect(db2.__mappings.get(strategy.id).canonicalStrategyId).toBe('STR-000001-K01-01');
    } finally { await rejected.close(); }

    // HTTP 400 permanent
    const db3 = makeFakeDb(strategy, { mapping: { id: 'm', strategyId: strategy.id, externalStrategyId: 'SF-STRAT-x', ownerSubLogin: 'K01-01', canonicalStrategyId: null } });
    const s3 = new RouteACanonicalPushService(db3 as any);
    await s3.enqueueStrategy(strategy.id);
    const bad = await listen((_req, _body, res) => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, code: 'STRATEGY_FACTORY_SCHEMA_INVALID', message: 'bad schema', error: { code: 'STRATEGY_FACTORY_SCHEMA_INVALID', message: 'bad schema' } }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: bad.url });
      const sum = await s3.processPending(10);
      expect(sum.rejected).toBe(1);
      const row = Array.from(db3.__outbox.values())[0] as any;
      expect(row.status).toBe('ACK_REJECTED');
      expect(row.reasonCode).toBe('STRATEGY_FACTORY_SCHEMA_INVALID');
      expect(row.attempts).toBe(1);
    } finally { await bad.close(); }

    // HTTP 503 retryable then dead-letter on second attempt (max attempts = 2)
    const db4 = makeFakeDb(strategy, { mapping: { id: 'm', strategyId: strategy.id, externalStrategyId: 'SF-STRAT-x', ownerSubLogin: 'K01-01', canonicalStrategyId: null } });
    const s4 = new RouteACanonicalPushService(db4 as any);
    await s4.enqueueStrategy(strategy.id);
    const unavailable = await listen((_req, _body, res) => {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, code: 'STRATEGY_FACTORY_PUSH_DISABLED', message: 'disabled' }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: unavailable.url });
      const first = await s4.processPending(10);
      expect(first.failed).toBe(1);
      let row = Array.from(db4.__outbox.values())[0] as any;
      expect(row.status).toBe('FAILED');
      expect(row.lastErrorCode).toBe('STRATEGY_FACTORY_PUSH_DISABLED');
      row.nextAttemptAt = new Date(Date.now() - 1000);
      const second = await s4.processPending(10);
      expect(second.deadLetter).toBe(1);
      row = Array.from(db4.__outbox.values())[0] as any;
      expect(row.status).toBe('DEAD_LETTER');
      expect(row.attempts).toBe(2);
    } finally { await unavailable.close(); }
  });

  it('refreshes canonical status with signed GET (query excluded from signature) and updates mapping', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', canonicalStrategyId: null,
      },
    });
    const service = new RouteACanonicalPushService(db as any);
    const fake = await listen((req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true, found: true, externalStrategyId: `SF-STRAT-${strategy.id}`, ownerSubLogin: 'K01-01',
        canonicalStrategyId: 'STR-000009-K01-01', externalStrategyVersion: '1.0.1', configVersion: 3,
        strategyStatus: 'REGISTERED_INACTIVE', mapStatus: 'ACTIVE', fingerprint: 'fp-1', customerId: 'CUST-1',
        updatedAtUtc: '2027-01-01T10:00:00.000Z', correlationId: 'c-status',
      }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const out = await service.refreshStatus(strategy.id);
      expect(out.remoteStatus.found).toBe(true);
      const req = fake.requests[0];
      expect(req.method).toBe('GET');
      expect(req.url).toBe(`/api/v2/strategy-factory/strategies/SF-STRAT-${strategy.id}/status?ownerSubLogin=K01-01`);
      const expectedSig = buildServiceAuthSignature({
        method: 'GET',
        path: `/api/v2/strategy-factory/strategies/SF-STRAT-${strategy.id}/status`,
        rawBody: '',
        timestamp: String(req.headers['x-service-timestamp']),
        nonce: String(req.headers['x-service-nonce']),
        secret: 'test-secret-value',
      });
      expect(req.headers['x-service-signature']).toBe(expectedSig);
      const mapping = db.__mappings.get(strategy.id);
      expect(mapping.canonicalStrategyId).toBe('STR-000009-K01-01');
      expect(mapping.configVersion).toBe(3);
      expect(mapping.kuberStrategyStatus).toBe('REGISTERED_INACTIVE');
      expect(mapping.kuberFingerprint).toBe('fp-1');
    } finally {
      await fake.close();
    }
  });

  it('automatically reconciles ACK_PENDING outbox rows from signed remote status (audit residual fix)', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', canonicalStrategyId: null,
      },
    });
    const service = new RouteACanonicalPushService(db as any);
    await service.enqueueStrategy(strategy.id);
    const row = Array.from(db.__outbox.values())[0] as any;
    row.status = 'ACK_PENDING';
    row.ack = 'PENDING';

    const found = await listen((req, _body, res) => {
      if (req.method === 'GET' && String(req.url).includes('/status')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true, found: true, externalStrategyId: `SF-STRAT-${strategy.id}`,
          ownerSubLogin: 'K01-01', canonicalStrategyId: 'STR-000009-K01-01',
          externalStrategyVersion: '1.0.0', configVersion: 1,
          strategyStatus: 'REGISTERED_INACTIVE', mapStatus: 'ACTIVE', fingerprint: 'fp-1',
        }));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: found.url });
      const out = await service.reconcileAckPending(10);
      expect(out).toMatchObject({ checked: 1, reconciled: 1, pending: 0, failed: 0 });
      expect(row.status).toBe('SENT');
      expect(row.ack).toBe('ACCEPTED');
      expect(row.canonicalStrategyId).toBe('STR-000009-K01-01');
      expect(row.reasonCode).toBe('RECONCILED_REMOTE_STATUS');
      expect(db.__mappings.get(strategy.id).canonicalStrategyId).toBe('STR-000009-K01-01');
    } finally {
      await found.close();
    }

    // Remote not-found leaves the row ACK_PENDING for a later retry.
    const db2 = makeFakeDb(strategy, {
      mapping: {
        id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`,
        ownerSubLogin: 'K01-01', canonicalStrategyId: null,
      },
    });
    const service2 = new RouteACanonicalPushService(db2 as any);
    await service2.enqueueStrategy(strategy.id);
    const row2 = Array.from(db2.__outbox.values())[0] as any;
    row2.status = 'ACK_PENDING';
    const notFound = await listen((_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, found: false }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: notFound.url });
      const out = await service2.reconcileAckPending(10);
      expect(out).toMatchObject({ checked: 1, reconciled: 0, pending: 1, failed: 0 });
      expect(row2.status).toBe('ACK_PENDING');
    } finally {
      await notFound.close();
    }
  });

  it('fails closed on retryOutbox when canonical push flag is OFF (no mutation)', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: { id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`, ownerSubLogin: 'K01-01', canonicalStrategyId: null },
    });
    const service = new RouteACanonicalPushService(db as any);
    const row = await service.enqueueStrategy(strategy.id);
    const stored = Array.from(db.__outbox.values())[0] as any;
    stored.status = 'ACK_REJECTED';
    setEnv({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'false' });
    await expect(service.retryOutbox(row.id)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((Array.from(db.__outbox.values())[0] as any).status).toBe('ACK_REJECTED');
  });

  it('getStatus summary uses groupBy counts and reconcile candidates use DB count when rows are truncated', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: { id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`, ownerSubLogin: 'K01-01', canonicalStrategyId: null },
    });
    // Recent row list intentionally empty/small; counts must still reflect full tables.
    db.routeACanonicalPushOutbox.findMany = vi.fn(async () => []);
    db.routeACanonicalPushOutbox.groupBy = vi.fn(async () => [
      { status: 'PENDING', _count: { _all: 2 } },
      { status: 'FAILED', _count: { _all: 3 } },
      { status: 'DEAD_LETTER', _count: { _all: 7 } },
      { status: 'ACK_PENDING', _count: { _all: 1 } },
      { status: 'ACK_REJECTED', _count: { _all: 4 } },
      { status: 'SENT', _count: { _all: 5 } },
      { status: 'PROCESSING', _count: { _all: 6 } },
    ]);
    db.routeASignalOutbox = {
      count: vi.fn(async ({ where }: any) => {
        if (where?.status === 'UNKNOWN') return 4;
        if (where?.status === 'FAILED') return 2;
        if (where?.status === 'DEAD_LETTER') return 1;
        if (where?.status === 'ACCEPTED' && 'latestReturnAt' in (where || {})) return 3;
        if (where?.status === 'PENDING_MAIN' && 'latestReturnAt' in (where || {})) return 5;
        return 0;
      }),
    };
    const service = new RouteACanonicalPushService(db as any);
    const status = await service.getStatus(10);
    expect(status.summary).toEqual({
      total: 28, pending: 2, processing: 6, sent: 5, ackPending: 1, ackRejected: 4, failed: 3, deadLetter: 7,
    });
    expect(status.routeA.reconciliation.candidates).toBe(15);
  });

  it('getStatus signal rows expose raw Kuber status (mainStatus / latestStatus) alongside local mapped status', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: { id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`, ownerSubLogin: 'K01-01', canonicalStrategyId: null },
    });
    db.routeASignalOutbox = {
      findMany: vi.fn(async () => [
        {
          id: 'sig-row-raw-1',
          signalId: 'SF-SIG-RAW00001',
          strategyId: strategy.id,
          status: 'ACCEPTED',
          mainStatus: 'CANCELLED',
          latestStatus: 'PARTIALLY_FILLED',
          latestStatusAt: new Date('2027-01-02T05:00:00.000Z'),
          routeARequestId: 'ra-raw-1',
          latestReturnStatus: 'ORDER_PARTIALLY_FILLED',
          latestReturnAt: new Date('2027-01-02T05:00:01.000Z'),
          createdAt: new Date('2027-01-02T04:59:00.000Z'),
          updatedAt: new Date('2027-01-02T05:00:01.000Z'),
        },
        {
          id: 'sig-row-raw-2',
          signalId: 'SF-SIG-RAW00002',
          strategyId: strategy.id,
          status: 'REJECTED',
          mainStatus: 'UNKNOWN_RECONCILIATION_REQUIRED',
          latestStatus: 'UNKNOWN_RECONCILIATION_REQUIRED',
          reasonCode: 'VEGA_TIMEOUT',
          reasonMessage: 'ambiguous venue state',
          createdAt: new Date('2027-01-02T04:58:00.000Z'),
          updatedAt: new Date('2027-01-02T04:58:05.000Z'),
        },
      ]),
    };
    const service = new RouteACanonicalPushService(db as any);
    const status = await service.getStatus(25);
    expect(status.routeA.signals.recent).toHaveLength(2);
    expect(status.routeA.signals.recent[0]).toMatchObject({
      signalId: 'SF-SIG-RAW00001',
      status: 'ACCEPTED',
      mainStatus: 'CANCELLED',
      latestStatus: 'PARTIALLY_FILLED',
    });
    expect(status.routeA.signals.recent[1]).toMatchObject({
      signalId: 'SF-SIG-RAW00002',
      status: 'REJECTED',
      mainStatus: 'UNKNOWN_RECONCILIATION_REQUIRED',
      latestStatus: 'UNKNOWN_RECONCILIATION_REQUIRED',
      reasonCode: 'VEGA_TIMEOUT',
    });
  });

  it('health check, retryOutbox reset and status read model never expose the service secret', async () => {
    setEnv();
    const strategy = fixtureStrategy();
    const db = makeFakeDb(strategy, {
      mapping: { id: 'map-1', strategyId: strategy.id, externalStrategyId: `SF-STRAT-${strategy.id}`, ownerSubLogin: 'K01-01', canonicalStrategyId: null },
    });
    const service = new RouteACanonicalPushService(db as any);
    const row = await service.enqueueStrategy(strategy.id);
    db.__outbox.get(Array.from(db.__outbox.keys())[0]).status = 'ACK_REJECTED';
    const retried = await service.retryOutbox(row.id);
    expect(retried.status).toBe('PENDING');
    expect(retried.attempts).toBe(0);

    const fake = await listen((_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ service: 'strategy-factory', success: true, pushEnabled: true, canonicalOnly: false, status: 'READY' }));
    });
    try {
      setEnv({ KUBER_ALPHA_BASE_URL: fake.url });
      const health = await service.checkRemoteHealth();
      expect(health.ok).toBe(true);
      expect(health.body.pushEnabled).toBe(true);
      const status = await service.getStatus(50);
      expect(status.config.hasServiceSecret).toBe(true);
      expect(status.configurationErrors).toEqual([]);
      expect(JSON.stringify(status)).not.toContain('test-secret-value');
      expect(status.summary.pending).toBe(1);
    } finally {
      await fake.close();
    }
  });
});
