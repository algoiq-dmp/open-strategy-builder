"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Button, Badge } from "@/components/ui";
import { useOptionalAuth } from "@/lib/auth-context";
import {
  getKavachAdjustmentStatus,
  getStrategy,
  type KavachAdjustmentExecutionRow,
  type KavachAdjustmentStatusResponse,
} from "@/api/strategies";
import { toDomainStrategy } from "@/lib/strategy-mapper";
import type { RuleGroup, RuleNode, Strategy } from "@/types";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Download, FileText, Pencil, Printer, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { HelpTrigger } from "@/components/help";
import { PageInfo } from "@/components/layout";
import { RiskGovernanceSummaryCard } from "@/components/strategies/risk-governance-summary";
import { BuilderReadinessSection } from "@/components/builder/builder-readiness-section";
import { evaluateBuilderReadiness } from "@/lib/strategy-builder-readiness";
import { formatCompactDateTime } from "@/lib/utils";
import {
  describeKavachFlow,
  describeKavachTemplate,
  describeKavachTrigger,
  validateAdjustmentPlan,
} from "@/lib/kavach-adjustment";

function countRuleNodes(group: RuleGroup | undefined): number {
  if (!group || !Array.isArray(group.rules)) return 0;
  let count = 0;
  for (const rule of group.rules) {
    if (rule && "rules" in rule) count += countRuleNodes(rule as RuleGroup);
    else count += 1;
  }
  return count;
}

function RuleGroupView({ group, depth = 0 }: { group: RuleGroup; depth?: number }) {
  if (!group) return null;
  return (
    <div className={depth > 0 ? "ml-4 border-l-2 border-primary/30 pl-3" : ""}>
      <div className="mb-1 flex flex-wrap items-center gap-1.5">
        <Badge variant="info" size="sm">{group.operator}</Badge>
        {group.label && <span className="text-xs text-muted-foreground">{group.label}</span>}
        {group.enabled === false && <Badge variant="neutral" size="sm">disabled</Badge>}
      </div>
      <div className="space-y-1">
        {(group.rules || []).map((rule, index) => {
          if (rule && "rules" in rule) {
            return <RuleGroupView key={(rule as RuleGroup).id || index} group={rule as RuleGroup} depth={depth + 1} />;
          }
          const node = rule as RuleNode;
          return (
            <div key={node.id || index} className="flex flex-wrap items-center gap-1.5 rounded border border-border/50 bg-muted/20 px-2 py-1 text-xs">
              <Badge variant="outline" size="sm">{node.category}</Badge>
              <span className="font-mono text-foreground">{node.field}</span>
              <span className="font-semibold text-accent">{node.operator}</span>
              <span className="font-mono text-foreground">{String(node.value)}</span>
              {node.label && <span className="text-muted-foreground">— {node.label}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KeyValue({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/40 py-1 last:border-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-right text-sm font-medium text-foreground">{value === undefined || value === null || value === "" ? "—" : value}</dd>
    </div>
  );
}

function SummaryCard({ title, subtitle, children, id }: { title: string; subtitle?: string; children: React.ReactNode; id?: string }) {
  return (
    <section
      id={id}
      data-testid={id ? `dossier-section-${id}` : undefined}
      className="scroll-mt-[calc(var(--header-h)+3.5rem)] rounded-lg border border-border/60 bg-card p-4"
    >
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function CopyButton({ value, label, testId }: { value: string; label: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable — button stays unchanged */
    }
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      data-testid={testId}
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-market-bullish" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}

function Params({ params }: { params?: Record<string, unknown> }) {
  const entries = Object.entries(params || {});
  if (entries.length === 0) return <span className="text-xs text-muted-foreground">Not configured</span>;
  return (
    <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/30 p-2 font-mono text-xs text-foreground">
      {JSON.stringify(params, null, 2)}
    </pre>
  );
}

function shortenValue(value: string | null | undefined, head = 18): string {
  if (!value) return "—";
  const text = String(value);
  if (text.length <= head + 4) return text;
  return `${text.slice(0, head)}...${text.slice(-4)}`;
}

function formatStatusStamp(value: string | null | undefined): string {
  if (!value) return "—";
  return formatCompactDateTime(value);
}

function statusBadgeVariant(
  value: string | null | undefined,
): "success" | "warning" | "destructive" | "neutral" | "info" | "outline" {
  const s = String(value || "").trim().toUpperCase();
  if (["SYNCED", "ACTIVE", "ACCEPTED", "COMPLETED"].includes(s)) return "success";
  if (["PENDING", "PROCESSING", "VALIDATING", "ADJUSTMENT_EXECUTING", "RECEIVED", "PARTIAL"].includes(s)) return "info";
  if (["FAILED", "REJECTED", "REJECTED_VALIDATION", "STOPPED_BY_STOP_LOSS", "DEAD_LETTER"].includes(s)) return "destructive";
  if (["DISABLED", "INACTIVE", "NOT_CONFIGURED", "NOT_SYNCED", "SKIPPED", "DUPLICATE", "STALE_REJECTED"].includes(s)) return "neutral";
  return "outline";
}

function finiteNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatNumberOrDash(value: unknown): string {
  const n = finiteNumberOrNull(value);
  return n === null ? "—" : String(n);
}

function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function describeExecutionOutcome(exec: KavachAdjustmentExecutionRow): string {
  const executed = parseJsonObject(exec.executedJson);
  const parts: string[] = [];
  if (executed) {
    const acceptedQty = finiteNumberOrNull(executed.acceptedQty);
    const filledQty = finiteNumberOrNull(executed.filledQty);
    const requestedQty = finiteNumberOrNull(executed.requestedQty);
    if (acceptedQty !== null || filledQty !== null || requestedQty !== null) {
      parts.push(
        `accepted ${acceptedQty ?? "—"}/${requestedQty ?? "—"} · filled ${filledQty ?? "—"}`,
      );
    }
    const acceptedLegs = finiteNumberOrNull(executed.acceptedLegs);
    const totalLegs = finiteNumberOrNull(executed.totalLegs);
    if (acceptedLegs !== null || totalLegs !== null) {
      parts.push(`legs ${acceptedLegs ?? "—"}/${totalLegs ?? "—"}`);
    }
    const avgPrice = finiteNumberOrNull(executed.avgPrice);
    if (avgPrice !== null) parts.push(`avg ${avgPrice}`);
    const failure = [executed.failureCode, executed.failureMessage]
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .join(": ");
    if (failure) parts.push(failure);
  }
  if (parts.length === 0) {
    if (finiteNumberOrNull(exec.avgPrice) !== null) parts.push(`avg ${exec.avgPrice}`);
    if (exec.partialFill) parts.push("partial fill");
  }
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function formatKavachError(error: unknown): string {
  if (error && typeof error === "object") {
    const record = error as { message?: unknown; status?: unknown };
    const message =
      typeof record.message === "string" && record.message.trim().length > 0
        ? record.message.trim()
        : "Request failed";
    const status = typeof record.status === "number" ? record.status : null;
    if (status !== null && !message.includes(String(status))) return `${message} (HTTP ${status})`;
    return message;
  }
  return "Could not load Kavach adjustment status.";
}

function KavachStatusAuditBody({ status }: { status: KavachAdjustmentStatusResponse }) {
  const binding = status.binding && typeof status.binding === "object" ? status.binding : null;
  const configs = Array.isArray(status.configs) ? status.configs : [];
  const alerts = Array.isArray(status.alerts) ? status.alerts : [];
  const executions = Array.isArray(status.executions) ? status.executions : [];

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">Monitoring binding</p>
        {!binding ? (
          <p className="text-xs text-muted-foreground">No Kavach monitoring binding for this strategy version yet.</p>
        ) : (
          <dl className="grid gap-x-6 sm:grid-cols-2">
            <KeyValue
              label="Sync status"
              value={
                binding.syncStatus ? (
                  <Badge variant={statusBadgeVariant(binding.syncStatus)} size="sm">{binding.syncStatus}</Badge>
                ) : (
                  "—"
                )
              }
            />
            <KeyValue
              label="Effective status"
              value={
                binding.effectiveStatus ? (
                  <Badge variant={statusBadgeVariant(binding.effectiveStatus)} size="sm">{binding.effectiveStatus}</Badge>
                ) : (
                  "—"
                )
              }
            />
            <KeyValue label="Strategy version" value={<span className="font-mono">{binding.strategyVersion || "—"}</span>} />
            <KeyValue
              label="Config version"
              value={binding.configVersion !== undefined && binding.configVersion !== null ? `v${binding.configVersion}` : "—"}
            />
            <KeyValue label="Config ID" value={<span className="font-mono">{binding.configId || "—"}</span>} />
            <KeyValue
              label="Config hash"
              value={
                <span className="font-mono" title={binding.configHash || undefined}>
                  {shortenValue(binding.configHash)}
                </span>
              }
            />
            {binding.lastSyncedAtUtc && <KeyValue label="Last synced" value={formatStatusStamp(binding.lastSyncedAtUtc)} />}
            {binding.lastError && <KeyValue label="Last error" value={binding.lastError} />}
          </dl>
        )}
      </div>

      <div>
        <p className="mb-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Latest configs ({configs.length})
        </p>
        {configs.length === 0 ? (
          <p className="text-xs text-muted-foreground">No persisted adjustment config versions.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th className="py-1.5 pr-3 font-medium">Config version</th>
                  <th className="py-1.5 pr-3 font-medium">Strategy version</th>
                  <th className="py-1.5 pr-3 font-medium">Effective</th>
                  <th className="py-1.5 pr-3 font-medium">Config ID</th>
                  <th className="py-1.5 pr-3 font-medium">Config hash</th>
                  <th className="py-1.5 pr-3 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody>
                {configs.map((config, index) => (
                  <tr key={config.configId || `${config.configVersion ?? "cfg"}-${index}`} className="border-b border-border/30 align-top">
                    <td className="py-1.5 pr-3">{config.configVersion !== undefined && config.configVersion !== null ? `v${config.configVersion}` : "—"}</td>
                    <td className="py-1.5 pr-3 font-mono">{config.strategyVersion || "—"}</td>
                    <td className="py-1.5 pr-3">
                      {config.effectiveStatus ? (
                        <Badge variant={statusBadgeVariant(config.effectiveStatus)} size="sm">{config.effectiveStatus}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-1.5 pr-3 font-mono">{config.configId || "—"}</td>
                    <td className="py-1.5 pr-3 font-mono" title={config.configHash || undefined}>{shortenValue(config.configHash)}</td>
                    <td className="py-1.5 pr-3">{formatStatusStamp(config.updatedAtUtc || config.createdAtUtc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <p className="mb-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Alerts ({alerts.length})
        </p>
        {alerts.length === 0 ? (
          <p className="text-xs text-muted-foreground">No alerts received.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th className="py-1.5 pr-3 font-medium">Alert ID</th>
                  <th className="py-1.5 pr-3 font-medium">Stage</th>
                  <th className="py-1.5 pr-3 font-medium">Trigger</th>
                  <th className="py-1.5 pr-3 font-medium">Current delta / price</th>
                  <th className="py-1.5 pr-3 font-medium">Threshold</th>
                  <th className="py-1.5 pr-3 font-medium">Processing</th>
                  <th className="py-1.5 pr-3 font-medium">Failure / reason</th>
                  <th className="py-1.5 pr-3 font-medium">Received</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((alert, index) => (
                  <tr key={alert.alertId || `alert-${index}`} className="border-b border-border/30 align-top">
                    <td className="py-1.5 pr-3 font-mono" title={alert.alertId || undefined}>{shortenValue(alert.alertId, 16)}</td>
                    <td className="py-1.5 pr-3">{alert.stageId || "—"}</td>
                    <td className="py-1.5 pr-3">
                      {alert.triggerType || "—"}
                      {alert.triggerDirection ? ` / ${alert.triggerDirection}` : ""}
                    </td>
                    <td className="py-1.5 pr-3">
                      Δ {formatNumberOrDash(alert.currentDelta)} · price {formatNumberOrDash(alert.currentPrice)}
                    </td>
                    <td className="py-1.5 pr-3">{formatNumberOrDash(alert.configuredThreshold)}</td>
                    <td className="py-1.5 pr-3">
                      {alert.processingStatus ? (
                        <Badge variant={statusBadgeVariant(alert.processingStatus)} size="sm">{alert.processingStatus}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-1.5 pr-3">
                      {[alert.failureCode, alert.reason].filter((item) => typeof item === "string" && item.trim().length > 0).join(": ") || "—"}
                    </td>
                    <td className="py-1.5 pr-3">{formatStatusStamp(alert.receivedAtUtc || alert.receivedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <p className="mb-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Adjustments / executions ({executions.length})
        </p>
        {executions.length === 0 ? (
          <p className="text-xs text-muted-foreground">No adjustment executions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th className="py-1.5 pr-3 font-medium">Execution ID</th>
                  <th className="py-1.5 pr-3 font-medium">Stage</th>
                  <th className="py-1.5 pr-3 font-medium">Template</th>
                  <th className="py-1.5 pr-3 font-medium">Status</th>
                  <th className="py-1.5 pr-3 font-medium">Accepted / filled</th>
                  <th className="py-1.5 pr-3 font-medium">Rejection reason</th>
                  <th className="py-1.5 pr-3 font-medium">Created</th>
                  <th className="py-1.5 pr-3 font-medium">Completed</th>
                </tr>
              </thead>
              <tbody>
                {executions.map((execution, index) => (
                  <tr key={execution.executionId || `execution-${index}`} className="border-b border-border/30 align-top">
                    <td className="py-1.5 pr-3 font-mono" title={execution.executionId || undefined}>{shortenValue(execution.executionId, 16)}</td>
                    <td className="py-1.5 pr-3">{execution.stageId || "—"}</td>
                    <td className="py-1.5 pr-3">{execution.templateType || "—"}</td>
                    <td className="py-1.5 pr-3">
                      {execution.status ? (
                        <Badge variant={statusBadgeVariant(execution.status)} size="sm">{execution.status}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-1.5 pr-3">{describeExecutionOutcome(execution)}</td>
                    <td className="py-1.5 pr-3">{execution.rejectionReason || "—"}</td>
                    <td className="py-1.5 pr-3">{formatStatusStamp(execution.createdAtUtc || execution.createdAt)}</td>
                    <td className="py-1.5 pr-3">{formatStatusStamp(execution.completedAtUtc || execution.completedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function StrategyDocsPage() {
  const params = useParams();
  const router = useRouter();
  const auth = useOptionalAuth();
  const canAuthor = auth ? auth.hasAccess("trader") : false;
  const user = auth?.user ?? null;
  const id = params?.id as string;
  const [strategy, setStrategy] = useState<Strategy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [kavachStatus, setKavachStatus] = useState<KavachAdjustmentStatusResponse | null>(null);
  const [kavachLoading, setKavachLoading] = useState(true);
  const [kavachError, setKavachError] = useState<string | null>(null);
  const [kavachAttempt, setKavachAttempt] = useState(0);

  useEffect(() => {
    if (!id) {
      setKavachLoading(false);
      setKavachStatus(null);
      return;
    }
    let cancelled = false;
    setKavachLoading(true);
    setKavachError(null);
    setKavachStatus(null);
    getKavachAdjustmentStatus(id)
      .then((response) => {
        if (cancelled) return;
        setKavachStatus(response);
      })
      .catch((err) => {
        if (cancelled) return;
        setKavachStatus(null);
        setKavachError(formatKavachError(err));
      })
      .finally(() => {
        if (!cancelled) setKavachLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, kavachAttempt]);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      setStrategy(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getStrategy(id)
      .then((row) => {
        if (cancelled) return;
        setStrategy(toDomainStrategy(row));
      })
      .catch((err) => {
        if (cancelled) return;
        setStrategy(null);
        setError(err instanceof Error ? err.message : "Could not load strategy details.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  if (loading) {
    return (
      <AppShell>
        <div className="w-full space-y-3">
          <div className="h-8 w-56 animate-pulse rounded bg-muted/40" />
          <div className="h-24 animate-pulse rounded-lg bg-muted/20" />
          <div className="h-48 animate-pulse rounded-lg bg-muted/20" />
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <div className="max-w-3xl space-y-4 py-12">
          <h1 className="text-xl font-semibold">Could not load strategy details</h1>
          <p className="text-sm text-muted-foreground">{error}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" /> Retry
            </Button>
            <Button size="sm" variant="outline" onClick={() => router.push("/strategies")}>
              Back to strategies
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!strategy) {
    return (
      <AppShell>
        <div className="max-w-3xl space-y-4 py-12">
          <h1 className="text-xl font-semibold">Strategy not found</h1>
          <p className="text-sm text-muted-foreground">
            No strategy with id <span className="font-mono">{id}</span> is available from the
            backend.
          </p>
          <Button size="sm" onClick={() => router.push("/strategies")}>
            Back to strategies
          </Button>
        </div>
      </AppShell>
    );
  }

  const info = strategy.info;
  const enabledLegs = strategy.legs || [];
  const entryGroups = strategy.entryRules?.groups || [];
  const totalRules = entryGroups.reduce((sum, group) => sum + countRuleNodes(group), 0);
  const journalFlags = Object.entries(strategy.journal || {}).filter(([, value]) => typeof value === "boolean") as [string, boolean][];
  const builderEvaluation = evaluateBuilderReadiness(strategy, {
    runtimeStatus: kavachStatus ?? null,
    strategyVersion: strategy.info?.version ? String(strategy.info.version) : undefined,
    planConfigHash: strategy.adjustmentPlan?.configHash ?? null,
  });

  return (
    <AppShell>
      <div className="w-full space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => router.push("/strategies")}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Strategies
          </Button>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/testing/${strategy.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Test &amp; Validate
            </Link>
            <Link
              href="/readiness"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Send className="h-3.5 w-3.5" /> Kuber Alpha Readiness
            </Link>
            {canAuthor ? (
              <Link
                href={`/builder?id=${strategy.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit in Builder
              </Link>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => window.print()} title="Print or save this dossier as PDF via your browser">
              <Printer className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Print / PDF
            </Button>
            <Button variant="outline" size="sm" onClick={() => router.push("/strategies")}>
              Back to list
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="break-words text-xl font-semibold">{info.name}</h1>
              <HelpTrigger topicId="strategy-details" />
              <PageInfo
                label="About this strategy dossier"
                description="Read-only dossier of the saved strategy: legs, entry rules, risk and governance, Kavach adjustment plan, exits, adjustments and raw JSON. Use Test & Validate or Kuber Alpha Readiness for actions; editing requires trader/admin and opens the Builder."
              />
              {!canAuthor ? (
                <Badge variant="neutral" size="sm" title={`Read-only view for ${user?.role ?? "viewer"} role`}>
                  Read-only
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted-foreground">
              <span>{strategy.market.indices.join(", ") || "No market set"} · {info.family} · version {info.version} · owner {info.owner || "—"}{info.objective ? ` · objective ${info.objective}` : ""}</span>
              <span className="inline-flex items-center gap-1 font-mono text-foreground">
                ID {strategy.id}
                <CopyButton value={strategy.id} label="strategy ID" testId="dossier-copy-id" />
              </span>
            </p>
            {info.tags && info.tags.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {info.tags.map((tag) => <Badge key={tag} variant="outline" size="sm">{tag}</Badge>)}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="info" size="sm">{strategy.status}</Badge>
            <Badge variant={info.riskProfile === "LOW" ? "success" : info.riskProfile === "HIGH" ? "warning" : info.riskProfile === "EXTREME" ? "destructive" : "info"} size="sm">
              risk {info.riskProfile}
            </Badge>
            <Badge variant="outline" size="sm">{info.family}</Badge>
          </div>
        </div>

        <nav
          data-testid="dossier-toc"
          aria-label="On this page"
          className="sticky top-[calc(var(--header-h)+0.25rem)] z-[var(--z-sticky)] flex flex-wrap gap-1.5 rounded-lg border border-border/60 bg-card/95 p-2 text-meta shadow-sm backdrop-blur"
        >
          <span className="px-1 py-0.5 font-semibold text-muted-foreground">On this page:</span>
          {[
            { id: "dossier-description", label: "Summary" },
            { id: "dossier-readiness", label: "Readiness" },
            { id: "dossier-legs", label: "Legs" },
            { id: "dossier-entry-rules", label: "Entry rules" },
            { id: "dossier-risk", label: "Risk & governance" },
            { id: "dossier-kavach", label: "Kavach & adjustments" },
            { id: "dossier-exit", label: "Exit & portfolio" },
            { id: "dossier-adjustments", label: "Adjustments" },
            { id: "dossier-eligibility", label: "Eligibility" },
            { id: "dossier-json", label: "Raw JSON" },
          ].map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="rounded px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <SummaryCard id="dossier-description" title="Description & notes">
          <p className="text-xs leading-relaxed text-foreground">{info.description || "No description provided."}</p>
          {info.notes && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{info.notes}</p>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>ID: <span className="font-mono text-foreground">{strategy.id}</span></span>
            <span>Created: {strategy.createdAt ? formatCompactDateTime(strategy.createdAt) : "—"}</span>
            <span>Updated: {strategy.updatedAt ? formatCompactDateTime(strategy.updatedAt) : "—"}</span>
            <span>Expiry: {strategy.market.expiry.length > 0 ? strategy.market.expiry.join(", ") : "—"}</span>
            <span>Trading hours: {strategy.market.tradingHours?.start || "—"}–{strategy.market.tradingHours?.end || "—"}</span>
            {(strategy.market.stocks || []).length > 0 && (
              <span>Stocks: {strategy.market.stocks.join(", ")}</span>
            )}
            {(strategy.market.customSessions || []).length > 0 && (
              <span>
                Custom sessions:{" "}
                {strategy.market.customSessions
                  .map((s) => `${s.name || "Session"} (${s.start}–${s.end})`)
                  .join(", ")}
              </span>
            )}
          </div>
        </SummaryCard>

        <div id="dossier-readiness" data-testid="strategy-details-builder-readiness" className="scroll-mt-[calc(var(--header-h)+3.5rem)]">
          <BuilderReadinessSection
            readiness={builderEvaluation.result}
            runtimeEvidence={builderEvaluation.runtimeEvidence}
            runtimePending={kavachLoading && !kavachStatus}
            savedStrategyId={id}
          />
        </div>

        <SummaryCard id="dossier-legs" title={`Legs (${enabledLegs.length})`} subtitle="Option legs that make up this strategy">
          {enabledLegs.length === 0 ? (
            <p className="text-xs text-muted-foreground">No legs configured.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border/60">
                    <th className="py-1.5 pr-3 font-medium">#</th>
                    <th className="py-1.5 pr-3 font-medium">Action</th>
                    <th className="py-1.5 pr-3 font-medium">Side</th>
                    <th className="py-1.5 pr-3 font-medium">Strike method</th>
                    <th className="py-1.5 pr-3 font-medium">Distance</th>
                    <th className="py-1.5 pr-3 font-medium">Expiry</th>
                    <th className="py-1.5 pr-3 font-medium">Qty</th>
                    <th className="py-1.5 pr-3 font-medium">Lot ratio</th>
                    <th className="py-1.5 pr-3 font-medium">Delta</th>
                    <th className="py-1.5 pr-3 font-medium">Premium</th>
                    <th className="py-1.5 pr-3 font-medium">Stop</th>
                    <th className="py-1.5 pr-3 font-medium">Exit</th>
                  </tr>
                </thead>
                <tbody>
                  {enabledLegs.map((leg) => (
                    <tr key={leg.id} className="border-b border-border/30 align-top">
                      <td className="py-1.5 pr-3 text-muted-foreground">{leg.legNumber || "—"}</td>
                      <td className="py-1.5 pr-3 font-medium text-foreground">{leg.action}</td>
                      <td className="py-1.5 pr-3 font-medium text-foreground">{leg.side}</td>
                      <td className="py-1.5 pr-3">{leg.strikeMethod}</td>
                      <td className="py-1.5 pr-3">{leg.strikeDistance ?? 0}</td>
                      <td className="py-1.5 pr-3">{leg.expiry}</td>
                      <td className="py-1.5 pr-3">{leg.quantity}</td>
                      <td className="py-1.5 pr-3">{leg.lotRatio}</td>
                      <td className="py-1.5 pr-3">{leg.delta ?? "—"}</td>
                      <td className="py-1.5 pr-3">{leg.premium ?? "—"}</td>
                      <td className="py-1.5 pr-3">{leg.stopType ? `${leg.stopType} ${leg.stopValue ?? ""}` : "—"}</td>
                      <td className="py-1.5 pr-3">{leg.exitType ? `${leg.exitType} ${leg.exitValue ?? ""}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SummaryCard>

        <SummaryCard id="dossier-entry-rules" title={`Entry rules (${totalRules})`} subtitle={`${entryGroups.length} group(s) · max rules ${strategy.entryRules?.maxRules ?? "—"}`}>
          {entryGroups.length === 0 ? (
            <p className="text-xs text-muted-foreground">No entry rules configured.</p>
          ) : (
            <div className="space-y-3">
              {entryGroups.map((group, index) => <RuleGroupView key={group.id || index} group={group} />)}
            </div>
          )}
        </SummaryCard>

        <div className="grid gap-4 md:grid-cols-2">
          <SummaryCard title="Strike selection">
            <dl>
              <KeyValue label="Type" value={strategy.strike.type} />
              <KeyValue label="Offset" value={strategy.strike.offset} />
              <KeyValue label="Delta" value={strategy.strike.delta} />
              <KeyValue label="Premium" value={strategy.strike.premium} />
              <KeyValue label="Probability" value={strategy.strike.probability} />
              <KeyValue label="Dynamic recalculation" value={strategy.strike.dynamicRecalculation ? "Yes" : "No"} />
              <KeyValue label="Target" value={strategy.strike.target} />
            </dl>
            <Params params={strategy.strike.parameters} />
          </SummaryCard>

          <SummaryCard title="Hedge">
            <dl>
              <KeyValue label="Type" value={strategy.hedge.type} />
              <KeyValue label="Distance" value={strategy.hedge.distance} />
              <KeyValue label="Premium" value={strategy.hedge.premium} />
              <KeyValue label="Lots" value={strategy.hedge.lots} />
              <KeyValue label="Replacement" value={strategy.hedge.replacement ? "Yes" : "No"} />
              <KeyValue label="Target" value={strategy.hedge.target} />
              <KeyValue label="Re-hedge rule groups" value={strategy.hedge.rehedgeRules?.length ?? 0} />
            </dl>
            {strategy.hedge.rehedgeRules?.map((group, index) => (
              <div key={group.id || index} className="mt-2"><RuleGroupView group={group} /></div>
            ))}
            <Params params={strategy.hedge.parameters} />
          </SummaryCard>

          <SummaryCard title="Position sizing">
            <dl>
              <KeyValue label="Unit" value={strategy.position.unit} />
              <KeyValue label="Value" value={strategy.position.value} />
              <KeyValue label="Min lots" value={strategy.position.minLots} />
              <KeyValue label="Max lots" value={strategy.position.maxLots} />
              <KeyValue label="Multiplier" value={strategy.position.multiplier} />
              <KeyValue label="Confidence multiplier" value={strategy.position.confidenceMultiplier ? "Yes" : "No"} />
              <KeyValue label="Max position" value={strategy.position.maxPosition} />
            </dl>
          </SummaryCard>

          <SummaryCard title="Stop loss">
            <dl>
              <KeyValue label="Enabled" value={strategy.stopLoss.enabled ? "Yes" : "No"} />
              <KeyValue label="Type" value={strategy.stopLoss.type} />
              <KeyValue label="Value" value={strategy.stopLoss.value} />
              <KeyValue label="Initial stop" value={strategy.stopLoss.initialStop} />
              <KeyValue label="Trailing stop" value={strategy.stopLoss.trailingStop} />
              <KeyValue label="Time-based stop (min)" value={strategy.stopLoss.timeBasedStop} />
              <KeyValue label="Adaptive stop" value={strategy.stopLoss.adaptiveStop ? "Yes" : "No"} />
              <KeyValue label="Emergency stop" value={strategy.stopLoss.emergencyStop} />
            </dl>
            {countRuleNodes(strategy.stopLoss.conditionalStop) > 0 && (
              <div className="mt-2">
                <p className="mb-1 text-xs text-muted-foreground">Conditional stop rules</p>
                <RuleGroupView group={strategy.stopLoss.conditionalStop} />
              </div>
            )}
            <Params params={strategy.stopLoss.parameters} />
          </SummaryCard>

          <RiskGovernanceSummaryCard strategyId={id} />

          <SummaryCard id="dossier-risk" title="Strategy risk policy (D-U11)" subtitle="Final strategy stop loss + independent adjustment policy">
            {!strategy.riskPolicy ? (
              <p className="text-xs text-muted-foreground">Not configured.</p>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="mb-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">Final strategy stop loss</p>
                  <dl>
                    <KeyValue label="Enabled" value={strategy.riskPolicy.stopLoss.enabled ? "Yes" : "No"} />
                    <KeyValue label="Max loss amount" value={strategy.riskPolicy.stopLoss.maxLossAmount} />
                    <KeyValue label="Max loss percent" value={`${strategy.riskPolicy.stopLoss.maxLossPercent}%`} />
                    <KeyValue label="P&L threshold" value={strategy.riskPolicy.stopLoss.pnlThreshold} />
                    <KeyValue label="Priority" value={strategy.riskPolicy.stopLoss.priority} />
                    <KeyValue label="Exit all positions" value={strategy.riskPolicy.stopLoss.exitAllPositions ? "Yes" : "No"} />
                    <KeyValue label="Require exit confirmation" value={strategy.riskPolicy.stopLoss.requireExitConfirmation ? "Yes" : "No"} />
                    <KeyValue label="Exit confirmation timeout (sec)" value={strategy.riskPolicy.stopLoss.exitConfirmationTimeoutSeconds} />
                    <KeyValue label="Exit failure policy" value={strategy.riskPolicy.stopLoss.exitFailurePolicy} />
                    <KeyValue label="Safe exit policy" value={strategy.riskPolicy.stopLoss.safeExitPolicy} />
                  </dl>
                  {strategy.riskPolicy.stopLoss.triggerConditions && (
                    <div className="mt-2">
                      <p className="mb-1 text-xs text-muted-foreground">Stop-loss trigger conditions</p>
                      <RuleGroupView group={strategy.riskPolicy.stopLoss.triggerConditions} />
                    </div>
                  )}
                </div>
                <div>
                  <p className="mb-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">Adjustment policy</p>
                  <dl>
                    <KeyValue label="Enabled" value={strategy.riskPolicy.adjustment.enabled ? "Yes" : "No"} />
                    <KeyValue label="Permitted adjustment types" value={(strategy.riskPolicy.adjustment.permittedAdjustmentTypes || []).join(", ") || "None"} />
                    <KeyValue label="Adjustment loss threshold" value={strategy.riskPolicy.adjustment.adjustmentLossThreshold} />
                    <KeyValue label="Permitted loss range" value={`${strategy.riskPolicy.adjustment.permittedLossRange.minLoss} - ${strategy.riskPolicy.adjustment.permittedLossRange.maxLoss}`} />
                    <KeyValue label="Max adjustment count" value={strategy.riskPolicy.adjustment.maxAdjustmentCount} />
                    <KeyValue label="Delta adjustment threshold" value={strategy.riskPolicy.adjustment.deltaAdjustmentThreshold} />
                    <KeyValue label="Max delta exposure" value={strategy.riskPolicy.adjustment.maxDeltaExposure} />
                    <KeyValue label="Post-adjustment max delta / notional" value={`${strategy.riskPolicy.adjustment.maxExposureAfterAdjustment.maxDeltaExposure} / ${strategy.riskPolicy.adjustment.maxExposureAfterAdjustment.maxNotional}`} />
                    <KeyValue label="Post-adjustment risk validation" value={strategy.riskPolicy.adjustment.postAdjustmentRiskValidation ? "Yes" : "No"} />
                  </dl>
                  {strategy.riskPolicy.adjustment.activationConditions && (
                    <div className="mt-2">
                      <p className="mb-1 text-xs text-muted-foreground">Adjustment activation conditions</p>
                      <RuleGroupView group={strategy.riskPolicy.adjustment.activationConditions} />
                    </div>
                  )}
                  {strategy.riskPolicy.adjustment.prohibitedConditions && (
                    <div className="mt-2">
                      <p className="mb-1 text-xs text-muted-foreground">Adjustment prohibited conditions</p>
                      <RuleGroupView group={strategy.riskPolicy.adjustment.prohibitedConditions} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </SummaryCard>

          <SummaryCard id="dossier-kavach" title="Kavach adjustment rules" subtitle="Strategy-specific adjustment monitoring plan (v1.0)">
            {!strategy.adjustmentPlan ? (
              <p className="text-xs text-muted-foreground">Not configured.</p>
            ) : (() => {
              const plan = strategy.adjustmentPlan;
              const validation = validateAdjustmentPlan(plan, strategy, strategy.riskPolicy);
              return (
                <div className="space-y-3">
                  <dl>
                    <KeyValue label="Config version" value={`v${plan.configVersion}`} />
                    <KeyValue label="Underlying" value={plan.underlying} />
                    <KeyValue label="Expiry type" value={plan.expiryType} />
                    <KeyValue label="Trading session" value={`${plan.tradingSession.start}–${plan.tradingSession.end}`} />
                    <KeyValue label="Kavach monitoring" value={plan.kavachMonitoringEnabled ? "Enabled" : "Disabled"} />
                    <KeyValue label="Adjustment rules" value={plan.adjustmentRulesEnabled ? "Enabled" : "Disabled"} />
                    <KeyValue label="Monitoring interval" value={`${plan.monitoring.intervalMs} ms (${plan.monitoring.dataSource})`} />
                    <KeyValue label="TalkDelta portfolio" value={plan.monitoring.portfolioName || "auto"} />
                    <KeyValue label="Validation" value={validation.valid ? "VALID" : `${validation.errors.length} error(s)`} />
                    {plan.configId && <KeyValue label="Config ID" value={plan.configId} />}
                    {plan.configHash && <KeyValue label="Config hash" value={plan.configHash} />}
                  </dl>
                  <p className="rounded border border-border/40 bg-muted/20 p-2 font-mono text-xs text-foreground">
                    {describeKavachFlow()}
                  </p>
                  {validation.errors.length > 0 && (
                    <ul className="space-y-1 text-xs text-destructive">
                      {validation.errors.map((error, index) => (
                        <li key={index}>• {error}</li>
                      ))}
                    </ul>
                  )}
                  {plan.stages.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No stages configured.</p>
                  ) : (
                    <div className="space-y-2">
                      {plan.stages.map((stage, index) => (
                        <div key={`${stage.stageId}-${index}`} className="rounded border border-border/50 p-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" size="sm">P{stage.priority}</Badge>
                            <span className="text-sm font-medium text-foreground">{stage.name || stage.stageId}</span>
                            <Badge variant={stage.enabled ? "success" : "neutral"} size="sm">
                              {stage.enabled ? "enabled" : "disabled"}
                            </Badge>
                            <span className="text-xs text-muted-foreground">{describeKavachTrigger(stage.trigger)}</span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Adjustment: {describeKavachTemplate(stage.template)} · Order: {stage.orderConstraints.orderType} ({stage.orderConstraints.priority}) · Recovery: {stage.recovery.completionCriteria}
                          </p>
                          {stage.trigger.conditions && (
                            <div className="mt-2">
                              <p className="mb-1 text-xs text-muted-foreground">Trigger conditions</p>
                              <RuleGroupView group={stage.trigger.conditions} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </SummaryCard>

          <SummaryCard id="dossier-exit" title="Exit rules">
            <dl>
              <KeyValue label="Enabled" value={strategy.exit.enabled ? "Yes" : "No"} />
              <KeyValue label="Type" value={strategy.exit.type} />
              <KeyValue label="Value" value={strategy.exit.value} />
              <KeyValue label="Percentage" value={`${strategy.exit.percentage}%`} />
              <KeyValue label="Time exit (min)" value={strategy.exit.timeExit} />
              <KeyValue label="Trailing activation" value={strategy.exit.trailingActivation} />
              <KeyValue label="Trail distance" value={strategy.exit.trailDistance} />
              <KeyValue label="Target" value={strategy.exit.target} />
            </dl>
            {(strategy.exit.partialExit || []).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {strategy.exit.partialExit.map((pe, index) => (
                  <Badge key={index} variant="outline" size="sm">Partial {pe.percentage}% @ {pe.target}</Badge>
                ))}
              </div>
            )}
            <Params params={strategy.exit.parameters} />
          </SummaryCard>

          <SummaryCard title="Portfolio limits">
            <dl>
              <KeyValue label="Max margin" value={strategy.portfolio.maxMargin} />
              <KeyValue label="Max capital" value={strategy.portfolio.maxCapital} />
              <KeyValue label="Max delta" value={strategy.portfolio.maxDelta} />
              <KeyValue label="Max gamma" value={strategy.portfolio.maxGamma} />
              <KeyValue label="Max vega" value={strategy.portfolio.maxVega} />
              <KeyValue label="Max theta" value={strategy.portfolio.maxTheta} />
              <KeyValue label="Max trades" value={strategy.portfolio.maxTrades} />
              <KeyValue label="Max positions" value={strategy.portfolio.maxPositions} />
              <KeyValue label="Max correlation" value={strategy.portfolio.maxCorrelation} />
              <KeyValue label="Circuit breaker" value={`${strategy.portfolio.circuitBreaker}%`} />
            </dl>
            {countRuleNodes(strategy.portfolio.strategyDisableRules) > 0 && (
              <div className="mt-2">
                <p className="mb-1 text-xs text-muted-foreground">Strategy disable rules</p>
                <RuleGroupView group={strategy.portfolio.strategyDisableRules} />
              </div>
            )}
          </SummaryCard>
        </div>

        <SummaryCard
          title="Kavach adjustment status & audit"
          subtitle="Live binding, config versions, alerts and executions from Kuber Alpha (read-only)"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {kavachLoading ? (
                <span>Loading Kavach status...</span>
              ) : kavachError ? (
                <Badge variant="destructive" size="sm">error</Badge>
              ) : kavachStatus && kavachStatus.available === false ? (
                <Badge variant="neutral" size="sm">unavailable</Badge>
              ) : kavachStatus ? (
                <>
                  <Badge variant="info" size="sm">available</Badge>
                  {kavachStatus.strategyId && (
                    <span>
                      strategy <span className="font-mono text-foreground">{kavachStatus.strategyId}</span>
                    </span>
                  )}
                  {kavachStatus.version && (
                    <span>
                      version <span className="font-mono text-foreground">{kavachStatus.version}</span>
                    </span>
                  )}
                </>
              ) : null}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setKavachAttempt((n) => n + 1)}
              disabled={kavachLoading}
              aria-label="Refresh Kavach adjustment status"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${kavachLoading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
          {kavachLoading && !kavachStatus && !kavachError ? (
            <p className="text-xs text-muted-foreground">Loading Kavach adjustment status...</p>
          ) : kavachError ? (
            <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
              Could not load Kavach adjustment status: {kavachError}
            </p>
          ) : !kavachStatus ? (
            <p className="text-xs text-muted-foreground">No Kavach adjustment status available.</p>
          ) : kavachStatus.available === false ? (
            <div role="status" className="space-y-1 rounded border border-border/50 bg-muted/20 p-2 text-xs">
              <p className="font-medium text-foreground">Kavach adjustment status unavailable</p>
              <p className="text-muted-foreground">
                Reason: <span className="font-mono text-foreground">{kavachStatus.reason || "UNKNOWN_REASON"}</span>
              </p>
              {kavachStatus.detail && (
                <p className="break-words text-muted-foreground">Detail: {String(kavachStatus.detail)}</p>
              )}
              <p className="text-xs text-muted-foreground">
                No fake data is shown while Kuber Alpha status is unavailable.
              </p>
            </div>
          ) : (
            <KavachStatusAuditBody status={kavachStatus} />
          )}
        </SummaryCard>

        <SummaryCard id="dossier-adjustments" title={`Adjustments (${strategy.adjustments.length})`}>
          {strategy.adjustments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No adjustments configured.</p>
          ) : (
            <div className="space-y-2">
              {strategy.adjustments.map((adj) => (
                <div key={adj.id} className="rounded border border-border/50 p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-foreground">{adj.name}</span>
                    <Badge variant="outline" size="sm">{adj.type}</Badge>
                    <Badge variant="info" size="sm">{adj.action}</Badge>
                    {adj.enabled === false && <Badge variant="neutral" size="sm">disabled</Badge>}
                    <span className="text-xs text-muted-foreground">target {adj.target}</span>
                    <span className="text-xs text-muted-foreground">max {adj.maxExecutions} · cooldown {adj.coolingPeriod}m · priority {adj.priority}</span>
                  </div>
                  {adj.description && <p className="mt-1 text-xs text-muted-foreground">{adj.description}</p>}
                  {countRuleNodes(adj.trigger || adj.conditions) > 0 && (
                    <div className="mt-2"><RuleGroupView group={(adj.trigger || adj.conditions) as RuleGroup} /></div>
                  )}
                  {adj.actionParameters && Object.keys(adj.actionParameters).length > 0 && (
                    <Params params={adj.actionParameters} />
                  )}
                </div>
              ))}
            </div>
          )}
        </SummaryCard>

        <div className="grid gap-4 md:grid-cols-2">
          <SummaryCard id="dossier-eligibility" title={`Eligibility rules (${strategy.eligibility.length})`}>
            {strategy.eligibility.length === 0 ? (
              <p className="text-xs text-muted-foreground">No eligibility rules configured.</p>
            ) : (
              <div className="space-y-1.5">
                {strategy.eligibility.map((rule) => (
                  <div key={rule.id} className="flex flex-wrap items-center gap-1.5 rounded border border-border/40 px-2 py-1 text-xs">
                    <Badge variant={rule.enabled ? "success" : "neutral"} size="sm">{rule.enabled ? "enabled" : "disabled"}</Badge>
                    <span className="font-medium text-foreground">{rule.condition}</span>
                    {rule.mandatory && <Badge variant="warning" size="sm">mandatory</Badge>}
                    <span className="text-muted-foreground">priority {rule.priority} · confidence {rule.confidence}%</span>
                    {Object.keys(rule.parameters || {}).length > 0 && (
                      <span className="font-mono text-muted-foreground">{JSON.stringify(rule.parameters)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SummaryCard>

          <SummaryCard title="Trade journal">
            <div className="flex flex-wrap gap-1">
              {journalFlags.map(([key, value]) => (
                <Badge key={key} variant={value ? "success" : "neutral"} size="sm">{key}: {value ? "on" : "off"}</Badge>
              ))}
            </div>
            {(strategy.journal.customFields || []).length > 0 && (
              <div className="mt-2 space-y-1">
                <p className="text-xs text-muted-foreground">Custom fields</p>
                <div className="flex flex-wrap gap-1">
                  {strategy.journal.customFields.map((field) => (
                    <Badge key={field.name} variant="outline" size="sm">{field.name} ({field.type}{field.required ? ", required" : ""})</Badge>
                  ))}
                </div>
              </div>
            )}
          </SummaryCard>

          <SummaryCard title="Leg relationship & width configuration">
            <dl>
              <KeyValue label="Leg relationship" value={`${strategy.legRelationship.type}${strategy.legRelationship.enabled ? "" : " (disabled)"}`} />
              <KeyValue label="Primary leg" value={strategy.legRelationship.primaryLegId} />
              <KeyValue label="Target legs" value={(strategy.legRelationship.targetLegIds || []).join(", ")} />
              <KeyValue label="Width config" value={`${strategy.widthConfig.type} ${strategy.widthConfig.value}${strategy.widthConfig.enabled ? "" : " (disabled)"}`} />
              <KeyValue label="Width reference leg" value={strategy.widthConfig.referenceLegId} />
            </dl>
            <Params params={strategy.legRelationship.parameters} />
          </SummaryCard>

          <SummaryCard id="dossier-json" title="Raw strategy JSON" subtitle="Full saved configuration (technical view)">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <CopyButton
                value={JSON.stringify(strategy, null, 2)}
                label="raw strategy JSON"
                testId="dossier-copy-json"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(strategy, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${(info.name || "strategy").replace(/\s+/g, "-").toLowerCase()}-${info.version || "v1"}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Download JSON
              </Button>
            </div>
            <details data-testid="dossier-json-details">
              <summary className="cursor-pointer text-sm font-medium text-foreground underline-offset-2 hover:underline">
                Show JSON
              </summary>
              <pre className="mt-2 max-h-[520px] overflow-auto whitespace-pre-wrap break-all rounded bg-muted/30 p-2 font-mono text-xs text-foreground">
                {JSON.stringify(strategy, null, 2)}
              </pre>
            </details>
            <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <FileText className="h-3.5 w-3.5" />
              Read-only view of the saved strategy configuration.
            </div>
          </SummaryCard>
        </div>
      </div>
    </AppShell>
  );
}
