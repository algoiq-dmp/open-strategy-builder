import { apiGet, apiPost, apiPut } from "./client";
import type { RiskGovernanceContract, RiskGovernanceStrategyView } from "@/types";

export interface RiskGovernancePolicyBundle {
  masterPolicy: Record<string, any>;
  userPolicies: Array<Record<string, any>>;
  applicableUserPolicy: Record<string, any>;
  defaults: RiskGovernanceContract;
  existing: RiskGovernanceContract | null;
  strategy: Record<string, any> | null;
}

export const RiskGovernanceApi = {
  getPolicy: (params?: { strategyId?: string; ownerUserId?: string; clientId?: string }) => {
    const q = new URLSearchParams();
    if (params?.strategyId) q.set("strategyId", params.strategyId);
    if (params?.ownerUserId) q.set("ownerUserId", params.ownerUserId);
    if (params?.clientId) q.set("clientId", params.clientId);
    const suffix = q.toString() ? `?${q.toString()}` : "";
    return apiGet<RiskGovernancePolicyBundle>(`/risk-governance/policy${suffix}`);
  },
  getStrategy: (strategyId: string) =>
    apiGet<RiskGovernanceStrategyView>(`/risk-governance/strategies/${strategyId}`),
  saveStrategy: (strategyId: string, riskGovernance: RiskGovernanceContract, reason?: string) =>
    apiPut<RiskGovernanceStrategyView>(
      `/risk-governance/strategies/${strategyId}${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`,
      { riskGovernance, reason },
    ),
  validate: (strategyId: string) =>
    apiPost<{ strategyId: string; riskGovernanceStatus: string; report: RiskGovernanceStrategyView["report"] }>(
      `/risk-governance/strategies/${strategyId}/validate`,
      {},
    ),
  approve: (strategyId: string, comment = "") =>
    apiPost<RiskGovernanceStrategyView>(`/risk-governance/strategies/${strategyId}/approve`, { comment }),
  reject: (strategyId: string, reason = "") =>
    apiPost<RiskGovernanceStrategyView>(`/risk-governance/strategies/${strategyId}/reject`, { reason }),
  requestException: (
    strategyId: string,
    body: {
      requestedExceptionRiskPercent?: number;
      maxExceptionLossAmount?: number;
      justification?: string;
      effectiveDate?: string;
      expiryDate?: string;
    },
  ) => apiPost<RiskGovernanceStrategyView>(`/risk-governance/strategies/${strategyId}/exception/request`, body),
  decideException: (
    strategyId: string,
    body: { approve: boolean; maxApprovedExceptionPercent?: number; maxExceptionLossAmount?: number; comment?: string },
  ) => apiPost<RiskGovernanceStrategyView>(`/risk-governance/strategies/${strategyId}/exception/decide`, body),
  refreshKuberAlpha: (strategyId: string) =>
    apiPost<{ available: boolean; reason?: string; riskGovernance?: Record<string, any> }>(
      `/risk-governance/strategies/${strategyId}/refresh-kuber-alpha`,
      {},
    ),
  saveMasterPolicy: (body: Record<string, any>, reason = "") =>
    apiPut(`/risk-governance/master-policy${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`, body),
  saveUserPolicy: (body: Record<string, any>, reason = "") =>
    apiPost(`/risk-governance/user-policies${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`, body),
};
