import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createIntegrationHarness, type IntegrationHarness } from './helpers/integration-harness';
import {
  buildEngineCanonical,
  buildKuberAlphaHeaders,
  newNonce,
  signCanonical,
  unixSeconds,
} from '../modules/connectivity/connectivity-crypto';
import { CONNECTIVITY_PATHS } from '../modules/connectivity/connectivity.types';
import { seedSystemRoles } from '../common/system-roles';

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

function governanceContract(
  ownerUserId: string,
  overrides: {
    standardRiskPercent?: number;
    exceptionCeiling?: Record<string, any>;
    approvalStatus?: string;
    approvedBy?: string | null;
    approvedAt?: string | null;
  } = {},
) {
  const standardRiskPercent = overrides.standardRiskPercent ?? 1;
  const capitalBasis = 1_000_000;
  const amount = (capitalBasis * standardRiskPercent) / 100;
  return {
    schemaVersion: '1.0',
    riskConfigId: '',
    riskConfigVersion: 0,
    ownerUserId,
    clientId: 'CLIENT-HARNESS',
    standardRiskPercent,
    capitalBasis,
    standardRiskAmount: amount,
    maximumLoss: amount,
    maximumCapital: 1_000_000,
    maximumStrategies: 8,
    aggregateRisk: {
      maxAggregateRiskAmount: 200_000,
      maxAggregateRiskPercent: 2,
      policyReference: 'MASTER:1',
    },
    exceptionCeiling: overrides.exceptionCeiling ?? {
      standardRiskPercent,
      requestedExceptionRiskPercent: 0,
      maxApprovedExceptionPercent: 0,
      maxExceptionLossAmount: 0,
      justification: '',
      requestedBy: '',
      authorizedApprover: '',
      authorizedApproverRole: '',
      approvedAt: null,
      effectiveDate: null,
      expiryDate: null,
      status: 'NONE',
    },
    policyReference: {
      policyId: 'MASTER',
      policyVersion: 1,
      masterPolicyVersion: 1,
      policyHash: null,
    },
    approvalStatus: overrides.approvalStatus ?? 'DRAFT',
    approvedBy: overrides.approvedBy ?? null,
    approvedAt: overrides.approvedAt ?? null,
    effectiveDate: null,
    lastUpdatedAt: new Date().toISOString(),
  };
}

suite('Sprint 1 critical security regressions (real guards + scratch PostgreSQL)', () => {
  let harness: IntegrationHarness;
  let tempConnectivityDir: string;
  let prevConnectivityDataDir: string | undefined;
  let prevConnectivityMonitorDisabled: string | undefined;
  let sequence = 0;
  const cookies: Record<string, string> = {};
  const userIds: Record<string, string> = {};

  async function createStrategy(
    cookie: string,
    extra: Record<string, any> = {},
  ): Promise<any> {
    sequence += 1;
    const res = await harness.call(
      '/api/strategies',
      {
        method: 'POST',
        body: JSON.stringify({
          name: `HARNESS SEC ${sequence} ${Date.now()}`,
          family: 'CUSTOM',
          legs: [BASE_LEG],
          ...extra,
        }),
      },
      cookie,
    );
    expect(res.status, await res.clone().text()).toBe(201);
    return res.json();
  }

  async function getGovernance(id: string, cookie = cookies.analyst): Promise<any> {
    const res = await harness.call(`/api/risk-governance/strategies/${id}`, {}, cookie);
    expect(res.status).toBe(200);
    return res.json();
  }

  async function approveGovernance(id: string): Promise<Response> {
    return harness.call(
      `/api/risk-governance/strategies/${id}/approve`,
      { method: 'POST', body: JSON.stringify({ comment: 'Independent approval (test)' }) },
      cookies.risk_approver,
    );
  }

  async function setReady(id: string): Promise<Response> {
    return harness.call(
      `/api/strategies/${id}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: 'READY' }) },
      cookies.admin,
    );
  }

  beforeAll(async () => {
    prevConnectivityDataDir = process.env.CONNECTIVITY_DATA_DIR;
    prevConnectivityMonitorDisabled = process.env.CONNECTIVITY_MONITOR_DISABLED;
    tempConnectivityDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sec-connectivity-'));
    process.env.CONNECTIVITY_DATA_DIR = tempConnectivityDir;
    process.env.CONNECTIVITY_MONITOR_DISABLED = 'true';
    process.env.ALLOW_REGISTRATION = 'false';
    harness = await createIntegrationHarness(TEST_DB!);
    for (const role of ['admin', 'trader', 'analyst', 'risk_approver', 'viewer'] as const) {
      const login = await harness.loginAs(role);
      expect(login.status, `login ${role}`).toBe(201);
      cookies[role] = login.cookie;
      userIds[role] = login.body.user.id;
    }
  }, 180000);

  afterAll(async () => {
    if (harness) await harness.close();
    try {
      fs.rmSync(tempConnectivityDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    if (prevConnectivityDataDir === undefined) delete process.env.CONNECTIVITY_DATA_DIR;
    else process.env.CONNECTIVITY_DATA_DIR = prevConnectivityDataDir;
    if (prevConnectivityMonitorDisabled === undefined) delete process.env.CONNECTIVITY_MONITOR_DISABLED;
    else process.env.CONNECTIVITY_MONITOR_DISABLED = prevConnectivityMonitorDisabled;
  }, 60000);

  // ---------------------------------------------------------------- registration & monitoring

  it('registration is fail-closed unless ALLOW_REGISTRATION is exactly true', async () => {
    const prev = process.env.ALLOW_REGISTRATION;
    try {
      delete process.env.ALLOW_REGISTRATION;
      const unset = await harness.call('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: 'harness-reg-unset@harness.test', name: 'Reg', password: 'Test1234' }),
      });
      expect(unset.status).toBe(403);

      process.env.ALLOW_REGISTRATION = 'false';
      const disabled = await harness.call('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: 'harness-reg-false@harness.test', name: 'Reg', password: 'Test1234' }),
      });
      expect(disabled.status).toBe(403);
    } finally {
      if (prev === undefined) delete process.env.ALLOW_REGISTRATION;
      else process.env.ALLOW_REGISTRATION = prev;
    }
  }, 30000);

  it('monitoring logs are role-protected and scoped to the caller for non-admins', async () => {
    const stamp = Date.now();
    const actions = {
      admin: `HARNESS_LOG_ADMIN_${stamp}`,
      trader: `HARNESS_LOG_TRADER_${stamp}`,
      analyst: `HARNESS_LOG_ANALYST_${stamp}`,
    };
    await harness.prisma.auditLog.createMany({
      data: [
        { action: actions.admin, userId: userIds.admin, newValue: 'admin-only' },
        { action: actions.trader, userId: userIds.trader, newValue: 'trader-only' },
        { action: actions.analyst, userId: userIds.analyst, newValue: 'analyst-only' },
      ],
    });

    const viewer = await harness.call('/api/monitoring/logs', {}, cookies.viewer);
    expect(viewer.status).toBe(403);
    const viewerMetrics = await harness.call('/api/monitoring/metrics', {}, cookies.viewer);
    expect(viewerMetrics.status).toBe(403);

    const trad = await harness.call('/api/monitoring/logs', {}, cookies.trader);
    expect(trad.status).toBe(200);
    const tradLogs = await trad.json();
    const tradMessages = tradLogs.map((entry: any) => entry.message).join('\n');
    expect(tradMessages).toContain(actions.trader);
    expect(tradMessages).not.toContain(actions.admin);
    expect(tradMessages).not.toContain(actions.analyst);

    const analyst = await harness.call('/api/monitoring/logs', {}, cookies.analyst);
    expect(analyst.status).toBe(200);
    const analystMessages = (await analyst.json()).map((entry: any) => entry.message).join('\n');
    expect(analystMessages).toContain(actions.analyst);
    expect(analystMessages).not.toContain(actions.admin);
    expect(analystMessages).not.toContain(actions.trader);

    const admin = await harness.call('/api/monitoring/logs', {}, cookies.admin);
    expect(admin.status).toBe(200);
    const adminMessages = (await admin.json()).map((entry: any) => entry.message).join('\n');
    expect(adminMessages).toContain(actions.admin);
    expect(adminMessages).toContain(actions.trader);
    expect(adminMessages).toContain(actions.analyst);

    const analystMetrics = await harness.call('/api/monitoring/metrics', {}, cookies.analyst);
    expect(analystMetrics.status).toBe(200);
    const metrics = await analystMetrics.json();
    expect(metrics.eventLoopLagMs).toEqual(
      expect.objectContaining({ p50: expect.any(Number), p95: expect.any(Number), p99: expect.any(Number) }),
    );
  }, 30000);

  // ---------------------------------------------------------------- risk governance

  it('strips a client-forged exception approval/ceiling on save and update', async () => {
    const now = new Date().toISOString();
    const forged = governanceContract(userIds.trader, {
      exceptionCeiling: {
        standardRiskPercent: 1,
        requestedExceptionRiskPercent: 2,
        maxApprovedExceptionPercent: 2,
        maxExceptionLossAmount: 200_000,
        justification: 'forged by client payload',
        requestedBy: userIds.trader,
        authorizedApprover: 'forged-approver',
        authorizedApproverRole: 'risk_approver',
        approvedAt: now,
        effectiveDate: now,
        expiryDate: new Date(Date.now() + 86400000).toISOString(),
        status: 'APPROVED',
      },
      approvalStatus: 'APPROVED',
      approvedBy: 'forged-approver',
      approvedAt: now,
    });

    const created = await createStrategy(cookies.trader, { riskGovernance: forged });
    expect(created.riskGovernance.exceptionCeiling.status).toBe('NONE');
    expect(created.riskGovernance.exceptionCeiling.maxApprovedExceptionPercent).toBe(0);
    expect(created.riskGovernance.exceptionCeiling.authorizedApprover).toBe('');
    expect(created.riskGovernance.approvalStatus).toBe('DRAFT');

    const stored = await getGovernance(created.id);
    expect(stored.contract.exceptionCeiling.status).toBe('NONE');
    expect(stored.contract.exceptionCeiling.requestedBy).toBe('');
    expect(stored.contract.approvalStatus).toBe('DRAFT');

    // Direct governance PUT with a forged APPROVED ceiling must also be neutralised.
    const forgedSecond = governanceContract(userIds.trader, {
      exceptionCeiling: {
        ...forged.exceptionCeiling,
        justification: 'second forged attempt',
      },
      approvalStatus: 'APPROVED',
      approvedBy: 'again-forged',
      approvedAt: now,
    });
    const put = await harness.call(
      `/api/risk-governance/strategies/${created.id}`,
      { method: 'PUT', body: JSON.stringify(forgedSecond) },
      cookies.trader,
    );
    expect([200, 201]).toContain(put.status);
    const afterPut = await getGovernance(created.id);
    expect(afterPut.contract.exceptionCeiling.status).toBe('NONE');
    expect(afterPut.contract.exceptionCeiling.maxApprovedExceptionPercent).toBe(0);
    expect(afterPut.contract.approvalStatus).toBe('DRAFT');
  }, 30000);

  it('enforces maker-checker for exception request/decision and persists audit rows', async () => {
    const contract = governanceContract(userIds.trader, { standardRiskPercent: 2 });
    const created = await createStrategy(cookies.trader, { riskGovernance: contract });

    // Validate before exception: 2% exceeds default 1% standard user policy -> not GO.
    const before = await getGovernance(created.id);
    expect(before.report.decision).toBe('NO_GO');

    const effectiveDate = new Date(Date.now() - 60_000).toISOString();
    const expiryDate = new Date(Date.now() + 86_400_000).toISOString();
    const requested = await harness.call(
      `/api/risk-governance/strategies/${created.id}/exception/request`,
      {
        method: 'POST',
        body: JSON.stringify({
          requestedExceptionRiskPercent: 2,
          maxExceptionLossAmount: 20_000,
          justification: 'Volatility overlay requires elevated ceiling (test)',
          effectiveDate,
          expiryDate,
        }),
      },
      cookies.admin,
    );
    expect([200, 201]).toContain(requested.status);
    const pending = await getGovernance(created.id);
    expect(pending.contract.exceptionCeiling.status).toBe('PENDING_APPROVAL');
    expect(pending.contract.exceptionCeiling.requestedBy).toBe(userIds.admin);

    // Trader is not an authorized exception approver.
    const traderDecide = await harness.call(
      `/api/risk-governance/strategies/${created.id}/exception/decide`,
      { method: 'POST', body: JSON.stringify({ approve: true, maxApprovedExceptionPercent: 2, maxExceptionLossAmount: 20_000 }) },
      cookies.trader,
    );
    expect(traderDecide.status).toBe(403);

    // The requester (admin) cannot decide their own request (maker-checker).
    const selfDecide = await harness.call(
      `/api/risk-governance/strategies/${created.id}/exception/decide`,
      { method: 'POST', body: JSON.stringify({ approve: true, maxApprovedExceptionPercent: 2, maxExceptionLossAmount: 20_000 }) },
      cookies.admin,
    );
    expect(selfDecide.status).toBe(403);
    expect(await selfDecide.text()).toMatch(/requester cannot decide/i);

    // Independent risk approver approves.
    const decide = await harness.call(
      `/api/risk-governance/strategies/${created.id}/exception/decide`,
      {
        method: 'POST',
        body: JSON.stringify({
          approve: true,
          maxApprovedExceptionPercent: 2,
          maxExceptionLossAmount: 20_000,
          comment: 'Approved after independent review (test)',
        }),
      },
      cookies.risk_approver,
    );
    expect([200, 201]).toContain(decide.status);
    const approved = await getGovernance(created.id);
    expect(approved.contract.exceptionCeiling.status).toBe('APPROVED');
    expect(approved.contract.exceptionCeiling.authorizedApproverRole).toBe('risk_approver');
    expect(approved.contract.exceptionCeiling.maxApprovedExceptionPercent).toBe(2);
    expect(
      approved.report.fieldChecksPassed,
      JSON.stringify({ reasons: approved.report.reasons, failed: approved.report.checks?.filter((c: any) => !c.passed) }),
    ).toBe(true);

    const auditRows = await harness.prisma.riskGovernanceAudit.findMany({
      where: { strategyId: created.id } as any,
      orderBy: { createdAt: 'asc' },
    });
    expect(
      auditRows.some(
        (row: any) =>
          row.action === 'EXCEPTION_APPROVED' && row.actorId === userIds.risk_approver && row.actorRole === 'risk_approver',
      ),
    ).toBe(true);
    expect(
      auditRows.some(
        (row: any) => row.action === 'STRATEGY_GOVERNANCE_SAVED' && row.actorId === userIds.trader,
      ),
    ).toBe(true);
  }, 30000);

  it('risk-affecting strategy edits and leg CRUD invalidate approved governance and downgrade READY', async () => {
    const created = await createStrategy(cookies.trader, {
      riskGovernance: governanceContract(userIds.trader),
    });
    let approval = await approveGovernance(created.id);
    expect([200, 201], await approval.clone().text()).toContain(approval.status);
    let gov = await getGovernance(created.id);
    expect(gov.contract.approvalStatus).toBe('APPROVED');
    expect(gov.riskGovernanceStatus).toBe('APPROVED');

    expect((await setReady(created.id)).status).toBe(200);
    let strategyRes = await harness.call(`/api/strategies/${created.id}`, {}, cookies.trader);
    expect((await strategyRes.json()).status).toBe('READY');

    // Risk-affecting field update invalidates approval.
    const update = await harness.call(
      `/api/strategies/${created.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ name: created.name, stopLossConfig: { enabled: true, initialStop: 123 } }),
      },
      cookies.trader,
    );
    expect(update.status).toBe(200);
    gov = await getGovernance(created.id);
    expect(gov.contract.approvalStatus).toBe('DRAFT');
    expect(gov.riskGovernanceStatus).toBe('RISK_CONFIGURATION_PENDING');
    expect(gov.strategyStatus).toBe('DRAFT');
    const invalidationAudit = await harness.prisma.riskGovernanceAudit.findMany({
      where: { strategyId: created.id, action: 'STRATEGY_GOVERNANCE_INVALIDATED' } as any,
    });
    expect(invalidationAudit.length).toBeGreaterThanOrEqual(1);

    // Re-approve, then leg create invalidates.
    expect([200, 201]).toContain((await approveGovernance(created.id)).status);
    expect((await setReady(created.id)).status).toBe(200);
    const legCreate = await harness.call(
      `/api/strategies/${created.id}/legs`,
      { method: 'POST', body: JSON.stringify(BASE_LEG) },
      cookies.trader,
    );
    expect(legCreate.status).toBe(201);
    const createdLeg = await legCreate.json();
    gov = await getGovernance(created.id);
    expect(gov.contract.approvalStatus).toBe('DRAFT');
    expect(gov.strategyStatus).toBe('DRAFT');

    // Re-approve, then leg update invalidates.
    expect([200, 201]).toContain((await approveGovernance(created.id)).status);
    expect((await setReady(created.id)).status).toBe(200);
    const legUpdate = await harness.call(
      `/api/strategies/${created.id}/legs/${createdLeg.id}`,
      { method: 'PUT', body: JSON.stringify({ quantity: 2 }) },
      cookies.trader,
    );
    expect(legUpdate.status).toBe(200);
    gov = await getGovernance(created.id);
    expect(gov.contract.approvalStatus).toBe('DRAFT');
    expect(gov.strategyStatus).toBe('DRAFT');

    // Re-approve, then leg delete invalidates.
    expect([200, 201]).toContain((await approveGovernance(created.id)).status);
    expect((await setReady(created.id)).status).toBe(200);
    const legList = await harness.call(`/api/strategies/${created.id}/legs`, {}, cookies.trader);
    const legs = await legList.json();
    const legToDelete = legs[legs.length - 1]?.id || createdLeg.id;
    const legDelete = await harness.call(
      `/api/strategies/${created.id}/legs/${legToDelete}`,
      { method: 'DELETE' },
      cookies.trader,
    );
    expect(legDelete.status).toBe(200);
    gov = await getGovernance(created.id);
    expect(gov.contract.approvalStatus).toBe('DRAFT');
    expect(gov.strategyStatus).toBe('DRAFT');

    // Re-approve, then replaceAllLegs invalidates.
    expect([200, 201]).toContain((await approveGovernance(created.id)).status);
    expect((await setReady(created.id)).status).toBe(200);
    const replace = await harness.call(
      `/api/strategies/${created.id}/legs`,
      { method: 'PUT', body: JSON.stringify([BASE_LEG, { ...BASE_LEG, side: 'PE', action: 'BUY' }]) },
      cookies.trader,
    );
    expect(replace.status).toBe(200);
    gov = await getGovernance(created.id);
    expect(gov.contract.approvalStatus).toBe('DRAFT');
    expect(gov.strategyStatus).toBe('DRAFT');
  }, 30000);

  it('rollback never restores READY/ACTIVE even from a legacy snapshot without governance', async () => {
    const created = await createStrategy(cookies.admin, {});
    const version = await harness.prisma.strategyVersion.create({
      data: {
        strategyId: created.id,
        version: 999,
        snapshot: {
          name: created.name,
          family: 'CUSTOM',
          status: 'READY',
          riskProfile: 'MEDIUM',
          legs: [],
        },
        changes: 'Legacy READY snapshot without risk governance (test fixture)',
        createdBy: 'test',
      },
    });
    const rollback = await harness.call(
      `/api/versions/rollback/${created.id}/${version.id}`,
      { method: 'POST', body: '{}' },
      cookies.admin,
    );
    expect([200, 201]).toContain(rollback.status);
    const after = await harness.call(`/api/strategies/${created.id}`, {}, cookies.admin);
    const strategy = await after.json();
    expect(strategy.status).toBe('DRAFT');
  });

  // ---------------------------------------------------------------- connectivity

  it('rejects heartbeat spoofing, replay, invalid timestamps, disabled connections, and invalid credential expiry over HTTP', async () => {
    const registerIdentity = async (identityId: string) => {
      const res = await harness.call(
        '/api/connectivity/identities',
        { method: 'POST', body: JSON.stringify({ identityId, kind: 'ENGINE', name: identityId }) },
        cookies.admin,
      );
      expect([200, 201]).toContain(res.status);
    };
    const createKey = async (identityId: string) => {
      const res = await harness.call(
        '/api/connectivity/keys',
        { method: 'POST', body: JSON.stringify({ identityId, label: 'harness-heartbeat' }) },
        cookies.admin,
      );
      expect([200, 201]).toContain(res.status);
      const body = await res.json();
      return { keyId: body.key.keyId as string, secret: body.secret as string };
    };
    const signedCall = async (
      engineId: string,
      key: { keyId: string; secret: string },
      body: Record<string, any>,
      opts: { pathValue?: string; timestamp?: string; nonce?: string } = {},
    ) => {
      const pathValue = opts.pathValue || CONNECTIVITY_PATHS.HEARTBEAT;
      const raw = JSON.stringify(body);
      const timestamp = opts.timestamp || unixSeconds();
      const nonce = opts.nonce || newNonce();
      const canonical = buildEngineCanonical('POST', pathValue, raw, engineId, key.keyId, timestamp, nonce);
      const signature = signCanonical(canonical, key.secret);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:8030',
      };
      for (const [name, value] of Object.entries(buildKuberAlphaHeaders(engineId, key.keyId, timestamp, nonce, signature))) {
        headers[name] = value;
      }
      return harness.call(pathValue, { method: 'POST', body: raw, headers });
    };

    await registerIdentity('harness-owner');
    await registerIdentity('harness-peer');
    await registerIdentity('harness-intruder');
    const ownerKey = await createKey('harness-owner');
    const intruderKey = await createKey('harness-intruder');

    const connRes = await harness.call(
      '/api/connectivity/connections',
      {
        method: 'POST',
        body: JSON.stringify({
          connectionId: 'conn-harness-hb',
          name: 'Harness heartbeat connection',
          sourceEngineId: 'harness-owner',
          destinationEngineId: 'harness-peer',
          adapter: 'generic',
          enabled: true,
        }),
      },
      cookies.admin,
    );
    expect([200, 201]).toContain(connRes.status);

    // Valid owner heartbeat activates the connection.
    const body1 = { type: 'heartbeat', connectionId: 'conn-harness-hb', sequence: 1, latencyMs: 7 };
    const nonce1 = newNonce();
    const first = await signedCall('harness-owner', ownerKey, body1, { nonce: nonce1 });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ accepted: true, connectionId: 'conn-harness-hb' });
    let conn = await (await harness.call('/api/connectivity/connections/conn-harness-hb', {}, cookies.admin)).json();
    expect(conn.connection.status).toBe('ACTIVE');
    expect(conn.connection.lastHeartbeatAtUtc).toBeTruthy();

    // Same signed request replay (same nonce) -> 409 HANDSHAKE_REPLAY.
    const replay = await signedCall('harness-owner', ownerKey, body1, { nonce: nonce1 });
    expect(replay.status).toBe(409);
    expect((await replay.json()).code).toBe('HANDSHAKE_REPLAY');

    // Spoofed heartbeat from a non-participant engine -> 403, connection state untouched.
    const spoof = await signedCall('harness-intruder', intruderKey, {
      type: 'heartbeat',
      connectionId: 'conn-harness-hb',
      sequence: 2,
    });
    expect(spoof.status).toBe(403);
    expect((await spoof.json()).code).toBe('CONNECTION_ENGINE_MISMATCH');
    const afterSpoof = await (await harness.call('/api/connectivity/connections/conn-harness-hb', {}, cookies.admin)).json();
    expect(afterSpoof.connection.status).toBe('ACTIVE');
    expect(afterSpoof.connection.lastHeartbeatAtUtc).toBe(conn.connection.lastHeartbeatAtUtc);

    const auditRes = await harness.call('/api/connectivity/audit?limit=1000', {}, cookies.admin);
    expect(auditRes.status).toBe(200);
    const auditJson = await auditRes.json();
    expect(JSON.stringify(auditJson.entries)).toContain('CONNECTION_ENGINE_MISMATCH');

    // Expired timestamp -> 401.
    const oldTimestamp = unixSeconds(new Date(Date.now() - 10_000 * 1000));
    const expired = await signedCall(
      'harness-owner',
      ownerKey,
      { type: 'heartbeat', connectionId: 'conn-harness-hb', sequence: 3 },
      { timestamp: oldTimestamp },
    );
    expect(expired.status).toBe(401);
    expect((await expired.json()).code).toBe('HANDSHAKE_TIMESTAMP_EXPIRED');

    // Tampered body / wrong secret -> 401.
    const badSig = await signedCall(
      'harness-owner',
      { keyId: ownerKey.keyId, secret: 'wrong-secret-value-1234567890' },
      { type: 'heartbeat', connectionId: 'conn-harness-hb', sequence: 4 },
    );
    expect(badSig.status).toBe(401);
    expect((await badSig.json()).code).toBe('HANDSHAKE_SIGNATURE_MISMATCH');

    // Disable connection -> owner heartbeat rejected 403 CONNECTION_DISABLED.
    const disable = await harness.call(
      '/api/connectivity/connections/conn-harness-hb',
      { method: 'PUT', body: JSON.stringify({ enabled: false }) },
      cookies.admin,
    );
    expect(disable.status).toBe(200);
    const disabledHb = await signedCall('harness-owner', ownerKey, {
      type: 'heartbeat',
      connectionId: 'conn-harness-hb',
      sequence: 5,
    });
    expect(disabledHb.status).toBe(403);
    expect((await disabledHb.json()).code).toBe('CONNECTION_DISABLED');
    const afterDisabled = await (await harness.call('/api/connectivity/connections/conn-harness-hb', {}, cookies.admin)).json();
    expect(afterDisabled.connection.status).toBe('DISABLED');

    // Invalid credential expiry -> 400 EXPIRES_AT_INVALID (not 500).
    const badExpiry = await harness.call(
      '/api/connectivity/connections/conn-harness-hb/credential',
      {
        method: 'POST',
        body: JSON.stringify({
          keyId: 'harness-bad-expiry',
          secret: 'super-secret-value-1234567890',
          expiresAtUtc: 'not-a-date',
        }),
      },
      cookies.admin,
    );
    expect(badExpiry.status).toBe(400);
    expect((await badExpiry.json()).code).toBe('EXPIRES_AT_INVALID');
  }, 60000);

  // ---------------------------------------------------------------- seed & validation matrix

  it('seedSystemRoles idempotently upserts all five roles and repairs corrupted role permissions', async () => {
    await harness.prisma.role.upsert({
      where: { name: 'risk_approver' },
      update: { permissions: [], level: 1, isSystem: false },
      create: { name: 'risk_approver', displayName: 'Risk Approver', permissions: [], level: 1, isSystem: false },
    });
    const firstCount = await seedSystemRoles(harness.prisma);
    expect(firstCount).toBe(5);
    const roles = await harness.prisma.role.findMany({
      where: { name: { in: ['admin', 'trader', 'risk_approver', 'analyst', 'viewer'] } },
    });
    expect(roles).toHaveLength(5);
    for (const role of roles) expect(role.isSystem).toBe(true);
    const approver = roles.find((role: any) => role.name === 'risk_approver');
    expect(approver?.level).toBe(80);
    expect(approver?.permissions).toContain('audit:read');
    expect(approver?.permissions).toContain('strategies:read');

    // Second run is idempotent (no duplicates, same values).
    await seedSystemRoles(harness.prisma);
    const secondCount = await harness.prisma.role.count({
      where: { name: { in: ['admin', 'trader', 'risk_approver', 'analyst', 'viewer'] } },
    });
    expect(secondCount).toBe(5);
  }, 30000);
});
