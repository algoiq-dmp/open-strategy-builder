"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Label, useToast } from "@/components/ui";
import { RiskGovernanceApi, type RiskGovernancePolicyBundle } from "@/api/risk-governance";
import { useStrategyStore } from "@/stores/strategy-store";
import { useAuth } from "@/lib/auth-context";
import {
  RISK_GOVERNANCE_FIELD_LABELS,
  RISK_GOVERNANCE_FIELD_ORDER,
  computeStandardRiskAmount,
  formatInr,
  formatPercent,
  governanceStatusLabel,
  governanceStatusTone,
  kuberAlphaGovernanceStatusLabel,
  missingMandatoryGovernanceFields,
} from "@/lib/risk-governance";
import type { RiskGovernanceContract, RiskGovernanceReport, RiskGovernanceStrategyView } from "@/types";

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="space-y-1 block">
      <Label className="text-xs">{label}</Label>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

const inputCls =
  "w-full rounded border border-input bg-background px-2 py-1.5 text-sm";

export function MasterRiskGovernanceSection({ strategyId }: { strategyId?: string }) {
  const strategy = useStrategyStore((s) => s.strategy);
  const savedStrategyId = useStrategyStore((s) => s.savedStrategyId);
  const updateRiskGovernance = useStrategyStore((s) => s.updateRiskGovernance);
  const setRiskGovernance = useStrategyStore((s) => s.setRiskGovernance);
  const { user, hasAccess } = useAuth();
  const toast = useToast();

  const persistentId = strategyId || savedStrategyId || undefined;
  const [bundle, setBundle] = useState<RiskGovernancePolicyBundle | null>(null);
  const [view, setView] = useState<RiskGovernanceStrategyView | null>(null);
  const [draft, setDraft] = useState<RiskGovernanceContract | undefined>(strategy.riskGovernance);
  const [report, setReport] = useState<RiskGovernanceReport | null>(strategy.riskGovernanceReport ?? null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exceptionJustification, setExceptionJustification] = useState("");
  const [exceptionRequestedRisk, setExceptionRequestedRisk] = useState("");
  const [exceptionMaxLoss, setExceptionMaxLoss] = useState("");
  const [exceptionExpiry, setExceptionExpiry] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const initializedFor = useRef<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const policyBundle = await RiskGovernanceApi.getPolicy(
        persistentId ? { strategyId: persistentId } : undefined,
      );
      setBundle(policyBundle);
      let nextView: RiskGovernanceStrategyView | null = null;
      if (persistentId) {
        try {
          nextView = await RiskGovernanceApi.getStrategy(persistentId);
        } catch {
          nextView = null;
        }
      }
      setView(nextView);
      const serverContract = nextView?.contract ?? null;
      const defaults = policyBundle.defaults;
      const current = serverContract || strategy.riskGovernance || defaults;
      const merged: RiskGovernanceContract = {
        ...defaults,
        ...current,
        aggregateRisk: { ...defaults.aggregateRisk, ...(current.aggregateRisk || {}) },
        exceptionCeiling: { ...defaults.exceptionCeiling, ...(current.exceptionCeiling || {}) },
        policyReference: { ...defaults.policyReference, ...(current.policyReference || {}) },
      };
      setDraft(merged);
      if (!strategy.riskGovernance) setRiskGovernance(merged);
      const nextReport = nextView?.report ?? (nextView?.storedReport as RiskGovernanceReport | null) ?? strategy.riskGovernanceReport ?? null;
      setReport(nextReport ?? null);
      const ce = merged.exceptionCeiling;
      setExceptionJustification(ce.justification || "");
      setExceptionRequestedRisk(ce.requestedExceptionRiskPercent ? String(ce.requestedExceptionRiskPercent) : "");
      setExceptionMaxLoss(ce.maxExceptionLossAmount ? String(ce.maxExceptionLossAmount) : "");
      setExceptionExpiry(ce.expiryDate ? String(ce.expiryDate).slice(0, 10) : "");
      initializedFor.current = `${persistentId || "new"}:${nextView?.contract?.riskConfigVersion ?? "0"}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Master Risk Governance configuration.");
    } finally {
      setLoading(false);
    }
  }, [persistentId, setRiskGovernance, strategy.riskGovernance, strategy.riskGovernanceReport]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistentId, refreshTick]);

  useEffect(() => {
    if (strategy.riskGovernance && !draft) setDraft(strategy.riskGovernance);
  }, [strategy.riskGovernance, draft]);

  type GovernancePatch = Partial<
    Omit<RiskGovernanceContract, "aggregateRisk" | "exceptionCeiling" | "policyReference">
  > & {
    aggregateRisk?: Partial<RiskGovernanceContract["aggregateRisk"]>;
    exceptionCeiling?: Partial<RiskGovernanceContract["exceptionCeiling"]>;
    policyReference?: Partial<RiskGovernanceContract["policyReference"]>;
  };

  const patch = useCallback(
    (changes: GovernancePatch) => {
      setDraft((prev) => {
        const base = prev || bundle?.defaults;
        if (!base) return prev;
        const next: RiskGovernanceContract = {
          ...base,
          ...changes,
          aggregateRisk: changes.aggregateRisk ? { ...base.aggregateRisk, ...changes.aggregateRisk } : base.aggregateRisk,
          exceptionCeiling: changes.exceptionCeiling
            ? { ...base.exceptionCeiling, ...changes.exceptionCeiling }
            : base.exceptionCeiling,
          policyReference: changes.policyReference
            ? { ...base.policyReference, ...changes.policyReference }
            : base.policyReference,
        };
        return next;
      });
    },
    [bundle],
  );

  useEffect(() => {
    if (!draft) return;
    updateRiskGovernance(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const num = (v: string | number) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const setRiskNumbers = (riskPercent: number, basis: number) => {
    patch({
      standardRiskPercent: riskPercent,
      capitalBasis: basis,
      standardRiskAmount: computeStandardRiskAmount(basis, riskPercent),
    });
  };

  const missing = useMemo(() => missingMandatoryGovernanceFields(draft), [draft]);
  const canApprove = user?.role === "admin" || user?.role === "risk_approver";
  const canWrite = hasAccess("trader");
  const stdAmount = draft ? computeStandardRiskAmount(draft.capitalBasis, draft.standardRiskPercent) : 0;
  const status = view?.riskGovernanceStatus || strategy.riskGovernanceStatus || "RISK_CONFIGURATION_PENDING";
  const kaValidation = view?.kuberAlpha?.validation ?? strategy.kuberAlphaRiskValidation ?? null;

  const run = async (key: string, action: () => Promise<void>, successMessage?: string) => {
    if (!persistentId) {
      toast.addToast({ type: "warning", title: "Save strategy first", message: "Save the strategy once so the server can assign a risk configuration ID and validate the seven mandatory fields." });
      return;
    }
    setBusy(key);
    try {
      await action();
      if (successMessage) toast.addToast({ type: "success", title: "Risk governance", message: successMessage });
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

  const handleSaveAndValidate = () =>
    run(
      "save",
      async () => {
        if (!draft) return;
        const saved = await RiskGovernanceApi.saveStrategy(persistentId!, draft, "Builder save");
        setView(saved);
        if (saved.contract) {
          setDraft(saved.contract);
          setRiskGovernance(saved.contract);
        }
        setReport(saved.report);
      },
      "Risk governance configuration saved and evaluated.",
    );

  const handleValidate = () =>
    run(
      "validate",
      async () => {
        const result = await RiskGovernanceApi.validate(persistentId!);
        setReport(result.report);
        const refreshed = await RiskGovernanceApi.getStrategy(persistentId!);
        setView(refreshed);
      },
      "GO / NO-GO validation completed.",
    );

  const handleApprove = () =>
    run(
      "approve",
      async () => {
        const approved = await RiskGovernanceApi.approve(persistentId!, "Approved from builder Master Risk Governance panel");
        setView(approved);
        if (approved.contract) {
          setDraft(approved.contract);
          setRiskGovernance(approved.contract);
        }
        setReport(approved.report);
      },
      "Risk governance approved.",
    );

  const handleReject = () =>
    run(
      "reject",
      async () => {
        const rejected = await RiskGovernanceApi.reject(persistentId!, "Rejected from builder Master Risk Governance panel");
        setView(rejected);
        if (rejected.contract) setDraft(rejected.contract);
        setReport(rejected.report);
      },
      "Risk governance rejected.",
    );

  const handleRequestException = () =>
    run(
      "exception-request",
      async () => {
        const updated = await RiskGovernanceApi.requestException(persistentId!, {
          requestedExceptionRiskPercent: num(exceptionRequestedRisk) || undefined,
          maxExceptionLossAmount: num(exceptionMaxLoss) || undefined,
          justification: exceptionJustification,
          effectiveDate: new Date().toISOString(),
          expiryDate: exceptionExpiry ? new Date(`${exceptionExpiry}T23:59:59.000Z`).toISOString() : undefined,
        });
        setView(updated);
        if (updated.contract) setDraft(updated.contract);
        setReport(updated.report);
      },
      "Exception ceiling request submitted for independent approval.",
    );

  const handleDecideException = (approve: boolean) =>
    run(
      "exception-decide",
      async () => {
        const updated = await RiskGovernanceApi.decideException(persistentId!, {
          approve,
          maxApprovedExceptionPercent: approve ? num(exceptionRequestedRisk) || undefined : undefined,
          maxExceptionLossAmount: approve ? num(exceptionMaxLoss) || undefined : undefined,
          comment: approve ? "Exception ceiling approved" : "Exception ceiling rejected",
        });
        setView(updated);
        if (updated.contract) setDraft(updated.contract);
        setReport(updated.report);
      },
      approve ? "Exception ceiling approved." : "Exception ceiling rejected.",
    );

  const handleRefreshKa = () =>
    run(
      "refresh-ka",
      async () => {
        const result = await RiskGovernanceApi.refreshKuberAlpha(persistentId!);
        if (!result.available) {
          throw new Error(result.reason ? `Kuber Alpha unavailable: ${result.reason}` : "Kuber Alpha unavailable");
        }
        const refreshed = await RiskGovernanceApi.getStrategy(persistentId!);
        setView(refreshed);
        setReport(refreshed.report);
      },
      "Kuber Alpha validation status refreshed.",
    );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-medium">Master Risk Governance Configuration</CardTitle>
            <CardDescription>
              Mandatory seven-field governance contract (v1.0) shared with Kuber Alpha. No strategy can be published
              as READY FOR KUBER ALPHA without a complete, valid, approved contract.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={governanceStatusTone(status)} size="sm">{governanceStatusLabel(status)}</Badge>
            {kaValidation ? (
              <Badge variant={kaValidation.goNoGo || kaValidation.decision === "GO" ? "success" : "destructive"} size="sm">
                KA: {kuberAlphaGovernanceStatusLabel(kaValidation.status || kaValidation.decision)}
              </Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? <p className="text-xs text-muted-foreground">Loading Master Risk Policy and governance defaults…</p> : null}
        {error ? (
          <div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            {error}{" "}
            <button type="button" className="underline" onClick={() => setRefreshTick((n) => n + 1)}>Retry</button>
          </div>
        ) : null}

        {bundle ? (
          <div className="rounded border border-border/60 bg-muted/20 p-2 text-xs text-muted-foreground">
            Master Risk Policy <strong>{bundle.masterPolicy.policyId} v{bundle.masterPolicy.version}</strong>
            {" · "}standard max {formatPercent(bundle.masterPolicy.maxRiskPercentPerStrategy)}
            {" · "}loss cap {formatInr(bundle.masterPolicy.maxStrategyLossAmountCap)}
            {" · "}user policy <strong>{bundle.applicableUserPolicy.policyId} v{bundle.applicableUserPolicy.version}</strong>
            {" "}(standard {formatPercent(bundle.applicableUserPolicy.maxRiskPercentPerStrategy)}, exception ceiling{" "}
            {formatPercent(bundle.applicableUserPolicy.maxExceptionRiskPercent)} / {formatInr(bundle.applicableUserPolicy.maxExceptionLossAmount)})
            {draft ? (
              <>
                {" · "}policy ref {draft.policyReference.policyId} v{draft.policyReference.policyVersion}
                {draft.policyReference.policyHash ? ` (${draft.policyReference.policyHash.slice(0, 20)}…)` : ""}
              </>
            ) : null}
          </div>
        ) : null}

        {!persistentId ? (
          <div className="rounded border border-primary/30 bg-primary/10 p-2 text-xs">
            This is a new unsaved strategy. Fill the seven mandatory fields below and click the main <strong>Save</strong> button;
            the server will assign the risk configuration ID and validate it.
          </div>
        ) : null}

        {draft ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="1a. Owner User ID *" hint="Authorized strategy owner; must map to the strategy owner.">
                <input
                  aria-label="Owner User ID"
                  className={inputCls}
                  value={draft.ownerUserId}
                  onChange={(e) => patch({ ownerUserId: e.target.value })}
                />
              </Field>
              <Field label="1b. Client ID *" hint="Unique client mapping (policy ownership).">
                <input
                  aria-label="Client ID"
                  className={inputCls}
                  value={draft.clientId}
                  onChange={(e) => patch({ clientId: e.target.value })}
                />
              </Field>
              <Field label="Policy reference" hint="Master Risk Policy version/hash at publication (read-only).">
                <input
                  aria-label="Policy reference"
                  className={inputCls}
                  readOnly
                  value={`${draft.policyReference.policyId} v${draft.policyReference.policyVersion} / master v${draft.policyReference.masterPolicyVersion}`}
                />
              </Field>

              <Field label="2. Standard Risk % *" hint="Inherited from user/master policy; above-standard risks need an approved exception.">
                <input
                  aria-label="Standard Risk Percent"
                  type="number"
                  step="0.01"
                  className={inputCls}
                  value={draft.standardRiskPercent}
                  onChange={(e) => setRiskNumbers(num(e.target.value), draft.capitalBasis)}
                />
              </Field>
              <Field label="Capital allocation basis (INR) *" hint="Explicit basis for monetary standard risk.">
                <input
                  aria-label="Capital allocation basis"
                  type="number"
                  className={inputCls}
                  value={draft.capitalBasis}
                  onChange={(e) => setRiskNumbers(draft.standardRiskPercent, num(e.target.value))}
                />
              </Field>
              <Field label="Calculated standard risk amount" hint="capital basis × Standard Risk % (computed).">
                <input
                  aria-label="Standard Risk Amount"
                  className={inputCls}
                  readOnly
                  value={formatInr(stdAmount)}
                />
              </Field>

              <Field label="3. Maximum Loss (INR) *" hint="Absolute maximum permissible loss; must be consistent with Standard Risk % and strictest limit.">
                <input
                  aria-label="Maximum Loss"
                  type="number"
                  className={inputCls}
                  value={draft.maximumLoss}
                  onChange={(e) => patch({ maximumLoss: num(e.target.value) })}
                />
              </Field>
              <Field label="5. Maximum Capital (INR) *" hint="Maximum capital allocation permitted for this strategy.">
                <input
                  aria-label="Maximum Capital"
                  type="number"
                  className={inputCls}
                  value={draft.maximumCapital}
                  onChange={(e) => patch({ maximumCapital: num(e.target.value) })}
                />
              </Field>
              <Field label="6. Maximum Strategies *" hint="Simultaneously active strategy count limit under the user/client policy.">
                <input
                  aria-label="Maximum Strategies"
                  type="number"
                  className={inputCls}
                  value={draft.maximumStrategies}
                  onChange={(e) => patch({ maximumStrategies: Math.trunc(num(e.target.value)) })}
                />
              </Field>

              <Field label="4a. Aggregate risk cap (INR) *" hint="Combined max loss across active + proposed strategies for this owner/client.">
                <input
                  aria-label="Max Aggregate Risk Amount"
                  type="number"
                  className={inputCls}
                  value={draft.aggregateRisk.maxAggregateRiskAmount}
                  onChange={(e) => patch({ aggregateRisk: { maxAggregateRiskAmount: num(e.target.value) } })}
                />
              </Field>
              <Field label="4b. Aggregate risk cap (%) *" hint="Maximum aggregate risk as % of total fund capital.">
                <input
                  aria-label="Max Aggregate Risk Percent"
                  type="number"
                  step="0.01"
                  className={inputCls}
                  value={draft.aggregateRisk.maxAggregateRiskPercent}
                  onChange={(e) => patch({ aggregateRisk: { maxAggregateRiskPercent: num(e.target.value) } })}
                />
              </Field>
              <Field label="Aggregate policy reference" hint="Policy version that defines the aggregate risk budget.">
                <input
                  aria-label="Aggregate policy reference"
                  className={inputCls}
                  value={draft.aggregateRisk.policyReference}
                  onChange={(e) => patch({ aggregateRisk: { policyReference: e.target.value } })}
                />
              </Field>
            </div>

            <div className="rounded border border-border/60 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold">7. Exception Ceiling</div>
                <Badge
                  variant={
                    draft.exceptionCeiling.status === "APPROVED"
                      ? "success"
                      : draft.exceptionCeiling.status === "PENDING_APPROVAL"
                        ? "warning"
                        : draft.exceptionCeiling.status === "NONE"
                          ? "neutral"
                          : "destructive"
                  }
                  size="sm"
                >
                  {draft.exceptionCeiling.status}
                </Badge>
              </div>
              <p className="mb-2 text-xs text-muted-foreground">
                An exception is a maximum approval boundary, not automatic permission to trade at that risk. It requires
                explicit maker-checker approval; Kuber Alpha also requires its own independent exception approval.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Requested exception risk %">
                  <input
                    aria-label="Requested exception risk percent"
                    type="number"
                    step="0.01"
                    className={inputCls}
                    value={exceptionRequestedRisk}
                    onChange={(e) => setExceptionRequestedRisk(e.target.value)}
                  />
                </Field>
                <Field label="Max exception loss (INR)">
                  <input
                    aria-label="Max exception loss"
                    type="number"
                    className={inputCls}
                    value={exceptionMaxLoss}
                    onChange={(e) => setExceptionMaxLoss(e.target.value)}
                  />
                </Field>
                <Field label="Expiry date">
                  <input
                    aria-label="Exception expiry date"
                    type="date"
                    className={inputCls}
                    value={exceptionExpiry}
                    onChange={(e) => setExceptionExpiry(e.target.value)}
                  />
                </Field>
                <Field label="Justification">
                  <input
                    aria-label="Exception justification"
                    className={inputCls}
                    value={exceptionJustification}
                    onChange={(e) => setExceptionJustification(e.target.value)}
                    placeholder="Mandate / risk rationale (min 5 chars)"
                  />
                </Field>
              </div>
              {draft.exceptionCeiling.status !== "NONE" ? (
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                  <span>Standard: {formatPercent(draft.exceptionCeiling.standardRiskPercent)}</span>
                  <span>Max approved: {formatPercent(draft.exceptionCeiling.maxApprovedExceptionPercent)}</span>
                  <span>Max loss: {formatInr(draft.exceptionCeiling.maxExceptionLossAmount)}</span>
                  <span>Approver: {draft.exceptionCeiling.authorizedApprover || "—"} ({draft.exceptionCeiling.authorizedApproverRole || "—"})</span>
                  <span>Approved at: {draft.exceptionCeiling.approvedAt ? new Date(draft.exceptionCeiling.approvedAt).toLocaleString() : "—"}</span>
                  <span>Effective: {draft.exceptionCeiling.effectiveDate ? String(draft.exceptionCeiling.effectiveDate).slice(0, 10) : "—"}</span>
                  <span>Expiry: {draft.exceptionCeiling.expiryDate ? String(draft.exceptionCeiling.expiryDate).slice(0, 10) : "—"}</span>
                  <span>Requested by: {draft.exceptionCeiling.requestedBy || "—"}</span>
                </div>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null || !persistentId || !canWrite}
                  onClick={() => void handleRequestException()}
                >
                  Request exception ceiling
                </Button>
                {canApprove && draft.exceptionCeiling.status === "PENDING_APPROVAL" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void handleDecideException(true)}
                    >
                      Approve exception
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy !== null}
                      onClick={() => void handleDecideException(false)}
                    >
                      Reject exception
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busy !== null || !persistentId || !canWrite}
                onClick={() => void handleSaveAndValidate()}
              >
                Save &amp; Validate
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy !== null || !persistentId || !hasAccess("analyst")}
                onClick={() => void handleValidate()}
              >
                Validate GO / NO-GO
              </Button>
              {canApprove ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy !== null || !persistentId || !report?.fieldChecksPassed}
                    onClick={() => void handleApprove()}
                  >
                    Approve
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy !== null || !persistentId}
                    onClick={() => void handleReject()}
                  >
                    Reject
                  </Button>
                </>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy !== null || !persistentId}
                onClick={() => void handleRefreshKa()}
              >
                Refresh Kuber Alpha status
              </Button>
              <span className="text-xs text-muted-foreground">
                {busy ? `Working: ${busy}…` : draft.approvalStatus === "APPROVED" ? `Approved by ${draft.approvedBy || "—"}` : `Approval: ${draft.approvalStatus}`}
                {draft.riskConfigId ? ` · ${draft.riskConfigId} v${draft.riskConfigVersion}` : ""}
              </span>
            </div>

            {missing.length > 0 ? (
              <div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                Missing mandatory fields: {missing.map((f) => RISK_GOVERNANCE_FIELD_LABELS[f]).join(", ")}
              </div>
            ) : null}

            {report ? (
              <div className="rounded border border-border/60 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold">GO / NO-GO validation report</div>
                  <Badge variant={report.decision === "GO" ? "success" : "destructive"} size="sm">
                    {report.decision === "GO" ? "GO" : "NO-GO"}
                  </Badge>
                </div>
                <div className="space-y-1">
                  {RISK_GOVERNANCE_FIELD_ORDER.map((field) => {
                    const check = report.fields?.[field];
                    const passed = check?.passed === true;
                    return (
                      <div key={field} className="flex items-start gap-2 text-xs">
                        <Badge variant={passed ? "success" : "destructive"} size="sm">
                          {passed ? "PASS" : "FAIL"}
                        </Badge>
                        <div>
                          <span className="font-medium">{RISK_GOVERNANCE_FIELD_LABELS[field]}</span>
                          <span className="text-muted-foreground"> — {check?.message || "Not evaluated"}</span>
                        </div>
                      </div>
                    );
                  })}
                  {report.checks
                    ?.filter((c) => c.field === "POLICY_REFERENCE" || c.field === "APPROVAL_STATUS")
                    .map((check) => (
                      <div key={`${check.field}-${check.code}`} className="flex items-start gap-2 text-xs">
                        <Badge variant={check.passed ? "success" : "destructive"} size="sm">
                          {check.passed ? "PASS" : "FAIL"}
                        </Badge>
                        <div>
                          <span className="font-medium">{check.label}</span>
                          <span className="text-muted-foreground"> — {check.message}</span>
                        </div>
                      </div>
                    ))}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground lg:grid-cols-4">
                  <span>Aggregate: {formatInr(report.metrics?.aggregateRisk?.combinedRisk)} / {formatInr(report.metrics?.aggregateRisk?.maxAllowedAmount)} ({formatPercent(report.metrics?.aggregateRisk?.utilizationPercent)})</span>
                  <span>Capital: {formatInr(report.metrics?.capital?.combinedAllocated)} / {formatInr(report.metrics?.capital?.maxAllowed)} ({formatPercent(report.metrics?.capital?.utilizationPercent)})</span>
                  <span>Strategies: {report.metrics?.strategies?.combinedCount ?? 0} / {report.metrics?.strategies?.maxAllowed ?? 0}</span>
                  <span>Exception required: {report.metrics?.exception?.required ? "Yes" : "No"} · status {report.metrics?.exception?.status}</span>
                </div>
                {report.reasons?.length ? (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-destructive">
                    {report.reasons.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {view?.history?.length ? (
              <div className="rounded border border-border/60 p-3">
                <div className="mb-1 text-xs font-semibold">Approval &amp; change history (latest {Math.min(5, view.history.length)})</div>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {view.history.slice(0, 5).map((h) => (
                    <li key={h.id}>
                      {new Date(h.createdAt).toLocaleString()} · <strong>{h.action}</strong>
                      {h.field ? ` · ${h.field}` : ""} · {h.actorId || "system"} ({h.actorRole || "system"})
                      {h.policyVersion ? ` · policy v${h.policyVersion}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No risk governance configuration loaded yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
