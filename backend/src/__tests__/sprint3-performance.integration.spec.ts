import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationHarness, type IntegrationHarness } from './helpers/integration-harness';

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

suite('Sprint 3 read-path caches and ETags (real guard stack + scratch PostgreSQL)', () => {
  let harness: IntegrationHarness;
  let adminCookie = '';
  let analystCookie = '';

  beforeAll(async () => {
    harness = await createIntegrationHarness(TEST_DB!);
    const admin = await harness.loginAs('admin');
    expect(admin.status).toBe(201);
    adminCookie = admin.cookie;
    const analyst = await harness.loginAs('analyst');
    expect(analyst.status).toBe(201);
    analystCookie = analyst.cookie;
  }, 180000);

  afterAll(async () => {
    if (harness) await harness.close();
  });

  it('monitoring metrics and Prometheus snapshot support ETag/304 caching', async () => {
    const metrics = await harness.call('/api/monitoring/metrics', {}, adminCookie);
    expect(metrics.status).toBe(200);
    const etag = metrics.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(metrics.headers.get('cache-control')).toContain('max-age=5');
    const body = await metrics.json();
    expect(body.apiStatus).toBe('healthy');
    expect(typeof body.eventLoopLagMs?.p95).toBe('number');

    const cachedMetrics = await harness.call(
      '/api/monitoring/metrics',
      { headers: { 'If-None-Match': etag! } },
      adminCookie,
    );
    expect(cachedMetrics.status).toBe(304);

    const prom = await harness.call('/api/monitoring/metrics/prometheus', {});
    expect(prom.status).toBe(200);
    const promEtag = prom.headers.get('etag');
    expect(promEtag).toBeTruthy();
    const promText = await prom.text();
    expect(promText).toContain('kuber_api_up 1');

    const cachedProm = await harness.call('/api/monitoring/metrics/prometheus', {
      headers: { 'If-None-Match': promEtag! },
    });
    expect(cachedProm.status).toBe(304);
  }, 30000);

  it('risk-governance policy GET does not mutate user rows or block on outbound sync', async () => {
    const suffix = Date.now();
    const email = `sprint3-policy-${suffix}@journey.test`;
    const created = await harness.call(
      '/api/users',
      {
        method: 'POST',
        body: JSON.stringify({ email, name: 'Sprint 3 Policy User', password: 'TestPass123', role: 'viewer' }),
      },
      adminCookie,
    );
    expect(created.status, await created.clone().text()).toBe(201);
    const user = await created.json();
    try {
      const before = await harness.prisma.user.findUnique({ where: { id: user.id } });
      expect(before?.clientId ?? null).toBeNull();

      const res = await harness.call(
        `/api/risk-governance/policy?ownerUserId=${encodeURIComponent(user.id)}`,
        {},
        adminCookie,
      );
      expect(res.status).toBe(200);
      const bundle = await res.json();
      expect(bundle.defaults.ownerUserId).toBe(user.id);
      expect(bundle.defaults.clientId).toBeTruthy();

      const after = await harness.prisma.user.findUnique({ where: { id: user.id } });
      expect(after?.clientId ?? null).toBeNull();

      // Explicit sync endpoint is admin-only; keep KUBER_ALPHA_BASE_URL unset so the test never
      // performs outbound network calls or mutates the shared master policy in the scratch DB.
      const prevKaUrl = process.env.KUBER_ALPHA_BASE_URL;
      delete process.env.KUBER_ALPHA_BASE_URL;
      let explicitSync: Response;
      try {
        explicitSync = await harness.call(
          '/api/risk-governance/master-policy/sync',
          { method: 'POST', body: '{}' },
          adminCookie,
        );
      } finally {
        if (prevKaUrl === undefined) delete process.env.KUBER_ALPHA_BASE_URL;
        else process.env.KUBER_ALPHA_BASE_URL = prevKaUrl;
      }
      expect([200, 201]).toContain(explicitSync!.status);
      const syncBody = await explicitSync!.json();
      expect(syncBody.synced).toBe(false);
      expect(syncBody.reason).toBe('KUBER_ALPHA_BASE_URL_NOT_CONFIGURED');

      const viewerSync = await harness.call(
        '/api/risk-governance/master-policy/sync',
        { method: 'POST', body: '{}' },
        analystCookie,
      );
      expect(viewerSync.status).toBe(403);
    } finally {
      await harness.call(`/api/users/${user.id}`, { method: 'DELETE' }, adminCookie).catch(() => undefined);
    }
  }, 30000);

  it('testing overview caches repeated reads and invalidates cache when strategies change', async () => {
    const first = await harness.call('/api/strategy-testing/overview', {}, adminCookie);
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    const second = await harness.call('/api/strategy-testing/overview', {}, adminCookie);
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    // Cached response is reused within the 5s TTL window.
    expect(secondBody.generatedAt).toBe(firstBody.generatedAt);
    expect(secondBody.totals.strategies).toBe(firstBody.totals.strategies);

    const created = await harness.call(
      '/api/strategies',
      {
        method: 'POST',
        body: JSON.stringify({
          name: `HARNESS S3 OVERVIEW ${Date.now()}`,
          family: 'CUSTOM',
          legs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 }],
        }),
      },
      adminCookie,
    );
    expect(created.status).toBe(201);
    const strategy = await created.json();
    try {
      const third = await harness.call('/api/strategy-testing/overview', {}, adminCookie);
      expect(third.status).toBe(200);
      const thirdBody = await third.json();
      expect(thirdBody.totals.strategies).toBe(firstBody.totals.strategies + 1);
      expect(thirdBody.strategies.some((row: any) => row.strategyId === strategy.id)).toBe(true);
    } finally {
      await harness.call(`/api/strategies/${strategy.id}`, { method: 'DELETE' }, adminCookie).catch(() => undefined);
    }
  }, 30000);
});
