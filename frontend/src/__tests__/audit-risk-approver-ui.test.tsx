import { describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";

let mockRole = "risk_approver";

const hierarchy = ["viewer", "analyst", "trader", "risk_approver", "admin"];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Auth User", email: "u@test.local", role: mockRole, desk: "Risk" },
    hasAccess: (required: string) => {
      const u = hierarchy.indexOf(mockRole);
      const r = hierarchy.indexOf(required);
      return u >= 0 && r >= 0 && u >= r;
    },
    hasRole: (...roles: string[]) => roles.includes(mockRole),
  }),
}));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return { ...actual, useToast: () => ({ addToast: vi.fn(), removeToast: vi.fn(), toasts: [] }) };
});

const nowIso = new Date().toISOString();
const view = {
  strategyId: "strategy-1",
  riskGovernanceStatus: "RISK_CONFIGURATION_PENDING",
  contract: {
    schemaVersion: "1.0",
    riskConfigId: "RG-TEST-1",
    riskConfigVersion: 1,
    ownerUserId: "u1",
    clientId: "CLIENT-1",
    standardRiskPercent: 1,
    capitalBasis: 100000,
    standardRiskAmount: 1000,
    maximumLoss: 1000,
    maximumCapital: 100000,
    maximumStrategies: 1,
    aggregateRisk: { maxAggregateRiskAmount: 5000, maxAggregateRiskPercent: 5, policyReference: "MASTER:1" },
    exceptionCeiling: {
      standardRiskPercent: 1,
      requestedExceptionRiskPercent: 0,
      maxApprovedExceptionPercent: 0,
      maxExceptionLossAmount: 0,
      justification: "",
      requestedBy: "",
      authorizedApprover: "",
      authorizedApproverRole: "",
      approvedAt: null,
      effectiveDate: null,
      expiryDate: null,
      status: "NONE",
    },
    policyReference: { policyId: "MASTER", policyVersion: 1, masterPolicyVersion: 1, policyHash: null },
    approvalStatus: "DRAFT",
    approvedBy: null,
    approvedAt: null,
    effectiveDate: null,
    lastUpdatedAt: nowIso,
  },
  report: {
    decision: "NO_GO",
    fieldChecksPassed: true,
    fields: {},
    reasons: [],
    metrics: null,
  },
  applicablePolicy: { master: { version: 1 }, user: {} },
  validatedAt: nowIso,
  approvedBy: null,
  approvedAt: null,
  history: [],
};

vi.mock("@/api/risk-governance", () => ({
  RiskGovernanceApi: {
    getStrategy: vi.fn(async () => view),
    validate: vi.fn(),
    approve: vi.fn(),
    refreshKuberAlpha: vi.fn(),
  },
}));

import { RiskGovernanceSummaryCard } from "@/components/strategies/risk-governance-summary";

describe("RiskGovernanceSummaryCard maker-checker visibility", () => {
  beforeEach(() => {
    mockRole = "risk_approver";
  });

  it("shows approve control for risk_approver but not for a read-only viewer", async () => {
    const first = render(<RiskGovernanceSummaryCard strategyId="strategy-1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Approve risk governance/i })).toBeInTheDocument());
    first.unmount();

    mockRole = "viewer";
    render(<RiskGovernanceSummaryCard strategyId="strategy-1" />);
    await waitFor(() => expect(screen.getByText(/Master Risk Governance Configuration/i)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Approve risk governance/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Validate GO \/ NO-GO/i })).toBeDisabled();
  });

  it("enforces the full maker-checker role matrix on the risk governance card", async () => {
    const expected: Record<string, { approve: boolean; validateEnabled: boolean }> = {
      admin: { approve: true, validateEnabled: true },
      risk_approver: { approve: true, validateEnabled: true },
      trader: { approve: false, validateEnabled: true },
      analyst: { approve: false, validateEnabled: true },
      viewer: { approve: false, validateEnabled: false },
    };
    for (const [role, expectations] of Object.entries(expected)) {
      mockRole = role;
      render(<RiskGovernanceSummaryCard strategyId="strategy-1" />);
      await waitFor(() => expect(screen.getByText("Master Risk Governance Configuration")).toBeInTheDocument());
      const approve = screen.queryByRole("button", { name: /Approve risk governance/i });
      if (expectations.approve) expect(approve, `${role} should see approve`).toBeInTheDocument();
      else expect(approve, `${role} must not see approve`).not.toBeInTheDocument();
      const validate = screen.getByRole("button", { name: /Validate GO \/ NO-GO/i });
      if (expectations.validateEnabled) expect(validate, `${role} validate enabled`).toBeEnabled();
      else expect(validate, `${role} validate disabled`).toBeDisabled();
      expect(screen.getByRole("button", { name: /Refresh Kuber Alpha status/i })).toBeEnabled();
      cleanup();
    }
  });
});
