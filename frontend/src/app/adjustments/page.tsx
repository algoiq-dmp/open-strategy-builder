"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Button,
  Badge,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Label,
  Select,
  Separator,
  Switch,
  AnimatedPage,
  StaggerContainer,
  StaggerItem,
  useToast,
} from "@/components/ui";
import { AdjustmentType } from "@/types";
import { apiDelete, apiGet, apiPost, apiPut } from "@/api/client";
import { PageHeader } from "@/components/layout";
import { useAuth } from "@/lib/auth-context";

interface AdjustmentRow {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  trigger: Record<string, unknown> | null;
  conditions: Record<string, unknown> | null;
  action: string;
  actionParams?: Record<string, unknown> | null;
  // Legacy rows / older API snapshots may still call this actionParameters.
  actionParameters?: Record<string, unknown> | null;
  priority?: number;
  maxExecutions?: number;
  coolingPeriod?: number;
  dependencies?: string[] | null;
  executionOrder?: number;
  description?: string | null;
  target?: string;
  targetLegIds?: string[];
}

const adjustmentTypes: { value: AdjustmentType; label: string; description: string; color: string }[] = [
  { value: "PRICE", label: "Price Adjustment", description: "Triggered by price movement", color: "text-blue-400" },
  { value: "DELTA_NEUTRAL", label: "Delta Neutral", description: "Maintain delta neutrality", color: "text-green-400" },
  { value: "GAMMA_NEUTRAL", label: "Gamma Neutral", description: "Maintain gamma neutrality", color: "text-emerald-400" },
  { value: "PREMIUM", label: "Premium Based", description: "Adjust based on premium", color: "text-yellow-400" },
  { value: "TIME", label: "Time Based", description: "Scheduled time adjustments", color: "text-purple-400" },
  { value: "LEG", label: "Leg Based", description: "Individual leg adjustments", color: "text-orange-400" },
  { value: "ROLL", label: "Roll Logic", description: "Roll positions forward", color: "text-pink-400" },
  { value: "REHEDGE", label: "Re-Hedge", description: "Re-balance hedge positions", color: "text-cyan-400" },
  { value: "EXPIRY", label: "Expiry Logic", description: "Expiry-based adjustments", color: "text-red-400" },
  { value: "AI", label: "AI Logic", description: "AI-recommended adjustments", color: "text-indigo-400" },
];

const TYPE_OPTIONS = adjustmentTypes.map((t) => ({ value: t.value, label: `${t.label} (${t.value})` }));

function collectTriggerRules(group: Record<string, unknown> | null | undefined): Array<Record<string, unknown>> {
  if (!group || typeof group !== "object") return [];
  const rules = Array.isArray((group as { rules?: unknown }).rules)
    ? ((group as { rules: unknown[] }).rules)
    : [];
  const flat: Array<Record<string, unknown>> = [];
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;
    const record = rule as Record<string, unknown>;
    if (Array.isArray(record.rules)) {
      flat.push(...collectTriggerRules(record));
    } else {
      flat.push(record);
    }
  }
  return flat;
}

function actionParamsOf(row: AdjustmentRow): Record<string, unknown> | null {
  const params = row.actionParams ?? row.actionParameters;
  return params && typeof params === "object" && !Array.isArray(params) ? params : null;
}

function formatParams(params: Record<string, unknown>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
    .join(", ");
}

interface TemplateForm {
  id: string | null;
  name: string;
  type: AdjustmentType;
  action: string;
  description: string;
  enabled: boolean;
  priority: string;
  maxExecutions: string;
  coolingPeriod: string;
  triggerJson: string;
  actionParamsJson: string;
  dependencies: string;
  target: string;
  targetLegIds: string;
}

const emptyForm: TemplateForm = {
  id: null,
  name: "",
  type: "PRICE",
  action: "SHIFT_ATM",
  description: "",
  enabled: true,
  priority: "1",
  maxExecutions: "3",
  coolingPeriod: "30",
  triggerJson: JSON.stringify(
    {
      id: "trigger-1",
      operator: "AND",
      enabled: true,
      priority: 1,
      rules: [
        {
          id: "rule-1",
          category: "PRICE",
          field: "price",
          operator: ">",
          value: 0.5,
          label: "Price condition",
        },
      ],
    },
    null,
    2,
  ),
  actionParamsJson: "{}",
  dependencies: "",
  target: "ENTIRE_PORTFOLIO",
  targetLegIds: "",
};

export default function AdjustmentsPage() {
  const { addToast } = useToast();
  const { hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const isAdmin = hasAccess("admin");

  const [templates, setTemplates] = useState<AdjustmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdjustmentRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet<AdjustmentRow[]>("/adjustments");
      setTemplates(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load adjustment templates");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (row: AdjustmentRow) => {
    const params = actionParamsOf(row) ?? {};
    setForm({
      id: row.id,
      name: row.name ?? "",
      type: (row.type as AdjustmentType) || "PRICE",
      action: row.action ?? "",
      description: row.description ?? "",
      enabled: row.enabled !== false,
      priority: String(row.priority ?? 1),
      maxExecutions: String(row.maxExecutions ?? 3),
      coolingPeriod: String(row.coolingPeriod ?? 30),
      triggerJson: row.trigger ? JSON.stringify(row.trigger, null, 2) : "",
      actionParamsJson: Object.keys(params).length > 0 ? JSON.stringify(params, null, 2) : "{}",
      dependencies: Array.isArray(row.dependencies) ? row.dependencies.join(", ") : "",
      target: row.target || "ENTIRE_PORTFOLIO",
      targetLegIds: Array.isArray(row.targetLegIds) ? row.targetLegIds.join(", ") : "",
    });
    setFormError(null);
    setShowForm(true);
  };

  const parseJsonObject = (raw: string, label: string): Record<string, unknown> | undefined | null => {
    if (!raw.trim()) return undefined;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setFormError(`${label} must be a JSON object`);
        return null;
      }
      return parsed as Record<string, unknown>;
    } catch {
      setFormError(`${label} is not valid JSON`);
      return null;
    }
  };

  const handleSave = async () => {
    setFormError(null);
    if (!form.name.trim() || !form.action.trim()) {
      setFormError("Name and action are required.");
      return;
    }
    const trigger = parseJsonObject(form.triggerJson, "Trigger rules");
    if (trigger === null) return;
    const actionParams = parseJsonObject(form.actionParamsJson, "Action parameters");
    if (actionParams === null) return;

    const toInt = (value: string, fallback: number) => {
      const n = Number(value);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      type: form.type,
      action: form.action.trim(),
      description: form.description.trim() || undefined,
      enabled: form.enabled,
      priority: toInt(form.priority, 1),
      maxExecutions: toInt(form.maxExecutions, 3),
      coolingPeriod: toInt(form.coolingPeriod, 30),
      dependencies: form.dependencies
        .split(",")
        .map((dep) => dep.trim())
        .filter(Boolean),
      target: form.target || "ENTIRE_PORTFOLIO",
      targetLegIds: form.targetLegIds
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
      ...(trigger !== undefined ? { trigger } : {}),
      ...(actionParams !== undefined ? { actionParams } : {}),
    };

    setSaving(true);
    try {
      if (form.id) {
        await apiPut(`/adjustments/${encodeURIComponent(form.id)}`, payload);
        addToast({ type: "success", title: "Adjustment template updated" });
      } else {
        await apiPost("/adjustments", payload);
        addToast({ type: "success", title: "Adjustment template created" });
      }
      setShowForm(false);
      setForm(emptyForm);
      await load();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not save adjustment template");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (row: AdjustmentRow) => {
    setBusyId(row.id);
    try {
      await apiPut(`/adjustments/${encodeURIComponent(row.id)}`, { enabled: !row.enabled });
      setTemplates((prev) =>
        prev.map((t) => (t.id === row.id ? { ...t, enabled: !row.enabled } : t)),
      );
    } catch (error) {
      addToast({
        type: "error",
        title: "Could not update template",
        message: error instanceof Error ? error.message : "unknown error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (row: AdjustmentRow) => {
    setBusyId(row.id);
    try {
      await apiDelete(`/adjustments/${encodeURIComponent(row.id)}`);
      setTemplates((prev) => prev.filter((t) => t.id !== row.id));
      addToast({ type: "success", title: "Adjustment template deleted" });
    } catch (error) {
      addToast({
        type: "error",
        title: "Could not delete template",
        message: error instanceof Error ? error.message : "unknown error",
      });
    } finally {
      setBusyId(null);
      setDeleteTarget(null);
    }
  };

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="space-y-3">
            <StaggerContainer>
              <StaggerItem>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <PageHeader
                      helpTopic="adjustments-concept"
                      title="Adjustment Studio"
                      subtitle="Server-persisted reusable adjustment templates"
                      className="pb-0"
                    />
                  </div>
                  {canWrite && (
                    <Button size="sm" className="h-7 text-xs" onClick={openCreate}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1">
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                      New Template
                    </Button>
                  )}
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid grid-cols-5 gap-1.5">
                  {adjustmentTypes.map((at) => (
                    <div key={at.value} className={`rounded border border-border/50 p-2 text-center ${at.color}`}>
                      <div className="text-xs font-semibold">{at.label}</div>
                      <div className="text-xs opacity-60 mt-0.5">{at.description}</div>
                    </div>
                  ))}
                </div>
              </StaggerItem>

              <StaggerItem>
                {!canWrite && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    Read-only view — creating, editing or enabling adjustment templates requires the
                    trader role. Deleting requires the admin role.
                  </p>
                )}

                {showForm && canWrite && (
                  <Card className="mb-3 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold">
                        {form.id ? "Edit adjustment template" : "New adjustment template"}
                      </h3>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setShowForm(false);
                          setFormError(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <Label className="text-xs">Name</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          placeholder="e.g., Price Shift ATM"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Type</Label>
                        <Select
                          className="mt-1 h-8 text-xs"
                          value={form.type}
                          onChange={(e) => setForm({ ...form, type: e.target.value as AdjustmentType })}
                          options={TYPE_OPTIONS}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Action</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          value={form.action}
                          onChange={(e) => setForm({ ...form, action: e.target.value })}
                          placeholder="e.g., SHIFT_ATM"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Description</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          value={form.description}
                          onChange={(e) => setForm({ ...form, description: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Priority</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          type="number"
                          value={form.priority}
                          onChange={(e) => setForm({ ...form, priority: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Max executions</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          type="number"
                          value={form.maxExecutions}
                          onChange={(e) => setForm({ ...form, maxExecutions: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Cooling period (min)</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          type="number"
                          value={form.coolingPeriod}
                          onChange={(e) => setForm({ ...form, coolingPeriod: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Dependencies (comma-separated ids)</Label>
                        <Input
                          className="mt-1 h-8 text-xs"
                          value={form.dependencies}
                          onChange={(e) => setForm({ ...form, dependencies: e.target.value })}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="text-xs">Trigger rules (JSON object, nullable)</Label>
                        <textarea
                          className="mt-1 min-h-[90px] w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          value={form.triggerJson}
                          onChange={(e) => setForm({ ...form, triggerJson: e.target.value })}
                          placeholder='{"operator":"AND","rules":[]}'
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="text-xs">Action parameters (JSON object)</Label>
                        <textarea
                          className="mt-1 min-h-[90px] w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          value={form.actionParamsJson}
                          onChange={(e) => setForm({ ...form, actionParamsJson: e.target.value })}
                          placeholder='{"rollSteps":1}'
                        />
                      </div>
                    </div>
                    {formError && <p className="mt-2 text-xs text-destructive">{formError}</p>}
                    <div className="mt-3 flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs">
                        <Switch
                          checked={form.enabled}
                          onCheckedChange={(v) => setForm({ ...form, enabled: v })}
                        />
                        Enabled
                      </label>
                      <Button size="sm" onClick={() => void handleSave()} disabled={saving}>
                        {saving ? "Saving…" : form.id ? "Update template" : "Create template"}
                      </Button>
                    </div>
                  </Card>
                )}

                {loading ? (
                  <Card className="p-6 text-sm text-muted-foreground">Loading adjustment templates…</Card>
                ) : loadError ? (
                  <Card className="border-destructive/40 p-4">
                    <p className="text-sm text-destructive">Could not load adjustments: {loadError}</p>
                    <Button size="sm" variant="outline" className="mt-2" onClick={() => void load()}>
                      Retry
                    </Button>
                  </Card>
                ) : templates.length === 0 ? (
                  <EmptyState
                    title="No adjustment templates"
                    description="Create a reusable adjustment template to use in strategies."
                    action={canWrite ? { label: "New Template", onClick: openCreate } : undefined}
                  />
                ) : (
                  <div className="space-y-2">
                    {templates.map((template) => {
                      const triggerRules = collectTriggerRules(template.trigger);
                      const params = actionParamsOf(template);
                      const dependencies = Array.isArray(template.dependencies)
                        ? template.dependencies
                        : [];
                      return (
                        <div
                          key={template.id}
                          className="border border-border/50 bg-[hsl(var(--surface))] rounded-lg p-3"
                        >
                          <div className="flex items-center justify-between mb-2.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono text-muted-foreground">
                                #{template.executionOrder ?? "—"}
                              </span>
                              <span className="text-xs font-medium text-foreground">{template.name}</span>
                              <Badge variant="outline" size="sm">{template.type}</Badge>
                              <Badge variant={template.enabled ? "success" : "neutral"} size="sm">
                                {template.enabled ? "ENABLED" : "DISABLED"}
                              </Badge>
                            </div>
                            {canWrite && (
                              <div className="flex items-center gap-1.5">
                                <Switch
                                  checked={template.enabled}
                                  disabled={busyId === template.id}
                                  onCheckedChange={() => void handleToggle(template)}
                                  aria-label={`Toggle ${template.name}`}
                                />
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ${template.name}`}
                                  onClick={() => openEdit(template)}
                                  disabled={busyId === template.id}
                                >
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                  </svg>
                                </Button>
                                {isAdmin && (
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="text-destructive"
                                    aria-label={`Delete ${template.name}`}
                                    onClick={() => setDeleteTarget(template)}
                                    disabled={busyId === template.id}
                                  >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                      <line x1="18" y1="6" x2="6" y2="18" />
                                      <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-4 text-xs text-muted-foreground">
                            <span>Priority: {template.priority ?? "—"}</span>
                            <span>Max Exec: {template.maxExecutions ?? "—"}</span>
                            <span>Cooling: {template.coolingPeriod ?? "—"}min</span>
                            <span>Exec Order: {template.executionOrder ?? "—"}</span>
                          </div>

                          <Separator className="my-2" />

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                                Trigger
                              </Label>
                              <div className="mt-0.5 space-y-0.5">
                                {triggerRules.length === 0 ? (
                                  <p className="text-xs text-muted-foreground">
                                    No trigger rules configured
                                  </p>
                                ) : (
                                  triggerRules.map((rule, index) => (
                                    <div
                                      key={String(rule.id ?? index)}
                                      className="flex items-center gap-1.5 text-xs font-mono text-foreground"
                                    >
                                      <span className="text-primary">IF</span>
                                      <span>
                                        {String(
                                          rule.label ||
                                            `${String(rule.field ?? "")} ${String(rule.operator ?? "")} ${String(rule.value ?? "")}`,
                                        )}
                                      </span>
                                    </div>
                                  ))
                                )}
                              </div>
                            </div>
                            <div>
                              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                                Action
                              </Label>
                              <p className="mt-0.5 text-xs font-mono text-foreground">
                                {template.action || "—"}
                              </p>
                              {template.description && (
                                <p className="mt-0.5 text-xs text-foreground">{template.description}</p>
                              )}
                              {params && Object.keys(params).length > 0 && (
                                <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                                  Params: {formatParams(params)}
                                </p>
                              )}
                            </div>
                          </div>

                          {dependencies.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              <span className="text-xs text-muted-foreground mr-1">Depends on:</span>
                              {dependencies.map((dep) => (
                                <Badge key={dep} variant="outline" size="sm">
                                  #{dep} - {templates.find((t) => t.id === dep)?.name || "Unknown"}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </AppShell>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void handleDelete(deleteTarget);
        }}
        title="Delete adjustment template"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? Strategies referencing it may lose this adjustment.`
            : ""
        }
        confirmLabel="Delete"
        variant="destructive"
      />
    </>
  );
}
