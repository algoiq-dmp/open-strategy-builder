import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createIntegrationHarness, type IntegrationHarness } from './helpers/integration-harness';

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

const BASE_LEG = {
  action: 'SELL',
  side: 'CE',
  strikeMethod: 'ATM',
  strikeDistance: 0,
  expiry: 'WEEKLY',
  quantity: 1,
  lotRatio: 1,
};

const ENV_KEYS = [
  'KUBER_ALPHA_BASE_URL',
  'KUBER_ALPHA_USERNAME',
  'KUBER_ALPHA_PASSWORD',
  'KUBER_ALPHA_SERVICE_ID',
  'KUBER_ALPHA_SERVICE_SECRET',
  'INTEGRATION_SETTINGS_PATH',
];

suite('Sprint 2 backend expansion (roles, integration settings, versions, external sources, monitoring)', () => {
  let harness: IntegrationHarness;
  let tempDir: string;
  let settingsPath: string;
  let sequence = 0;
  const cookies: Record<string, string> = {};
  const savedEnv: Record<string, string | undefined> = {};

  async function createStrategy(cookie: string, name?: string): Promise<any> {
    sequence += 1;
    const res = await harness.call(
      '/api/strategies',
      {
        method: 'POST',
        body: JSON.stringify({
          name: name || `HARNESS S2 ${sequence} ${Date.now()}`,
          family: 'CUSTOM',
          legs: [BASE_LEG],
        }),
      },
      cookie,
    );
    expect(res.status, await res.clone().text()).toBe(201);
    return res.json();
  }

  beforeAll(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-s2-'));
    settingsPath = path.join(tempDir, 'integration-settings.json');
    process.env.INTEGRATION_SETTINGS_PATH = settingsPath;
    delete process.env.KUBER_ALPHA_BASE_URL;
    delete process.env.KUBER_ALPHA_USERNAME;
    delete process.env.KUBER_ALPHA_PASSWORD;
    delete process.env.KUBER_ALPHA_SERVICE_ID;
    delete process.env.KUBER_ALPHA_SERVICE_SECRET;

    harness = await createIntegrationHarness(TEST_DB!);
    for (const role of ['admin', 'trader', 'analyst', 'risk_approver', 'viewer'] as const) {
      const login = await harness.loginAs(role);
      expect(login.status, `login ${role}`).toBe(201);
      cookies[role] = login.cookie;
    }
  }, 180000);

  afterAll(async () => {
    if (harness) await harness.close();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key] as string;
    }
  });

  // ------------------------------------------------------------ strategy testing role matrix

  it('strategy testing approval/emergency-stop endpoints enforce role matrix and independence', async () => {
    const created = await createStrategy(cookies.trader);

    // Route-level role guards.
    const viewerApproval = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/approval`,
      { method: 'POST', body: JSON.stringify({ action: 'DEVELOPER_SIGN_OFF' }) },
      cookies.viewer,
    );
    expect(viewerApproval.status).toBe(403);
    const analystEmergency = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/emergency-stop`,
      { method: 'POST', body: JSON.stringify({ reason: 'role matrix test' }) },
      cookies.analyst,
    );
    expect(analystEmergency.status).toBe(403);

    // Service-level exact role checks (route allows analyst/trader respectively).
    const analystDev = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/approval`,
      { method: 'POST', body: JSON.stringify({ action: 'DEVELOPER_SIGN_OFF' }) },
      cookies.analyst,
    );
    expect(analystDev.status).toBe(400);
    expect(await analystDev.text()).toMatch(/Developer sign-off requires admin or trader role/i);

    const traderQa = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/approval`,
      { method: 'POST', body: JSON.stringify({ action: 'QA_APPROVE' }) },
      cookies.trader,
    );
    expect(traderQa.status).toBe(400);
    expect(await traderQa.text()).toMatch(/Independent QA approval requires admin or analyst role/i);

    // Analyst reaches the service QA gate (fails on missing developer signoff, not role).
    const analystQa = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/approval`,
      { method: 'POST', body: JSON.stringify({ action: 'QA_APPROVE' }) },
      cookies.analyst,
    );
    expect(analystQa.status).toBe(409);
    expect(await analystQa.text()).toMatch(/DEVELOPER_SIGNOFF_REQUIRED|Developer sign-off/i);

    // Non-admin cannot LIVE_APPROVE.
    const analystLive = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/approval`,
      { method: 'POST', body: JSON.stringify({ action: 'LIVE_APPROVE' }) },
      cookies.analyst,
    );
    expect(analystLive.status).toBe(400);
    expect(await analystLive.text()).toMatch(/LIVE APPROVED requires admin role/i);

    // Emergency stop by trader freezes safety config and blocks release approval.
    const stop = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/emergency-stop`,
      { method: 'POST', body: JSON.stringify({ reason: 'Sprint 2 role matrix emergency stop' }) },
      cookies.trader,
    );
    expect([200, 201]).toContain(stop.status);
    const safety = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/safety-config`,
      {},
      cookies.admin,
    );
    expect(safety.status).toBe(200);
    expect((await safety.json()).emergencyStopped).toBe(true);
    const approvalRow = await harness.prisma.strategyReleaseApproval.findFirst({
      where: { strategyId: created.id } as any,
    });
    expect(approvalRow?.releaseStatus).toBe('BLOCKED');

    // Viewer cannot reset; trader resets emergency flag.
    const viewerReset = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/emergency-reset`,
      { method: 'POST', body: '{}' },
      cookies.viewer,
    );
    expect(viewerReset.status).toBe(403);
    const reset = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/emergency-reset`,
      { method: 'POST', body: '{}' },
      cookies.trader,
    );
    expect([200, 201]).toContain(reset.status);
    const safetyAfter = await harness.call(
      `/api/strategy-testing/strategies/${created.id}/safety-config`,
      {},
      cookies.admin,
    );
    expect((await safetyAfter.json()).emergencyStopped).toBe(false);
  }, 30000);

  // ------------------------------------------------------------ integration settings & SSRF

  it('integration settings validate URLs, mask secrets, persist ciphertext only and restrict access', async () => {
    const viewer = await harness.call('/api/integration-settings/kuber-alpha', {}, cookies.viewer);
    expect(viewer.status).toBe(403);

    const invalid = await harness.call(
      '/api/integration-settings/kuber-alpha',
      {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: 'not-a-url',
          username: 'svc',
          password: 'TestPassword123!',
          serviceId: 'strategy-factory',
          apiKey: 'test-api-key-value',
        }),
      },
      cookies.admin,
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.text()).toMatch(/absolute http\(s\) URL/i);

    const invalidService = await harness.call(
      '/api/integration-settings/kuber-alpha',
      {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: 'https://ka.example',
          username: 'svc',
          password: 'TestPassword123!',
          serviceId: 'bad service id!',
          apiKey: 'test-api-key-value',
        }),
      },
      cookies.admin,
    );
    expect(invalidService.status).toBe(400);

    const saved = await harness.call(
      '/api/integration-settings/kuber-alpha',
      {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: 'https://ka.example/',
          username: 'svc-user',
          password: 'TestPassword123!',
          serviceId: 'strategy-factory',
          apiKey: 'test-api-key-value',
        }),
      },
      cookies.admin,
    );
    expect([200, 201]).toContain(saved.status);
    const savedBody = await saved.json();
    expect(savedBody).toMatchObject({
      hasPassword: true,
      hasApiKey: true,
      configured: true,
      serviceId: 'strategy-factory',
    });
    const statusText = JSON.stringify(savedBody);
    expect(statusText).not.toContain('TestPassword123!');
    expect(statusText).not.toContain('test-api-key-value');

    const status = await harness.call('/api/integration-settings/kuber-alpha', {}, cookies.admin);
    expect(status.status).toBe(200);
    const statusBody = await status.json();
    expect(statusBody.hasPassword).toBe(true);
    expect(statusBody.hasApiKey).toBe(true);
    expect(JSON.stringify(statusBody)).not.toContain('TestPassword123!');
    expect(JSON.stringify(statusBody)).not.toContain('test-api-key-value');

    expect(fs.existsSync(settingsPath)).toBe(true);
    const rawFile = fs.readFileSync(settingsPath, 'utf8');
    expect(rawFile).not.toContain('TestPassword123!');
    expect(rawFile).not.toContain('test-api-key-value');
    expect(rawFile).toMatch(/cipher|v1\./i);
  }, 30000);

  it('external-source creation rejects SSRF targets and accepts reserved public test domains', async () => {
    const basePayload = {
      name: 'HARNESS S2 Source',
      provider: 'AALAP',
      authType: 'API_KEY',
      apiBaseUrl: 'https://provider.example/api',
      credentials: { apiKey: 'test-key' },
    };
    const blocked = await harness.call(
      '/api/external-sources',
      {
        method: 'POST',
        body: JSON.stringify({ ...basePayload, apiBaseUrl: 'http://127.0.0.1:8080/api' }),
      },
      cookies.admin,
    );
    expect(blocked.status).toBe(400);
    expect(await blocked.text()).toMatch(/private|loopback|link-local/i);

    const metadata = await harness.call(
      '/api/external-sources',
      {
        method: 'POST',
        body: JSON.stringify({ ...basePayload, apiBaseUrl: 'http://169.254.169.254/latest' }),
      },
      cookies.admin,
    );
    expect(metadata.status).toBe(400);

    const viewer = await harness.call(
      '/api/external-sources',
      { method: 'POST', body: JSON.stringify(basePayload) },
      cookies.viewer,
    );
    expect(viewer.status).toBe(403);

    const created = await harness.call(
      '/api/external-sources',
      { method: 'POST', body: JSON.stringify(basePayload) },
      cookies.admin,
    );
    expect(created.status, await created.clone().text()).toBe(201);
    const source = await created.json();
    expect(source.apiBaseUrl).toBe('https://provider.example/api');

    const disabled = await harness.call(
      `/api/external-sources/${source.id}/enabled`,
      { method: 'POST', body: JSON.stringify({ enabled: false }) },
      cookies.admin,
    );
    expect([200, 201]).toContain(disabled.status);
    const rotated = await harness.call(
      `/api/external-sources/${source.id}/credentials`,
      {
        method: 'POST',
        body: JSON.stringify({ credentials: { apiKey: 'rotated-test-key' } }),
      },
      cookies.admin,
    );
    expect([200, 201]).toContain(rotated.status);
    expect(JSON.stringify(await rotated.json())).not.toContain('rotated-test-key');

    const deleted = await harness.call(
      `/api/external-sources/${source.id}`,
      { method: 'DELETE' },
      cookies.admin,
    );
    expect([200, 204]).toContain(deleted.status);
  }, 30000);

  // ------------------------------------------------------------ versions rollback via API

  it('versions API creates a snapshot and rollback restores previous fields but always DRAFT', async () => {
    const created = await createStrategy(cookies.trader, `HARNESS S2 ROLLBACK ${Date.now()}`);
    const originalName = created.name;

    const v2 = await harness.call(
      `/api/versions/${created.id}`,
      { method: 'POST', body: JSON.stringify({ changes: 'Sprint 2 checkpoint' }) },
      cookies.trader,
    );
    expect([200, 201]).toContain(v2.status);

    const updated = await harness.call(
      `/api/strategies/${created.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ name: `${originalName} edited`, status: 'READY' }),
      },
      cookies.trader,
    );
    // READY without governance must be rejected (publication gate); retry name-only edit.
    if (updated.status !== 200) {
      const nameOnly = await harness.call(
        `/api/strategies/${created.id}`,
        { method: 'PUT', body: JSON.stringify({ name: `${originalName} edited` }) },
        cookies.trader,
      );
      expect(nameOnly.status).toBe(200);
    } else {
      expect((await updated.json()).status).not.toBe('READY');
    }

    const versionsRes = await harness.call(`/api/versions/${created.id}`, {}, cookies.trader);
    expect(versionsRes.status).toBe(200);
    const versions = await versionsRes.json();
    expect(Array.isArray(versions)).toBe(true);
    const first = versions.find((v: any) => v.version === 1) || versions[0];
    expect(first).toBeTruthy();
    const rollbackAuditBefore = await harness.prisma.auditLog.count({
      where: { action: { contains: 'rollback' } },
    });

    const rollback = await harness.call(
      `/api/versions/rollback/${created.id}/${first.id}`,
      { method: 'POST', body: '{}' },
      cookies.trader,
    );
    expect([200, 201]).toContain(rollback.status);
    const after = await harness.call(`/api/strategies/${created.id}`, {}, cookies.trader);
    const strategy = await after.json();
    expect(strategy.name).toBe(originalName);
    expect(strategy.status).toBe('DRAFT');
    const versionsAfter = await (
      await harness.call(`/api/versions/${created.id}`, {}, cookies.trader)
    ).json();
    expect(versionsAfter.length).toBeGreaterThan(versions.length);
    // @AuditLog writes asynchronously after the response; poll briefly for the audit row.
    let rollbackAuditAfter = rollbackAuditBefore;
    for (let attempt = 0; attempt < 40 && rollbackAuditAfter <= rollbackAuditBefore; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      rollbackAuditAfter = await harness.prisma.auditLog.count({
        where: { action: { contains: 'rollback' } },
      });
    }
    expect(rollbackAuditAfter).toBeGreaterThan(rollbackAuditBefore);
  }, 30000);

  // ------------------------------------------------------------ monitoring

  it('monitoring Prometheus endpoint is public and metrics/logs are guard-protected', async () => {
    const prom = await harness.call('/api/monitoring/metrics/prometheus', {});
    expect(prom.status).toBe(200);
    const text = await prom.text();
    expect(text).toContain('kuber_api_up 1');
    expect(text).toContain('kuber_db_up 1');
    expect(text).toContain('kuber_http_requests_total');
    expect(text).toContain('kuber_api_event_loop_lag_seconds');

    const unauth = await harness.call('/api/monitoring/metrics', {});
    expect(unauth.status).toBe(401);
    const viewer = await harness.call('/api/monitoring/metrics', {}, cookies.viewer);
    expect(viewer.status).toBe(403);
    const viewerLogs = await harness.call('/api/monitoring/logs', {}, cookies.viewer);
    expect(viewerLogs.status).toBe(403);
    const admin = await harness.call('/api/monitoring/metrics', {}, cookies.admin);
    expect(admin.status).toBe(200);
    const metrics = await admin.json();
    expect(metrics.apiStatus).toBe('healthy');
    expect(metrics.dbStatus).toBe('healthy');
    expect(typeof metrics.eventLoopLagMs?.p95).toBe('number');
  }, 30000);
});
