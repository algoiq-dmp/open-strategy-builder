import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHmac, randomBytes } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { validateProviderSettings } from '../modules/external-source/provider-settings';
import { resolveRouteABinding } from '../modules/external-source/route-a-binding';
import { ExternalSourceService } from '../modules/external-source/external-source.service';
import { CredentialVaultService } from '../modules/external-source/credential-vault.service';
import { AalapProviderAdapter } from '../modules/external-source/provider-adapters/aalap-provider-adapter';
import { HttpProviderAdapter } from '../modules/external-source/provider-adapters/http-provider-adapter';
import { RouteASignalEligibilityService } from '../modules/route-a/route-a-signal-eligibility.service';
import { RouteASignalProducerService } from '../modules/route-a/route-a-signal-producer.service';
import {
  buildRouteASignalFromEnvelope,
  RouteASourceIntakeService,
  sanitizeSourcePayload,
} from '../modules/route-a/route-a-source-intake.service';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';
import { computeStrategyTestingHash } from '../modules/strategy-testing/testing-engine';

const STRATEGY_ID = '3f1c9f1e-1111-4222-8333-444455556666';
const EXTERNAL_ID = `SF-STRAT-${STRATEGY_ID}`;
const CANONICAL_ID = 'STR-000001-K01-01';
const SOURCE_CONN_ID = 'source-aalap-1';
const ROUTE_A_SOURCE_ID = 'SRC-AALAP-1';
const HTTP_SOURCE_CONN_ID = 'source-http-1';
const HTTP_ROUTE_A_SOURCE_ID = 'SRC-HTTP-1';

const BASE_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  ROUTE_A_ENV: 'PAPER',
  ROUTE_A_PAPER_ONLY: 'true',
  ROUTE_A_SOURCE_INTAKE_ENABLED: 'true',
  ROUTE_A_SIGNAL_FEED_ENABLED: 'true',
  ROUTE_A_CANONICAL_PUSH_ENABLED: 'false',
  KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
  KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
  KUBER_ALPHA_SERVICE_SECRET: 'test-secret-value',
  ROUTE_A_SOURCE_IDS: '',
  ROUTE_A_PAPER_STRATEGY_ALLOWLIST: '',
};

function setEnv(overrides: Record<string, string | undefined> = {}) {
  for (const key of [
    'ROUTE_A_ENV', 'ROUTE_A_PAPER_ONLY', 'ROUTE_A_CANONICAL_PUSH_ENABLED', 'ROUTE_A_SIGNAL_FEED_ENABLED',
    'ROUTE_A_SOURCE_INTAKE_ENABLED', 'ROUTE_A_RETURN_CALLBACK_ENABLED', 'ROUTE_A_RECONCILIATION_ENABLED',
    'KUBER_ALPHA_BASE_URL', 'KUBER_ALPHA_SERVICE_ID', 'KUBER_ALPHA_SERVICE_SECRET',
    'ROUTE_A_SOURCE_IDS', 'ROUTE_A_PAPER_STRATEGY_ALLOWLIST',
  ]) delete process.env[key];
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    if (value !== undefined) process.env[key] = value;
  }
}

let savedKey: string | undefined;
function setupVaultKey() {
  savedKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  process.env.CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';
}
afterEach(() => {
  for (const key of Object.keys(BASE_ENV)) delete process.env[key];
  if (savedKey === undefined) delete process.env.CREDENTIAL_ENCRYPTION_KEY;
  else process.env.CREDENTIAL_ENCRYPTION_KEY = savedKey;
  delete process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION;
  vi.restoreAllMocks();
});

function fixtureStrategy(overrides: Record<string, any> = {}) {
  return {
    id: STRATEGY_ID,
    name: 'Route A Source Test Strategy',
    version: '1.0.0',
    status: 'READY',
    marketSelection: { indices: ['NIFTY'], expiry: ['WEEKLY'] },
    legs: [
      { id: 'leg-1', legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1, enabled: true },
    ],
    ...overrides,
  };
}

function aalapSource(overrides: Record<string, any> = {}) {
  return {
    id: SOURCE_CONN_ID,
    name: 'Aalap Source',
    provider: 'AALAP',
    apiBaseUrl: 'http://aalap.test:1120',
    authType: 'JWT_LOGIN',
    isEnabled: true,
    status: 'CONNECTED',
    settings: {
      providerProfile: 'AALAP',
      webhook: { mode: 'SHARED_SECRET' },
      routeA: {
        enabled: true,
        sourceId: ROUTE_A_SOURCE_ID,
        sourceType: 'AALAP_CALL',
        ownerSubLogin: 'K01-01',
        executionDefaults: { exchange: 'NSE', segment: 'FO', orderType: 'MARKET', product: 'NRML', validity: 'DAY' },
      },
    },
    ...overrides,
  };
}

function httpSource(overrides: Record<string, any> = {}) {
  return {
    id: HTTP_SOURCE_CONN_ID,
    name: 'HTTP Screener',
    provider: 'HTTP',
    apiBaseUrl: 'http://provider.test:9000',
    authType: 'API_KEY',
    isEnabled: true,
    status: 'CONNECTED',
    settings: {
      providerProfile: 'GENERIC',
      webhook: { mode: 'HMAC', signatureHeader: 'x-webhook-signature', timestampHeader: 'x-webhook-timestamp', toleranceSeconds: 300 },
      endpoints: { listSignals: { path: '/signals', method: 'GET', itemsPath: 'items' } },
      routeA: {
        enabled: true,
        sourceId: HTTP_ROUTE_A_SOURCE_ID,
        sourceType: 'SCREENER',
        ownerSubLogin: 'K01-01',
        pollingEnabled: true,
        executionDefaults: { exchange: 'NSE', segment: 'FO', orderType: 'MARKET', product: 'NRML', validity: 'DAY' },
      },
    },
    ...overrides,
  };
}

function aalapLeg(overrides: Record<string, any> = {}) {
  return {
    Id: 9001,
    Symbol: 'NIFTY',
    Expiry: '2026-12-17',
    Strike: 25000,
    SCP: 'CE',
    BuySell: 'Sell',
    Instrument: 'OPTIDX',
    Quantity: 2,
    Price: 120.5,
    Exchange: 'NFO',
    Lot: 50,
    LegID: 'LEG-1',
    Token: '58626',
    Calltype: 'IVS',
    CreatedOn: '2026-12-14T09:18:30',
    Unique_S_ID: 'IV-A',
    ...overrides,
  };
}

function aalapWebhook(rows: unknown[]) {
  return { statusCode: 200, success: true, message: 'Api Executed Successfully', action: 'STRATEGY_ENTRY', data: rows };
}

function makeFakeDb(opts: {
  strategy?: any;
  approvalStatus?: string | null;
  sources?: any[];
  resolveMapping?: (sourceId: string, externalStrategyId: string) => any;
} = {}) {
  const strategy = opts.strategy ?? fixtureStrategy();
  const legs = strategy.legs ?? [];
  const safety = deriveDefaultSafetyConfig(strategy, legs, strategy.id);
  const configHash = computeStrategyTestingHash(strategy, legs, safety);
  const approval =
    opts.approvalStatus === null
      ? null
      : {
          id: 'approval-1', strategyId: strategy.id, configHash,
          releaseStatus: opts.approvalStatus ?? 'LIVE_APPROVED',
          releaseApprovedAt: new Date('2027-01-01T09:00:00Z'),
          updatedAt: new Date('2027-01-01T09:00:00Z'),
          createdAt: new Date('2027-01-01T09:00:00Z'),
        };
  const sources = opts.sources ?? [aalapSource(), httpSource()];
  const sourceRows = new Map(sources.map((s) => [s.id, { ...s }]));
  const mappings = new Map<string, any>([
    [STRATEGY_ID, {
      id: 'map-1', strategyId: STRATEGY_ID, externalStrategyId: EXTERNAL_ID,
      ownerSubLogin: 'K01-01', sourceId: ROUTE_A_SOURCE_ID, canonicalStrategyId: CANONICAL_ID,
      configVersion: 1, lastPushedVersion: '1.0.0', kuberStrategyStatus: 'REGISTERED_INACTIVE',
    }],
  ]);
  const outbox: any[] = [];
  let outboxSeq = 0;
  const sourceEvents: any[] = [];
  let eventSeq = 0;
  const mappingResolver = opts.resolveMapping ?? ((_sourceId: string, externalStrategyId: string) => {
    if (externalStrategyId === 'IVS') {
      return {
        status: 'RESOLVED',
        mapping: { id: 'ext-map-1', sourceId: SOURCE_CONN_ID, externalStrategyId: 'IVS', ruleTemplateId: 'tpl-1', isActive: true },
        template: {
          id: 'tpl-1', templateCode: 'ALP-IVS-001', baseStrategyId: STRATEGY_ID, status: 'APPROVED', isActive: true,
          riskConfig: { maxLots: 5, maxOpenPositions: 1, maxCapital: 50000, overallStopLoss: 1500, overallTarget: 500 },
        },
      };
    }
    return { status: 'NOT_FOUND' };
  });
  const db: any = {
    strategy: { findUnique: vi.fn(async ({ where }: any) => (where.id === strategy.id ? { ...strategy, legs } : null)) },
    strategyTestingSafetyConfig: { findUnique: vi.fn(async () => null) },
    strategyReleaseApproval: { findFirst: vi.fn(async ({ where }: any) => (approval && approval.configHash === where.configHash ? approval : null)) },
    routeAStrategyMapping: {
      findUnique: vi.fn(async ({ where }: any) => mappings.get(where.strategyId) ?? null),
    },
    externalSourceConnection: {
      findUnique: vi.fn(async ({ where }: any) => sourceRows.get(where.id) ?? null),
      findMany: vi.fn(async ({ where }: any = {}) => Array.from(sourceRows.values()).filter((s: any) => {
        if (where?.isEnabled !== undefined && s.isEnabled !== where.isEnabled) return false;
        return true;
      })),
      update: vi.fn(async ({ where, data }: any) => {
        const row = sourceRows.get(where.id);
        Object.assign(row, data);
        return row;
      }),
    },
    routeASignalOutbox: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.idempotencyKey) return outbox.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null;
        if (where.signalId) return outbox.find((r) => r.signalId === where.signalId) ?? null;
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        outboxSeq += 1;
        const row = { id: `outbox-${outboxSeq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        outbox.push(row);
        return row;
      }),
    },
    routeASourceEvent: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return sourceEvents.find((e) => e.id === where.id) ?? null;
        const k = where.sourceId_eventKey;
        if (k) return sourceEvents.find((e) => e.sourceId === k.sourceId && e.eventKey === k.eventKey) ?? null;
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        eventSeq += 1;
        const row = { id: `evt-${eventSeq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        sourceEvents.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = sourceEvents.find((e) => e.id === where.id);
        if (!row) throw new Error('source event not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => sourceEvents.slice().reverse().filter((e) => {
        if (where?.sourceId && e.sourceId !== where.sourceId) return false;
        if (where?.status && e.status !== where.status) return false;
        return true;
      })),
    },
    __configHash: configHash,
    __approval: approval,
    __sources: sourceRows,
    __mappings: mappings,
    __outbox: outbox,
    __sourceEvents: sourceEvents,
    __mappingResolver: mappingResolver,
  };
  return db;
}

function makeService(db: any, opts: { fetchMock?: any } = {}) {
  setupVaultKey();
  const vault = new CredentialVaultService();
  const fetchMock = opts.fetchMock ?? vi.fn(() => { throw new Error('provider network should not be called'); });
  const aalapAdapter = new AalapProviderAdapter(fetchMock);
  const httpAdapter = new HttpProviderAdapter(fetchMock);
  const adapters: any = {
    splitWebhookPayloads: (ctx: any, payload: any) =>
      ctx.settings?.providerProfile === 'AALAP' ? aalapAdapter.splitWebhookPayloads(ctx, payload) : httpAdapter.splitWebhookPayloads(ctx, payload),
    parseSignal: (ctx: any, payload: any) =>
      ctx.settings?.providerProfile === 'AALAP' ? aalapAdapter.parseSignal(ctx, payload) : httpAdapter.parseSignal(ctx, payload),
    listSignals: (ctx: any) =>
      ctx.settings?.providerProfile === 'AALAP' ? aalapAdapter.listSignals(ctx) : httpAdapter.listSignals(ctx),
  };
  const contexts: any = {
    load: vi.fn(async (sourceId: string) => {
      const source = db.__sources.get(sourceId);
      if (!source) throw new Error('source not found');
      const credentials = { username: 'aalap-user', password: 'pw', apiKey: 'api-key', webhookSecret: 'whsec_test' };
      return {
        source,
        settings: source.settings,
        credentials,
        ctx: {
          sourceId: source.id,
          provider: source.provider,
          baseUrl: source.apiBaseUrl,
          authType: source.authType,
          clientId: null,
          username: null,
          credentials,
          settings: source.settings,
        },
      };
    }),
  };
  const mappings: any = {
    resolve: vi.fn(async (sourceId: string, externalStrategyId: string) => db.__mappingResolver(sourceId, externalStrategyId)),
  };
  const producer = new RouteASignalProducerService(db as any, new RouteASignalEligibilityService(db as any));
  const intake = new RouteASourceIntakeService(db as any, contexts, adapters, vault, mappings, producer);
  return { intake, producer, vault, fetchMock, adapters, mappings, contexts };
}

describe('Route A source binding configuration', () => {
  it('validates routeA provider settings and rejects invalid values', () => {
    const valid = {
      providerProfile: 'AALAP',
      routeA: {
        enabled: true,
        sourceId: 'SRC-AALAP-1',
        sourceType: 'AALAP_CALL',
        ownerSubLogin: 'K01-01',
        strategyAllowlist: ['IVS'],
        paperTestSource: false,
        pollingEnabled: true,
        executionDefaults: { exchange: 'NSE', segment: 'FO', orderType: 'MARKET', product: 'NRML', validity: 'DAY' },
      },
    };
    expect(validateProviderSettings(valid)).toEqual([]);
    expect(validateProviderSettings({ routeA: 'bad' }).join(' ')).toContain('routeA must be an object');
    expect(validateProviderSettings({ routeA: { enabled: 'yes' } }).join(' ')).toContain('routeA.enabled must be a boolean');
    expect(validateProviderSettings({ routeA: { sourceType: 'NOPE' } }).join(' ')).toContain('routeA.sourceType');
    expect(validateProviderSettings({ routeA: { ownerSubLogin: 'bad' } }).join(' ')).toContain('routeA.ownerSubLogin');
    expect(validateProviderSettings({ routeA: { strategyAllowlist: [''] } }).join(' ')).toContain('routeA.strategyAllowlist');
    expect(validateProviderSettings({ routeA: { executionDefaults: { orderType: 'BOGUS' } } }).join(' ')).toContain('routeA.executionDefaults.orderType');
  });

  it('resolves deterministic defaults and explicit binding values', () => {
    const resolved = resolveRouteABinding(aalapSource());
    expect(resolved).toMatchObject({
      enabled: true,
      sourceId: ROUTE_A_SOURCE_ID,
      sourceType: 'AALAP_CALL',
      ownerSubLogin: 'K01-01',
      executionDefaults: { exchange: 'NSE', segment: 'FO', orderType: 'MARKET', product: 'NRML', validity: 'DAY' },
    });
    const defaulted = resolveRouteABinding({ id: 'conn-1', provider: 'AALAP', settings: { providerProfile: 'AALAP' } });
    expect(defaulted).toMatchObject({ enabled: false, sourceId: 'conn-1', sourceType: 'AALAP_CALL', ownerSubLogin: '' });
    const generic = resolveRouteABinding({ id: 'conn-2', provider: 'HTTP', settings: {} });
    expect(generic).toMatchObject({ enabled: false, sourceId: 'conn-2', sourceType: 'OTHER' });
  });

  it('updates the non-secret Route A binding through ExternalSourceService and rejects invalid settings', async () => {
    const source = aalapSource();
    const prisma: any = {
      externalSourceConnection: {
        findUnique: vi.fn(async ({ where }: any) => (where.id === source.id ? source : null)),
        update: vi.fn(async ({ data }: any) => {
          source.settings = data.settings;
          return { ...source, settings: data.settings };
        }),
      },
    };
    const service = new ExternalSourceService(prisma, { needsRotation: () => false } as any, {} as any, {} as any);
    const updated = await service.updateRouteABinding(source.id, {
      ownerSubLogin: 'k02-03',
      sourceType: 'SCREENER',
      strategyAllowlist: ['IVS', 'SS'],
      paperTestSource: true,
      pollingEnabled: true,
      executionDefaults: { orderType: 'limit', product: 'MIS', validity: 'ioc', exchange: 'BSE', segment: 'CM' },
    });
    expect(updated.binding).toMatchObject({
      enabled: true,
      sourceId: ROUTE_A_SOURCE_ID,
      sourceType: 'SCREENER',
      ownerSubLogin: 'K02-03',
      strategyAllowlist: ['IVS', 'SS'],
      paperTestSource: true,
      pollingEnabled: true,
      executionDefaults: { orderType: 'LIMIT', product: 'MIS', validity: 'IOC', exchange: 'BSE', segment: 'CM' },
    });
    expect(prisma.externalSourceConnection.update).toHaveBeenCalled();
    expect(JSON.stringify(updated)).not.toContain('whsec_test');
    await expect(service.updateRouteABinding(source.id, { sourceType: 'NOT_A_SOURCE' })).rejects.toBeInstanceOf(BadRequestException);
    const read = await service.getRouteABinding(source.id);
    expect(read.binding.ownerSubLogin).toBe('K02-03');
  });

  it('sanitizes secret fields from stored source payloads', () => {
    const clean = sanitizeSourcePayload({
      Symbol: 'NIFTY', Token: '58626', password: 'p', webhookSecret: 's', apiKey: 'k',
      nested: { authorization: 'Bearer x', keep: 1 },
    });
    expect(clean).toEqual({ Symbol: 'NIFTY', Token: '58626', nested: { keep: 1 } });
  });

  it('builds a signal from provider envelope and reports missing execution fields', () => {
    const binding = resolveRouteABinding(aalapSource());
    const envelope: any = {
      externalStrategyId: 'IVS', externalTradeReferenceId: 'IV-A', direction: 'ENTRY', instrument: 'NIFTY',
      exchange: 'NFO', segment: null,
      legs: [{ externalLegId: 'LEG-1', action: 'SELL', side: 'CE', strike: 25000, lots: 2, lotSize: 50, instrumentToken: '58626' }],
    };
    const built = buildRouteASignalFromEnvelope(envelope, binding);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.signal).toMatchObject({
        signalType: 'ENTRY', side: 'SELL', exchange: 'NSE', segment: 'FO', symbol: 'NIFTY', token: '58626',
        quantity: 100, orderType: 'MARKET', product: 'NRML', validity: 'DAY', legId: 'LEG-1',
      });
    }
    const missingToken = buildRouteASignalFromEnvelope({ ...envelope, legs: [{ ...envelope.legs[0], instrumentToken: null }] }, binding);
    expect(missingToken).toMatchObject({ ok: false, missing: expect.arrayContaining(['signal.token']) });
    // Kuber Alpha ParseToken requires a positive Int64 numeric token: reject non-numeric/zero tokens early.
    for (const badToken of ['NIFTY26DEC25000CE', 'ABC123', '0', '-58626']) {
      const nonNumeric = buildRouteASignalFromEnvelope(
        { ...envelope, legs: [{ ...envelope.legs[0], instrumentToken: badToken }] },
        binding,
      );
      expect(nonNumeric, badToken).toMatchObject({ ok: false, missing: expect.arrayContaining(['signal.token']) });
    }
    const leadingZeros = buildRouteASignalFromEnvelope(
      { ...envelope, legs: [{ ...envelope.legs[0], instrumentToken: '00058626' }] },
      binding,
    );
    expect(leadingZeros.ok).toBe(true);
    if (leadingZeros.ok) expect(leadingZeros.signal.token).toBe('58626');
    const noLegs = buildRouteASignalFromEnvelope({ ...envelope, direction: 'EXIT', legs: [] }, binding);
    expect(noLegs.ok).toBe(false);

    // Order-type price/trigger rules align with Kuber Alpha: LIMIT/SL need price > 0, SL/SL-M need triggerPrice > 0.
    const limitMissingPrice = buildRouteASignalFromEnvelope(
      { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'LIMIT' }] },
      binding,
    );
    expect(limitMissingPrice).toMatchObject({ ok: false, missing: expect.arrayContaining(['signal.price']) });
    const limitWithPrice = buildRouteASignalFromEnvelope(
      { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'LIMIT', limitPrice: 120.5 }] },
      binding,
    );
    expect(limitWithPrice.ok).toBe(true);
    if (limitWithPrice.ok) expect(limitWithPrice.signal).toMatchObject({ orderType: 'LIMIT', price: 120.5 });
    const slMissingTrigger = buildRouteASignalFromEnvelope(
      { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'SL', limitPrice: 120.5 }] },
      binding,
    );
    expect(slMissingTrigger).toMatchObject({ ok: false, missing: expect.arrayContaining(['signal.triggerPrice']) });
    const slWithTrigger = buildRouteASignalFromEnvelope(
      { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'SL-M', triggerPrice: 119.5 }] },
      binding,
    );
    expect(slWithTrigger.ok).toBe(true);
    if (slWithTrigger.ok) expect(slWithTrigger.signal).toMatchObject({ orderType: 'SL-M', triggerPrice: 119.5 });

    // Supplied price/trigger values that are non-numeric or negative are rejected for any order type
    // (never silently ignored, and never replaced from another field).
    for (const badPrice of [-1, '120.5' as any, Number.NaN, Number.POSITIVE_INFINITY]) {
      const invalidLimit = buildRouteASignalFromEnvelope(
        { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'LIMIT', limitPrice: badPrice }] },
        binding,
      );
      expect(invalidLimit, `limitPrice=${String(badPrice)}`).toMatchObject({
        ok: false,
        missing: expect.arrayContaining(['signal.price']),
      });
      const invalidMarket = buildRouteASignalFromEnvelope(
        { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'MARKET', limitPrice: badPrice }] },
        binding,
      );
      expect(invalidMarket, `market limitPrice=${String(badPrice)}`).toMatchObject({
        ok: false,
        missing: expect.arrayContaining(['signal.price']),
      });
      const invalidTrigger = buildRouteASignalFromEnvelope(
        { ...envelope, legs: [{ ...envelope.legs[0], orderType: 'SL-M', triggerPrice: badPrice }] },
        binding,
      );
      expect(invalidTrigger, `triggerPrice=${String(badPrice)}`).toMatchObject({
        ok: false,
        missing: expect.arrayContaining(['signal.triggerPrice']),
      });
    }

    // Quantity must be a positive whole number within int32; fractional lots/product are rejected.
    for (const badLeg of [
      { quantity: 1.5 },
      { quantity: 0 },
      { quantity: -5 },
      { quantity: 2147483648 },
      { lots: 1.5, lotSize: 50 },
      { lots: 2, lotSize: 25.5 },
      { lots: 2, lotSize: 0 },
    ]) {
      const invalidQty = buildRouteASignalFromEnvelope(
        { ...envelope, legs: [{ ...envelope.legs[0], quantity: undefined, ...badLeg }] },
        binding,
      );
      expect(invalidQty, JSON.stringify(badLeg)).toMatchObject({
        ok: false,
        missing: expect.arrayContaining(['signal.quantity']),
      });
    }
  });
});

describe('Route A Aalap webhook intake', () => {
  it('verifies shared-secret webhook, splits Aalap batch, emits mapped strategy and holds unmapped one', async () => {
    setEnv();
    const db = makeFakeDb();
    const { intake, fetchMock } = makeService(db);
    const body = JSON.stringify(aalapWebhook([
      aalapLeg({ Unique_S_ID: 'IV-A', Calltype: 'IVS', LegID: 'LEG-1' }),
      aalapLeg({ Unique_S_ID: 'SS-A', Calltype: 'SS', LegID: 'LEG-2' }),
    ]));
    const summary = await intake.ingestWebhook(SOURCE_CONN_ID, body, { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(summary).toMatchObject({ sourceId: SOURCE_CONN_ID, provider: 'AALAP', origin: 'WEBHOOK', received: 2, emitted: 1, held: 1 });
    expect(summary.results).toHaveLength(2);
    const emitted = summary.results.find((r) => r.status === 'EMITTED')!;
    expect(emitted).toMatchObject({
      externalStrategyId: 'IVS', externalTradeReferenceId: 'IV-A', direction: 'ENTRY',
      strategyId: STRATEGY_ID, reasonCode: null,
    });
    expect(emitted.signalId).toMatch(/^SF-SIG-/);
    expect(emitted.outboxId).toBeTruthy();
    const held = summary.results.find((r) => r.status === 'HELD')!;
    expect(held).toMatchObject({ externalStrategyId: 'SS', reasonCode: 'ROUTE_A_SOURCE_MAPPING_NOT_FOUND' });
    expect(db.__outbox).toHaveLength(1);
    const payload = db.__outbox[0].requestPayload;
    expect(payload).toMatchObject({
      externalStrategyId: EXTERNAL_ID,
      canonicalStrategyId: CANONICAL_ID,
      ownerSubLogin: 'K01-01',
      sourceId: ROUTE_A_SOURCE_ID,
      sourceType: 'AALAP_CALL',
      signal: {
        signalType: 'ENTRY', side: 'SELL', exchange: 'NSE', segment: 'FO', symbol: 'NIFTY', token: '58626',
        quantity: 100, orderType: 'MARKET', product: 'NRML', validity: 'DAY', legId: 'LEG-1',
      },
    });
    expect(payload.strategyContext.signalReason).toContain('AALAP ENTRY signal for IVS');
    expect(payload.strategyContext.ruleReference).toContain('WEBHOOK:AALAP:IVS:IV-A');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.__sourceEvents).toHaveLength(2);
    expect(db.__sourceEvents.map((e: any) => e.status).sort()).toEqual(['EMITTED', 'HELD']);
    expect(JSON.stringify(db.__sourceEvents)).not.toContain('whsec_test');

    // Duplicate webhook: deduped by eventKey, no second outbox/signal
    const duplicate = await intake.ingestWebhook(SOURCE_CONN_ID, body, { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(duplicate.received).toBe(2);
    expect(duplicate.duplicate).toBe(2);
    expect(duplicate.emitted).toBe(0);
    expect(db.__outbox).toHaveLength(1);
    expect(db.__sourceEvents).toHaveLength(2);

    // Events list exposes held reason
    const list = await intake.listEvents(10, { status: 'HELD' });
    expect(list.count).toBe(1);
    expect(list.events[0]).toMatchObject({ externalStrategyId: 'SS', reasonCode: 'ROUTE_A_SOURCE_MAPPING_NOT_FOUND' });
    // Sanitized payload stored (no secret)
    expect(JSON.stringify(db.__sourceEvents)).not.toContain('password');
  });

  it('rejects missing/invalid shared secret and unbound sources without creating events', async () => {
    setEnv();
    const db = makeFakeDb();
    const { intake } = makeService(db);
    const body = JSON.stringify(aalapWebhook([aalapLeg()]));
    await expect(intake.ingestWebhook(SOURCE_CONN_ID, body, {}, '127.0.0.1')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(intake.ingestWebhook(SOURCE_CONN_ID, body, { 'x-webhook-secret': 'wrong' }, '127.0.0.1')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.__sourceEvents).toHaveLength(0);
    expect(db.__outbox).toHaveLength(0);

    // Binding disabled
    db.__sources.get(SOURCE_CONN_ID).settings.routeA.enabled = false;
    await expect(intake.ingestWebhook(SOURCE_CONN_ID, body, { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1')).rejects.toBeInstanceOf(ForbiddenException);

    // Owner-bound source identity is mandatory: a source binding without ownerSubLogin is rejected.
    db.__sources.get(SOURCE_CONN_ID).settings.routeA.enabled = true;
    const originalOwner = db.__sources.get(SOURCE_CONN_ID).settings.routeA.ownerSubLogin;
    delete db.__sources.get(SOURCE_CONN_ID).settings.routeA.ownerSubLogin;
    await expect(
      intake.ingestWebhook(SOURCE_CONN_ID, body, { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1'),
    ).rejects.toMatchObject({ response: { error: 'ROUTE_A_SOURCE_OWNER_BINDING_REQUIRED' } });

    // Binding owner restored; invalid JSON with valid signature
    db.__sources.get(SOURCE_CONN_ID).settings.routeA.ownerSubLogin = originalOwner;
    await expect(intake.ingestWebhook(SOURCE_CONN_ID, '{bad json', { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1')).rejects.toBeInstanceOf(BadRequestException);
    expect(db.__sourceEvents).toHaveLength(0);
  });

  it('holds mapped signal when execution fields are missing, and records template/risk/base-strategy blockers', async () => {
    setEnv();
    // Missing token
    const db1 = makeFakeDb();
    const { intake: intake1 } = makeService(db1);
    db1.__sources.get(SOURCE_CONN_ID).settings.routeA.enabled = true;
    const bodyNoToken = JSON.stringify(aalapWebhook([aalapLeg({ Token: undefined })]));
    const out1 = await intake1.ingestWebhook(SOURCE_CONN_ID, bodyNoToken, { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(out1.held).toBe(1);
    expect(out1.results[0]).toMatchObject({ status: 'HELD', reasonCode: 'ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING' });
    expect(out1.results[0].reasonMessage).toContain('signal.token');
    expect(db1.__outbox).toHaveLength(0);

    // Missing baseStrategyId
    const db2 = makeFakeDb({
      resolveMapping: () => ({ status: 'RESOLVED', mapping: {}, template: { id: 't2', templateCode: 'T2', baseStrategyId: null, status: 'APPROVED', isActive: true, riskConfig: { maxLots: 5, maxCapital: 50000 } } }),
    });
    const { intake: intake2 } = makeService(db2);
    const out2 = await intake2.ingestWebhook(SOURCE_CONN_ID, JSON.stringify(aalapWebhook([aalapLeg()])), { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(out2.results[0]).toMatchObject({ status: 'HELD', reasonCode: 'ROUTE_A_SOURCE_BASE_STRATEGY_MISSING' });

    // Invalid riskConfig
    const db3 = makeFakeDb({
      resolveMapping: () => ({ status: 'RESOLVED', mapping: {}, template: { id: 't3', templateCode: 'T3', baseStrategyId: STRATEGY_ID, status: 'APPROVED', isActive: true, riskConfig: { maxLots: -1 } } }),
    });
    const { intake: intake3 } = makeService(db3);
    const out3 = await intake3.ingestWebhook(SOURCE_CONN_ID, JSON.stringify(aalapWebhook([aalapLeg()])), { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(out3.results[0]).toMatchObject({ status: 'HELD', reasonCode: 'ROUTE_A_SOURCE_TEMPLATE_RISK_INVALID' });

    // Inactive mapping
    const db4 = makeFakeDb({ resolveMapping: () => ({ status: 'INACTIVE', reason: 'MAPPING_INACTIVE', mapping: {}, template: null }) });
    const { intake: intake4 } = makeService(db4);
    const out4 = await intake4.ingestWebhook(SOURCE_CONN_ID, JSON.stringify(aalapWebhook([aalapLeg()])), { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(out4.results[0]).toMatchObject({ status: 'HELD', reasonCode: 'ROUTE_A_SOURCE_MAPPING_INACTIVE' });
  });

  it('rejects/holds signals from an owner-mismatched source binding even when the source id is allowlisted', async () => {
    setEnv();
    const badSource = aalapSource();
    badSource.settings = {
      ...badSource.settings,
      routeA: { ...badSource.settings.routeA, ownerSubLogin: 'K02-02' },
    };
    const db = makeFakeDb({ sources: [badSource, httpSource()] });
    const { intake } = makeService(db);
    const out = await intake.ingestWebhook(SOURCE_CONN_ID, JSON.stringify(aalapWebhook([aalapLeg()])), { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(out).toMatchObject({ received: 1, emitted: 0, held: 1 });
    expect(out.results[0]).toMatchObject({ status: 'HELD' });
    expect(['ROUTE_A_OWNER_MISMATCH', 'ROUTE_A_SOURCE_OWNER_MISMATCH']).toContain(out.results[0].reasonCode);
    expect(db.__outbox).toHaveLength(0);
  });

  it('holds strategy when eligibility fails (e.g. Route A mapping source mismatch) and replays after fix', async () => {
    setEnv();
    let resolved = false;
    const db = makeFakeDb({
      resolveMapping: () => {
        if (!resolved) return { status: 'NOT_FOUND' };
        return {
          status: 'RESOLVED',
          mapping: {},
          template: {
            id: 'tpl-1', templateCode: 'ALP-IVS-001', baseStrategyId: STRATEGY_ID, status: 'APPROVED', isActive: true,
            riskConfig: { maxLots: 5, maxOpenPositions: 1, maxCapital: 50000 },
          },
        };
      },
    });
    const { intake } = makeService(db);
    const body = JSON.stringify(aalapWebhook([aalapLeg()]));
    const first = await intake.ingestWebhook(SOURCE_CONN_ID, body, { 'x-webhook-secret': 'whsec_test' }, '127.0.0.1');
    expect(first.held).toBe(1);
    const eventId = first.results[0].eventId;
    expect(first.results[0].reasonCode).toBe('ROUTE_A_SOURCE_MAPPING_NOT_FOUND');
    expect(db.__outbox).toHaveLength(0);

    resolved = true;
    const replay = await intake.replayEvent(eventId);
    expect(replay.replayed).toBe(true);
    expect(replay.result).toMatchObject({ status: 'EMITTED', strategyId: STRATEGY_ID });
    expect(db.__outbox).toHaveLength(1);
    const event = db.__sourceEvents.find((e: any) => e.id === eventId);
    expect(event).toMatchObject({ status: 'EMITTED', signalId: db.__outbox[0].signalId, outboxId: db.__outbox[0].id });
    expect(JSON.stringify(db.__sourceEvents)).not.toContain('whsec_test');
  });
});

describe('Route A generic HMAC webhook + poll intake', () => {
  function genericPayload(overrides: Record<string, any> = {}) {
    return {
      externalStrategyId: 'GEN-1',
      externalTradeReferenceId: 'GEN-TR-1',
      externalEntrySignalId: 'GEN-EVT-1',
      direction: 'ENTRY',
      instrument: 'NIFTY',
      exchange: 'NSE',
      segment: 'FO',
      legs: [
        { action: 'BUY', side: 'CE', strike: 25000, expiry: '2026-12-17', token: '58626', quantity: 65, orderType: 'MARKET', limitPrice: 120.5 },
      ],
      ...overrides,
    };
  }

  function makeGenericDb() {
    const db = makeFakeDb({
      resolveMapping: (_sourceId: string, externalStrategyId: string) => {
        if (externalStrategyId === 'GEN-1') {
          return {
            status: 'RESOLVED',
            mapping: { id: 'ext-map-2', sourceId: HTTP_SOURCE_CONN_ID, externalStrategyId: 'GEN-1', ruleTemplateId: 'tpl-2', isActive: true },
            template: {
              id: 'tpl-2', templateCode: 'GEN-001', baseStrategyId: STRATEGY_ID, status: 'APPROVED', isActive: true,
              riskConfig: { maxLots: 5, maxOpenPositions: 1, maxCapital: 50000 },
            },
          };
        }
        return { status: 'NOT_FOUND' };
      },
    });
    // Route A mapping for HTTP source
    db.__mappings.set(STRATEGY_ID, {
      id: 'map-2', strategyId: STRATEGY_ID, externalStrategyId: EXTERNAL_ID,
      ownerSubLogin: 'K01-01', sourceId: HTTP_ROUTE_A_SOURCE_ID, canonicalStrategyId: CANONICAL_ID,
      configVersion: 1, lastPushedVersion: '1.0.0', kuberStrategyStatus: 'REGISTERED_INACTIVE',
    });
    return db;
  }

  it('holds a provider LIMIT signal missing price with a clear reason and keeps the source event HELD', async () => {
    setEnv();
    const db = makeGenericDb();
    const { intake } = makeService(db);
    const raw = JSON.stringify(genericPayload({
      externalEntrySignalId: 'GEN-EVT-LIMIT-NOPRICE',
      legs: [
        { action: 'BUY', side: 'CE', strike: 25000, expiry: '2026-12-17', token: '58626', quantity: 65, orderType: 'LIMIT' },
      ],
    }));
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', 'whsec_test').update(`${ts}.${raw}`).digest('hex');
    const out = await intake.ingestWebhook(
      HTTP_SOURCE_CONN_ID,
      raw,
      { 'x-webhook-signature': signature, 'x-webhook-timestamp': ts },
      '127.0.0.1',
    );
    expect(out).toMatchObject({ received: 1, emitted: 0, held: 1 });
    expect(out.results[0]).toMatchObject({ status: 'HELD', reasonCode: 'ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING' });
    expect(out.results[0].reasonMessage).toContain('signal.price');
    expect(db.__outbox).toHaveLength(0);
  });

  it('verifies HMAC signature/timestamp and rejects invalid or expired signatures', async () => {
    setEnv();
    const db = makeGenericDb();
    const { intake } = makeService(db);
    const raw = JSON.stringify(genericPayload());
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', 'whsec_test').update(`${ts}.${raw}`).digest('hex');
    const out = await intake.ingestWebhook(
      HTTP_SOURCE_CONN_ID,
      raw,
      { 'x-webhook-signature': signature, 'x-webhook-timestamp': ts },
      '127.0.0.1',
    );
    expect(out).toMatchObject({ received: 1, emitted: 1, held: 0 });
    expect(db.__outbox).toHaveLength(1);
    expect(db.__outbox[0].requestPayload).toMatchObject({
      externalStrategyId: EXTERNAL_ID,
      canonicalStrategyId: CANONICAL_ID,
      sourceId: HTTP_ROUTE_A_SOURCE_ID,
      sourceType: 'SCREENER',
      signal: {
        signalType: 'ENTRY', side: 'BUY', exchange: 'NSE', segment: 'FO', symbol: 'NIFTY', token: '58626',
        quantity: 65, orderType: 'MARKET', product: 'NRML', validity: 'DAY', price: 120.5,
      },
    });

    // Invalid signature
    await expect(intake.ingestWebhook(
      HTTP_SOURCE_CONN_ID, JSON.stringify(genericPayload({ externalEntrySignalId: 'E2' })),
      { 'x-webhook-signature': '0'.repeat(64), 'x-webhook-timestamp': ts }, '127.0.0.1',
    )).rejects.toBeInstanceOf(UnauthorizedException);

    // Expired timestamp
    const oldTs = String(Math.floor(Date.now() / 1000) - 1000);
    const oldSig = createHmac('sha256', 'whsec_test').update(`${oldTs}.${raw}`).digest('hex');
    await expect(intake.ingestWebhook(
      HTTP_SOURCE_CONN_ID, raw, { 'x-webhook-signature': oldSig, 'x-webhook-timestamp': oldTs }, '127.0.0.1',
    )).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects webhook from non-allowlisted IP when settings.webhook.allowedIps is configured', async () => {
    setEnv();
    const db = makeGenericDb();
    db.__sources.get(HTTP_SOURCE_CONN_ID).settings.webhook.allowedIps = ['10.0.0.1'];
    const { intake } = makeService(db);
    const raw = JSON.stringify(genericPayload());
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', 'whsec_test').update(`${ts}.${raw}`).digest('hex');
    await expect(intake.ingestWebhook(
      HTTP_SOURCE_CONN_ID, raw, { 'x-webhook-signature': signature, 'x-webhook-timestamp': ts }, '10.0.0.9',
    )).rejects.toBeInstanceOf(ForbiddenException);
    const ok = await intake.ingestWebhook(
      HTTP_SOURCE_CONN_ID, raw, { 'x-webhook-signature': signature, 'x-webhook-timestamp': ts }, '10.0.0.1',
    );
    expect(ok.emitted).toBe(1);
  });

  it('polls generic HTTP source through adapter listSignals/parseSignal -> producer outbox', async () => {
    setEnv();
    const db = makeGenericDb();
    const fetchMock = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === '/signals') {
        return new Response(JSON.stringify({ items: [genericPayload({ externalEntrySignalId: 'POLL-1' })] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });
    const { intake } = makeService(db, { fetchMock });
    const out = await intake.pollSource(HTTP_SOURCE_CONN_ID);
    expect(out).toMatchObject({ ok: true, fetched: 1, emitted: 1, held: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(db.__outbox).toHaveLength(1);
    expect(db.__outbox[0].requestPayload.signal).toMatchObject({ symbol: 'NIFTY', token: '58626', quantity: 65 });
  });

  it('polls Aalap closed calls via real adapter; EXIT without legs is held honestly; provider error is returned safely', async () => {
    setEnv();
    const db = makeFakeDb({
      resolveMapping: () => ({
        status: 'RESOLVED',
        mapping: {},
        template: { id: 'tpl-1', templateCode: 'ALP-IVS-001', baseStrategyId: STRATEGY_ID, status: 'APPROVED', isActive: true, riskConfig: { maxLots: 5, maxCapital: 50000 } },
      }),
    });
    const responses: Record<string, any> = {
      '/api/Auth/Login': { Status: true, StatusCode: 200, Result: { AccessToken: 'jwt-1', TokenExpiresIn: 86400 } },
      '/api/AalapToTalkStrategies/getCloseTradingCalls': {
        Status: true, StatusCode: 200,
        Result: [{ Unique_S_ID: 'IV-A', ScripName: 'NIFTY', Exchange: 'NFO', StrategyName: 'IVS', CreatedOn: '2026-12-14T15:20:00' }],
      },
    };
    const fetchMock = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (responses[path]) {
        return new Response(JSON.stringify(responses[path]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ Status: false, StatusCode: 404, Message: 'not found' }), { status: 404 });
    });
    const { intake } = makeService(db, { fetchMock });
    const out = await intake.pollSource(SOURCE_CONN_ID);
    expect(out.ok).toBe(true);
    expect(out.fetched).toBe(1);
    expect(out.held).toBe(1);
    expect(out.results[0]).toMatchObject({ status: 'HELD', reasonCode: 'ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING', externalStrategyId: 'IVS' });
    expect(db.__outbox).toHaveLength(0);
    // login + closed calls at least
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Provider error path does not throw and reports safely
    const failingDb = makeFakeDb();
    const failFetch = vi.fn(async () => new Response(JSON.stringify({ Status: false, StatusCode: 500, Message: 'down' }), { status: 500 }));
    const { intake: failingIntake } = makeService(failingDb, { fetchMock: failFetch });
    const failed = await failingIntake.pollSource(SOURCE_CONN_ID);
    expect(failed).toMatchObject({ ok: false, emitted: 0, held: 0 });
    expect(failed.errorCode).toBeTruthy();
    expect(failingDb.__outbox).toHaveLength(0);
  });

  it('poll-all only polls enabled sources with pollingEnabled binding', async () => {
    setEnv();
    const db = makeGenericDb();
    const fetchMock = vi.fn(async (url: string) => {
      if (new URL(url).pathname === '/signals') {
        return new Response(JSON.stringify({ items: [genericPayload({ externalEntrySignalId: 'POLL-ALL-1' })] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    });
    const { intake } = makeService(db, { fetchMock });
    const out = await intake.pollAllSources();
    // Aalap source has pollingEnabled false -> skipped; HTTP source pollingEnabled true -> polled
    expect(out.sourcesPolled).toBe(1);
    expect(out.emitted).toBe(1);
    expect(out.summaries[0].sourceId).toBe(HTTP_SOURCE_CONN_ID);
  });
});
