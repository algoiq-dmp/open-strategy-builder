import { describe, it, expect, vi, afterEach } from 'vitest';
import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  validateRouteASignalRequest,
  ROUTE_A_SIGNAL_MAX_BYTES,
  type RouteASignalRequest,
} from '../modules/route-a/route-a-signal.contract';
import { RouteASignalEligibilityService } from '../modules/route-a/route-a-signal-eligibility.service';
import {
  RouteASignalProducerService,
  signalTypeFromEvaluation,
} from '../modules/route-a/route-a-signal-producer.service';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';
import { computeStrategyTestingHash } from '../modules/strategy-testing/testing-engine';

const STRATEGY_ID = '3f1c9f1e-1111-4222-8333-444455556666';
const EXTERNAL_ID = `SF-STRAT-${STRATEGY_ID}`;
const CANONICAL_ID = 'STR-000001-K01-01';
const SOURCE_ID = 'SRC-1';
const CORRELATION_ID = '11111111-2222-4333-8444-555555555555';

const BASE_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  ROUTE_A_ENV: 'PAPER',
  ROUTE_A_PAPER_ONLY: 'true',
  ROUTE_A_SIGNAL_FEED_ENABLED: 'true',
  ROUTE_A_CANONICAL_PUSH_ENABLED: 'false',
  KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
  KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
  KUBER_ALPHA_SERVICE_SECRET: 'test-secret-value',
  ROUTE_A_SOURCE_IDS: SOURCE_ID,
  ROUTE_A_PAPER_STRATEGY_ALLOWLIST: STRATEGY_ID,
};

function setEnv(overrides: Record<string, string | undefined> = {}) {
  for (const key of [
    'ROUTE_A_ENV', 'ROUTE_A_PAPER_ONLY', 'ROUTE_A_CANONICAL_PUSH_ENABLED', 'ROUTE_A_SIGNAL_FEED_ENABLED',
    'ROUTE_A_SOURCE_INTAKE_ENABLED', 'ROUTE_A_RETURN_CALLBACK_ENABLED', 'ROUTE_A_RECONCILIATION_ENABLED',
    'KUBER_ALPHA_BASE_URL', 'KUBER_ALPHA_SERVICE_ID', 'KUBER_ALPHA_SERVICE_SECRET',
    'ROUTE_A_SOURCE_IDS', 'ROUTE_A_PAPER_STRATEGY_ALLOWLIST', 'ROUTE_A_DEFAULT_OWNER_SUB_LOGIN',
  ]) delete process.env[key];
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    if (value !== undefined) process.env[key] = value;
  }
}

afterEach(() => {
  for (const key of Object.keys(BASE_ENV)) delete process.env[key];
  vi.unstubAllGlobals();
});

function fixtureStrategy(overrides: Record<string, any> = {}) {
  return {
    id: STRATEGY_ID,
    name: 'Route A Test Strategy',
    version: '1.0.0',
    status: 'READY',
    marketSelection: { indices: ['NIFTY'], expiry: ['WEEKLY'] },
    legs: [
      { id: 'leg-1', legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1, enabled: true },
      { id: 'leg-2', legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1, enabled: true },
    ],
    ...overrides,
  };
}

function makeDb(opts: {
  strategy?: any;
  approvalStatus?: string | null;
  mapping?: any | null;
  externalSource?: any | null;
} = {}) {
  const strategy = opts.strategy ?? fixtureStrategy();
  const legs = strategy.legs ?? [];
  const safety = deriveDefaultSafetyConfig(strategy, legs, strategy.id);
  const configHash = computeStrategyTestingHash(strategy, legs, safety);
  const approval =
    opts.approvalStatus === null
      ? null
      : {
          id: 'approval-1',
          strategyId: strategy.id,
          configHash,
          releaseStatus: opts.approvalStatus ?? 'LIVE_APPROVED',
          releaseApprovedAt: new Date('2027-01-01T09:00:00.000Z'),
          updatedAt: new Date('2027-01-01T09:00:00.000Z'),
          createdAt: new Date('2027-01-01T09:00:00.000Z'),
        };
  const mapping = opts.mapping === undefined
    ? {
        id: 'map-1',
        strategyId: strategy.id,
        externalStrategyId: EXTERNAL_ID,
        ownerSubLogin: 'K01-01',
        sourceId: SOURCE_ID,
        canonicalStrategyId: CANONICAL_ID,
        configVersion: 1,
        lastPushedVersion: '1.0.0',
        kuberStrategyStatus: 'REGISTERED_INACTIVE',
      }
    : opts.mapping;
  const outboxRows: any[] = [];
  let seq = 0;

  const db: any = {
    strategy: {
      findUnique: vi.fn(async ({ where }: any) => (where.id === strategy.id ? { ...strategy, legs } : null)),
    },
    strategyTestingSafetyConfig: { findUnique: vi.fn(async () => null) },
    strategyReleaseApproval: { findFirst: vi.fn(async ({ where }: any) => (approval && approval.configHash === where.configHash ? approval : null)) },
    routeAStrategyMapping: {
      findUnique: vi.fn(async ({ where }: any) => (mapping && mapping.strategyId === where.strategyId ? mapping : null)),
    },
    externalSourceConnection: {
      findUnique: vi.fn(async ({ where }: any) => (opts.externalSource && opts.externalSource.id === where.id ? opts.externalSource : null)),
    },
    routeASignalOutbox: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        let rows = outboxRows.slice().reverse();
        const w = where || {};
        if (w.status) rows = rows.filter((r) => r.status === w.status);
        if (w.strategyId) rows = rows.filter((r) => r.strategyId === w.strategyId);
        return rows;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.idempotencyKey) return outboxRows.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null;
        if (where.signalId) return outboxRows.find((r) => r.signalId === where.signalId) ?? null;
        if (where.id) return outboxRows.find((r) => r.id === where.id) ?? null;
        return null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        const or = where?.OR;
        if (Array.isArray(or)) {
          return outboxRows.find((r) => or.some((c: any) => (c.id && r.id === c.id) || (c.signalId && r.signalId === c.signalId))) ?? null;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        seq += 1;
        const row = { id: `sig-outbox-${seq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        outboxRows.push(row);
        return row;
      }),
    },
    __outbox: outboxRows,
    __configHash: configHash,
    __approval: approval,
    __mapping: mapping,
  };
  return db;
}

function validSignal(overrides: Record<string, any> = {}) {
  return {
    signalType: 'ENTRY',
    side: 'BUY',
    exchange: 'NSE',
    segment: 'FO',
    symbol: 'NIFTY',
    token: '44014',
    quantity: 65,
    orderType: 'MARKET',
    product: 'NRML',
    validity: 'DAY',
    price: 0,
    ...overrides,
  };
}

function validRequest(overrides: Record<string, any> = {}): RouteASignalRequest {
  const base: any = {
    schemaVersion: '1.0',
    signalId: 'SF-SIG-test-1',
    idempotencyKey: 'idem-1',
    correlationId: CORRELATION_ID,
    externalStrategyId: EXTERNAL_ID,
    canonicalStrategyId: CANONICAL_ID,
    externalStrategyVersion: '1.0.0',
    configVersion: 1,
    ownerSubLogin: 'K01-01',
    sourceId: SOURCE_ID,
    sourceType: 'AALAP_CALL',
    generatedAtUtc: '2027-01-02T03:45:00.000Z',
    signal: validSignal(),
    strategyContext: { strategyName: 'Route A Test Strategy', signalReason: 'Breakout confirmed', ruleReference: 'r-1' },
    ...overrides,
  };
  return base;
}

function producerInput(overrides: Record<string, any> = {}) {
  return {
    strategyId: STRATEGY_ID,
    sourceId: SOURCE_ID,
    sourceType: 'AALAP_CALL',
    correlationId: CORRELATION_ID,
    generatedAtUtc: '2027-01-02T03:45:00.000Z',
    signal: validSignal(),
    strategyContext: { signalReason: 'Breakout confirmed', ruleReference: 'r-1' },
    ...overrides,
  };
}

describe('Route A signal request contract v1.0', () => {
  it('accepts a valid request and normalises owner/token', () => {
    const result = validateRouteASignalRequest(validRequest({
      ownerSubLogin: 'k01-01',
      signal: validSignal({ token: 44014 }),
    }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.ownerSubLogin).toBe('K01-01');
    expect(result.value.signal.token).toBe('44014');
    expect(result.value.signal.price).toBe(0);
    const normalizedLeadingZeros = validateRouteASignalRequest(validRequest({
      signal: validSignal({ token: '00044014' }),
    }));
    expect(normalizedLeadingZeros.ok).toBe(true);
    if (normalizedLeadingZeros.ok) expect(normalizedLeadingZeros.value.signal.token).toBe('44014');
    expect(Object.keys(result.value).sort()).toEqual([
      'canonicalStrategyId', 'configVersion', 'correlationId', 'externalStrategyId', 'externalStrategyVersion',
      'generatedAtUtc', 'idempotencyKey', 'ownerSubLogin', 'schemaVersion', 'signal', 'signalId', 'sourceId',
      'sourceType', 'strategyContext',
    ]);
    expect(result.bytes).toBeLessThanOrEqual(ROUTE_A_SIGNAL_MAX_BYTES);
  });

  it('rejects unknown root and nested fields, secret/vega/broker fields', () => {
    for (const bad of [
      validRequest({ unexpected: true }),
      validRequest({ signal: validSignal({ unexpected: 1 }) }),
      validRequest({ strategyContext: { strategyName: 'x', signalReason: 'y', extra: 1 } }),
      validRequest({ password: 'secret' }),
      validRequest({ signal: validSignal({ brokerAccount: 'XYZ' }) }),
      validRequest({ vegaOrderId: '123' }),
      validRequest({ signal: validSignal({ apiKey: 'abc' }) }),
    ]) {
      const result = validateRouteASignalRequest(bad);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('ROUTE_A_SIGNAL_INVALID');
    }
  });

  it('rejects invalid enum/identifier/count fields', () => {
    const cases: any[] = [
      validRequest({ schemaVersion: '2.0' }),
      validRequest({ signalId: 'BAD-1' }),
      validRequest({ idempotencyKey: 'bad idem key!' }),
      validRequest({ correlationId: 'not-a-uuid' }),
      validRequest({ externalStrategyId: 'SF STRAT 1' }),
      validRequest({ sourceId: 'SRC 1' }),
      validRequest({ canonicalStrategyId: 'NOT-CANONICAL' }),
      validRequest({ canonicalStrategyId: 'STR-1-K01-01' }),
      validRequest({ canonicalStrategyId: 'STR-abcdef-K01-01' }),
      validRequest({ ownerSubLogin: 'K1-1' }),
      validRequest({ configVersion: 0 }),
      validRequest({ sourceType: 'UNKNOWN_SOURCE' }),
      validRequest({ generatedAtUtc: 'not-date' }),
      validRequest({ signal: validSignal({ signalType: 'NOOP' }) }),
      validRequest({ signal: validSignal({ side: 'HOLD' }) }),
      validRequest({ signal: validSignal({ exchange: 'MCX' }) }),
      validRequest({ signal: validSignal({ segment: 'EQ' }) }),
      validRequest({ signal: validSignal({ quantity: 0 }) }),
      validRequest({ signal: validSignal({ quantity: 65.5 }) }),
      validRequest({ signal: validSignal({ quantity: 2147483648 }) }),
      validRequest({ signal: validSignal({ orderType: 'LIMIT_STOP' }) }),
      validRequest({ signal: validSignal({ orderType: 'LIMIT', price: undefined }) }),
      validRequest({ signal: validSignal({ orderType: 'LIMIT', price: 0 }) }),
      validRequest({ signal: validSignal({ orderType: 'SL', price: 10, triggerPrice: undefined }) }),
      validRequest({ signal: validSignal({ orderType: 'SL-M', triggerPrice: 0 }) }),
      validRequest({ signal: validSignal({ product: 'DELIVERY' }) }),
      validRequest({ signal: validSignal({ validity: 'GTC' }) }),
      validRequest({ signal: validSignal({ price: -1 }) }),
      validRequest({ signal: validSignal({ token: 'bad token!' }) }),
      validRequest({ signal: validSignal({ token: 'ABC123' }) }),
      validRequest({ signal: validSignal({ token: '0' }) }),
      validRequest({ signal: validSignal({ token: '000' }) }),
      validRequest({ signal: validSignal({ token: -44014 }) }),
      validRequest({ signal: validSignal({ token: 44014.5 }) }),
      validRequest({ signal: validSignal({ token: '9223372036854775808' }) }),
      validRequest({ strategyContext: { strategyName: '', signalReason: 'x' } }),
      validRequest({ strategyContext: { strategyName: 'x', signalReason: '' } }),
    ];
    for (const req of cases) {
      const result = validateRouteASignalRequest(req);
      expect(result.ok, JSON.stringify(req)).toBe(false);
    }
  });

  it('rejects payloads larger than 64 KB with ROUTE_A_SIGNAL_TOO_LARGE', () => {
    const huge = validRequest({ padding: 'x'.repeat(ROUTE_A_SIGNAL_MAX_BYTES + 100) });
    const result = validateRouteASignalRequest(huge);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('ROUTE_A_SIGNAL_TOO_LARGE');
  });

  it('omits optional signal/context fields when absent', () => {
    const result = validateRouteASignalRequest(validRequest({
      signal: { signalType: 'EXIT', side: 'SELL', exchange: 'BSE', segment: 'CM', symbol: 'RELIANCE', token: '2885', quantity: 10, orderType: 'MARKET', product: 'MIS', validity: 'IOC' },
      strategyContext: { strategyName: 'S', signalReason: 'Exit rule' },
    }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.signal.price).toBeUndefined();
    expect(result.value.signal.triggerPrice).toBeUndefined();
    expect(result.value.signal.legId).toBeUndefined();
    expect(result.value.strategyContext.ruleReference).toBeUndefined();

    const limit = validateRouteASignalRequest(validRequest({
      signal: { signalType: 'EXIT', side: 'SELL', exchange: 'BSE', segment: 'CM', symbol: 'RELIANCE', token: '2885', quantity: 10, orderType: 'LIMIT', price: 125.5, product: 'MIS', validity: 'IOC' },
      strategyContext: { strategyName: 'S', signalReason: 'Exit rule' },
    }));
    expect(limit.ok).toBe(true);
    if (limit.ok) {
      expect(limit.value.signal.price).toBe(125.5);
      expect(limit.value.signal.triggerPrice).toBeUndefined();
    }
    for (const validSl of [
      { orderType: 'SL', price: 120, triggerPrice: 118 },
      { orderType: 'SL-M', triggerPrice: 118 },
    ]) {
      const sl = validateRouteASignalRequest(validRequest({
        signal: { ...validSignal(validSl), quantity: 10 },
      }));
      expect(sl.ok, JSON.stringify(validSl)).toBe(true);
    }
  });
});

describe('Route A signal eligibility gate', () => {
  it('accepts approved + canonical mapped + active configured source + allowlisted strategy', async () => {
    setEnv();
    const db = makeDb();
    const elig = new RouteASignalEligibilityService(db as any);
    const out = await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID, sourceType: 'AALAP_CALL' });
    expect(out.eligible).toBe(true);
    if (!out.eligible) return;
    expect(out).toMatchObject({
      externalStrategyId: EXTERNAL_ID,
      canonicalStrategyId: CANONICAL_ID,
      ownerSubLogin: 'K01-01',
      configVersion: 1,
      externalStrategyVersion: '1.0.0',
      sourceId: SOURCE_ID,
      approvalStatus: 'APPROVED',
    });
  });

  it('blocks non-approved current-hash strategy', async () => {
    setEnv();
    for (const status of ['TESTING', 'BLOCKED', 'PENDING']) {
      const db = makeDb({ approvalStatus: status });
      const elig = new RouteASignalEligibilityService(db as any);
      const out = await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID });
      expect(out).toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_APPROVAL_REQUIRED' });
    }
    const noApproval = new RouteASignalEligibilityService(makeDb({ approvalStatus: null }) as any);
    expect(await noApproval.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID })).toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_APPROVAL_REQUIRED' });
  });

  it('blocks missing mapping, missing canonical id, missing source mapping', async () => {
    setEnv();
    const noMap = new RouteASignalEligibilityService(makeDb({ mapping: null }) as any);
    expect(await noMap.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID })).toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_MAPPING_REQUIRED' });

    const noCanon = new RouteASignalEligibilityService(makeDb({ mapping: { ...makeDb().__mapping, canonicalStrategyId: null } }) as any);
    expect(await noCanon.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID })).toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_CANONICAL_MAPPING_REQUIRED' });

    const ownerInconsistent = new RouteASignalEligibilityService(makeDb({
      mapping: { ...makeDb().__mapping, canonicalStrategyId: 'STR-000001-K02-02' },
    }) as any);
    expect(await ownerInconsistent.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_CANONICAL_OWNER_MISMATCH' });

    const noSource = new RouteASignalEligibilityService(makeDb({ mapping: { ...makeDb().__mapping, sourceId: null } }) as any);
    expect(await noSource.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID })).toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_MAPPING_REQUIRED' });
  });

  it('blocks owner/external/canonical/version/configVersion/source mismatches', async () => {
    setEnv();
    const elig = new RouteASignalEligibilityService(makeDb() as any);
    expect(await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID, ownerSubLogin: 'K09-99' }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_OWNER_MISMATCH' });
    expect(await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID, externalStrategyId: 'SF-STRAT-other' }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_EXTERNAL_STRATEGY_MISMATCH' });
    expect(await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID, canonicalStrategyId: 'STR-OTHER-K01-01' }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_CANONICAL_STRATEGY_MISMATCH' });
    expect(await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID, externalStrategyVersion: '9.9.9' }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_VERSION_MISMATCH' });
    expect(await elig.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID, configVersion: 2 }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_CONFIG_VERSION_MISMATCH' });
    expect(await elig.resolve({ strategyId: STRATEGY_ID, sourceId: 'SRC-OTHER' }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_MISMATCH' });
  });

  it('requires source active: configured PAPER source or CONNECTED enabled external source', async () => {
    setEnv({ ROUTE_A_SOURCE_IDS: '' });
    const inactive = new RouteASignalEligibilityService(makeDb() as any);
    expect(await inactive.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_NOT_ACTIVE' });

    const disconnected = new RouteASignalEligibilityService(makeDb({ externalSource: { id: SOURCE_ID, isEnabled: true, status: 'DISCONNECTED' } }) as any);
    expect(await disconnected.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_NOT_ACTIVE' });

    const disabled = new RouteASignalEligibilityService(makeDb({ externalSource: { id: SOURCE_ID, isEnabled: false, status: 'CONNECTED' } }) as any);
    expect(await disabled.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_NOT_ACTIVE' });

    const connected = new RouteASignalEligibilityService(makeDb({ externalSource: { id: SOURCE_ID, isEnabled: true, status: 'CONNECTED' } }) as any);
    expect(await connected.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID })).toMatchObject({ eligible: true });

    const ownerMismatch = new RouteASignalEligibilityService(makeDb({
      externalSource: {
        id: SOURCE_ID, isEnabled: true, status: 'CONNECTED',
        settings: { routeA: { enabled: true, sourceId: SOURCE_ID, ownerSubLogin: 'K02-02' } },
      },
    }) as any);
    expect(await ownerMismatch.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_OWNER_MISMATCH' });

    // PAPER source allowlist does not override an actual source-row owner mismatch.
    setEnv();
    const ownerMismatchConfigured = new RouteASignalEligibilityService(makeDb({
      externalSource: {
        id: SOURCE_ID, isEnabled: true, status: 'CONNECTED',
        settings: { routeA: { enabled: true, sourceId: SOURCE_ID, ownerSubLogin: 'K02-02' } },
      },
    }) as any);
    expect(await ownerMismatchConfigured.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_SOURCE_OWNER_MISMATCH' });
  });

  it('enforces PAPER strategy allowlist when configured', async () => {
    setEnv({ ROUTE_A_PAPER_STRATEGY_ALLOWLIST: 'some-other-strategy' });
    const blocked = new RouteASignalEligibilityService(makeDb() as any);
    expect(await blocked.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID }))
      .toMatchObject({ eligible: false, reasonCode: 'ROUTE_A_STRATEGY_NOT_ALLOWLISTED' });

    setEnv({ ROUTE_A_PAPER_STRATEGY_ALLOWLIST: EXTERNAL_ID });
    const allowedByExternal = new RouteASignalEligibilityService(makeDb() as any);
    expect(await allowedByExternal.resolve({ strategyId: STRATEGY_ID, sourceId: SOURCE_ID })).toMatchObject({ eligible: true });
  });
});

describe('Route A signal producer', () => {
  it('requires ROUTE_A_SIGNAL_FEED_ENABLED and never sends network calls', async () => {
    setEnv({ ROUTE_A_SIGNAL_FEED_ENABLED: 'false' });
    const db = makeDb();
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    await expect(service.enqueueFromSource(producerInput())).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(db.__outbox).toHaveLength(0);
  });

  it('persists a valid approved+mapped signal in the outbox without network and is idempotent', async () => {
    setEnv();
    const db = makeDb();
    const fetchSpy = vi.fn(() => { throw new Error('no network allowed'); });
    vi.stubGlobal('fetch', fetchSpy);
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    const first = await service.enqueueFromSource(producerInput({ idempotencyKey: 'idem-stable-1' }));
    expect(first.status).toBe('PENDING');
    expect(first.signalId).toMatch(/^SF-SIG-/);
    expect(first.idempotencyKey).toBe('idem-stable-1');
    expect(first.externalStrategyId).toBe(EXTERNAL_ID);
    expect(first.canonicalStrategyId).toBe(CANONICAL_ID);
    expect(first.ownerSubLogin).toBe('K01-01');
    expect(first.configVersion).toBe(1);
    expect(first.sourceId).toBe(SOURCE_ID);
    expect(first.sourceType).toBe('AALAP_CALL');
    expect(first.signalType).toBe('ENTRY');
    expect(first.requestHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.payloadBytes).toBeGreaterThan(0);
    expect(first.requestPayload.schemaVersion).toBe('1.0');
    expect(first.requestPayload.signal.symbol).toBe('NIFTY');
    expect(first.requestPayload.strategyContext).toMatchObject({
      strategyName: 'Route A Test Strategy',
      signalReason: 'Breakout confirmed',
      ruleReference: 'r-1',
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    const second = await service.enqueueFromSource(producerInput({ idempotencyKey: 'idem-stable-1' }));
    expect(second.id).toBe(first.id);
    expect(db.__outbox).toHaveLength(1);

    // idempotency key collision across strategies is rejected
    await expect(service.enqueueFromSource(producerInput({
      strategyId: 'another-strategy',
      idempotencyKey: 'idem-stable-1',
    }))).rejects.toBeInstanceOf(ConflictException);
    expect(db.__outbox).toHaveLength(1);
  });

  it('blocks ineligible strategy without creating an outbox row', async () => {
    setEnv();
    const db = makeDb({ mapping: null });
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    await expect(service.enqueueFromSource(producerInput())).rejects.toMatchObject({
      response: { error: 'ROUTE_A_MAPPING_REQUIRED' },
    });
    expect(db.__outbox).toHaveLength(0);

    const unapprovedDb = makeDb({ approvalStatus: 'TESTING' });
    const service2 = new RouteASignalProducerService(unapprovedDb as any, new RouteASignalEligibilityService(unapprovedDb as any));
    await expect(service2.enqueueFromSource(producerInput())).rejects.toMatchObject({
      response: { error: 'ROUTE_A_APPROVAL_REQUIRED' },
    });
    expect(unapprovedDb.__outbox).toHaveLength(0);
  });

  it('requires signalReason and rejects invalid/unknown signal fields', async () => {
    setEnv();
    const db = makeDb();
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    await expect(service.enqueueFromSource(producerInput({ strategyContext: {} })))
      .rejects.toMatchObject({ response: { error: 'ROUTE_A_SIGNAL_REASON_REQUIRED' } });
    await expect(service.enqueueFromSource(producerInput({ signal: validSignal({ unknownField: true }) })))
      .rejects.toMatchObject({ response: { error: 'ROUTE_A_SIGNAL_INVALID' } });
    await expect(service.enqueueFromSource(producerInput({ signal: validSignal({ quantity: 0 }) })))
      .rejects.toMatchObject({ response: { error: 'ROUTE_A_SIGNAL_INVALID' } });
    expect(db.__outbox).toHaveLength(0);
  });

  it('derives signalType from observe-only evaluation and blocks HOLD/INSUFFICIENT_DATA', async () => {
    expect(signalTypeFromEvaluation({ verdict: 'ENTRY', entryMatched: true, stopTriggered: false, exitTriggered: false })).toBe('ENTRY');
    expect(signalTypeFromEvaluation({ verdict: 'EXIT', entryMatched: false, stopTriggered: false, exitTriggered: true })).toBe('EXIT');
    expect(signalTypeFromEvaluation({ verdict: 'HOLD', entryMatched: false, stopTriggered: false, exitTriggered: false })).toBeNull();
    expect(signalTypeFromEvaluation({ verdict: 'INSUFFICIENT_DATA', entryMatched: null, stopTriggered: null, exitTriggered: null })).toBeNull();

    setEnv();
    const db = makeDb();
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    const execution = {
      side: 'BUY' as const, exchange: 'NSE' as const, segment: 'FO' as const, symbol: 'NIFTY', token: '44014',
      quantity: 65, orderType: 'MARKET' as const, product: 'NRML' as const, validity: 'DAY' as const, price: 0,
    };
    const entry = await service.enqueueFromEvaluation({
      strategyId: STRATEGY_ID, sourceId: SOURCE_ID, sourceType: 'AALAP_CALL',
      idempotencyKey: 'eval-entry-1', evaluation: { verdict: 'ENTRY', entryMatched: true, stopTriggered: false, exitTriggered: false, summary: 'Entry rule matched', evaluationId: 'eval-1' },
      execution,
    });
    expect(entry.signalType).toBe('ENTRY');
    expect(entry.requestPayload.strategyContext.ruleReference).toContain('rule-evaluator:ENTRY:eval-1');
    expect(db.__outbox).toHaveLength(1);

    const exit = await service.enqueueFromEvaluation({
      strategyId: STRATEGY_ID, sourceId: SOURCE_ID, sourceType: 'AALAP_CALL',
      idempotencyKey: 'eval-exit-1', evaluation: { verdict: 'EXIT', entryMatched: false, stopTriggered: true, exitTriggered: true, summary: 'Stop loss hit', evaluationId: 'eval-2' },
      execution: { ...execution, side: 'SELL' },
    });
    expect(exit.signalType).toBe('EXIT');
    expect(db.__outbox).toHaveLength(2);

    await expect(service.enqueueFromEvaluation({
      strategyId: STRATEGY_ID, sourceId: SOURCE_ID, sourceType: 'AALAP_CALL',
      evaluation: { verdict: 'HOLD', entryMatched: false, stopTriggered: false, exitTriggered: false, summary: 'No match' },
      execution,
    })).rejects.toMatchObject({ response: { error: 'ROUTE_A_NO_SIGNAL_VERDICT' } });
    await expect(service.enqueueFromEvaluation({
      strategyId: STRATEGY_ID, sourceId: SOURCE_ID, sourceType: 'AALAP_CALL',
      evaluation: { verdict: 'INSUFFICIENT_DATA', entryMatched: null, stopTriggered: null, exitTriggered: null },
      execution,
    })).rejects.toMatchObject({ response: { error: 'ROUTE_A_NO_SIGNAL_VERDICT' } });
    expect(db.__outbox).toHaveLength(2);
  });

  it('PAPER test source requires allowlist and labels the signal as TEST-only', async () => {
    setEnv({ ROUTE_A_PAPER_STRATEGY_ALLOWLIST: '' });
    const db = makeDb();
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    await expect(service.enqueueTestSource({
      strategyId: STRATEGY_ID,
      signal: validSignal(),
      sourceId: 'PAPER_TEST_SOURCE',
    })).rejects.toMatchObject({ response: { error: 'ROUTE_A_TEST_SOURCE_ALLOWLIST_REQUIRED' } });
    expect(db.__outbox).toHaveLength(0);

    setEnv({ ROUTE_A_SOURCE_IDS: 'PAPER_TEST_SOURCE', ROUTE_A_PAPER_STRATEGY_ALLOWLIST: STRATEGY_ID });
    const db2 = makeDb({ mapping: { ...makeDb().__mapping, sourceId: 'PAPER_TEST_SOURCE' } });
    const service2 = new RouteASignalProducerService(db2 as any, new RouteASignalEligibilityService(db2 as any));
    const out = await service2.enqueueTestSource({
      strategyId: STRATEGY_ID,
      sourceId: 'PAPER_TEST_SOURCE',
      signal: validSignal(),
      signalReason: 'Manual pipeline validation',
    });
    expect(out.testOnly).toBe(true);
    expect(out.disclaimer).toContain('not counted as a real source connector');
    expect(out.outbox.sourceType).toBe('MANUAL');
    expect(out.outbox.requestPayload.strategyContext.ruleReference).toBe('PAPER_TEST_SOURCE');
    expect(out.outbox.requestPayload.strategyContext.signalReason).toContain('Manual pipeline validation');
    expect(db2.__outbox).toHaveLength(1);
  });

  it('lists and gets signal outbox rows and counts statuses', async () => {
    setEnv();
    const db = makeDb();
    const service = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
    const row = await service.enqueueFromSource(producerInput({ idempotencyKey: 'list-1' }));
    const list = await service.listSignals(10);
    expect(list.count).toBe(1);
    expect(list.counts.pending).toBe(1);
    expect(list.signals[0].id).toBe(row.id);
    const byId = await service.getSignal(row.id);
    expect(byId.signalId).toBe(row.signalId);
    const bySignalId = await service.getSignal(row.signalId);
    expect(bySignalId.id).toBe(row.id);
    await expect(service.getSignal('missing')).rejects.toBeInstanceOf(NotFoundException);
  });
});
