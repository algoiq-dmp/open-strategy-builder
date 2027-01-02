import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createIntegrationHarness, type IntegrationHarness } from './helpers/integration-harness';
import { acquireJobLease, releaseJobLease } from '../common/job-lease';

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

suite('Sprint 6 deep hardening (idempotency, governance lastEditedBy, strict queries, leases)', () => {
  let harness: IntegrationHarness;
  let tempDir: string;
  const cookies: Record<string, string> = {};
  const userIds: Record<string, string> = {};

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-s6-int-'));
    process.env.CONNECTIVITY_DATA_DIR = tempDir;
    process.env.CONNECTIVITY_MONITOR_DISABLED = 'true';
    harness = await createIntegrationHarness(TEST_DB!);
    for (const role of ['admin', 'trader', 'analyst', 'risk_approver'] as const) {
      const login = await harness.loginAs(role);
      expect(login.status).toBe(201);
      cookies[role] = login.cookie;
      const profile = await harness.call('/api/auth/profile', {}, login.cookie);
      expect(profile.status).toBe(200);
      const body = await profile.json();
      userIds[role] = body.id || body.user?.id || body.sub;
    }
  }, 180000);

  afterAll(async () => {
    if (harness) await harness.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('enforces DB-level screener idempotency uniqueness on IdempotencyRecord(scope,key)', async () => {
    const scope = `sprint6-screener-test-${Date.now()}`;
    const key = 'event-race-1';
    const create = () => harness.prisma.idempotencyRecord.create({
      data: { scope, key, requestHash: 'hash', status: 'COMPLETED', resourceId: 'r1' },
    });
    const results = await Promise.allSettled([create(), create()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((rejected.reason as any)?.code).toBe('P2002');
    await harness.prisma.idempotencyRecord.deleteMany({ where: { scope } });
  });

  it('rejects non-finite/date query params and clamps large limits over HTTP', async () => {
    const badLimit = await harness.call('/api/connectivity/audit?limit=NaN', {}, cookies.admin);
    expect(badLimit.status).toBe(400);
    expect(await badLimit.text()).toMatch(/INVALID_QUERY/);

    const infLimit = await harness.call('/api/audit?limit=Infinity', {}, cookies.admin);
    expect(infLimit.status).toBe(400);
    expect(await infLimit.text()).toMatch(/INVALID_QUERY/);

    const badDate = await harness.call('/api/strategy-testing/strategies/any/morning-checks?date=2026-02-30', {}, cookies.admin);
    expect(badDate.status).toBe(400);
    expect(await badDate.text()).toMatch(/INVALID_QUERY/);

    const clamped = await harness.call('/api/audit?limit=99999', {}, cookies.admin);
    expect(clamped.status).toBe(200);
    expect(Array.isArray(await clamped.json())).toBe(true);

    const connectivityClamped = await harness.call('/api/connectivity/audit?limit=99999', {}, cookies.admin);
    expect(connectivityClamped.status).toBe(200);
    const connBody = await connectivityClamped.json();
    expect(connBody.entries.length).toBeLessThanOrEqual(2000);
  }, 30000);

  it('persists governance lastEditedBy on the strategy row and denies admin owner self-approval', async () => {
    const adminId = userIds.admin;
    expect(adminId).toBeTruthy();
    const now = new Date().toISOString();
    const contract = {
      schemaVersion: '1.0', riskConfigId: '', riskConfigVersion: 0,
      ownerUserId: adminId, clientId: 'CLIENT-HARNESS', standardRiskPercent: 1,
      capitalBasis: 1_000_000, standardRiskAmount: 10_000, maximumLoss: 10_000,
      maximumCapital: 1_000_000, maximumStrategies: 8,
      aggregateRisk: { maxAggregateRiskAmount: 200_000, maxAggregateRiskPercent: 2, policyReference: 'MASTER:1' },
      exceptionCeiling: {
        standardRiskPercent: 1, requestedExceptionRiskPercent: 0, maxApprovedExceptionPercent: 0,
        maxExceptionLossAmount: 0, justification: '', requestedBy: '', authorizedApprover: '',
        authorizedApproverRole: '', approvedAt: null, effectiveDate: null, expiryDate: null, status: 'NONE',
      },
      policyReference: { policyId: 'MASTER', policyVersion: 1, masterPolicyVersion: 1, policyHash: null },
      approvalStatus: 'DRAFT', approvedBy: null, approvedAt: null, effectiveDate: null, lastUpdatedAt: now,
    };
    const createRes = await harness.call(
      '/api/strategies',
      {
        method: 'POST',
        body: JSON.stringify({
          name: `HARNESS S6 GOV ${Date.now()}`, family: 'CUSTOM',
          legs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 }],
          riskGovernance: contract,
        }),
      },
      cookies.admin,
    );
    expect(createRes.status, await createRes.clone().text()).toBe(201);
    const created = await createRes.json();
    try {
      const strategyRow = await harness.prisma.strategy.findUnique({ where: { id: created.id } });
      const persisted = strategyRow?.riskGovernance as any;
      expect(persisted?.lastEditedBy).toBe(adminId);
      // Strategy create/update paths historically record the write role as 'trader';
      // the editor identity is authoritative for maker-checker.
      expect(persisted?.lastEditedByRole).toBe('trader');
      expect(persisted?.lastEditedAt).toBeTruthy();

      // Admin is both the last editor and strategy owner: self-approval is denied (no admin exemption).
      const selfApprove = await harness.call(`/api/risk-governance/strategies/${created.id}/approve`, {
        method: 'POST', body: JSON.stringify({ comment: 'self approval attempt' }),
      }, cookies.admin);
      expect(selfApprove.status).toBe(403);
      expect(await selfApprove.text()).toMatch(/maker-checker/i);

      // Independent risk approver is not the editor/owner and can approve when field checks pass.
      const governanceRes = await harness.call(`/api/risk-governance/strategies/${created.id}`, {}, cookies.risk_approver);
      expect(governanceRes.status).toBe(200);
      const gov = await governanceRes.json();
      if (gov.report?.fieldChecksPassed && gov.report?.goNoGo) {
        const approve = await harness.call(`/api/risk-governance/strategies/${created.id}/approve`, {
          method: 'POST', body: JSON.stringify({ comment: 'independent approval' }),
        }, cookies.risk_approver);
        expect([200, 201], await approve.clone().text()).toContain(approve.status);
      }
    } finally {
      await harness.call(`/api/strategies/${created.id}`, { method: 'DELETE' }, cookies.admin).catch(() => undefined);
    }
  }, 30000);

  it('verifies multi-replica job leases against real PostgreSQL', async () => {
    const jobName = `sprint6-lease-${Date.now()}`;
    const now = Date.now();
    try {
      expect(await acquireJobLease(harness.prisma as any, jobName, 'replica-a', 5_000, now)).toBe(true);
      expect(await acquireJobLease(harness.prisma as any, jobName, 'replica-b', 5_000, now + 100)).toBe(false);
      expect(await acquireJobLease(harness.prisma as any, jobName, 'replica-a', 5_000, now + 1000)).toBe(true);
      // After expiry another replica can take over.
      expect(await acquireJobLease(harness.prisma as any, jobName, 'replica-b', 5_000, now + 7000)).toBe(true);
      // Releasing non-owner does not drop the active owner's lease.
      await releaseJobLease(harness.prisma as any, jobName, 'replica-a');
      expect(await acquireJobLease(harness.prisma as any, jobName, 'replica-c', 5_000, now + 7500)).toBe(false);
      await releaseJobLease(harness.prisma as any, jobName, 'replica-b');
      expect(await acquireJobLease(harness.prisma as any, jobName, 'replica-c', 5_000, now + 7600)).toBe(true);
    } finally {
      await harness.prisma.backgroundJobLease.deleteMany({ where: { jobName } }).catch(() => undefined);
    }
  }, 30000);
});
