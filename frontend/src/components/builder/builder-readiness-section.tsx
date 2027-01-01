"use client";

import React from "react";
import { AlertTriangle, ArrowRight, Gauge } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import {
  builderBlockerAction,
  builderCapReasonLabel,
  builderRuntimeEvidenceLabel,
  type BuilderReadinessBand,
  type BuilderReadinessResult,
  type BuilderRuntimeEvidenceResult,
  type BuilderRuntimeEvidenceStatus,
} from "@/lib/strategy-builder-readiness";

const BAND_TONE: Record<BuilderReadinessBand, StatusTone> = {
  ready: "success",
  almost_ready: "info",
  in_progress: "warning",
  needs_work: "warning",
  not_started: "neutral",
};

const RUNTIME_TONE: Record<BuilderRuntimeEvidenceStatus, StatusTone> = {
  READY: "success",
  NOT_EXERCISED: "neutral",
  ATTENTION: "warning",
  FAILED: "danger",
  UNAVAILABLE: "neutral",
};

const BREAKDOWN_ROWS: Array<{
  key: keyof BuilderReadinessResult["scoreBreakdown"];
  label: string;
  max: number;
}> = [
  { key: "core", label: "Core configuration", max: 20 },
  { key: "risk", label: "Entry / exit / risk", max: 20 },
  { key: "kavach", label: "Kavach parameters", max: 25 },
  { key: "adjustments", label: "Adjustment plan", max: 20 },
  { key: "runtime", label: "Adjustment trades", max: 15 },
];

export interface BuilderReadinessSectionProps {
  readiness: BuilderReadinessResult;
  runtimeEvidence?: BuilderRuntimeEvidenceResult | null;
  runtimePending?: boolean;
  savedStrategyId?: string | null;
  onNavigateStep?: (step: number) => void;
}

function runtimeDetailText(
  readiness: BuilderReadinessResult,
  runtimeEvidence: BuilderRuntimeEvidenceResult | null | undefined,
  runtimePending: boolean,
  savedStrategyId: string | null | undefined,
): string {
  if (runtimePending) {
    return "Checking read-only Kavach adjustment status from Kuber Alpha…";
  }
  if (!savedStrategyId) {
    return "Unsaved draft: adjustment-trade evidence is checked read-only after saving, on Kuber Alpha Readiness or strategy details.";
  }
  const facts = runtimeEvidence?.facts;
  const status = readiness.runtimeEvidenceStatus;
  if (!facts || runtimeEvidence?.sourceAvailable === false) {
    const reason = runtimeEvidence?.reason ? ` (${runtimeEvidence.reason})` : "";
    return `Kuber Alpha read-only status unavailable${reason}. No trade evidence was fabricated.`;
  }
  if (status === "READY") {
    const count = facts.successfulExecutionCount;
    return `${count} completed adjustment trade${count === 1 ? "" : "s"} observed; no failed or pending executions or failed alerts.`;
  }
  if (status === "NOT_EXERCISED") {
    return "No adjustment trades observed yet; configuration-only readiness is capped below ready.";
  }
  if (status === "ATTENTION") {
    const reasons: string[] = [];
    if (facts.pendingExecutionCount > 0) reasons.push(`${facts.pendingExecutionCount} pending execution(s)`);
    if (runtimeEvidence.pendingAlertCount > 0) reasons.push(`${runtimeEvidence.pendingAlertCount} pending alert(s)`);
    if (!facts.bindingValid) reasons.push("binding missing, stale or not matching this version");
    if (facts.successfulExecutionCount === 0 && reasons.length === 0) reasons.push("no successful adjustment execution yet");
    return `Needs attention: ${reasons.join("; ") || "adjustment evidence is incomplete"}.`;
  }
  if (status === "FAILED") {
    return `Failed evidence: ${facts.failedExecutionCount} failed execution(s), ${facts.openFailedAlertCount} failed alert(s).`;
  }
  return "Kuber Alpha read-only adjustment-trade evidence is unavailable.";
}

/**
 * Builder context-panel readiness score, breakdown, runtime evidence state and
 * actionable blockers. Advisory only; never activates or orders.
 */
export function BuilderReadinessSection({
  readiness,
  runtimeEvidence,
  runtimePending = false,
  savedStrategyId,
  onNavigateStep,
}: BuilderReadinessSectionProps) {
  const blockers = readiness.blockerCodes.map((code) => builderBlockerAction(code));
  const shownBlockers = blockers.slice(0, 6);
  const hiddenCount = blockers.length - shownBlockers.length;
  const capLabel = builderCapReasonLabel(readiness.capReasonCode);
  const runtimeLabel = runtimePending ? "Checking…" : builderRuntimeEvidenceLabel(readiness.runtimeEvidenceStatus);
  const runtimeDetail = runtimeDetailText(readiness, runtimeEvidence, runtimePending, savedStrategyId);

  return (
    <section
      data-testid="builder-readiness-section"
      className="rounded-lg border border-border/60 bg-background/40 p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Gauge className="h-4 w-4 text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Builder readiness
          </p>
        </div>
        <StatusBadge
          tone={BAND_TONE[readiness.scoreBand]}
          label={readiness.scoreLabel}
          tooltip="Advisory Strategy Builder configuration score with Kavach and adjustment trades"
        />
      </div>

      <div
        data-testid="builder-readiness-score"
        aria-label={`Builder readiness ${readiness.score} out of 100, ${readiness.scoreLabel}`}
        className="mt-2 flex items-baseline gap-1.5"
      >
        <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
          {readiness.score}
        </span>
        <span className="text-meta text-muted-foreground">/ 100</span>
        {readiness.capped ? (
          <span className="ml-auto text-meta text-muted-foreground">raw {readiness.rawScore}</span>
        ) : null}
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${Math.max(3, Math.min(100, readiness.score))}%` }}
        />
      </div>

      <dl className="mt-3 space-y-1.5">
        {BREAKDOWN_ROWS.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-2">
            <dt className="text-meta text-muted-foreground">{row.label}</dt>
            <dd className="font-mono text-sm tabular-nums text-foreground">
              {readiness.scoreBreakdown[row.key]}
              <span className="text-meta text-muted-foreground">/{row.max}</span>
            </dd>
          </div>
        ))}
      </dl>

      {readiness.capped && capLabel ? (
        <p
          data-testid="builder-readiness-cap"
          className="mt-3 flex items-start gap-1.5 rounded-md border border-accent/30 bg-accent/10 p-2 text-meta text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span>
            Capped at {readiness.score}: {capLabel}.
          </span>
        </p>
      ) : null}

      <div className="mt-3 border-t border-border/50 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-meta text-muted-foreground">Kuber Alpha adjustment trades</span>
          <StatusBadge
            tone={RUNTIME_TONE[readiness.runtimeEvidenceStatus]}
            label={runtimeLabel}
            size="sm"
          />
        </div>
        <p data-testid="builder-readiness-runtime-detail" className="mt-1 break-words text-meta text-muted-foreground">
          {runtimeDetail}
        </p>
      </div>

      {blockers.length > 0 ? (
        <div data-testid="builder-readiness-blockers" className="mt-3 border-t border-border/50 pt-3">
          <p className="text-meta font-semibold uppercase tracking-wider text-muted-foreground">
            Readiness blockers
          </p>
          <ul className="mt-1.5 space-y-1">
            {shownBlockers.map((blocker, index) => (
              <li key={`${blocker.code}-${index}`} className="flex items-start gap-1.5">
                <AlertTriangle
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    blocker.step ? "text-accent" : "text-destructive"
                  }`}
                  aria-hidden="true"
                />
                {blocker.step && onNavigateStep ? (
                  <button
                    type="button"
                    onClick={() => onNavigateStep(blocker.step as number)}
                    className="group inline-flex min-w-0 items-start gap-1 text-left text-meta text-foreground underline-offset-2 hover:underline"
                  >
                    <span className="break-words">{blocker.message}</span>
                    <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="break-words text-meta text-foreground">{blocker.message}</span>
                )}
              </li>
            ))}
          </ul>
          {hiddenCount > 0 ? (
            <p className="mt-1.5 text-meta text-muted-foreground">
              +{hiddenCount} more readiness blocker{hiddenCount === 1 ? "" : "s"}.
            </p>
          ) : null}
        </div>
      ) : (
        <p data-testid="builder-readiness-clear" className="mt-3 border-t border-border/50 pt-3 text-meta text-market-bullish">
          No readiness blockers detected.
        </p>
      )}
    </section>
  );
}

/** Compact inline readiness summary for Step 7 (Risk Policy / Kavach tabs). */
export function BuilderReadinessInline({ readiness }: { readiness: BuilderReadinessResult }) {
  const capLabel = builderCapReasonLabel(readiness.capReasonCode);
  return (
    <div
      data-testid="builder-readiness-inline"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border/60 bg-background/40 px-3 py-2 text-meta text-muted-foreground"
    >
      <span className="font-semibold text-foreground">Builder readiness {readiness.score}/100</span>
      <span>Kavach {readiness.scoreBreakdown.kavach}/25</span>
      <span>Adjustments {readiness.scoreBreakdown.adjustments}/20</span>
      <span>Trade evidence {readiness.scoreBreakdown.runtime}/15</span>
      <StatusBadge tone={BAND_TONE[readiness.scoreBand]} label={readiness.scoreLabel} size="sm" />
      {readiness.capped && capLabel ? (
        <span className="text-accent">Capped: {capLabel}</span>
      ) : null}
    </div>
  );
}
