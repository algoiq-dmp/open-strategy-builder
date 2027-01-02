"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader, PageInfo } from "@/components/layout";
import { Badge, Button, ErrorState, Input, StatusBadge, useToast, type StatusTone } from "@/components/ui";
import { StrategySyncService } from "@/api/strategy-sync";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { formatCompactDateTime } from "@/lib/utils";
import { getKavachAdjustmentStatus } from "@/api/strategies";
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
import {
  builderBlockerAction,
  builderCapReasonLabel,
  classifyKavachAdjustmentEvidence,
} from "@/lib/strategy-builder-readiness";
import {
  AdjustmentTradeEvidenceDetail,
  BuilderReadinessBankSummary,
} from "@/components/readiness/builder-readiness-ui";
import { useAuth } from "@/lib/auth-context";
import {
  formatWhen,
  releaseBadgeVariant,
  releaseLabel,
} from "@/lib/strategy-testing-ui";
import { governanceStatusLabel, governanceStatusTone } from "@/lib/risk-governance";
import { RouteAStatusPanel } from "@/components/route-a/route-a-status-panel";
import { RouteAOperatorPanel } from "@/components/route-a/route-a-operator-panel";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";

type ReadinessFilter =
  | "all"
  | "needs_action"
  | "builder_below_80"
  | "blocked"
  | "test_approved"
  | "synced";

const FILTER_OPTIONS: Array<{ value: ReadinessFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "needs_action", label: "Needs action" },
  { value: "builder_below_80", label: "Builder < 80" },
  { value: "blocked", label: "Blocked" },
  { value: "test_approved", label: "Test approved" },
  { value: "synced", label: "Synced" },
];

function matchesReadinessFilter(row: StrategyReadinessRow, filter: ReadinessFilter): boolean {
  if (filter === "all") return true;
  if (filter === "needs_action") return row.needsAttention || row.syncState === "NOT_QUEUED";
  if (filter === "builder_below_80") {
    const builder = row.builderReadiness;
    return Boolean(builder && (builder.score < 80 || builder.capped));
  }
  if (filter === "blocked") {
    return (
      Boolean(row.test?.emergencyStopped) ||
      row.testState === "BLOCKED" ||
      row.syncState === "REJECTED" ||
      row.scoreCapped
    );
  }
  if (filter === "test_approved") return row.testsApproved;
  if (filter === "synced") return row.syncState === "SYNCED";
  return true;
}

type NextAction = { label: string; href?: string; kind: "link" | "muted" | "sync" };

function nextActionForRow(row: StrategyReadinessRow): NextAction {
  const testHref = `/testing/${row.strategy.id}`;
  const builderHref = `/builder?id=${encodeURIComponent(row.strategy.id)}`;
  if (row.test?.emergencyStopped) return { label: "Review emergency stop", href: testHref, kind: "link" };
  if (row.testState === "UNAVAILABLE" || row.testState === "UNKNOWN") {
    return { label: "Check test status", href: testHref, kind: "link" };
  }
  if (row.testState === "NOT_TESTED") return { label: "Run tests", href: testHref, kind: "link" };
  if (row.testState === "BLOCKED") return { label: "Fix blocking failures", href: testHref, kind: "link" };
  if (!row.testsApproved) return { label: "Complete test approvals", href: testHref, kind: "link" };
  const builder = row.builderReadiness;
  if (builder && (builder.capped || builder.score < 80 || builder.blockerCodes.length > 0)) {
    return { label: "Fix builder readiness", href: builderHref, kind: "link" };
  }
  if (row.syncState === "REJECTED" || row.syncState === "RETRYING") {
    return { label: syncActionLabel(row), kind: "sync" };
  }
  if (row.syncState === "NOT_QUEUED") return { label: "Queue for Kuber Alpha", kind: "sync" };
  if (row.syncState === "QUEUED") return { label: "Waiting for sync worker", kind: "muted" };
  if (row.syncState === "SYNCED") return { label: "Imported — no action", kind: "muted" };
  return { label: "Check sync status", kind: "muted" };
}

const SYNC_TONE: Record<ReadinessSyncState, StatusTone> = {
  SYNCED: "success",
  QUEUED: "info",
  RETRYING: "warning",
  REJECTED: "danger",
  NOT_QUEUED: "neutral",
  UNKNOWN: "pending",
  UNAVAILABLE: "danger",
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
  const builder = row.builderReadiness;
  if (builder) {
    parts.push(
      `Builder ${builder.score}/100 (${builder.scoreLabel})`,
      `Kavach ${builder.scoreBreakdown.kavach}/25`,
      `Adjustments ${builder.scoreBreakdown.adjustments}/20`,
      `Trade evidence ${builder.scoreBreakdown.runtime}/15`,
    );
    if (builder.capped && builder.capReasonCode) {
      parts.push(`Builder cap: ${builderCapReasonLabel(builder.capReasonCode)}`);
    }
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
  const { hasAccess, user } = useAuth();
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = usePersistentState<ReadinessFilter>("osf-readiness-view", "all");
  const [evidenceStrategyId, setEvidenceStrategyId] = useState<string | null>(null);
  const [selectedSyncIds, setSelectedSyncIds] = useState<Set<string>>(new Set());
  const [showRouteA, setShowRouteA] = usePersistentState<boolean>("osf-readiness-route-a", false);

  const strategiesQuery = useQuery(strategiesQueryOptions);
  const testingQuery = useQuery(testingOverviewQueryOptions);
  const syncQuery = useQuery(syncStatusQueryOptions);
  const evidenceQuery = useQuery({
    queryKey: ["readiness-kavach-evidence", evidenceStrategyId],
    queryFn: () => getKavachAdjustmentStatus(evidenceStrategyId as string),
    enabled: Boolean(evidenceStrategyId),
    staleTime: 60000,
    retry: 0,
  });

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
  const builderOverviewSummary = testingQuery.data?.builderReadinessSummary ?? null;

  const viewCounts = useMemo(() => {
    const counts: Record<ReadinessFilter, number> = {
      all: rows.length,
      needs_action: 0,
      builder_below_80: 0,
      blocked: 0,
      test_approved: 0,
      synced: 0,
    };
    for (const row of rows) {
      for (const option of FILTER_OPTIONS) {
        if (option.value !== "all" && matchesReadinessFilter(row, option.value)) {
          counts[option.value] += 1;
        }
      }
    }
    return counts;
  }, [rows]);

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
        return matchesReadinessFilter(row, filter);
      })
      .sort(
        (a, b) => Number(b.needsAttention) - Number(a.needsAttention),
      );
  }, [rows, search, filter]);

  const eligibleSyncRows = useMemo(
    () =>
      canWrite
        ? filteredRows.filter((row) => canQueueSync(row))
        : [],
    [filteredRows, canWrite],
  );
  const selectedSyncRows = useMemo(
    () => rows.filter((row) => selectedSyncIds.has(row.strategy.id) && canQueueSync(row)),
    [rows, selectedSyncIds],
  );
  const allEligibleSelected =
    eligibleSyncRows.length > 0 &&
    eligibleSyncRows.every((row) => selectedSyncIds.has(row.strategy.id));

  const bulkSyncMutation = useMutation({
    mutationFn: async (targets: StrategyReadinessRow[]) => {
      const failures: string[] = [];
      let succeeded = 0;
      for (const row of targets) {
        try {
          if (
            (row.syncState === "RETRYING" || row.syncState === "REJECTED") &&
            row.latestOutbox?.id
          ) {
            await StrategySyncService.retry(row.latestOutbox.id);
          } else {
            await StrategySyncService.enqueue(row.strategy.id);
          }
          succeeded += 1;
        } catch (error) {
          failures.push(`${row.strategy.name}: ${describeError(error)}`);
        }
      }
      return { succeeded, failures, total: targets.length };
    },
    onSuccess: (result) => {
      addToast({
        type: result.failures.length > 0 ? "warning" : "success",
        title: "Bulk sync action complete",
        message: `${result.succeeded}/${result.total} queued or retried${
          result.failures.length > 0
            ? ` · ${result.failures.length} failed: ${result.failures.slice(0, 2).join("; ")}`
            : ""
        }. Importing never activates a strategy.`,
      });
      setSelectedSyncIds(new Set());
      refreshSync();
    },
  });

  const toggleSyncSelection = (id: string) => {
    setSelectedSyncIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllEligible = () => {
    setSelectedSyncIds((current) => {
      const next = new Set(current);
      if (allEligibleSelected) eligibleSyncRows.forEach((row) => next.delete(row.strategy.id));
      else eligibleSyncRows.forEach((row) => next.add(row.strategy.id));
      return next;
    });
  };

  const latestUpdatedAt = Math.max(
    strategiesQuery.dataUpdatedAt || 0,
    testingQuery.dataUpdatedAt || 0,
    syncQuery.dataUpdatedAt || 0,
  );

  const isRefreshing =
    strategiesQuery.isFetching ||
    testingQuery.isFetching ||
    syncQuery.isFetching;

  const scoresReady =
    strategiesQuery.isSuccess && testingQuery.isSuccess && syncQuery.isSuccess;
  const scoresLoading =
    strategiesQuery.isLoading || testingQuery.isLoading || syncQuery.isLoading;

  const evidenceRow = evidenceStrategyId
    ? rows.find((row) => row.strategy.id === evidenceStrategyId)
    : undefined;
  const evidenceClassification = useMemo(
    () =>
      classifyKavachAdjustmentEvidence(evidenceQuery.data ?? null, {
        strategyVersion:
          evidenceRow?.test?.version ?? evidenceRow?.strategy.version ?? "",
      }),
    [evidenceQuery.data, evidenceRow],
  );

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
                className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Test &amp; Validate
              </Link>
              <Link
                href="/strategies"
                className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Strategy Bank
              </Link>
            </>
          }
        />

        <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
          <ShieldCheck
            className="mt-1 h-5 w-5 shrink-0 text-primary"
            aria-hidden="true"
          />
          <p>
            <span className="font-semibold text-foreground">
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
          <ErrorState
            title="Could not load strategies"
            message={describeError(strategiesQuery.error)}
            onRetry={() => void strategiesQuery.refetch()}
          />
        ) : (
          <>
            <div className="kpi-strip" data-testid="readiness-kpi-strip">
              <div className="kpi-tile border-primary/30 bg-primary/5" data-testid="readiness-kpi-tile">
                <p className="kpi-tile__label">
                  Overall readiness
                </p>
                <p className="kpi-tile__value">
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
                      ? `text-sm font-medium ${SCORE_TONE[summary.averageScoreBand]}`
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
                <p className="kpi-tile__label">
                  In Strategy Bank
                </p>
                <p className="kpi-tile__value">
                  {strategiesQuery.isLoading ? "…" : summary.total}
                </p>
                <p className="text-xs text-muted-foreground">
                  Saved definitions
                </p>
              </div>
              <div className="kpi-tile" data-testid="readiness-kpi-tile">
                <p className="kpi-tile__label">
                  Test approved
                </p>
                <p className="kpi-tile__value">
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
                <p className="kpi-tile__label">
                  Synced to Kuber Alpha
                </p>
                <p className="kpi-tile__value">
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
                <p className="kpi-tile__label">
                  Queued
                </p>
                <p className="kpi-tile__value">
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
                <p className="kpi-tile__label">
                  Needs action
                </p>
                <p className="kpi-tile__value">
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

            {testingQuery.isSuccess ? (
              builderOverviewSummary ? (
                <BuilderReadinessBankSummary summary={builderOverviewSummary} />
              ) : (
                <p className="text-xs text-muted-foreground">Builder readiness summary unavailable.</p>
              )
            ) : null}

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
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Saved readiness views">
                  {FILTER_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setFilter(option.value)}
                      aria-pressed={filter === option.value}
                      data-testid={`readiness-view-${option.value}`}
                      className={
                        filter === option.value
                          ? "inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-2.5 py-1 text-sm font-medium text-primary"
                          : "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                      }
                    >
                      {option.label}
                      <span className="font-mono text-xs tabular-nums opacity-80">{viewCounts[option.value]}</span>
                    </button>
                  ))}
                </div>
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search strategies…"
                  aria-label="Search strategies"
                  className="h-8 w-56 text-xs"
                />
                <div className="ml-auto flex flex-col items-end gap-0.5 text-xs text-muted-foreground">
                  <span>
                    {filteredRows.length} of {rows.length} shown
                  </span>
                  {latestUpdatedAt > 0 ? (
                    <span data-testid="readiness-last-updated" className="text-meta">
                      Data refreshed {formatCompactDateTime(new Date(latestUpdatedAt).toISOString())}
                    </span>
                  ) : null}
                </div>
              </div>
              {!canWrite ? (
                <p className="border-b border-border/40 bg-muted/20 px-3 py-1.5 text-meta text-muted-foreground">
                  Read-only view ({user?.role ?? "viewer"}) — trader or admin can queue/retry sync. Test and builder links open the relevant pages in read-only mode.
                </p>
              ) : null}
              {canWrite && selectedSyncRows.length > 0 ? (
                <div
                  data-testid="readiness-bulk-bar"
                  className="flex flex-wrap items-center gap-2 border-b border-primary/20 bg-primary/10 px-3 py-2 text-sm"
                >
                  <span className="font-medium text-foreground">
                    {selectedSyncRows.length} selected for sync
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => bulkSyncMutation.mutate(selectedSyncRows)}
                    disabled={bulkSyncMutation.isPending}
                  >
                    {bulkSyncMutation.isPending ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {bulkSyncMutation.isPending
                      ? "Queueing…"
                      : `Queue / retry ${selectedSyncRows.length} selected`}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setSelectedSyncIds(new Set())}
                    className="ml-auto text-meta text-muted-foreground hover:text-foreground"
                  >
                    Clear selection
                  </button>
                </div>
              ) : null}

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
                    className="mt-3 inline-flex h-7 items-center rounded-md bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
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
                  <table className="w-full min-w-[1200px] text-left text-sm">
                    <thead className="sticky top-0 z-[var(--z-sticky)] bg-card">
                      <tr className="border-b border-border/40 text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="sticky left-0 z-[calc(var(--z-sticky)+1)] bg-card px-3 py-2 font-medium shadow-[inset_-1px_0_0_hsl(var(--border))]">Strategy</th>
                        <th className="w-8 px-2 py-2 font-medium">
                          {canWrite && eligibleSyncRows.length > 0 ? (
                            <input
                              type="checkbox"
                              checked={allEligibleSelected}
                              onChange={toggleAllEligible}
                              aria-label="Select all visible strategies eligible for sync"
                              className="h-4 w-4 rounded border-border accent-primary"
                            />
                          ) : null}
                        </th>
                        <th className="px-3 py-2 font-medium">Readiness</th>
                        <th className="px-3 py-2 font-medium">Tests</th>
                        <th className="px-3 py-2 font-medium">
                          Sync to Kuber Alpha
                        </th>
                        <th className="px-3 py-2 font-medium">Next action</th>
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
                        const builder = row.builderReadiness;
                        const nextAction = nextActionForRow(row);
                        const builderTopBlocker =
                          builder && builder.blockerCodes.length > 0
                            ? builderBlockerAction(builder.blockerCodes[0])
                            : null;
                        const showingEvidence = evidenceStrategyId === row.strategy.id;
                        return (
                          <React.Fragment key={row.strategy.id}>
                          <tr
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
                                className="mt-0.5 inline-block text-sm text-muted-foreground hover:text-foreground"
                              >
                                Edit in Builder
                              </Link>
                            </td>

                            <td className="px-2 py-2.5 align-top">
                              {showAction ? (
                                <input
                                  type="checkbox"
                                  checked={selectedSyncIds.has(row.strategy.id)}
                                  onChange={() => toggleSyncSelection(row.strategy.id)}
                                  aria-label={`Select ${row.strategy.name} for sync`}
                                  className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                                />
                              ) : null}
                            </td>

                            <td className="px-3 py-2.5">
                              <div>
                                <div className="flex items-center gap-1">
                                  <p
                                    className={`font-mono text-sm font-semibold tabular-nums ${SCORE_TONE[row.scoreBand]}`}
                                    aria-label={`Readiness score ${row.score} out of 100, ${row.scoreLabel}`}
                                  >
                                    {row.score}
                                    <span className="text-xs font-normal text-muted-foreground">
                                      /100
                                    </span>
                                  </p>
                                  <PageInfo
                                    label={`Readiness score details for ${row.strategy.name}`}
                                    description={scoreBreakdownTitle(row)}
                                  />
                                </div>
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

                                {builder ? (
                                  <div
                                    data-testid={`readiness-builder-${row.strategy.id}`}
                                    className="mt-2 border-t border-border/40 pt-1.5"
                                  >
                                    <p className="text-meta font-medium text-foreground">
                                      Builder{" "}
                                      <span
                                        className={`font-mono tabular-nums ${SCORE_TONE[builder.scoreBand]}`}
                                      >
                                        {builder.score}
                                      </span>
                                      <span className="font-normal text-muted-foreground">
                                        /100 · {builder.scoreLabel}
                                      </span>
                                    </p>
                                    <p className="text-meta text-muted-foreground">
                                      Kavach {builder.scoreBreakdown.kavach}/25 · Adj{" "}
                                      {builder.scoreBreakdown.adjustments}/20 · Trades{" "}
                                      {builder.scoreBreakdown.runtime}/15
                                    </p>
                                    {builder.capped && builder.capReasonCode ? (
                                      <p className="text-meta leading-4 text-market-bearish">
                                        Builder capped: {builderCapReasonLabel(builder.capReasonCode)}
                                      </p>
                                    ) : null}
                                    {builderTopBlocker ? (
                                      <p className="break-words text-meta leading-4 text-muted-foreground">
                                        {builderTopBlocker.message}
                                      </p>
                                    ) : null}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="mt-1.5 h-7 px-2 text-meta"
                                      onClick={() =>
                                        setEvidenceStrategyId((current) =>
                                          current === row.strategy.id ? null : row.strategy.id,
                                        )
                                      }
                                      aria-label={`${showingEvidence ? "Hide" : "Check"} read-only adjustment-trade evidence for ${row.strategy.name}`}
                                    >
                                      {showingEvidence ? "Hide trades" : "Check trades"}
                                    </Button>
                                  </div>
                                ) : (
                                  <p className="mt-1.5 text-meta text-muted-foreground">
                                    Builder readiness unavailable
                                  </p>
                                )}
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
                                      className="text-sm text-primary hover:underline"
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
                                    className="text-sm text-primary hover:underline"
                                  >
                                    Open test dashboard
                                  </Link>
                                </>
                              )}
                            </td>

                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge
                                  tone={SYNC_TONE[row.syncState]}
                                  label={SYNC_SHORT_LABEL[row.syncState]}
                                  tooltip="Sync status reported by the Strategy Factory sync outbox"
                                />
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

                            <td className="px-3 py-2.5">
                              {nextAction.href ? (
                                <Link
                                  href={nextAction.href}
                                  className="text-sm font-medium text-primary hover:underline"
                                >
                                  {nextAction.label}
                                </Link>
                              ) : (
                                <span
                                  className={
                                    nextAction.kind === "sync"
                                      ? "text-meta font-medium text-foreground"
                                      : "text-meta text-muted-foreground"
                                  }
                                >
                                  {nextAction.label}
                                </span>
                              )}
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
                          {showingEvidence ? (
                            <tr
                              data-testid={`readiness-trade-evidence-row-${row.strategy.id}`}
                              className="border-b border-border/20 bg-muted/10 last:border-0"
                            >
                              <td colSpan={7} className="px-3 py-3">
                                <AdjustmentTradeEvidenceDetail
                                  classification={evidenceClassification}
                                  loading={
                                    evidenceQuery.isFetching &&
                                    !evidenceQuery.data &&
                                    !evidenceQuery.isError
                                  }
                                  error={
                                    evidenceQuery.isError
                                      ? describeError(evidenceQuery.error)
                                      : null
                                  }
                                  onRefresh={() => void evidenceQuery.refetch()}
                                  strategyName={row.strategy.name}
                                />
                              </td>
                            </tr>
                          ) : null}
                          </React.Fragment>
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
              first, then queue the definition here. Execution, validation runs,
              positions and relay operations are handled in{" "}
              <span className="font-medium text-foreground">Kuber Alpha</span>
              {" "}— Strategy Factory only prepares and publishes the strategy
              definition.
            </p>
          </>
        )}

        <div className="rounded-lg border border-border/60 bg-card p-3">
          <button
            type="button"
            data-testid="readiness-route-a-toggle"
            aria-expanded={showRouteA}
            onClick={() => setShowRouteA((value) => !value)}
            className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
          >
            <span>
              <span className="text-sm font-semibold text-foreground">
                Route A operator &amp; status panels
              </span>
              <span className="ml-2 text-meta text-muted-foreground">
                Kuber Alpha handoff operator actions, connector status and Route A checks
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-sm text-primary">
              {showRouteA ? "Hide" : "Show"}
              {showRouteA ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </button>
          {showRouteA ? (
            <div className="mt-3 space-y-4" data-testid="readiness-route-a-panels">
              <RouteAOperatorPanel strategies={strategies} />
              <RouteAStatusPanel />
            </div>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
