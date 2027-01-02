import type {
  RiskGovernanceContract,
  RiskGovernanceFieldCode,
  RiskGovernanceReport,
} from "@/types";

export const RISK_GOVERNANCE_FIELD_ORDER: RiskGovernanceFieldCode[] = [
  "OWNER_USER_ID_CLIENT_ID",
  "STANDARD_RISK_PERCENT",
  "MAXIMUM_LOSS",
  "AGGREGATE_RISK",
  "MAXIMUM_CAPITAL",
  "MAXIMUM_STRATEGIES",
  "EXCEPTION_CEILING",
];

export const RISK_GOVERNANCE_FIELD_LABELS: Record<RiskGovernanceFieldCode, string> = {
  OWNER_USER_ID_CLIENT_ID: "Owner User ID / Client ID",
  STANDARD_RISK_PERCENT: "Standard Risk %",
  MAXIMUM_LOSS: "Maximum Loss",
  AGGREGATE_RISK: "Aggregate Risk",
  MAXIMUM_CAPITAL: "Maximum Capital",
  MAXIMUM_STRATEGIES: "Maximum Strategies",
  EXCEPTION_CEILING: "Exception Ceiling",
};

export const GOVERNANCE_STATUS_LABELS: Record<string, string> = {
  DRAFT: "DRAFT",
  RISK_CONFIGURATION_PENDING: "RISK CONFIGURATION PENDING",
  RISK_VALIDATION_FAILED: "RISK VALIDATION FAILED",
  APPROVED: "APPROVED",
  READY_FOR_KUBER_ALPHA: "READY FOR KUBER ALPHA",
};

export function governanceStatusLabel(status?: string | null): string {
  const key = String(status || "RISK_CONFIGURATION_PENDING").toUpperCase();
  return GOVERNANCE_STATUS_LABELS[key] || key.replace(/_/g, " ");
}

export function governanceStatusTone(
  status?: string | null,
): "success" | "warning" | "destructive" | "info" | "neutral" {
  const key = String(status || "").toUpperCase();
  if (key === "APPROVED" || key === "READY_FOR_KUBER_ALPHA") return "success";
  if (key === "RISK_VALIDATION_FAILED") return "destructive";
  if (key === "RISK_CONFIGURATION_PENDING") return "warning";
  if (key === "DRAFT") return "neutral";
  return "info";
}

const KA_STATUS_LABELS: Record<string, string> = {
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  PENDING_APPROVAL: "Pending Approval",
  VALIDATION_FAILED: "Validation Failed",
  APPROVED_FOR_LIVE_ACTIVATION: "Approved for Live Activation",
};

export function kuberAlphaGovernanceStatusLabel(status?: string | null): string {
  const key = String(status || "").toUpperCase();
  return KA_STATUS_LABELS[key] || (status ? String(status).replace(/_/g, " ") : "—");
}

export function riskGovernanceRound2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeStandardRiskAmount(capitalBasis: number, standardRiskPercent: number): number {
  if (!Number.isFinite(capitalBasis) || !Number.isFinite(standardRiskPercent)) return 0;
  if (capitalBasis <= 0 || standardRiskPercent <= 0) return 0;
  return riskGovernanceRound2((capitalBasis * standardRiskPercent) / 100);
}

/** Local structural check used only for UI hints; the server is authoritative for GO/NO-GO. */
export function missingMandatoryGovernanceFields(contract?: RiskGovernanceContract | null): RiskGovernanceFieldCode[] {
  if (!contract) return [...RISK_GOVERNANCE_FIELD_ORDER];
  const missing: RiskGovernanceFieldCode[] = [];
  if (!contract.ownerUserId?.trim() || !contract.clientId?.trim()) missing.push("OWNER_USER_ID_CLIENT_ID");
  if (!(Number(contract.standardRiskPercent) > 0 && Number(contract.capitalBasis) > 0)) missing.push("STANDARD_RISK_PERCENT");
  if (!(Number(contract.maximumLoss) > 0)) missing.push("MAXIMUM_LOSS");
  if (!(Number(contract.aggregateRisk?.maxAggregateRiskAmount) > 0) || !(Number(contract.aggregateRisk?.maxAggregateRiskPercent) > 0)) {
    missing.push("AGGREGATE_RISK");
  }
  if (!(Number(contract.maximumCapital) > 0)) missing.push("MAXIMUM_CAPITAL");
  if (!(Number(contract.maximumStrategies) >= 1)) missing.push("MAXIMUM_STRATEGIES");
  if (!contract.exceptionCeiling?.status) missing.push("EXCEPTION_CEILING");
  return missing;
}

export function isGovernanceApproved(report?: RiskGovernanceReport | null): boolean {
  return report?.decision === "GO" && report?.approvalSatisfied === true;
}

export function formatInr(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function formatPercent(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(2)}%`;
}
