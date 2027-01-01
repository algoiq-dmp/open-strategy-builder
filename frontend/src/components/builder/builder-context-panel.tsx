"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useStrategyStore } from "@/stores/strategy-store";
import { wizardSteps } from "@/lib/menu-data";
import { buildBuilderSummary } from "@/lib/builder-summary";
import { classifyKavachAdjustmentEvidence } from "@/lib/strategy-builder-readiness";
import { getKavachAdjustmentStatus } from "@/api/strategies";
import { Badge } from "@/components/ui";
import { BuilderReadinessSection } from "@/components/builder/builder-readiness-section";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  FileText,
  Gauge,
  ListChecks,
  ShieldCheck,
} from "lucide-react";

/**
 * Builder context pane (P1 1920×1080 workspace).
 *
 * Right-hand third column showing a live strategy summary, completion checks
 * and next actions while the form uses the central canvas. Hidden below 2xl so
 * smaller viewports keep the focused single-column builder.
 */
export function BuilderContextPanel() {
  const { strategy, currentStep, savedStrategyId, savedSnapshot, validationErrors, goToStep } = useStrategyStore();

  // Read-only Kuber Alpha evidence for saved strategies; unsaved drafts never
  // fetch and show the honest unavailable/not-checked state.
  const kavachStatusQuery = useQuery({
    queryKey: ["builder-kavach-adjustment-status", savedStrategyId],
    queryFn: () => getKavachAdjustmentStatus(savedStrategyId as string),
    enabled: Boolean(savedStrategyId),
    staleTime: 60000,
    retry: 0,
  });
  const runtimeStatus = savedStrategyId ? kavachStatusQuery.data ?? null : null;

  const hasUnsavedChanges =
    Boolean(savedStrategyId) &&
    savedSnapshot !== null &&
    savedSnapshot !== undefined &&
    JSON.stringify(strategy) !== savedSnapshot;

  const summary = useMemo(
    () =>
      buildBuilderSummary(strategy, {
        saved: Boolean(savedStrategyId),
        dirty: hasUnsavedChanges,
        validationErrorCount: validationErrors.length,
        runtimeStatus,
      }),
    [strategy, savedStrategyId, hasUnsavedChanges, validationErrors.length, runtimeStatus],
  );

  const runtimeEvidence = useMemo(
    () =>
      classifyKavachAdjustmentEvidence(runtimeStatus, {
        strategyVersion: strategy.info?.version ? String(strategy.info.version) : "",
        planConfigHash: strategy.adjustmentPlan?.configHash ?? null,
      }),
    [runtimeStatus, strategy.info?.version, strategy.adjustmentPlan?.configHash],
  );

  const stepMeta = wizardSteps[currentStep - 1];
  const progressPct = Math.round((summary.completedChecks / summary.totalChecks) * 100);

  return (
    <aside
      data-testid="builder-context-panel"
      aria-label="Builder context"
      className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-border bg-card p-4 2xl:block"
    >
      <div className="space-y-4">
        <section className="rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Live summary
            </p>
            <Badge variant={savedStrategyId ? (hasUnsavedChanges ? "warning" : "success") : "warning"} size="sm">
              {savedStrategyId ? (hasUnsavedChanges ? "Unsaved changes" : "Saved") : "Local draft"}
            </Badge>
          </div>
          <h2 className="mt-2 break-words text-sm font-semibold text-foreground">
            {summary.name || "Untitled strategy"}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary.family || "No family selected"}
            {summary.market ? ` · ${summary.market}` : ""}
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-md border border-border/50 bg-muted/20 px-1 py-2">
              <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                {summary.legCount}
              </p>
              <p className="text-xs text-muted-foreground">Legs</p>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-1 py-2">
              <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                {summary.ruleCount}
              </p>
              <p className="text-xs text-muted-foreground">Rules</p>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-1 py-2">
              <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                {summary.adjustmentCount}
              </p>
              <p className="text-xs text-muted-foreground">Adj.</p>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Progress
            </p>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              Step {currentStep} of {wizardSteps.length}
            </span>
          </div>
          <p className="mt-1 text-sm font-medium text-foreground">
            {stepMeta?.title ?? "Strategy step"}
          </p>
          <p className="text-xs text-muted-foreground">{stepMeta?.subtitle}</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${Math.max(4, Math.round((currentStep / wizardSteps.length) * 100))}%` }}
            />
          </div>
          <p className="mt-2 text-meta text-muted-foreground">
            {summary.completedChecks}/{summary.totalChecks} readiness checks · {progressPct}%
          </p>
        </section>

        <BuilderReadinessSection
          readiness={summary.readiness}
          runtimeEvidence={runtimeEvidence}
          runtimePending={Boolean(savedStrategyId) && kavachStatusQuery.isLoading}
          savedStrategyId={savedStrategyId}
          onNavigateStep={goToStep}
        />

        <section className="rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="flex items-center gap-1.5">
            <ListChecks className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Configuration checks
            </p>
          </div>
          <ul className="mt-2 space-y-2">
            {summary.checks.map((check) => (
              <li key={check.key} className="flex items-start gap-2">
                {check.passed ? (
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-market-bullish"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <p
                    className={
                      check.passed
                        ? "text-sm font-medium text-foreground"
                        : "text-sm font-medium text-muted-foreground"
                    }
                  >
                    {check.label}
                  </p>
                  <p className="break-words text-xs text-muted-foreground">{check.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-border/60 bg-background/40 p-3">
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Next actions
          </p>
          <div className="mt-2 space-y-1.5">
            <Link
              href="/testing"
              className="flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-muted/50"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                Test &amp; Validate
              </span>
              <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Link>
            <Link
              href="/readiness"
              className="flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-muted/50"
            >
              <span className="inline-flex items-center gap-1.5">
                <Gauge className="h-4 w-4 text-primary" aria-hidden="true" />
                Kuber Alpha Readiness
              </span>
              <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Link>
            {savedStrategyId ? (
              <Link
                href={`/strategies/${savedStrategyId}/docs`}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-muted/50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                  Open strategy details
                </span>
                <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
              </Link>
            ) : (
              <p className="px-2 py-1 text-xs text-muted-foreground">
                Save the strategy to unlock its read-only details page.
              </p>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
}
