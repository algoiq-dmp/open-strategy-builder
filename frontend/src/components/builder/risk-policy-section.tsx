"use client";

import React, { useEffect, useState } from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { createDefaultRiskPolicy } from "@/lib/strategy-defaults";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label } from "@/components/ui";
import { StepCard } from "@/components/builder/step-container";
import type { RiskManagementPolicy, RuleGroup } from "@/types";

function ConditionJsonField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: RuleGroup | null;
  onChange: (value: RuleGroup | null) => void;
}) {
  const [text, setText] = useState(value ? JSON.stringify(value, null, 2) : "");
  const [error, setError] = useState("");

  const commit = (nextText: string) => {
    setText(nextText);
    const trimmed = nextText.trim();
    if (!trimmed) {
      setError("");
      onChange(null);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Array.isArray(parsed.rules)) {
        setError("Must be a rule group object with an operator and a rules array");
        return;
      }
      setError("");
      onChange(parsed as RuleGroup);
    } catch {
      setError("Invalid JSON");
    }
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <textarea
        aria-label={label}
        rows={3}
        value={text}
        onChange={(e) => commit(e.target.value)}
        placeholder='{"id":"cond","operator":"AND","rules":[{"id":"r1","field":"delta","operator":">","value":0.5,"category":"GREEKS"}]}'
        className="flex min-h-[68px] w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function num(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * D-U11: strategy-specific final stop loss and independent adjustment policy.
 * No universal adjustment policy is implied; both systems are configured per strategy.
 */
export function RiskPolicySection({ strategyId }: { strategyId?: string }) {
  const store = useStrategyStore();
  const strategyRiskPolicy = store.strategy?.riskPolicy;
  const updateRiskPolicy = store.updateRiskPolicy ?? (() => {});
  const policy: RiskManagementPolicy = strategyRiskPolicy ?? createDefaultRiskPolicy();
  const stop = policy.stopLoss;
  const adj = policy.adjustment;
  const [permittedText, setPermittedText] = useState(adj.permittedAdjustmentTypes.join(", "));

  useEffect(() => {
    setPermittedText((store.strategy?.riskPolicy ?? createDefaultRiskPolicy()).adjustment.permittedAdjustmentTypes.join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strategyId]);

  const updateStop = (patch: Partial<RiskManagementPolicy["stopLoss"]>) =>
    updateRiskPolicy({ stopLoss: { ...stop, ...patch } });
  const updateAdj = (patch: Partial<RiskManagementPolicy["adjustment"]>) =>
    updateRiskPolicy({ adjustment: { ...adj, ...patch } });
  const updateRange = (patch: Partial<RiskManagementPolicy["adjustment"]["permittedLossRange"]>) =>
    updateAdj({ permittedLossRange: { ...adj.permittedLossRange, ...patch } });
  const updateAfter = (patch: Partial<RiskManagementPolicy["adjustment"]["maxExposureAfterAdjustment"]>) =>
    updateAdj({ maxExposureAfterAdjustment: { ...adj.maxExposureAfterAdjustment, ...patch } });

  return (
    <StepCard delay={0.02}>
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Final Strategy Stop Loss</CardTitle>
            <CardDescription>
              Independent from adjustments. This is the strategy&apos;s final risk boundary: when hit, all adjustments stop and the whole strategy exits.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Enable Final Stop Loss"
                  checked={stop.enabled}
                  onChange={(e) => updateStop({ enabled: e.target.checked })}
                />
                <span className="text-sm">Enable Final Stop Loss</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked disabled />
                <span className="text-sm text-muted-foreground">Exit All Positions (mandatory)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Require Exit Confirmation"
                  checked={stop.requireExitConfirmation}
                  onChange={(e) => updateStop({ requireExitConfirmation: e.target.checked })}
                />
                <span className="text-sm">Require Exit Confirmation</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label>Max Loss Amount (INR)</Label>
                <input
                  aria-label="Max Loss Amount (INR)"
                  type="number"
                  min={0}
                  value={num(stop.maxLossAmount, 0)}
                  onChange={(e) => updateStop({ maxLossAmount: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Max Loss Percent (%)</Label>
                <input
                  aria-label="Max Loss Percent (%)"
                  type="number"
                  min={0}
                  max={100}
                  value={num(stop.maxLossPercent, 0)}
                  onChange={(e) => updateStop({ maxLossPercent: Math.min(100, Math.max(0, num(e.target.value, 0))) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>P&amp;L Threshold (INR)</Label>
                <input
                  aria-label="P&L Threshold (INR)"
                  type="number"
                  value={num(stop.pnlThreshold, 0)}
                  onChange={(e) => updateStop({ pnlThreshold: num(e.target.value, 0) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Exit Confirmation Timeout (sec)</Label>
                <input
                  aria-label="Exit Confirmation Timeout (sec)"
                  type="number"
                  min={0}
                  value={num(stop.exitConfirmationTimeoutSeconds, 30)}
                  onChange={(e) => updateStop({ exitConfirmationTimeoutSeconds: Math.max(0, Math.round(num(e.target.value, 0))) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Exit Failure Policy</Label>
                <select
                  aria-label="Exit Failure Policy"
                  value={stop.exitFailurePolicy}
                  onChange={(e) => updateStop({ exitFailurePolicy: e.target.value as RiskManagementPolicy["stopLoss"]["exitFailurePolicy"] })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="RETRY_RECONCILE">Retry &amp; Reconcile</option>
                  <option value="MANUAL_INTERVENTION">Manual Intervention</option>
                  <option value="FAIL_CLOSED">Fail Closed</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Safe Exit Policy (pending adjustments)</Label>
                <select
                  aria-label="Safe Exit Policy (pending adjustments)"
                  value={stop.safeExitPolicy}
                  onChange={(e) => updateStop({ safeExitPolicy: e.target.value as RiskManagementPolicy["stopLoss"]["safeExitPolicy"] })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="CANCEL_PENDING_ADJUSTMENT_ORDERS">Cancel Pending Adjustment Orders</option>
                  <option value="WAIT_AND_RECONCILE">Wait &amp; Reconcile</option>
                </select>
              </div>
            </div>

            <ConditionJsonField
              label="Stop Loss Trigger Conditions (optional JSON rule group)"
              hint="Additional condition that can trigger the final stop loss. Any enabled amount/percent/P&L threshold still applies independently."
              value={stop.triggerConditions}
              onChange={(value) => updateStop({ triggerConditions: value })}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Strategy Adjustment Policy</CardTitle>
            <CardDescription>
              Optional and strategy-specific. No universal adjustment method is applied. Adjustment loss threshold is separate from the final strategy stop loss.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Enable Adjustments"
                  checked={adj.enabled}
                  onChange={(e) => updateAdj({ enabled: e.target.checked })}
                />
                <span className="text-sm">Enable Adjustments</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Post-Adjustment Risk Validation"
                  checked={adj.postAdjustmentRiskValidation}
                  onChange={(e) => updateAdj({ postAdjustmentRiskValidation: e.target.checked })}
                />
                <span className="text-sm">Post-Adjustment Risk Validation</span>
              </label>
            </div>

            <div className="space-y-2">
              <Label>Permitted Adjustment Types (comma separated)</Label>
              <input
                aria-label="Permitted Adjustment Types (comma separated)"
                type="text"
                value={permittedText}
                onChange={(e) => {
                  const next = e.target.value;
                  setPermittedText(next);
                  updateAdj({
                    permittedAdjustmentTypes: next
                      .split(",")
                      .map((t) => t.trim())
                      .filter((t) => t.length > 0),
                  });
                }}
                placeholder="TIGHTEN_STOP, EXIT_ALL, STRADDLE_BUY"
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Matches the canonical adjustment action/type (e.g. TIGHTEN_STOP, EXIT_ALL) or your strategy-specific policy label.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label>Adjustment Loss Threshold (INR)</Label>
                <input
                  aria-label="Adjustment Loss Threshold (INR)"
                  type="number"
                  min={0}
                  value={num(adj.adjustmentLossThreshold, 0)}
                  onChange={(e) => updateAdj({ adjustmentLossThreshold: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Max Adjustment Count</Label>
                <input
                  aria-label="Max Adjustment Count"
                  type="number"
                  min={0}
                  value={num(adj.maxAdjustmentCount, 0)}
                  onChange={(e) => updateAdj({ maxAdjustmentCount: Math.max(0, Math.round(num(e.target.value, 0))) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Permitted Loss Range Min (INR)</Label>
                <input
                  aria-label="Permitted Loss Range Min (INR)"
                  type="number"
                  min={0}
                  value={num(adj.permittedLossRange.minLoss, 0)}
                  onChange={(e) => updateRange({ minLoss: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Permitted Loss Range Max (INR)</Label>
                <input
                  aria-label="Permitted Loss Range Max (INR)"
                  type="number"
                  min={0}
                  value={num(adj.permittedLossRange.maxLoss, 0)}
                  onChange={(e) => updateRange({ maxLoss: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label>Delta Adjustment Trigger</Label>
                <input
                  aria-label="Delta Adjustment Trigger"
                  type="number"
                  min={0}
                  step={0.01}
                  value={num(adj.deltaAdjustmentThreshold, 0)}
                  onChange={(e) => updateAdj({ deltaAdjustmentThreshold: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Max Delta Exposure</Label>
                <input
                  aria-label="Max Delta Exposure"
                  type="number"
                  min={0}
                  step={0.01}
                  value={num(adj.maxDeltaExposure, 0)}
                  onChange={(e) => updateAdj({ maxDeltaExposure: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Post-Adjustment Max Delta</Label>
                <input
                  aria-label="Post-Adjustment Max Delta"
                  type="number"
                  min={0}
                  step={0.01}
                  value={num(adj.maxExposureAfterAdjustment.maxDeltaExposure, 0)}
                  onChange={(e) => updateAfter({ maxDeltaExposure: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label>Post-Adjustment Max Notional (INR)</Label>
                <input
                  aria-label="Post-Adjustment Max Notional (INR)"
                  type="number"
                  min={0}
                  value={num(adj.maxExposureAfterAdjustment.maxNotional, 0)}
                  onChange={(e) => updateAfter({ maxNotional: Math.max(0, num(e.target.value, 0)) })}
                  className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ConditionJsonField
                label="Adjustment Activation Conditions (optional JSON rule group)"
                hint="Adjustment is allowed only when these conditions evaluate true (unknown treats as not met)."
                value={adj.activationConditions}
                onChange={(value) => updateAdj({ activationConditions: value })}
              />
              <ConditionJsonField
                label="Adjustment Prohibited Conditions (optional JSON rule group)"
                hint="Adjustment is blocked when these conditions evaluate true or unknown (fail-closed)."
                value={adj.prohibitedConditions}
                onChange={(value) => updateAdj({ prohibitedConditions: value })}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </StepCard>
  );
}
