"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import {
  bindSourceMapping,
  createRuleTemplate,
  updateRuleTemplate,
  type RiskConfig,
  type RuleTemplate,
} from "@/api/external-sources";
import {
  EMPTY_RISK_FORM,
  riskConfigToForm,
  riskFormToConfig,
  type RiskFormValues,
} from "@/lib/external-sources";

interface RiskTemplateDialogProps {
  open: boolean;
  /** Existing template → edit mode. */
  template?: RuleTemplate | null;
  /** Catalog strategy → create mode, then bind it to the external strategy. */
  preset?: {
    sourceId: string;
    externalStrategyId: string;
    name?: string;
    description?: string | null;
  } | null;
  onClose: () => void;
  onSaved: (template: RuleTemplate) => void;
}

const field =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function NumberField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium text-foreground">
        {label}
      </label>
      <input
        id={id}
        value={value}
        inputMode="decimal"
        onChange={(e) => onChange(e.target.value)}
        className={field}
      />
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Configure-once rule template dialog (Part 3.3).
 *
 * Creating from a catalog strategy saves the template AND binds the
 * source + external strategy → template mapping in the same action, so the
 * user configures a strategy exactly once. Editing appends a configuration
 * version on the backend; open instances keep their own snapshot.
 */
export function RiskTemplateDialog({ open, template, preset, onClose, onSaved }: RiskTemplateDialogProps) {
  const { addToast } = useToast();
  const editing = Boolean(template);

  const [form, setForm] = useState<RiskFormValues>(EMPTY_RISK_FORM);
  const [templateCode, setTemplateCode] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setErrors([]);
    setChangeNote("");
    if (template) {
      setForm(riskConfigToForm(template.riskConfig, { name: template.name, description: template.description }));
      setTemplateCode(template.templateCode);
    } else {
      setForm({
        ...EMPTY_RISK_FORM,
        name: preset?.name ?? "",
        description: preset?.description ?? "",
      });
      setTemplateCode("");
    }
  }, [open, template, preset]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const set = <K extends keyof RiskFormValues>(key: K, value: RiskFormValues[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    const problems: string[] = [];
    if (!form.name.trim()) problems.push("Template name is required");
    const result = riskFormToConfig(form);
    problems.push(...result.errors);

    if (problems.length > 0 || !result.riskConfig) {
      setErrors(problems);
      return;
    }

    setSaving(true);
    setErrors([]);
    try {
      const riskConfig: RiskConfig = result.riskConfig;

      if (editing && template) {
        const updated = await updateRuleTemplate(template.id, {
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          riskConfig,
          changeNote: changeNote.trim() || undefined,
        });
        addToast({
          type: "success",
          title: "Rule template updated",
          message:
            updated.configVersion !== template.configVersion
              ? `${updated.templateCode} saved as configuration v${updated.configVersion}.`
              : `${updated.templateCode} saved.`,
        });
        onSaved(updated);
        onClose();
        return;
      }

      if (!preset) {
        setErrors(["No external strategy selected for this template."]);
        return;
      }

      const created = await createRuleTemplate({
        ...(templateCode.trim() ? { templateCode: templateCode.trim() } : {}),
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        sourceId: preset.sourceId,
        externalStrategyId: preset.externalStrategyId,
        creationMode: "EXTERNAL_SOURCE",
        status: "ACTIVE",
        riskConfig,
      });

      try {
        await bindSourceMapping(preset.sourceId, {
          externalStrategyId: preset.externalStrategyId,
          ruleTemplateId: created.id,
        });
        addToast({
          type: "success",
          title: "Rules saved and mapped",
          message: `${created.templateCode} now applies automatically to every incoming ${preset.name ?? preset.externalStrategyId} signal.`,
        });
      } catch (bindError) {
        addToast({
          type: "warning",
          title: "Template saved, mapping failed",
          message:
            bindError instanceof Error
              ? bindError.message
              : "Bind the template from the mappings list.",
        });
      }

      onSaved(created);
      onClose();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Could not save the rule template."]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center overflow-y-auto py-[5vh]">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="risk-template-title"
        className="relative w-full max-w-3xl rounded-xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 id="risk-template-title" className="text-sm font-semibold text-foreground">
              {editing ? `Edit ${template?.templateCode}` : "Configure risk rules once"}
            </h2>
            {!editing && preset && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {preset.name ?? preset.externalStrategyId} · {preset.externalStrategyId}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[72vh] space-y-4 overflow-y-auto px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tpl-name" className="text-xs font-medium text-foreground">
                Algo IQ strategy name
              </label>
              <input
                id="tpl-name"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="Aalap IV Spread Conservative"
                className={field}
              />
            </div>
            <div>
              <label htmlFor="tpl-code" className="text-xs font-medium text-foreground">
                Template code (optional)
              </label>
              <input
                id="tpl-code"
                value={templateCode}
                onChange={(e) => setTemplateCode(e.target.value)}
                readOnly={editing}
                placeholder="Auto-generated, e.g. AAL-IV-SPREAD-001"
                className={`${field} font-mono text-xs`}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tpl-desc" className="text-xs font-medium text-foreground">
                Description (optional)
              </label>
              <input
                id="tpl-desc"
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                className={field}
              />
            </div>
          </div>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Overall risk controls (amounts in ₹)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              At least one of overall stop loss, overall target, max daily loss or max capital is required.
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <NumberField
                id="tpl-overall-sl"
                label="Overall stop loss"
                value={form.overallStopLoss}
                onChange={(v) => set("overallStopLoss", v)}
              />
              <NumberField
                id="tpl-overall-target"
                label="Overall target"
                value={form.overallTarget}
                onChange={(v) => set("overallTarget", v)}
              />
              <NumberField
                id="tpl-trailing"
                label="Trailing stop loss"
                value={form.trailingStopLoss}
                onChange={(v) => set("trailingStopLoss", v)}
              />
              <NumberField
                id="tpl-daily-loss"
                label="Maximum daily loss"
                value={form.maxDailyLoss}
                onChange={(v) => set("maxDailyLoss", v)}
              />
              <NumberField
                id="tpl-max-capital"
                label="Maximum capital"
                value={form.maxCapital}
                onChange={(v) => set("maxCapital", v)}
              />
              <NumberField
                id="tpl-capital-alloc"
                label="Capital allocation"
                value={form.capitalAllocation}
                onChange={(v) => set("capitalAllocation", v)}
              />
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Leg-wise limits (amounts in ₹)
            </h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <NumberField
                id="tpl-leg-sl"
                label="Leg-wise stop loss"
                value={form.legStopLoss}
                onChange={(v) => set("legStopLoss", v)}
              />
              <NumberField
                id="tpl-leg-target"
                label="Leg-wise target"
                value={form.legTarget}
                onChange={(v) => set("legTarget", v)}
              />
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Position &amp; instrument limits
            </h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <NumberField
                id="tpl-max-lots"
                label="Max lots per leg"
                value={form.maxLots}
                onChange={(v) => set("maxLots", v)}
              />
              <NumberField
                id="tpl-max-qty"
                label="Max quantity per leg"
                value={form.maxQuantityPerLeg}
                onChange={(v) => set("maxQuantityPerLeg", v)}
              />
              <NumberField
                id="tpl-max-open"
                label="Max open positions"
                hint="Whole number"
                value={form.maxOpenPositions}
                onChange={(v) => set("maxOpenPositions", v)}
              />
              <NumberField
                id="tpl-qty-mult"
                label="Quantity multiplier"
                hint="Applied to provider lots at entry"
                value={form.quantityMultiplier}
                onChange={(v) => set("quantityMultiplier", v)}
              />
              <div>
                <label htmlFor="tpl-instruments" className="text-xs font-medium text-foreground">
                  Allowed instruments (optional)
                </label>
                <input
                  id="tpl-instruments"
                  value={form.allowedInstruments}
                  onChange={(e) => set("allowedInstruments", e.target.value)}
                  placeholder="NIFTY, BANKNIFTY"
                  className={field}
                />
              </div>
              <div>
                <label htmlFor="tpl-prefix" className="text-xs font-medium text-foreground">
                  Instance ID prefix (optional)
                </label>
                <input
                  id="tpl-prefix"
                  value={form.instanceIdPrefix}
                  onChange={(e) => set("instanceIdPrefix", e.target.value)}
                  placeholder="IVS"
                  maxLength={6}
                  className={`${field} font-mono uppercase`}
                />
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Execution policy (optional)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Applied only when the provider signal omits the order type — a provider-supplied
              value always wins. A LIMIT default still requires the provider to send a limit
              price; none is invented.
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="tpl-order-type" className="text-xs font-medium text-foreground">
                  Default order type for signals without one
                </label>
                <select
                  id="tpl-order-type"
                  value={form.defaultOrderType}
                  onChange={(e) => set("defaultOrderType", e.target.value)}
                  className={field}
                >
                  <option value="">No default — skip signals missing order type</option>
                  <option value="MARKET">MARKET (no limit price needed)</option>
                  <option value="LIMIT">LIMIT (uses provider limit price)</option>
                </select>
              </div>
              <div>
                <label htmlFor="tpl-policy-transport" className="text-xs font-medium text-foreground">
                  Preferred transport (routed deployments)
                </label>
                <select
                  id="tpl-policy-transport"
                  value={form.executionTransport}
                  onChange={(e) => set("executionTransport", e.target.value)}
                  className={field}
                >
                  <option value="">Deployment default</option>
                  <option value="VEGA_TALKSTRATEGY">Vega (TalkStrategy)</option>
                  <option value="KUBER_ALPHA">Kuber Alpha</option>
                </select>
              </div>
              <NumberField
                id="tpl-policy-sl"
                label="Default per-leg stop loss (optional)"
                hint="Sent as StopLoss when the adapter supports it; unset = 0"
                value={form.defaultStopLoss}
                onChange={(v) => set("defaultStopLoss", v)}
              />
              <NumberField
                id="tpl-policy-target"
                label="Default per-leg target (optional)"
                hint="Sent as Target when the adapter supports it; unset = 0"
                value={form.defaultTarget}
                onChange={(v) => set("defaultTarget", v)}
              />
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Exit, re-entry and square-off rules (JSON, optional)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Use keys such as <span className="font-mono">reEntryRules</span>,{" "}
              <span className="font-mono">exitRules</span>, <span className="font-mono">timeBasedExit</span>,{" "}
              <span className="font-mono">squareOffRules</span>.
            </p>
            <textarea
              value={form.extraJson}
              onChange={(e) => set("extraJson", e.target.value)}
              rows={4}
              spellCheck={false}
              placeholder='{"timeBasedExit":{"time":"15:15"},"squareOffRules":{"enabled":true}}'
              className={`${field} font-mono text-xs`}
            />
          </section>

          {editing && (
            <div>
              <label htmlFor="tpl-note" className="text-xs font-medium text-foreground">
                Change note (optional, stored with the new version)
              </label>
              <input
                id="tpl-note"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                className={field}
              />
            </div>
          )}

          {errors.length > 0 && (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-2">
              {errors.map((message, index) => (
                <p key={`${message}-${index}`} className="text-xs text-destructive">
                  {message}
                </p>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Limits are checked before any strategy instance is created. Existing open instances keep
            the configuration version they were entered under.
          </p>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <Button size="sm" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save new version" : "Save rules & bind"}
          </Button>
        </div>
      </div>
    </div>
  );
}
