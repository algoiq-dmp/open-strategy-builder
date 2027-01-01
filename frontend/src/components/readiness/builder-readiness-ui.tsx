"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { Button, StatusBadge, type StatusTone } from "@/components/ui";
import type { BuilderReadinessOverviewSummary } from "@/api/strategy-testing";
import {
  builderReadinessBand,
  builderRuntimeEvidenceLabel,
  type BuilderRuntimeEvidenceResult,
  type BuilderRuntimeEvidenceStatus,
} from "@/lib/strategy-builder-readiness";

const RUNTIME_TONE: Record<BuilderRuntimeEvidenceStatus, StatusTone> = {
  READY: "success",
  NOT_EXERCISED: "neutral",
  ATTENTION: "warning",
  FAILED: "danger",
  UNAVAILABLE: "neutral",
};

const BAND_TONE: Record<string, StatusTone> = {
  ready: "success",
  almost_ready: "info",
  in_progress: "warning",
  needs_work: "warning",
  not_started: "neutral",
};

export function BuilderReadinessBankSummary({
  summary,
  compact = false,
  testId = "readiness-builder-summary",
}: {
  summary: BuilderReadinessOverviewSummary;
  compact?: boolean;
  testId?: string;
}) {
  const averageBand = builderReadinessBand(summary.average);
  return (
    <section
      data-testid={testId}
      className={
        compact
          ? "mt-3 rounded-md border border-border/50 bg-muted/20 p-3"
          : "rounded-lg border border-border/60 bg-card p-4"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Strategy Builder readiness
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Config + Kavach + adjustment plan. Runtime adjustment-trade evidence is read-only and loaded on demand.
          </p>
        </div>
        <StatusBadge
          tone={BAND_TONE[averageBand.band] ?? "neutral"}
          label={averageBand.label}
          tooltip="Average advisory Strategy Builder readiness across saved strategies (config + Kavach + adjustment components only)"
        />
      </div>

      <div className={compact ? "mt-2 grid grid-cols-2 gap-2" : "mt-3 grid gap-2 sm:grid-cols-4"}>
        <div className="rounded-md border border-border/50 bg-background/40 px-2 py-1.5">
          <p className="text-meta text-muted-foreground">Average builder score</p>
          <p className="font-mono text-lg font-semibold tabular-nums text-foreground">
            {summary.average}
            <span className="text-xs font-normal text-muted-foreground">/100</span>
          </p>
        </div>
        <div className="rounded-md border border-border/50 bg-background/40 px-2 py-1.5">
          <p className="text-meta text-muted-foreground">Kavach parameters avg</p>
          <p className="font-mono text-lg font-semibold tabular-nums text-foreground">
            {summary.kavachAverage}
            <span className="text-xs font-normal text-muted-foreground">/25</span>
          </p>
        </div>
        <div className="rounded-md border border-border/50 bg-background/40 px-2 py-1.5">
          <p className="text-meta text-muted-foreground">Adjustments avg</p>
          <p className="font-mono text-lg font-semibold tabular-nums text-foreground">
            {summary.adjustmentAverage}
            <span className="text-xs font-normal text-muted-foreground">/20</span>
          </p>
        </div>
        <div className="rounded-md border border-border/50 bg-background/40 px-2 py-1.5">
          <p className="text-meta text-muted-foreground">Trade evidence unverified</p>
          <p className="font-mono text-lg font-semibold tabular-nums text-foreground">
            {summary.runtimeEvidenceUnavailable}
            <span className="text-xs font-normal text-muted-foreground"> strategies</span>
          </p>
        </div>
      </div>

      {!compact ? (
        <p data-testid="readiness-builder-summary-note" className="mt-2 text-meta text-muted-foreground">
          Ready {summary.byBand.ready ?? 0} · Almost ready {summary.byBand.almost_ready ?? 0} · In progress{" "}
          {summary.byBand.in_progress ?? 0} · Needs work {summary.byBand.needs_work ?? 0} · Not started{" "}
          {summary.byBand.not_started ?? 0}. Runtime trade evidence is fetched read-only per strategy and never
          authorises trading.
        </p>
      ) : null}
    </section>
  );
}

function evidenceDetailText(classification: BuilderRuntimeEvidenceResult): string {
  const facts = classification.facts;
  if (!classification.sourceAvailable) {
    const reason = classification.reason ? ` (${classification.reason})` : "";
    return `Kuber Alpha read-only adjustment-trade status unavailable${reason}. No trade evidence was fabricated.`;
  }
  switch (facts.evidenceStatus) {
    case "READY":
      return `${facts.successfulExecutionCount} completed adjustment trade${facts.successfulExecutionCount === 1 ? "" : "s"} observed; binding valid, no failed/pending executions or failed alerts.`;
    case "NOT_EXERCISED":
      return "No adjustment trades observed yet; configuration-only readiness remains capped below ready.";
    case "ATTENTION": {
      const reasons: string[] = [];
      if (facts.pendingExecutionCount > 0) reasons.push(`${facts.pendingExecutionCount} pending execution(s)`);
      if (classification.pendingAlertCount > 0) reasons.push(`${classification.pendingAlertCount} pending alert(s)`);
      if (!facts.bindingValid) reasons.push("binding missing, stale or not matching this strategy version");
      if (facts.successfulExecutionCount === 0 && reasons.length === 0) reasons.push("no successful adjustment execution yet");
      return `Needs attention: ${reasons.join("; ") || "adjustment evidence is incomplete"}.`;
    }
    case "FAILED":
      return `Failed evidence: ${facts.failedExecutionCount} failed execution(s), ${facts.openFailedAlertCount} failed alert(s).`;
    default:
      return "Kuber Alpha read-only adjustment-trade evidence is unavailable.";
  }
}

export function AdjustmentTradeEvidenceDetail({
  classification,
  loading = false,
  error = null,
  onRefresh,
  strategyName,
}: {
  classification: BuilderRuntimeEvidenceResult;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  strategyName?: string;
}) {
  const status = classification.facts.evidenceStatus;
  const facts = classification.facts;
  return (
    <div data-testid="readiness-trade-evidence-detail" className="rounded-md border border-border/60 bg-background/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-foreground">
            Kuber Alpha adjustment-trade evidence (read-only)
          </p>
          {strategyName ? <span className="text-meta text-muted-foreground">{strategyName}</span> : null}
          {!loading && !error ? (
            <StatusBadge
              tone={RUNTIME_TONE[status]}
              label={builderRuntimeEvidenceLabel(status)}
              tooltip="Read-only Kavach adjustment status; never authorises trading"
            />
          ) : null}
        </div>
        {onRefresh ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh read-only adjustment-trade evidence"
          >
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-2 rounded border border-destructive/40 bg-destructive/10 p-2 text-meta text-destructive">
          Could not load Kuber Alpha adjustment-trade evidence: {error}
        </p>
      ) : loading && !classification.sourceAvailable ? (
        <p className="mt-2 text-meta text-muted-foreground">Loading read-only Kavach adjustment status…</p>
      ) : (
        <>
          <p data-testid="readiness-trade-evidence-summary" className="mt-2 break-words text-meta text-foreground">
            {evidenceDetailText(classification)}
          </p>
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted-foreground">
            <div className="flex gap-1.5">
              <dt>Completed</dt>
              <dd className="font-mono tabular-nums text-foreground">{facts.successfulExecutionCount}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Failed</dt>
              <dd className="font-mono tabular-nums text-foreground">{facts.failedExecutionCount}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Pending</dt>
              <dd className="font-mono tabular-nums text-foreground">{facts.pendingExecutionCount}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Failed alerts</dt>
              <dd className="font-mono tabular-nums text-foreground">{facts.openFailedAlertCount}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Binding</dt>
              <dd className="text-foreground">{facts.bindingValid ? "valid" : "invalid/unavailable"}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Stopped by SL</dt>
              <dd className="text-foreground">{facts.stoppedByStopLoss ? "yes" : "no"}</dd>
            </div>
          </dl>
        </>
      )}

      <p className="mt-2 text-meta text-muted-foreground">
        Read-only feedback from Kuber Alpha; it does not authorise trading or change the server config-only Builder score.
      </p>
    </div>
  );
}
