"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useStrategyStore } from "@/stores/strategy-store";
import { wizardSteps } from "@/lib/menu-data";
import { buildBuilderSummary } from "@/lib/builder-summary";
import { classifyKavachAdjustmentEvidence } from "@/lib/strategy-builder-readiness";
import { getKavachAdjustmentStatus } from "@/api/strategies";
import { BuilderReadinessSection } from "@/components/builder/builder-readiness-section";
import builderStyles from "@/components/builder/builder-redesign.module.css";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Circle,
  FileText,
  Gauge,
  Layers,
  ListChecks,
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

function ContextSection({
  id,
  title,
  icon,
  defaultOpen = false,
  meta,
  children,
}: {
  id: string;
  title: string;
  icon: React.ReactNode;
  defaultOpen?: boolean;
  meta?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section
      data-testid={`context-section-${id}`}
      className="rounded-lg border border-border/60 bg-background/40"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={`Toggle ${title}`}
        className={builderStyles.panelSectionHeader}
        title={`${open ? "Collapse" : "Expand"} ${title}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "" : "-rotate-90"}`}
            aria-hidden="true"
          />
          <span className="shrink-0 text-primary" aria-hidden="true">
            {icon}
          </span>
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </span>
        </span>
        {meta ? <span className="flex shrink-0 items-center gap-1.5">{meta}</span> : null}
      </button>
      <div
        style={{
          display: "grid",
          gridTemplateRows: open ? "1fr" : "0fr",
          transition: "grid-template-rows 180ms ease",
        }}
      >
        <div style={{ minHeight: 0, overflow: "hidden" }} inert={open ? undefined : true}>
          <div className="px-2.5 pb-2.5">{children}</div>
        </div>
      </div>
    </section>
  );
}

/**
 * Compact, collapsible right-hand context pane.
 *
 * Shows only key metrics, validation errors and warnings: a live summary,
 * the collapsible Builder Readiness panel, collapsed configuration checks and
 * collapsed next actions. Hidden below 2xl so smaller viewports keep the
 * focused single-column builder.
 */
export function BuilderContextPanel() {
  const { strategy, currentStep, savedStrategyId, savedSnapshot, validationErrors, goToStep } = useStrategyStore();
  const [collapsed, setCollapsed] = useState(false);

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
  const failedChecks = summary.checks.filter((check) => !check.passed);

  if (collapsed) {
    return (
      <aside
        data-testid="builder-context-panel"
        aria-label="Builder context"
        className="hidden w-10 shrink-0 flex-col items-center gap-2 overflow-hidden border-l border-border bg-card py-2 2xl:flex"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Expand context panel"
          title="Expand context panel"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/60 text-muted-foreground hover:border-primary/60 hover:text-primary"
        >
          <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground [writing-mode:vertical-rl]">
          Context
        </span>
      </aside>
    );
  }

  return (
    <aside
      data-testid="builder-context-panel"
      aria-label="Builder context"
      className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-border bg-card p-2.5 2xl:block"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Strategy context
          </p>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse context panel"
            title="Collapse context panel"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border/50 text-muted-foreground transition-colors hover:border-primary/60 hover:text-primary"
          >
            <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <ContextSection
          id="summary"
          title="Live summary"
          icon={<Gauge className="h-3.5 w-3.5" />}
          defaultOpen
          meta={
            <span
              className={
                savedStrategyId && !hasUnsavedChanges
                  ? "rounded-full border border-market-bullish/40 bg-market-bullish/15 px-1.5 py-0.5 text-xs font-semibold text-market-bullish"
                  : "rounded-full border border-accent/40 bg-accent/15 px-1.5 py-0.5 text-xs font-semibold text-accent"
              }
            >
              {savedStrategyId ? (hasUnsavedChanges ? "Unsaved changes" : "Saved") : "Local draft"}
            </span>
          }
        >
          <h2 className="break-words text-sm font-semibold text-foreground">
            {summary.name || "Untitled strategy"}
          </h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {summary.family || "No family selected"}
            {summary.market ? ` · ${summary.market}` : ""}
            {stepMeta ? ` · Step ${currentStep}: ${stepMeta.title}` : ""}
          </p>

          <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-md border border-border/50 bg-muted/20 px-1 py-1.5" title="Enabled option legs">
              <p className="flex items-center justify-center gap-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                <Layers className="h-3 w-3 text-primary" aria-hidden="true" />
                {summary.legCount}
              </p>
              <p className="text-xs text-muted-foreground">Legs</p>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-1 py-1.5" title="Entry rule leaves">
              <p className="flex items-center justify-center gap-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                <ListChecks className="h-3 w-3 text-primary" aria-hidden="true" />
                {summary.ruleCount}
              </p>
              <p className="text-xs text-muted-foreground">Rules</p>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-1 py-1.5" title="Adjustment templates">
              <p className="flex items-center justify-center gap-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                <SlidersHorizontal className="h-3 w-3 text-primary" aria-hidden="true" />
                {summary.adjustmentCount}
              </p>
              <p className="text-xs text-muted-foreground">Adj.</p>
            </div>
          </div>

          {validationErrors.length > 0 ? (
            <div
              role="alert"
              className="mt-2 flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 p-1.5 text-xs text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium">
                  {validationErrors.length} validation error{validationErrors.length === 1 ? "" : "s"}
                </p>
                <p className="mt-0.5 truncate text-xs" title={validationErrors.join(" · ")}>
                  {validationErrors[0]}
                </p>
              </div>
            </div>
          ) : failedChecks.length > 0 ? (
            <div className="mt-2 flex items-start gap-1.5 rounded-md border border-accent/30 bg-accent/10 p-1.5 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium">
                  {failedChecks.length} setup warning{failedChecks.length === 1 ? "" : "s"}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground" title={failedChecks.map((c) => c.detail).join(" · ")}>
                  {failedChecks[0]?.detail}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 rounded-md border border-market-bullish/25 bg-market-bullish/10 p-1.5 text-xs text-market-bullish">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              All {summary.totalChecks} configuration checks pass.
            </p>
          )}
        </ContextSection>

        <BuilderReadinessSection
          readiness={summary.readiness}
          runtimeEvidence={runtimeEvidence}
          runtimePending={Boolean(savedStrategyId) && kavachStatusQuery.isLoading}
          savedStrategyId={savedStrategyId}
          onNavigateStep={goToStep}
        />

        <ContextSection
          id="checks"
          title="Configuration checks"
          icon={<ListChecks className="h-3.5 w-3.5" />}
          defaultOpen={false}
          meta={
            <span className="font-mono text-xs tabular-nums text-muted-foreground" title="Passing configuration checks">
              {summary.completedChecks}/{summary.totalChecks}
            </span>
          }
        >
          <ul className="space-y-1.5">
            {summary.checks.map((check) => (
              <li key={check.key} className="flex items-start gap-1.5">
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
                        ? "text-xs font-medium text-foreground"
                        : "text-xs font-medium text-muted-foreground"
                    }
                  >
                    {check.label}
                  </p>
                  <p className="break-words text-xs text-muted-foreground">{check.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </ContextSection>

        <ContextSection
          id="actions"
          title="Next actions"
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          defaultOpen={false}
        >
          <div className="space-y-1">
            <Link
              href="/testing"
              className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-xs text-foreground transition-colors hover:bg-muted/60"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Test &amp; Validate
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </Link>
            <Link
              href="/readiness"
              className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-xs text-foreground transition-colors hover:bg-muted/60"
            >
              <span className="inline-flex items-center gap-1.5">
                <Gauge className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Kuber Alpha Readiness
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </Link>
            {savedStrategyId ? (
              <Link
                href={`/strategies/${savedStrategyId}/docs`}
                className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-xs text-foreground transition-colors hover:bg-muted/60"
              >
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Open strategy details
                </span>
                <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
              </Link>
            ) : (
              <p className="px-1.5 py-1 text-xs text-muted-foreground">
                Save the strategy to unlock its read-only details page.
              </p>
            )}
          </div>
        </ContextSection>
      </div>
    </aside>
  );
}
