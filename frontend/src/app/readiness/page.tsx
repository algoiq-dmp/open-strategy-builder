"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import { Badge, Button, Input, Select, useToast } from "@/components/ui";
import { StrategySyncService } from "@/api/strategy-sync";
import {
  strategiesQueryOptions,
  testingOverviewQueryOptions,
  syncStatusQueryOptions,
} from "@/lib/queries";
import {
  buildStrategyReadinessRows,
  summarizeReadiness,
  type ReadinessScoreBand,
  type ReadinessSyncState,
  type StrategyReadinessRow,
} from "@/lib/strategy-readiness";
import { useAuth } from "@/lib/auth-context";
import {
  formatWhen,
  releaseBadgeVariant,
  releaseLabel,
} from "@/lib/strategy-testing-ui";
import { governanceStatusLabel, governanceStatusTone } from "@/lib/risk-governance";
import { RouteAStatusPanel } from "@/components/route-a/route-a-status-panel";
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";

type ReadinessFilter = "all" | "needs_action" | "test_approved" | "synced";

const FILTER_OPTIONS: Array<{ value: ReadinessFilter; label: string }> = [
  { value: "all", label: "All strategies" },
  { value: "needs_action", label: "Needs sync or attention" },
  { value: "test_approved", label: "Test approved" },
  { value: "synced", label: "Synced to Kuber Alpha" },
];

const SYNC_BADGE: Record<
  ReadinessSyncState,
  "success" | "info" | "warning" | "destructive" | "neutral"
> = {
  SYNCED: "success",
  QUEUED: "info",
  RETRYING: "warning",
  REJECTED: "destructive",
  NOT_QUEUED: "neutral",
  UNKNOWN: "neutral",
  UNAVAILABLE: "neutral",
};

const SYNC_SHORT_LABEL: Record<ReadinessSyncState, string> = {
  SYNCED: "Synced",
  QUEUED: "Queued",
  RETRYING: "Retrying",
  REJECTED: "Rejected",
  NOT_QUEUED: "Not queued",
  UNKNOWN: "Checking…",
  UNAVAILABLE: "Unavailable",
};

const SCORE_TONE: Record<ReadinessScoreBand, string> = {
  ready: "text-market-bullish",
  almost_ready: "text-primary",
  in_progress: "text-accent",
  needs_work: "text-market-bearish",
  not_started: "text-muted-foreground",
};

function scoreBreakdownTitle(row: StrategyReadinessRow): string {
  const b = row.scoreBreakdown;
  const parts = [
    `Tests ${b.tests}/35`,
    `Health ${b.health}/20`,
    `Safety ${b.safety}/15`,
    `Sync ${b.sync}/20`,
    `Import link ${b.link}/10`,
  ];
  const calibration = row.test?.safetyCalibration;
  if (calibration && Number.isFinite(calibration.score)) {
    parts.push(`Safety calibration ${calibration.score}%`);
  }
  if (row.scoreCapped && row.scoreCapReason) {
    parts.push(`Capped: ${row.scoreCapReason}`);
  }
  return parts.join(" · ");
}

function describeError(error: unknown): string {
  if (error && typeof error === "object") {
    const record = error as {
      message?: unknown;
      data?: { details?: unknown };
    };
    const message =
      typeof record.message === "string" && record.message.trim()
        ? record.message.trim()
        : "Request failed";
    const details = Array.isArray(record.data?.details)
      ? record.data.details.filter((item): item is string => typeof item === "string")
      : [];
    return details.length > 0 ? `${message} — ${details.join("; ")}` : message;
  }
  return "Request failed";
}

function canQueueSync(row: StrategyReadinessRow): boolean {
  if (
    row.syncState === "SYNCED" ||
    row.syncState === "QUEUED" ||
    row.syncState === "UNKNOWN" ||
    row.syncState === "UNAVAILABLE"
  ) {
    return false;
  }
  const outboxStatus = String(row.latestOutbox?.status || "").toUpperCase();
  return !["PENDING", "PROCESSING", "SENT"].includes(outboxStatus);
}

function syncActionLabel(row: StrategyReadinessRow): string {
  if (
    (row.syncState === "RETRYING" || row.syncState === "REJECTED") &&
    row.latestOutbox?.id
  ) {
    return "Retry sync";
  }
  return "Queue sync";
}

export default function KuberAlphaReadinessPage() {
  const { hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReadinessFilter>("all");

  const strategiesQuery = useQuery(strategiesQueryOptions);
  const testingQuery = useQuery(testingOverviewQueryOptions);
  const syncQuery = useQuery(syncStatusQueryOptions);

  const refreshSync = () => {
    void queryClient.invalidateQueries({ queryKey: ["strategy-sync-status"] });
  };

  const enqueueMutation = useMutation({
    mutationFn: (input: { strategyId: string; strategyName: string }) =>
      StrategySyncService.enqueue(input.strategyId),
    onSuccess: (row, input) => {
      addToast({
        type: "success",
        title: "Queued for Kuber Alpha",
        message: `${input.strategyName} queued (definition v${row.definitionVersion || "current"}). Importing never activates it.`,
      });
      refreshSync();
    },
    onError: (error, input) => {
      addToast({
        type: "error",
        title: `Could not queue ${input.strategyName}`,
        message: describeError(error),
      });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (input: {
      outboxId: string;
      strategyName: string;
    }) => StrategySyncService.retry(input.outboxId),
    onSuccess: (_row, input) => {
      addToast({
        type: "success",
        title: "Sync queued for retry",
        message: `${input.strategyName} will be sent to Kuber Alpha on the next sync pass.`,
      });
      refreshSync();
    },
    onError: (error, input) => {
      addToast({
        type: "error",
        title: `Could not retry sync for ${input.strategyName}`,
        message: describeError(error),
      });
    },
  });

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

  const summary = useMemo(() => summarizeReadiness(rows), [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (q) {
          const haystack = [
            row.strategy.name,
            row.strategy.family || "",
            row.strategy.version || "",
            row.strategy.id,
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        if (filter === "needs_action") {
          return row.needsAttention || row.syncState === "NOT_QUEUED";
        }
        if (filter === "test_approved") return row.testsApproved;
        if (filter === "synced") return row.syncState === "SYNCED";
        return true;
      })
      .sort(
        (a, b) => Number(b.needsAttention) - Number(a.needsAttention),
      );
  }, [rows, search, filter]);

  const isRefreshing =
    strategiesQuery.isFetching ||
    testingQuery.isFetching ||
    syncQuery.isFetching;

  const scoresReady =
    strategiesQuery.isSuccess && testingQuery.isSuccess && syncQuery.isSuccess;
  const scoresLoading =
    strategiesQuery.isLoading || testingQuery.isLoading || syncQuery.isLoading;

  const refreshAll = () => {
    void strategiesQuery.refetch();
    void testingQuery.refetch();
    void syncQuery.refetch();
  };

  const handleSyncAction = (row: StrategyReadinessRow) => {
    if (
      (row.syncState === "RETRYING" || row.syncState === "REJECTED") &&
      row.latestOutbox?.id
    ) {
      retryMutation.mutate({
        outboxId: row.latestOutbox.id,
        strategyName: row.strategy.name,
      });
      return;
    }
    enqueueMutation.mutate({
      strategyId: row.strategy.id,
      strategyName: row.strategy.name,
    });
  };

  const isRowBusy = (row: StrategyReadinessRow) =>
    (enqueueMutation.isPending &&
      enqueueMutation.variables?.strategyId === row.strategy.id) ||
    (retryMutation.isPending &&
      Boolean(row.latestOutbox?.id) &&
      retryMutation.variables?.outboxId === row.latestOutbox?.id);

  return (
    <AppShell>
      <div className="min-h-[calc(100dvh-var(--header-h)-2*var(--content-py))] space-y-4 2xl:space-y-[var(--content-gap)]">
        <PageHeader
          helpTopic="kuber-alpha-readiness"
          title="Kuber Alpha Readiness"
          subtitle="Review which strategies are tested, queued and imported before Kuber Alpha takes over. Strategy Factory never activates a strategy or sends orders."
          meta={
            syncQuery.data?.generatedAt ? (
              <span>
                Sync status updated {formatWhen(syncQuery.data.generatedAt)}
              </span>
            ) : undefined
          }
          actions={
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={refreshAll}
                disabled={isRefreshing}
              >
                <RefreshCw
                  className={`mr-1.5 h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
              <Link
                href="/testing"
                className="inline-flex h-8 items-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                Test &amp; Validate
              </Link>
              <Link
                href="/strategies"
                className="inline-flex h-8 items-center rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                Strategy Bank
              </Link>
            </>
          }
        />

        <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs leading-5 text-muted-foreground">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <p>
            <span className="font-medium text-foreground">
              Import never activates.
            </span>{" "}
            Queueing sends the canonical definition to Kuber Alpha&apos;s import
            endpoint. Kuber Alpha owns validation, lifecycle approvals,
            deployment and all execution; live trading remains unauthorised
            until Gate 4 is signed. The 0–100 readiness score is an advisory
            summary of observed gates and never grants approval.
          </p>
        </div>

        {strategiesQuery.isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-xs">
            <p className="font-medium text-destructive">
              Could not load strategies
            </p>
            <p className="mt-1 text-muted-foreground">
              {describeError(strategiesQuery.error)}
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => void strategiesQuery.refetch()}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : (
          <>
            <div className="kpi-strip" data-testid="readiness-kpi-strip">
              <div className="kpi-tile border-primary/30 bg-primary/5" data-testid="readiness-kpi-tile">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Overall readiness
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {scoresLoading
                    ? "…"
                    : scoresReady
                      ? summary.averageScore
                      : "—"}
                  {scoresReady ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      /100
                    </span>
                  ) : null}
                </p>
                <p
                  className={
                    scoresReady
                      ? `text-xs font-medium ${SCORE_TONE[summary.averageScoreBand]}`
                      : "text-xs text-muted-foreground"
                  }
                >
                  {scoresLoading
                    ? "Calculating…"
                    : scoresReady
                      ? summary.averageScoreLabel
                      : "Score unavailable"}
                </p>
              </div>
              <div className="kpi-tile" data-testid="readiness-kpi-tile">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  In Strategy Bank
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {strategiesQuery.isLoading ? "…" : summary.total}
                </p>
                <p className="text-xs text-muted-foreground">
                  Saved definitions
                </p>
              </div>
              <div className="kpi-tile" data-testid="readiness-kpi-tile">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Test approved
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {testingQuery.isError
                    ? "Unavailable"
                    : testingQuery.isLoading
                      ? "…"
                      : summary.testsApproved}
                </p>
                <p className="text-xs text-muted-foreground">
                  {testingQuery.isError
                    ? "Test status unavailable"
                    : `${summary.notTested} not tested`}
                </p>
              </div>
              <div className="kpi-tile" data-testid="readiness-kpi-tile">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Synced to Kuber Alpha
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {syncQuery.isError
                    ? "Unavailable"
                    : syncQuery.isLoading
                      ? "…"
                      : summary.synced}
                </p>
                <p className="text-xs text-muted-foreground">
                  {syncQuery.isError
                    ? "Sync status unavailable"
                    : `${summary.queued} queued`}
                </p>
              </div>
              <div className="kpi-tile" data-testid="readiness-kpi-tile">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Queued
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground 2xl:text-xl">
                  {syncQuery.isError
                    ? "Unavailable"
                    : syncQuery.isLoading
                      ? "…"
                      : summary.queued}
                </p>
                <p className="text-xs text-muted-foreground">
                  Waiting in sync outbox
                </p>
              </div>
              <div className="kpi-tile" data-testid="readiness-kpi-tile">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Needs action
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {syncQuery.isError || testingQuery.isError
                    ? "…"
                    : syncQuery.isLoading || testingQuery.isLoading
                      ? "…"
                      : summary.actionNeeded}
                </p>
                <p className="text-xs text-muted-foreground">
                  Not queued or needs review
                </p>
              </div>
            </div>

            {testingQuery.isError || syncQuery.isError ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-accent/30 bg-accent/5 p-3 text-xs">
                {testingQuery.isError ? (
                  <span className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Test status unavailable:
                    </span>{" "}
                    {describeError(testingQuery.error)}
                  </span>
                ) : null}
                {syncQuery.isError ? (
                  <span className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Sync status unavailable:
                    </span>{" "}
                    {describeError(syncQuery.error)}
                  </span>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  onClick={refreshAll}
                  disabled={isRefreshing}
                >
                  Retry
                </Button>
              </div>
            ) : null}

            <div className="overflow-hidden rounded-lg border border-border/60 bg-card">
              <div className="flex flex-wrap items-center gap-2 border-b border-border/40 p-3">
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search strategies…"
                  aria-label="Search strategies"
                  className="h-8 w-56 text-xs"
                />
                <Select
                  aria-label="Filter strategies"
                  className="h-8 w-56 text-xs"
                  value={filter}
                  onChange={(event) =>
                    setFilter(event.target.value as ReadinessFilter)
                  }
                  options={FILTER_OPTIONS}
                />
                <span className="ml-auto text-xs text-muted-foreground">
                  {filteredRows.length} of {rows.length} shown
                </span>
              </div>

              {strategiesQuery.isLoading ? (
                <div className="space-y-2 p-4">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div
                      key={index}
                      className="h-10 animate-pulse rounded bg-muted/30"
                    />
                  ))}
                </div>
              ) : strategies.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No strategies to prepare yet
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Build a strategy first; it will appear here with its test
                    and sync status.
                  </p>
                  <Link
                    href="/builder?new=1"
                    className="mt-3 inline-flex h-7 items-center rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    Open Strategy Builder
                  </Link>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                  No strategies match this filter.
                </div>
              ) : (
                <div
                  className="overflow-auto"
                  data-testid="readiness-table-scroll"
                  data-table-scroll="viewport"
                  style={{ maxHeight: "max(480px, calc(100dvh - 380px))" }}
                >
                  <table className="w-full min-w-[1080px] text-left text-xs">
                    <thead className="sticky top-0 z-[var(--z-sticky)] bg-card">
                      <tr className="border-b border-border/40 text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="sticky left-0 z-[calc(var(--z-sticky)+1)] bg-card px-3 py-2 font-medium shadow-[inset_-1px_0_0_hsl(var(--border))]">Strategy</th>
                        <th className="px-3 py-2 font-medium">Readiness</th>
                        <th className="px-3 py-2 font-medium">Tests</th>
                        <th className="px-3 py-2 font-medium">
                          Sync to Kuber Alpha
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row) => {
                        const busy = isRowBusy(row);
                        const showAction = canWrite && canQueueSync(row);
                        const actionLabel = syncActionLabel(row);
                        const outboxAttempts = row.latestOutbox?.attempts ?? 0;
                        return (
                          <tr
                            key={row.strategy.id}
                            className="border-b border-border/20 align-top last:border-0 hover:bg-muted/20"
                          >
                            <td className="sticky left-0 z-[1] bg-card px-3 py-2.5 shadow-[inset_-1px_0_0_hsl(var(--border))]">
                              <Link
                                href={`/strategies/${row.strategy.id}/docs`}
                                className="font-medium text-primary hover:underline"
                              >
                                {row.strategy.name}
                              </Link>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {row.strategy.family || "CUSTOM"} · v
                                {row.strategy.version} · {row.strategy.status}
                              </p>
                              <div className="mt-1">
                                <Badge
                                  variant={governanceStatusTone(row.strategy.governanceStatus)}
                                  size="sm"
                                  title="Master Risk Governance status (seven mandatory go-live fields)"
                                >
                                  {governanceStatusLabel(row.strategy.governanceStatus)}
                                </Badge>
                              </div>
                              <Link
                                href={`/builder?id=${encodeURIComponent(row.strategy.id)}`}
                                className="mt-0.5 inline-block text-xs text-muted-foreground hover:text-foreground"
                              >
                                Edit in Builder
                              </Link>
                            </td>

                            <td className="px-3 py-2.5">
                              <div title={scoreBreakdownTitle(row)}>
                                <p
                                  className={`font-mono text-sm font-semibold tabular-nums ${SCORE_TONE[row.scoreBand]}`}
                                  aria-label={`Readiness score ${row.score} out of 100, ${row.scoreLabel}`}
                                >
                                  {row.score}
                                  <span className="text-xs font-normal text-muted-foreground">
                                    /100
                                  </span>
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {row.scoreLabel}
                                </p>
                                <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                                  Tests {row.scoreBreakdown.tests} · Health{" "}
                                  {row.scoreBreakdown.health} · Safety{" "}
                                  {row.scoreBreakdown.safety} · Sync{" "}
                                  {row.scoreBreakdown.sync} · Link{" "}
                                  {row.scoreBreakdown.link}
                                </p>
                                {row.scoreCapped && row.scoreCapReason ? (
                                  <p className="mt-0.5 text-xs leading-4 text-market-bearish">
                                    Capped: {row.scoreCapReason}
                                  </p>
                                ) : null}
                              </div>
                            </td>

                            <td className="px-3 py-2.5">
                              {row.testState === "UNKNOWN" ? (
                                <span className="text-muted-foreground">
                                  Checking tests…
                                </span>
                              ) : row.testState === "UNAVAILABLE" ? (
                                <span className="text-muted-foreground">
                                  Test status unavailable
                                </span>
                              ) : row.testState === "NOT_TESTED" ? (
                                <>
                                  <Badge variant="neutral" size="sm">
                                    Not tested
                                  </Badge>
                                  <div className="mt-1">
                                    <Link
                                      href={`/testing/${row.strategy.id}`}
                                      className="text-xs text-primary hover:underline"
                                    >
                                      Run tests
                                    </Link>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge
                                      variant={releaseBadgeVariant(row.testState)}
                                      size="sm"
                                    >
                                      {releaseLabel(row.testState)}
                                    </Badge>
                                    {row.test?.emergencyStopped ? (
                                      <Badge variant="destructive" size="sm">
                                        Emergency stopped
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Health{" "}
                                    {Math.round(row.test?.healthScore ?? 0)}/100
                                    {row.test?.openCriticalBugs
                                      ? ` · ${row.test.openCriticalBugs} critical bug${row.test.openCriticalBugs === 1 ? "" : "s"}`
                                      : ""}
                                  </p>
                                  <Link
                                    href={`/testing/${row.strategy.id}`}
                                    className="text-xs text-primary hover:underline"
                                  >
                                    Open test dashboard
                                  </Link>
                                </>
                              )}
                            </td>

                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant={SYNC_BADGE[row.syncState]}
                                  size="sm"
                                >
                                  {SYNC_SHORT_LABEL[row.syncState]}
                                </Badge>
                                {row.latestOutbox?.definitionVersion ? (
                                  <span className="font-mono text-xs text-muted-foreground">
                                    v{row.latestOutbox.definitionVersion}
                                  </span>
                                ) : null}
                                {outboxAttempts > 0 ? (
                                  <span className="text-xs text-muted-foreground">
                                    attempt {outboxAttempts}
                                  </span>
                                ) : null}
                              </div>
                              {row.link?.kuberAlphaStrategyId ? (
                                <p className="mt-1 font-mono text-xs text-foreground">
                                  Kuber Alpha #{row.link.kuberAlphaStrategyId}
                                </p>
                              ) : null}
                              {row.link?.lastImportStatus ? (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  Import: {row.link.lastImportStatus}
                                  {row.link.lastSyncedAt
                                    ? ` · ${formatWhen(row.link.lastSyncedAt)}`
                                    : ""}
                                </p>
                              ) : null}
                              {row.lastSyncError ? (
                                <p
                                  className="mt-0.5 max-w-xs truncate text-xs text-market-bearish"
                                  title={row.lastSyncError}
                                >
                                  {row.lastSyncError}
                                </p>
                              ) : null}
                            </td>

                            <td className="px-3 py-2.5 text-right">
                              {showAction ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleSyncAction(row)}
                                  disabled={busy}
                                >
                                  {busy ? (
                                    <Loader2
                                      className="mr-1.5 h-3.5 w-3.5 animate-spin"
                                      aria-hidden="true"
                                    />
                                  ) : actionLabel.startsWith("Retry") ? (
                                    <RefreshCw
                                      className="mr-1.5 h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Send
                                      className="mr-1.5 h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {actionLabel}
                                </Button>
                              ) : row.syncState === "SYNCED" ? (
                                <span className="inline-flex items-center gap-1 text-xs text-market-bullish">
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Imported
                                </span>
                              ) : row.syncState === "QUEUED" ? (
                                <span className="text-xs text-muted-foreground">
                                  Waiting for sync worker
                                </span>
                              ) : row.syncState === "UNKNOWN" ? (
                                <span className="text-xs text-muted-foreground">
                                  Checking…
                                </span>
                              ) : row.syncState === "UNAVAILABLE" ? (
                                <span className="text-xs text-muted-foreground">
                                  Sync status unavailable
                                </span>
                              ) : !canWrite ? (
                                <span className="text-xs text-muted-foreground">
                                  Trader or admin required
                                </span>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <p className="text-xs leading-5 text-muted-foreground">
              Need to validate a change?{" "}
              <Link href="/testing" className="text-primary underline underline-offset-2 hover:text-primary/80">
                Run Test &amp; Validate
              </Link>{" "}
              first, then queue the definition here. Live/paper instances,
              execution, positions and relay operations are handled in{" "}
              <span className="font-medium text-foreground">Kuber Alpha</span>
              {" "}— Strategy Factory only prepares and publishes the strategy
              definition.
            </p>
          </>
        )}

        <RouteAStatusPanel />
      </div>
    </AppShell>
  );
}
