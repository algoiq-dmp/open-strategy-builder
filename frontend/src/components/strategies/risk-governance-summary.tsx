"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Badge, Button, useToast } from "@/components/ui";
import { RiskGovernanceApi } from "@/api/risk-governance";
import { useAuth } from "@/lib/auth-context";
import {
  RISK_GOVERNANCE_FIELD_LABELS,
  RISK_GOVERNANCE_FIELD_ORDER,
  formatInr,
  formatPercent,
  governanceStatusLabel,
  governanceStatusTone,
  kuberAlphaGovernanceStatusLabel,
} from "@/lib/risk-governance";
import type { RiskGovernanceStrategyView } from "@/types";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/40 py-1 text-xs last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

export function RiskGovernanceSummaryCard({ strategyId }: { strategyId: string }) {
  const [view, setView] = useState<RiskGovernanceStrategyView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { user, hasAccess } = useAuth();
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setView(await RiskGovernanceApi.getStrategy(strategyId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Master Risk Governance status.");
    } finally {
      setLoading(false);
    }
  }, [strategyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, action: () => Promise<void>, message: string) => {
    setBusy(key);
    try {
      await action();
      toast.addToast({ type: "success", title: "Master Risk Governance", message });
    } catch (err: any) {
      const details = Array.isArray(err?.data?.details) ? `: ${err.data.details.join("; ")}` : "";
      toast.addToast({
        type: "error",
        title: "Risk governance action failed",
        message: `${err instanceof Error ? err.message : String(err)}${details}`,
      });
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return <div className="rounded-lg border border-border p-4 text-xs text-muted-foreground">Loading Master Risk Governance…</div>;
  }
  if (error || !view) {
    return (
      <div className="rounded-lg border border-border p-4 text-xs text-muted-foreground">
        Master Risk Governance unavailable: {error || "no data"}{" "}
        <button type="button" className="underline" onClick={() => void load()}>Retry</button>
      </div>
    );
  }

  const contract = view.contract;
  const report = view.report;
  const ka = view.kuberAlpha?.validation || null;
  const canApprove = user?.role === "admin" || user?.role === "risk_approver";
  const canValidate = hasAccess("analyst");
  const exception = contract?.exceptionCeiling;

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-foreground">Master Risk Governance Configuration</div>
          <div className="text-xs text-muted-foreground">
            Seven mandatory go-live fields · shared versioned contract v1.0 · independently validated by Kuber Alpha
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={governanceStatusTone(view.riskGovernanceStatus)} size="sm">
            {governanceStatusLabel(view.riskGovernanceStatus)}
          </Badge>
          {ka ? (
            <Badge variant={ka.goNoGo || ka.decision === "GO" ? "success" : "destructive"} size="sm">
              KA: {kuberAlphaGovernanceStatusLabel(ka.status || ka.decision)}
            </Badge>
          ) : null}
          {contract ? (
            <Badge variant={report?.decision === "GO" ? "success" : "destructive"} size="sm">
              GO / NO-GO: {report?.decision || "NO_GO"}
            </Badge>
          ) : null}
        </div>
      </div>

      {!contract ? (
        <p className="text-xs text-muted-foreground">
          Risk configuration pending — all seven mandatory governance fields must be populated in the strategy builder
          (Step 7: Risk Rules → Master Risk Governance Configuration) before this strategy can be marked READY FOR KUBER ALPHA.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-semibold">Mandatory fields</div>
            <Row label="1. Owner User ID / Client ID" value={`${contract.ownerUserId || "—"} / ${contract.clientId || "—"}`} />
            <Row
              label="2. Standard Risk %"
              value={`${formatPercent(contract.standardRiskPercent)} · basis ${formatInr(contract.capitalBasis)} = ${formatInr(contract.standardRiskAmount)}`}
            />
            <Row label="3. Maximum Loss" value={formatInr(contract.maximumLoss)} />
            <Row
              label="4. Aggregate Risk"
              value={`cap ${formatInr(contract.aggregateRisk?.maxAggregateRiskAmount)} (${formatPercent(contract.aggregateRisk?.maxAggregateRiskPercent)}), ${contract.aggregateRisk?.policyReference || "—"}`}
            />
            <Row label="5. Maximum Capital" value={formatInr(contract.maximumCapital)} />
            <Row label="6. Maximum Strategies" value={contract.maximumStrategies} />
            <Row
              label="7. Exception Ceiling"
              value={
                exception && exception.status !== "NONE"
                  ? `${exception.status} · req ${formatPercent(exception.requestedExceptionRiskPercent)} · max ${formatPercent(exception.maxApprovedExceptionPercent)} / ${formatInr(exception.maxExceptionLossAmount)}`
                  : "NONE (standard policy sufficient)"
              }
            />
            {exception && exception.status !== "NONE" ? (
              <>
                <Row label="Exception approver" value={`${exception.authorizedApprover || "—"} (${exception.authorizedApproverRole || "—"})`} />
                <Row
                  label="Exception window"
                  value={`${exception.effectiveDate ? String(exception.effectiveDate).slice(0, 10) : "—"} → ${exception.expiryDate ? String(exception.expiryDate).slice(0, 10) : "—"}`}
                />
                <Row label="Exception justification" value={exception.justification || "—"} />
              </>
            ) : null}
            <Row
              label="Risk configuration"
              value={`${contract.riskConfigId || view.riskConfigId || "—"} v${contract.riskConfigVersion || view.riskConfigVersion || 0} · ${contract.approvalStatus}`}
            />
            <Row
              label="Policy reference"
              value={`${contract.policyReference?.policyId || "—"} v${contract.policyReference?.policyVersion ?? "—"} / master v${contract.policyReference?.masterPolicyVersion ?? "—"}`}
            />
            <Row label="Approved by" value={view.approvedBy ? `${view.approvedBy}${view.approvedAt ? ` · ${new Date(view.approvedAt).toLocaleString()}` : ""}` : "—"} />
            <Row label="Last updated" value={contract.lastUpdatedAt ? new Date(contract.lastUpdatedAt).toLocaleString() : "—"} />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Validation report &amp; actual vs permitted risk</div>
            <div className="space-y-1">
              {RISK_GOVERNANCE_FIELD_ORDER.map((field) => {
                const check = report?.fields?.[field];
                const passed = check?.passed === true;
                return (
                  <div key={field} className="flex items-start gap-2 text-xs">
                    <Badge variant={passed ? "success" : "destructive"} size="sm">{passed ? "PASS" : "FAIL"}</Badge>
                    <div>
                      <span className="font-medium">{RISK_GOVERNANCE_FIELD_LABELS[field]}</span>
                      <span className="text-muted-foreground"> — {check?.message || "Not evaluated"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            {report?.reasons?.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-destructive">
                {report.reasons.map((reason, idx) => <li key={idx}>{reason}</li>)}
              </ul>
            ) : null}
            {report?.metrics ? (
              <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                <div>
                  Actual aggregate risk: {formatInr(report.metrics.aggregateRisk?.combinedRisk)} / permitted{" "}
                  {formatInr(report.metrics.aggregateRisk?.maxAllowedAmount)} ({formatPercent(report.metrics.aggregateRisk?.utilizationPercent)} utilized; remaining{" "}
                  {formatInr(report.metrics.aggregateRisk?.remainingCapacity)})
                </div>
                <div>
                  Capital utilization: {formatInr(report.metrics.capital?.combinedAllocated)} / {formatInr(report.metrics.capital?.maxAllowed)} (
                  {formatPercent(report.metrics.capital?.utilizationPercent)})
                </div>
                <div>
                  Active strategies: {report.metrics.strategies?.activeCount ?? 0} active + {report.metrics.strategies?.pendingActivationCount ?? 0} pending + 1 proposed
                  {" "}vs limit {report.metrics.strategies?.maxAllowed ?? 0}
                </div>
                <div>Exception approval status: {report.metrics.exception?.status || "NONE"} (required: {report.metrics.exception?.required ? "yes" : "no"})</div>
                <div>
                  Master Risk Policy v{view.applicablePolicy?.master?.version ?? "—"}
                  {view.applicablePolicy?.master?.policyHash ? ` · ${String(view.applicablePolicy.master.policyHash).slice(0, 24)}…` : ""}
                </div>
              </div>
            ) : null}
            {ka ? (
              <div className="mt-2 rounded border border-border/60 bg-muted/20 p-2 text-xs">
                <div className="font-semibold">Kuber Alpha independent validation: {kuberAlphaGovernanceStatusLabel(ka.status || ka.decision)}</div>
                <div className="text-muted-foreground">
                  Decision {ka.decision} · master policy v{ka.masterPolicyVersion} · KA policy {ka.kaPolicyStatus}
                  {view.kuberAlpha?.validatedAt ? ` · ${new Date(view.kuberAlpha.validatedAt).toLocaleString()}` : ""}
                </div>
                {Array.isArray(ka.reasons) && ka.reasons.length > 0 ? (
                  <ul className="mt-1 list-disc pl-4 text-destructive">
                    {ka.reasons.slice(0, 8).map((r: string, i: number) => <li key={i}>{r}</li>)}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy !== null || !canValidate}
          onClick={() =>
            void run(
              "validate",
              async () => {
                await RiskGovernanceApi.validate(strategyId);
                await load();
              },
              "GO / NO-GO validation completed.",
            )
          }
        >
          Validate GO / NO-GO
        </Button>
        {canApprove ? (
          <Button
            type="button"
            size="sm"
            disabled={busy !== null || !report?.fieldChecksPassed}
            onClick={() =>
              void run(
                "approve",
                async () => {
                  await RiskGovernanceApi.approve(strategyId, "Approved from strategy details");
                  await load();
                },
                "Risk governance approved.",
              )
            }
          >
            Approve risk governance
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() =>
            void run(
              "refresh-ka",
              async () => {
                const result = await RiskGovernanceApi.refreshKuberAlpha(strategyId);
                if (!result.available) throw new Error(result.reason || "Kuber Alpha unavailable");
                await load();
              },
              "Kuber Alpha validation status refreshed.",
            )
          }
        >
          Refresh Kuber Alpha status
        </Button>
        <span className="text-xs text-muted-foreground">
          {busy ? `Working: ${busy}…` : `Validated: ${view.validatedAt ? new Date(view.validatedAt).toLocaleString() : "—"}`}
        </span>
      </div>

      {view.history?.length ? (
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer text-xs font-medium text-foreground">
            Policy version &amp; approval history ({view.history.length})
          </summary>
          <ul className="mt-1 space-y-1">
            {view.history.slice(0, 20).map((h) => (
              <li key={h.id}>
                {new Date(h.createdAt).toLocaleString()} · <strong>{h.action}</strong>
                {h.field ? ` · ${h.field}` : ""} · {h.actorId || "system"} ({h.actorRole || "system"})
                {h.policyVersion ? ` · policy v${h.policyVersion}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
