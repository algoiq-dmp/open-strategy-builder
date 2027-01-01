import { describe, expect, it } from "vitest";
import {
  computeStandardRiskAmount,
  formatInr,
  formatPercent,
  governanceStatusLabel,
  governanceStatusTone,
  kuberAlphaGovernanceStatusLabel,
  missingMandatoryGovernanceFields,
} from "@/lib/risk-governance";

describe("Master Risk Governance UI helpers", () => {
  it("formats missing JSON null/undefined values as dashes, never zero", () => {
    expect(formatInr(null)).toBe("—");
    expect(formatInr(undefined)).toBe("—");
    expect(formatInr("")).toBe("—");
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(undefined)).toBe("—");
    expect(formatPercent("")).toBe("—");
    expect(formatInr(1000)).toContain("1,000");
    expect(formatPercent(1.5)).toBe("1.50%");
  });

  it("computes monetary standard risk from capital basis and percentage", () => {
    expect(computeStandardRiskAmount(1_000_000, 1)).toBe(10_000);
    expect(computeStandardRiskAmount(500_000, 0.5)).toBe(2_500);
    expect(computeStandardRiskAmount(0, 1)).toBe(0);
  });

  it("labels and tones all mandatory publication statuses", () => {
    expect(governanceStatusLabel("RISK_CONFIGURATION_PENDING")).toBe("RISK CONFIGURATION PENDING");
    expect(governanceStatusLabel("RISK_VALIDATION_FAILED")).toBe("RISK VALIDATION FAILED");
    expect(governanceStatusLabel("APPROVED")).toBe("APPROVED");
    expect(governanceStatusLabel("READY_FOR_KUBER_ALPHA")).toBe("READY FOR KUBER ALPHA");
    expect(governanceStatusTone("APPROVED")).toBe("success");
    expect(governanceStatusTone("RISK_VALIDATION_FAILED")).toBe("destructive");
    expect(governanceStatusTone("RISK_CONFIGURATION_PENDING")).toBe("warning");
  });

  it("reports all seven fields missing when contract is absent and flags incomplete contracts", () => {
    expect(missingMandatoryGovernanceFields(null)).toHaveLength(7);
    expect(
      missingMandatoryGovernanceFields({
        schemaVersion: "1.0",
        riskConfigId: "",
        riskConfigVersion: 1,
        ownerUserId: "",
        clientId: "",
        standardRiskPercent: 0,
        capitalBasis: 0,
        standardRiskAmount: 0,
        maximumLoss: 0,
        maximumCapital: 0,
        maximumStrategies: 0,
        aggregateRisk: { maxAggregateRiskAmount: 0, maxAggregateRiskPercent: 0, policyReference: "" },
        exceptionCeiling: {
          standardRiskPercent: 0, requestedExceptionRiskPercent: 0, maxApprovedExceptionPercent: 0,
          maxExceptionLossAmount: 0, justification: "", authorizedApprover: "", authorizedApproverRole: "",
          approvedAt: null, effectiveDate: null, expiryDate: null, status: "NONE",
        },
        policyReference: { policyId: "MASTER", policyVersion: 1, masterPolicyVersion: 1, policyHash: null },
        approvalStatus: "DRAFT", approvedBy: null, approvedAt: null, effectiveDate: null,
        lastUpdatedAt: new Date().toISOString(),
      }),
    ).toEqual([
      "OWNER_USER_ID_CLIENT_ID",
      "STANDARD_RISK_PERCENT",
      "MAXIMUM_LOSS",
      "AGGREGATE_RISK",
      "MAXIMUM_CAPITAL",
      "MAXIMUM_STRATEGIES",
    ]);
  });

  it("maps Kuber Alpha two-way validation status vocabulary", () => {
    expect(kuberAlphaGovernanceStatusLabel("ACCEPTED")).toBe("Accepted");
    expect(kuberAlphaGovernanceStatusLabel("PENDING_APPROVAL")).toBe("Pending Approval");
    expect(kuberAlphaGovernanceStatusLabel("VALIDATION_FAILED")).toBe("Validation Failed");
    expect(kuberAlphaGovernanceStatusLabel("APPROVED_FOR_LIVE_ACTIVATION")).toBe("Approved for Live Activation");
    expect(kuberAlphaGovernanceStatusLabel("REJECTED")).toBe("Rejected");
  });
});
