"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import { ErrorState, StatusBadge, type StatusTone } from "@/components/ui";
import {
  strategiesQueryOptions,
  testingOverviewQueryOptions,
  syncStatusQueryOptions,
} from "@/lib/queries";
import {
  buildStrategyReadinessRows,
  summarizeReadiness,
  type ReadinessScoreBand,
  type ReadinessStageKey,
} from "@/lib/strategy-readiness";
import { formatCompactDateTime } from "@/lib/utils";
import { useBackendHealth } from "@/hooks/use-backend-health";
import { useAuth } from "@/lib/auth-context";
import { RouteAOperationalDashboard } from "@/components/route-a/route-a-operational-dashboard";
import { BuilderReadinessBankSummary } from "@/components/readiness/builder-readiness-ui";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Gauge,
  LibraryBig,
  Plus,
  Send,
  Server,
  ShieldCheck,
  Wand2,
} from "lucide-react";

const BANK_PREVIEW_LIMIT = 12;

const STAGE_TONE: Record<ReadinessStageKey, StatusTone> = {
  synced: "success",
  ready_for_kuber_alpha: "info",
  syncing: "pending",
  sync_issue: "danger",
  blocked: "danger",
  testing: "warning",
  ready: "info",
  draft: "neutral",
};

function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

const SCORE_TONE: Record<ReadinessScoreBand, string> = {
  ready: "text-market-bullish",
  almost_ready: "text-primary",
  in_progress: "text-accent",
  needs_work: "text-market-bearish",
  not_started: "text-muted-foreground",
};

interface WorkflowCardProps {
  step: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  value: React.ReactNode;
  detail: React.ReactNode;
  href: string;
  cta: string;
  secondary?: Array<{ href: string; label: string }>;
}

function WorkflowCard({
  step,
  title,
  description,
  icon,
  value,
  detail,
  href,
  cta,
  secondary,
}: WorkflowCardProps) {
  return (
    <section className="flex flex-col rounded-lg border border-border/60 bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          {icon}
        </span>
        <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground">
          {step}
        </span>
      </div>
      <h2 className="mt-2 text-base font-semibold text-foreground">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        {description}
      </p>
      <div className="mt-3">
        <p className="font-mono text-xl font-semibold tabular-nums text-foreground">
          {value}
        </p>
        <p className="mt-0.5 text-meta leading-5 text-muted-foreground">
          {detail}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3">
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          {cta}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        {secondary?.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {link.label}
          </Link>
        ))}
      </div>
    </section>
  );
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "The API did not respond.";
}

export default function DashboardPage() {
  const strategiesQuery = useQuery(strategiesQueryOptions);
  const testingQuery = useQuery(testingOverviewQueryOptions);
  const syncQuery = useQuery(syncStatusQueryOptions);
  const backend = useBackendHealth();
  const { hasAccess, user } = useAuth();
  const canAuthor = hasAccess("trader");

  const strategies = strategiesQuery.data ?? [];

  const rows = useMemo(
    () =>
      buildStrategyReadinessRows(
        strategies,
        testingQuery.data?.strategies,
        syncQuery.data?.outbox,
        syncQuery.data?.links,
        {
          testingUnavailable: testingQuery.isError,
          syncUnavailable: syncQuery.isError,
        },
      ),
    [
      strategies,
      testingQuery.data,
      testingQuery.isError,
      syncQuery.data,
      syncQuery.isError,
    ],
  );

  const readinessSummary = useMemo(() => summarizeReadiness(rows), [rows]);
  const builderOverviewSummary = testingQuery.data?.builderReadinessSummary ?? null;

  const bankRows = useMemo(() => {
    const timestamp = (value: string | undefined) =>
      value ? Date.parse(value) || 0 : 0;
    return [...rows].sort(
      (a, b) =>
        timestamp(b.strategy.updatedAt) - timestamp(a.strategy.updatedAt),
    );
  }, [rows]);

  const bankPreview = bankRows.slice(0, BANK_PREVIEW_LIMIT);
  const unsyncedPreview = useMemo(
    () =>
      [...rows]
        .filter((row) => row.syncState !== "SYNCED")
        .sort(
          (a, b) => Number(b.needsAttention) - Number(a.needsAttention),
        )
        .slice(0, 4),
    [rows],
  );

  // Sprint 4: counts are derived from the shared strategies query instead of a
  // separate stats request (removes one request per dashboard load).
  const totalCount = strategies.length;
  const draftCount = strategies.filter((s) => String(s.status).toUpperCase() === "DRAFT").length;
  const readyCount = strategies.filter((s) => String(s.status).toUpperCase() === "READY").length;

  const testingTotals = testingQuery.data?.totals;
  const approvedCount = testingTotals
    ? testingTotals.paperApproved + testingTotals.liveApproved
    : null;

  const overallScoreReady =
    strategiesQuery.isSuccess && testingQuery.isSuccess && syncQuery.isSuccess;
  const overallScoreLoading =
    strategiesQuery.isLoading || testingQuery.isLoading || syncQuery.isLoading;

  const latestRefreshAt = Math.max(
    strategiesQuery.dataUpdatedAt || 0,
    testingQuery.dataUpdatedAt || 0,
    syncQuery.dataUpdatedAt || 0,
  );

  // Role-aware primary action: authoring stays with trader/admin; reviewers
  // get their own next step; viewers keep a clean read-only header.
  const primaryAction =
    canAuthor ? (
      <Link
        href="/builder?new=1"
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        New Strategy
      </Link>
    ) : user?.role === "risk_approver" ? (
      <Link
        href="/testing#approval-centre"
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
        Open Approvals
      </Link>
    ) : user?.role === "analyst" ? (
      <Link
        href="/testing"
        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        Review Testing
      </Link>
    ) : null;

  return (
    <AppShell>
      <div
        data-testid="dashboard-deck"
        className="flex min-h-[calc(100dvh-var(--header-h)-2*var(--content-py))] flex-col gap-4 2xl:gap-[var(--content-gap)]"
      >
        <PageHeader
          helpTopic="dashboard"
          title="Strategy Factory"
          subtitle="Build a strategy, test it, prepare it for Kuber Alpha, and keep every strategy in your Strategy Bank."
          meta={
            <span className="flex flex-wrap items-center gap-2">
              <span>
                {strategiesQuery.isLoading
                  ? "Loading your Strategy Bank…"
                  : `${totalCount} strateg${totalCount === 1 ? "y" : "ies"} in your Strategy Bank`}
              </span>
              {latestRefreshAt > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span data-testid="dashboard-last-refreshed">
                    refreshed {formatCompactDateTime(new Date(latestRefreshAt).toISOString())}
                  </span>
                </>
              ) : null}
            </span>
          }
          actions={primaryAction}
        />

        {/* Command-deck KPI strip — 4 primary tiles; drafts/sync live in the workflow cards. */}
        <section
          aria-label="Key metrics"
          data-testid="dashboard-kpi-strip"
          className="kpi-strip"
        >
          <div className="kpi-tile" data-testid="dashboard-kpi-tile">
            <p className="kpi-tile__label">
              <Link href="/strategies" className="hover:text-primary hover:underline">
                Strategies in bank
              </Link>
              <LibraryBig className="h-4 w-4" aria-hidden="true" />
            </p>
            <p className="kpi-tile__value">
              {strategiesQuery.isLoading ? "…" : totalCount}
            </p>
            <p className="kpi-tile__sub">
              {draftCount} draft{draftCount === 1 ? "" : "s"} · {readyCount} ready
            </p>
          </div>

          <div className="kpi-tile" data-testid="dashboard-kpi-tile">
            <p className="kpi-tile__label">
              <Link href="/strategies" className="hover:text-primary hover:underline">
                Ready
              </Link>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </p>
            <p className="kpi-tile__value">
              {strategiesQuery.isLoading ? "…" : readyCount}
            </p>
            <p className="kpi-tile__sub">Marked READY and ready for handoff review</p>
          </div>

          <div className="kpi-tile" data-testid="dashboard-kpi-tile">
            <p className="kpi-tile__label">
              <Link href="/testing" className="hover:text-primary hover:underline">
                Tests approved
              </Link>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </p>
            <p className="kpi-tile__value">
              {testingQuery.isLoading
                ? "…"
                : testingQuery.isError
                  ? "Unavailable"
                  : (approvedCount ?? 0)}
            </p>
            <p className="kpi-tile__sub">
              {testingQuery.isError
                ? "Test status unavailable"
                : testingTotals
                  ? `${testingTotals.notTested} not tested · ${testingTotals.failedStrategies} failed`
                  : "Loading test status…"}
            </p>
          </div>

          <div className="kpi-tile" data-testid="dashboard-kpi-tile">
            <p className="kpi-tile__label">
              <Link href="/readiness" className="hover:text-primary hover:underline">
                Overall readiness
              </Link>
              <Gauge className="h-4 w-4" aria-hidden="true" />
            </p>
            <p className="kpi-tile__value">
              {overallScoreReady
                ? readinessSummary.averageScore
                : overallScoreLoading
                  ? "…"
                  : "—"}
              {overallScoreReady ? (
                <span className="text-xs font-normal text-muted-foreground">
                  /100
                </span>
              ) : null}
            </p>
            <p
              className={
                overallScoreReady
                  ? `kpi-tile__sub font-medium ${SCORE_TONE[readinessSummary.averageScoreBand]}`
                  : "kpi-tile__sub"
              }
            >
              {overallScoreReady
                ? `${readinessSummary.averageScoreLabel} · ${readinessSummary.actionNeeded} need action`
                : overallScoreLoading
                  ? "Calculating score…"
                  : "Score unavailable"}
            </p>
          </div>
        </section>

        {strategiesQuery.isSuccess && totalCount === 0 ? (
          <section
            data-testid="dashboard-first-run-checklist"
            aria-label="First-run checklist"
            className="rounded-lg border border-primary/25 bg-primary/5 p-4"
          >
            <h2 className="text-base font-semibold text-foreground">
              First time here? Follow these four steps
            </h2>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { step: "1", label: "Pick a mode", detail: "Manual Builder, AI Builder or External Source", href: canAuthor ? "/builder?new=1" : "/strategies", cta: canAuthor ? "Open Builder" : "Open Strategy Bank" },
                { step: "2", label: "Configure & save a draft", detail: "Saved strategies stay in your Strategy Bank", href: canAuthor ? "/builder?new=1" : "/strategies", cta: canAuthor ? "Start draft" : "View bank" },
                { step: "3", label: "Test & validate", detail: "Run health, safety and morning checks", href: "/testing", cta: "Open Testing" },
                { step: "4", label: "Review readiness", detail: "Check the advisory 0–100 handoff score", href: "/readiness", cta: "Open Readiness" },
              ].map((item) => (
                <li key={item.step} className="rounded-md border border-border/50 bg-card p-3">
                  <p className="text-meta font-semibold uppercase tracking-wider text-primary">
                    Step {item.step}
                  </p>
                  <p className="mt-1 text-sm font-medium text-foreground">{item.label}</p>
                  <p className="mt-0.5 text-meta leading-5 text-muted-foreground">{item.detail}</p>
                  <Link
                    href={item.href}
                    className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  >
                    {item.cta}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {/* Main deck: Strategy Bank preview (wide) + readiness context */}
        <div className="grid flex-1 gap-4 xl:grid-cols-12 2xl:gap-[var(--content-gap)]">
          <section
            data-testid="dashboard-bank-panel"
            className="overflow-hidden rounded-lg border border-border/60 bg-card xl:col-span-7 2xl:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-foreground">
                  Strategy Bank
                </h2>
                <p className="mt-0.5 text-meta text-muted-foreground">
                  Saved strategies — edit, test and prepare them for Kuber Alpha.
                </p>
              </div>
              <Link
                href="/strategies"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Open bank
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {strategiesQuery.isLoading ? (
              <div className="space-y-2 p-4" role="status" aria-label="Loading strategies">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div
                    key={index}
                    className="h-10 animate-pulse rounded bg-muted/30"
                  />
                ))}
              </div>
            ) : strategiesQuery.isError ? (
              <ErrorState
                className="m-4 border-0 bg-transparent p-0"
                title="Strategy Bank is unavailable"
                message={errorText(strategiesQuery.error)}
                onRetry={() => void strategiesQuery.refetch()}
              />
            ) : bankPreview.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                <LibraryBig
                  className="mb-2 h-8 w-8 text-muted-foreground/60"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-foreground">
                  Your Strategy Bank is empty
                </p>
                <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
                  {canAuthor
                    ? "Build your first strategy and it will stay here so you can test it, prepare it for Kuber Alpha and reuse it later."
                    : "No strategies have been saved yet. You can review the test suite, read the docs, or ask a trader or admin to author the first strategy."}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                  {canAuthor ? (
                    <>
                      <Link
                        href="/builder?new=1"
                        className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Build a Strategy
                      </Link>
                      <Link
                        href="/ai-builder"
                        className="text-sm text-muted-foreground hover:text-foreground"
                      >
                        Try AI Builder
                      </Link>
                      <Link
                        href="/import"
                        className="text-sm text-muted-foreground hover:text-foreground"
                      >
                        Import Package
                      </Link>
                      <Link
                        href="/external-sources"
                        className="text-sm text-muted-foreground hover:text-foreground"
                      >
                        External Sources
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        href="/testing"
                        className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        Review Testing
                      </Link>
                      <Link
                        href="/docs"
                        className="text-sm text-muted-foreground hover:text-foreground"
                      >
                        Open Docs
                      </Link>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <>
                <ul className="divide-y divide-border/40">
                  {bankPreview.map((row) => (
                    <li
                      key={row.strategy.id}
                      data-testid="bank-preview-row"
                      className="grid grid-cols-1 gap-x-3 gap-y-1 px-4 py-2.5 transition-colors hover:bg-muted/20 sm:grid-cols-[minmax(0,1fr)_64px_128px_96px_56px] sm:items-center"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/strategies/${row.strategy.id}/docs`}
                          className="block truncate text-sm font-medium text-foreground hover:underline"
                        >
                          {row.strategy.name}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
                          <span>{row.strategy.family || "CUSTOM"}</span>
                          <span aria-hidden="true">·</span>
                          <span>v{row.strategy.version}</span>
                          {row.strategy.market ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{row.strategy.market}</span>
                            </>
                          ) : null}
                          {row.builderReadiness ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                title={`Builder ${row.builderReadiness.score}/100 (${row.builderReadiness.scoreLabel}) · Kavach ${row.builderReadiness.scoreBreakdown.kavach}/25 · Adjustments ${row.builderReadiness.scoreBreakdown.adjustments}/20 · Trade evidence ${row.builderReadiness.scoreBreakdown.runtime}/15`}
                              >
                                Builder {row.builderReadiness.score}/100
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      {overallScoreReady ? (
                        <span
                          className={`text-right font-mono text-meta tabular-nums ${SCORE_TONE[row.scoreBand]}`}
                          title={`Readiness ${row.score}/100 — ${row.scoreLabel}`}
                          aria-label={`Readiness score ${row.score} out of 100, ${row.scoreLabel}`}
                        >
                          {row.score}/100
                        </span>
                      ) : (
                        <span className="text-right text-meta text-muted-foreground">—</span>
                      )}
                      <span className="sm:justify-self-start">
                        <StatusBadge
                          tone={STAGE_TONE[row.stageKey]}
                          label={row.stageLabel}
                          tooltip={`Readiness stage: ${row.stageLabel}`}
                        />
                      </span>
                      <span className="hidden text-right text-meta text-muted-foreground sm:inline">
                        {row.strategy.updatedAt
                          ? formatCompactDateTime(row.strategy.updatedAt)
                          : "—"}
                      </span>
                      <Link
                        href={`/builder?id=${encodeURIComponent(row.strategy.id)}`}
                        className="inline-flex min-h-8 items-center justify-center rounded border border-border px-2.5 text-sm font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-muted sm:justify-self-end"
                      >
                        Edit
                      </Link>
                    </li>
                  ))}
                </ul>
                {bankRows.length > BANK_PREVIEW_LIMIT ? (
                  <div className="border-t border-border/40 px-4 py-2.5 text-meta text-muted-foreground">
                    Showing {BANK_PREVIEW_LIMIT} most recently updated ·{" "}
                    <Link
                      href="/strategies"
                      className="font-medium text-primary hover:underline"
                    >
                      View all {bankRows.length} strategies
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section
            data-testid="dashboard-readiness-panel"
            className="flex h-full flex-col rounded-lg border border-border/60 bg-card p-4 2xl:p-5 xl:col-span-5 2xl:col-span-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Send className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold text-foreground">
                  Kuber Alpha readiness
                </h2>
              </div>
              <StatusBadge
                tone={
                  backend.state === "online"
                    ? "success"
                    : backend.state === "checking"
                      ? "pending"
                      : "danger"
                }
                label={
                  backend.state === "online"
                    ? "API online"
                    : backend.state === "checking"
                      ? "Checking API"
                      : "API offline"
                }
                tooltip="Measured from GET /api/health (not a trading-readiness indicator)"
              />
            </div>
            <p className="mt-1 text-meta leading-5 text-muted-foreground">
              Canonical definitions are imported into Kuber Alpha. Importing
              never activates a strategy or sends orders.
              {latestRefreshAt > 0 ? (
                <span className="ml-1" data-testid="dashboard-panel-refreshed">
                  Last refreshed {formatCompactDateTime(new Date(latestRefreshAt).toISOString())}.
                </span>
              ) : null}
            </p>

            {syncQuery.isLoading ? (
              <div className="mt-4 space-y-2" role="status" aria-label="Loading sync status">
                <div className="h-14 animate-pulse rounded bg-muted/30" />
                <div className="h-16 animate-pulse rounded bg-muted/20" />
              </div>
            ) : syncQuery.isError ? (
              <ErrorState
                className="mt-3"
                compact
                title="Sync status unavailable"
                message={errorText(syncQuery.error)}
                onRetry={() => void syncQuery.refetch()}
              />
            ) : (
              <>
                <div className="mt-3 rounded-md border border-border/50 bg-muted/20 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      Overall readiness
                    </span>
                    {overallScoreReady ? (
                      <span
                        className={`text-sm font-medium ${SCORE_TONE[readinessSummary.averageScoreBand]}`}
                      >
                        {readinessSummary.averageScoreLabel}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {overallScoreReady
                      ? readinessSummary.averageScore
                      : overallScoreLoading
                        ? "…"
                        : "—"}
                    {overallScoreReady || overallScoreLoading ? (
                      <span className="text-xs font-normal text-muted-foreground">
                        /100
                      </span>
                    ) : null}
                  </p>
                  {overallScoreLoading ? (
                    <p className="text-xs text-muted-foreground">
                      Calculating score…
                    </p>
                  ) : !overallScoreReady ? (
                    <p className="text-xs text-muted-foreground">
                      Test or sync status unavailable
                    </p>
                  ) : null}
                </div>

                {builderOverviewSummary ? (
                  <BuilderReadinessBankSummary
                    summary={builderOverviewSummary}
                    compact
                    testId="dashboard-builder-readiness-summary"
                  />
                ) : null}

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <Link
                    href="/readiness"
                    aria-label={`Synced: ${readinessSummary.synced} strategies — open readiness`}
                    className="rounded-md border border-border/50 bg-muted/20 px-1 py-2 transition-colors hover:border-primary/50 hover:bg-muted/40"
                  >
                    <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                      {readinessSummary.synced}
                    </p>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Synced
                    </p>
                  </Link>
                  <Link
                    href="/readiness"
                    aria-label={`Queued: ${readinessSummary.queued} strategies — open readiness`}
                    className="rounded-md border border-border/50 bg-muted/20 px-1 py-2 transition-colors hover:border-primary/50 hover:bg-muted/40"
                  >
                    <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                      {readinessSummary.queued}
                    </p>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Queued
                    </p>
                  </Link>
                  <Link
                    href="/readiness"
                    aria-label={`Action needed: ${readinessSummary.actionNeeded} strategies — open readiness`}
                    className={
                      readinessSummary.actionNeeded > 0
                        ? "rounded-md border border-market-bearish/40 bg-market-bearish/10 px-1 py-2 transition-colors hover:border-market-bearish/70"
                        : "rounded-md border border-border/50 bg-muted/20 px-1 py-2 transition-colors hover:border-primary/50 hover:bg-muted/40"
                    }
                  >
                    <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                      {readinessSummary.actionNeeded}
                    </p>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Action
                    </p>
                  </Link>
                </div>

                <div className="mt-4 min-h-0 flex-1">
                  <p className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                    Not yet synced
                  </p>
                  {strategies.length === 0 ? (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      No strategies yet. Build one and it will appear here.
                    </p>
                  ) : unsyncedPreview.length === 0 ? (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-market-bullish">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Every strategy has been imported by Kuber Alpha.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {unsyncedPreview.map((row) => (
                        <li
                          key={row.strategy.id}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <Link
                            href="/readiness"
                            className="truncate text-foreground hover:underline"
                            title={row.strategy.name}
                          >
                            {row.strategy.name}
                          </Link>
                          <span
                            className={
                              row.needsAttention
                                ? "shrink-0 text-market-bearish"
                                : "shrink-0 text-muted-foreground"
                            }
                          >
                            {row.syncLabel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}

            <Link
              href="/readiness"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Open Kuber Alpha readiness
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        </div>

        <RouteAOperationalDashboard />

        {/* System status — real API health only (no invented telemetry). */}
        <section
          aria-label="System status"
          data-testid="dashboard-system-status"
          className="rounded-lg border border-border/60 bg-card p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">
                System status
              </h2>
            </div>
            <StatusBadge
              tone={
                backend.state === "online"
                  ? "success"
                  : backend.state === "checking"
                    ? "pending"
                    : "danger"
              }
              label={
                backend.state === "online"
                  ? "API online"
                  : backend.state === "checking"
                    ? "Checking API"
                    : "API offline"
              }
              tooltip="Measured from GET /api/health (not a trading-readiness indicator)"
            />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2">
              <dt className="text-meta uppercase tracking-wide text-muted-foreground">
                API latency
              </dt>
              <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-foreground">
                {backend.latencyMs === null ? "Unavailable" : `${backend.latencyMs} ms`}
              </dd>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2">
              <dt className="text-meta uppercase tracking-wide text-muted-foreground">
                Uptime
              </dt>
              <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-foreground">
                {formatUptime(backend.uptimeSeconds)}
              </dd>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2">
              <dt className="text-meta uppercase tracking-wide text-muted-foreground">
                Environment
              </dt>
              <dd className="mt-0.5 text-base font-semibold text-foreground">
                {backend.environment || "Not reported"}
              </dd>
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2">
              <dt className="text-meta uppercase tracking-wide text-muted-foreground">
                Last checked
              </dt>
              <dd className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {backend.checkedAt
                  ? backend.checkedAt.toLocaleTimeString()
                  : "Not yet"}
              </dd>
            </div>
          </dl>
          <p className="mt-2 flex items-center gap-1.5 text-meta text-muted-foreground">
            <Activity className="h-4 w-4" aria-hidden="true" />
            Strategy Factory never routes orders; API health is not trading readiness.
            Execution and validation live in Kuber Alpha.
          </p>
        </section>

        {/* The four things you do in Strategy Factory — bottom workflow strip. */}
        <section
          aria-label="Strategy workflow"
          data-testid="dashboard-workflow-strip"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <WorkflowCard
            step="1 · Build"
            title="Create or refine a strategy"
            description="Use the step-by-step Builder, describe it to AI, connect an external source, or import a package."
            icon={<Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
            value={strategiesQuery.isLoading ? "…" : `${draftCount} draft${draftCount === 1 ? "" : "s"}`}
            detail="Saved strategies stay in the Strategy Bank."
            href="/builder?new=1"
            cta="Open Builder"
            secondary={[
              { href: "/ai-builder", label: "AI Builder" },
              { href: "/external-sources", label: "External" },
              { href: "/import", label: "Import" },
            ]}
          />

          <WorkflowCard
            step="2 · Test & validate"
            title="Prove it before Kuber Alpha"
            description="Run the health and safety test suite, check release status, and review failures before a strategy moves on."
            icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            value={
              testingQuery.isLoading
                ? "…"
                : testingQuery.isError
                  ? "Unavailable"
                  : `${approvedCount ?? 0} approved`
            }
            detail={
              testingQuery.isError
                ? "Open Test & Validate to retry."
                : testingTotals
                  ? `${testingTotals.notTested} not tested · ${testingTotals.failedStrategies} failed · avg health ${testingTotals.averageHealth}/100`
                  : "Loading test status…"
            }
            href="/testing"
            cta="Test & Validate"
            secondary={[{ href: "/backtest", label: "Backtest" }]}
          />

          <WorkflowCard
            step="3 · Send to Kuber Alpha"
            title="Prepare the handoff"
            description="Queue the canonical definition, follow the sync outbox, and confirm Kuber Alpha has imported the right version."
            icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
            value={
              syncQuery.isLoading
                ? "…"
                : syncQuery.isError
                  ? "Unavailable"
                  : `${readinessSummary.synced} synced`
            }
            detail={
              syncQuery.isError
                ? "Open readiness to retry."
                : overallScoreReady
                  ? `${readinessSummary.averageScore}/100 readiness · ${readinessSummary.queued} queued · ${readinessSummary.actionNeeded} need action`
                  : syncQuery.data
                    ? `${readinessSummary.queued} queued · ${readinessSummary.actionNeeded} need action`
                    : "Loading sync status…"
            }
            href="/readiness"
            cta="Review readiness"
          />

          <WorkflowCard
            step="4 · Strategy Bank"
            title="One home for every strategy"
            description="Drafts, tested candidates and imported strategies all stay here — ready to edit, compare or reuse."
            icon={<LibraryBig className="h-3.5 w-3.5" aria-hidden="true" />}
            value={strategiesQuery.isLoading ? "…" : totalCount}
            detail={`${draftCount} draft${draftCount === 1 ? "" : "s"} · ${readyCount} ready`}
            href="/strategies"
            cta="Open Strategy Bank"
            secondary={[{ href: "/compare", label: "Compare" }]}
          />
        </section>
      </div>
    </AppShell>
  );
}
