import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationHarness, type IntegrationHarness } from "./helpers/integration-harness";

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

suite("Shared integration harness (real guards + role users)", () => {
  let harness: IntegrationHarness;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    harness = await createIntegrationHarness(TEST_DB!);
    for (const role of ["admin", "trader", "analyst", "risk_approver", "viewer"] as const) {
      const login = await harness.loginAs(role);
      expect(login.status, `login ${role}`).toBe(201);
      expect(login.cookie, `cookie ${role}`).toBeTruthy();
      cookies[role] = login.cookie;
    }
  }, 120000);

  afterAll(async () => {
    if (harness) await harness.close();
  });

  it("seeds all five roles and enforces permissions through real guards", async () => {
    const adminUsers = await harness.call("/api/users", {}, cookies.admin);
    expect(adminUsers.status).toBe(200);

    for (const role of ["viewer", "analyst", "trader", "risk_approver"] as const) {
      const res = await harness.call("/api/users", {}, cookies[role]);
      expect(res.status, `${role} must not list users`).toBe(403);
    }

    const riskPolicy = await harness.call("/api/risk-governance/policy", {}, cookies.risk_approver);
    expect(riskPolicy.status).toBe(200);
    const viewerPolicy = await harness.call("/api/risk-governance/policy", {}, cookies.viewer);
    expect(viewerPolicy.status).toBe(403);
  });

  it("enforces strategy-read and monitoring-log role gates", async () => {
    for (const role of ["admin", "trader", "analyst", "risk_approver"] as const) {
      const res = await harness.call("/api/strategies", {}, cookies[role]);
      expect(res.status, `${role} GET /strategies`).toBe(200);
    }
    // Current policy: strategies list requires analyst+ (viewer is below analyst).
    const viewerStrategies = await harness.call("/api/strategies", {}, cookies.viewer);
    expect(viewerStrategies.status).toBe(403);
    const viewerLogs = await harness.call("/api/monitoring/logs", {}, cookies.viewer);
    expect(viewerLogs.status).toBe(403);
    const analystLogs = await harness.call("/api/monitoring/logs", {}, cookies.analyst);
    expect(analystLogs.status).toBe(200);
  });
});
