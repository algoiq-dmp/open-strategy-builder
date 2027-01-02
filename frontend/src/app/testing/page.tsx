"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import { Badge, Button, Card, Input, useToast } from "@/components/ui";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { useAuth } from "@/lib/auth-context";
import { formatWhen, healthTone, releaseBadgeVariant, releaseLabel, triggerReportDownload } from "@/lib/strategy-testing-ui";
import {
  StrategyTestingService,
  type ReleaseStatus,
  type StrategyOverviewRow,
  type TestingOverview,
  type TestReportRow,
} from "@/api/strategy-testing";
import { testingOverviewQueryOptions } from "@/lib/queries";
import { ApprovalCentre } from "@/components/testing/approval-centre";
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Download,
  FileText,
  Gauge,
  ListChecks,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Timer,
} from "lucide-react";

function HealthScore({ score, override = false, small = false }: { score: number; override?: boolean; small?: boolean }) {
  const tone = healthTone(score, override);
  return (
    <div
      className="flex items-center gap-2"
      title={
        override
          ? "Critical safety override: health is capped because a critical safety check failed."
          : "Weighted 7-component health score from the latest test run."
      }
    >
      <span className={`font-mono tabular-nums font-semibold ${small ? "text-xs" : "text-sm"} ${tone.className}`}>
        {Number.isFinite(score) ? Math.round(score * 10) / 10 : 0}
        <span className="text-muted-foreground font-normal">/100</span>
      </span>
      {!small && <span className={`text-xs ${tone.className}`}>{tone.label}</span>}
    </div>
  );
}

type TestingQuickFilter =
  | "all"
  | "failed"
  | "blocked"
  | "testing"
  | "untested"
  | "paper_approved"
  | "live_approved"
  | "bugs";

function matchesQuickFilter(row: StrategyOverviewRow, filter: TestingQuickFilter): boolean {
  if (filter === "all") return true;
  if (filter === "failed") return row.counts.failed > 0 || row.criticalSafetyOverride;
  if (filter === "blocked") return row.releaseStatus === "BLOCKED" || row.emergencyStopped;
  if (filter === "testing") return row.releaseStatus === "TESTING" || !row.latestRunId;
  if (filter === "untested") return !row.latestRunId;
  if (filter === "paper_approved") {
    return row.releaseStatus === "PAPER_APPROVED" || row.releaseStatus === "LIVE_APPROVED";
  }
  if (filter === "live_approved") return row.releaseStatus === "LIVE_APPROVED";
  if (filter === "bugs") return row.openBugs > 0;
  return true;
}

const QUICK_FILTER_CHIPS: Array<{ value: TestingQuickFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "failed", label: "Failed tests" },
  { value: "blocked", label: "Blocked" },
  { value: "untested", label: "Untested" },
  { value: "testing", label: "Testing" },
  { value: "bugs", label: "Open bugs" },
  { value: "paper_approved", label: "Approved" },
];

export default function StrategyTestingMasterPage() {
  const { addToast } = useToast();
  const { hasAccess, user } = useAuth();
  const canWrite = hasAccess("trader");
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<TestingQuickFilter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [concurrency, setConcurrency] = useState(3);

  const overviewQuery = useQuery({
    ...testingOverviewQueryOptions,
    refetchInterval: 15000,
    // Sprint 4: never refetch on a timer while the tab is hidden.
    refetchIntervalInBackground: false,
  });
  const data: TestingOverview | undefined = overviewQuery.data;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["strategy-testing-overview"] });
    void queryClient.invalidateQueries({ queryKey: ["strategy-testing-dashboard"] });
  };

  const errText = (err: unknown) => (err instanceof Error ? err.message : "Unknown error");

  const testAll = useMutation({
    mutationFn: () => StrategyTestingService.testAllStrategies({ concurrency }),
    onMutate: () => setBusy("test-all"),
    onSuccess: (res) => {
      addToast({ type: res.failed > 0 ? "warning" : "success", title: "Test All complete", message: `${res.succeeded}/${res.total} strategies tested (concurrency ${res.concurrency})` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Test All failed", message: errText(err) }),
    onSettled: () => setBusy(null),
  });

  const morningAll = useMutation({
    mutationFn: () => StrategyTestingService.morningChecks({}),
    onMutate: () => setBusy("morning-all"),
    onSuccess: (res) => {
      addToast({ type: res.failed > 0 ? "warning" : "success", title: "Morning checks complete", message: `${res.passed} passed · ${res.failed} failed of ${res.total}` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Morning checks failed", message: errText(err) }),
    onSettled: () => setBusy(null),
  });

  const emergencyAll = useMutation({
    mutationFn: (reason: string) => StrategyTestingService.emergencyStopAll({ reason }),
    onMutate: () => setBusy("emergency-all"),
    onSuccess: (res) => {
      addToast({ type: "warning", title: "EMERGENCY STOP", message: `${res.stopped}/${res.requested} strategies frozen and set BLOCKED` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Emergency stop failed", message: errText(err) }),
    onSettled: () => setBusy(null),
  });

  const rowTest = useMutation({
    mutationFn: (strategyId: string) => StrategyTestingService.testAll(strategyId),
    onSuccess: (res) => {
      addToast({ type: res.summary.failedTests > 0 ? "warning" : "success", title: "Strategy tested", message: `${res.summary.passedTests}/${res.summary.totalTests} passed · health ${res.summary.healthScore}/100 · ${releaseLabel(res.summary.releaseStatus)}` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Test failed", message: errText(err) }),
  });

  const rowMorning = useMutation({
    mutationFn: (strategyId: string) => StrategyTestingService.morningCheck(strategyId),
    onSuccess: (res) => {
      addToast({ type: res.status === "PASSED" ? "success" : "warning", title: "Morning health check", message: `${res.passedCount}/${res.totalCount} passed · activation ${res.activationAllowed ? "allowed" : "blocked"}` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Morning check failed", message: errText(err) }),
  });

  const rowEmergency = useMutation({
    mutationFn: ({ strategyId, reset }: { strategyId: string; reset?: boolean }) =>
      reset ? StrategyTestingService.emergencyReset(strategyId) : StrategyTestingService.emergencyStop(strategyId, "Master Control emergency stop"),
    onSuccess: (_res, vars) => {
      addToast({ type: "warning", title: vars.reset ? "Emergency stop cleared" : "Emergency stop engaged" });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Emergency action failed", message: errText(err) }),
  });

  const strategiesList = data?.strategies ?? [];

  const filterCounts = useMemo(() => {
    const counts: Record<TestingQuickFilter, number> = {
      all: strategiesList.length,
      failed: 0,
      blocked: 0,
      testing: 0,
      untested: 0,
      paper_approved: 0,
      live_approved: 0,
      bugs: 0,
    };
    for (const row of strategiesList) {
      for (const key of Object.keys(counts) as TestingQuickFilter[]) {
        if (key !== "all" && matchesQuickFilter(row, key)) counts[key] += 1;
      }
    }
    return counts;
  }, [strategiesList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return strategiesList.filter((s) => {
      if (!matchesQuickFilter(s, quickFilter)) return false;
      if (!q) return true;
      return `${s.name} ${s.family ?? ""} ${s.releaseStatus} ${s.strategyId}`.toLowerCase().includes(q);
    });
  }, [strategiesList, search, quickFilter]);

  const totals = data?.totals;
  const kpis = [
    { label: "Strategies", value: totals?.strategies ?? 0, sub: `${totals?.tested ?? 0} tested`, icon: <ListChecks className="h-4 w-4" />, tone: "text-foreground", filter: "all" as TestingQuickFilter },
    { label: "Average Health", value: `${totals?.averageHealth ?? 0}/100`, sub: "Weighted 7-component score", icon: <Gauge className="h-4 w-4" />, tone: "text-primary", filter: "all" as TestingQuickFilter },
    { label: "Failed Strategies", value: totals?.failedStrategies ?? 0, sub: `${totals?.openCriticalBugs ?? 0} critical bugs`, icon: <AlertTriangle className="h-4 w-4" />, tone: (totals?.failedStrategies ?? 0) > 0 ? "text-market-bearish" : "text-market-bullish", filter: "failed" as TestingQuickFilter },
    { label: "Blocked", value: totals?.blocked ?? 0, sub: `${totals?.emergencyStopped ?? 0} emergency stopped`, icon: <ShieldAlert className="h-4 w-4" />, tone: (totals?.blocked ?? 0) > 0 ? "text-market-bearish" : "text-foreground", filter: "blocked" as TestingQuickFilter },
    { label: "Testing", value: totals?.testing ?? 0, sub: `${totals?.notTested ?? 0} not tested`, icon: <Timer className="h-4 w-4" />, tone: "text-accent", filter: "testing" as TestingQuickFilter },
    { label: "Validation approved", value: totals?.paperApproved ?? 0, sub: "PAPER stage recorded (not run in SF)", icon: <ShieldCheck className="h-4 w-4" />, tone: "text-primary", filter: "paper_approved" as TestingQuickFilter },
    { label: "Live Approved", value: totals?.liveApproved ?? 0, sub: "All release gates signed", icon: <CheckCircle2 className="h-4 w-4" />, tone: "text-market-bullish", filter: "live_approved" as TestingQuickFilter },
    { label: "Open Bugs", value: totals?.openBugs ?? 0, sub: `${totals?.openCriticalBugs ?? 0} critical`, icon: <Bug className="h-4 w-4" />, tone: (totals?.openBugs ?? 0) > 0 ? "text-market-bearish" : "text-foreground", filter: "bugs" as TestingQuickFilter },
  ];

  const reportCentre = data?.masterControl.reports ?? data?.recentReports ?? [];
  const openBugs = data?.masterControl.openBugs ?? data?.bugs ?? [];

  return (
    <AppShell>
      <AnimatedPage>
        <StaggerContainer>
          <StaggerItem>
            <PageHeader
              helpTopic="strategy-testing"
              title="Strategy Testing & Safety — Master Control"
              subtitle="Create once. Test completely. Approve carefully. Monitor daily. Record everything."
              meta={
                <span className="font-mono tabular-nums">
                  {data ? `${data.totals.strategies} strategies · ${data.totals.openBugs} open bugs · updated ${formatWhen(data.generatedAt)}` : "Loading overview…"}
                </span>
              }
              actions={
                <Button size="sm" variant="outline" onClick={() => void overviewQuery.refetch()} disabled={overviewQuery.isFetching}>
                  <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${overviewQuery.isFetching ? "animate-spin" : ""}`} /> Refresh
                </Button>
              }
            />
          </StaggerItem>

          {overviewQuery.isError && (
            <StaggerItem>
              <Card
                className="flex flex-wrap items-center justify-between gap-2 border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
                role="alert"
              >
                <span>Failed to load overview: {errText(overviewQuery.error)}</span>
                <Button size="sm" variant="outline" onClick={() => void overviewQuery.refetch()}>
                  Retry
                </Button>
              </Card>
            </StaggerItem>
          )}

          <StaggerItem>
            <div className="kpi-strip kpi-strip--dense" data-testid="testing-kpi-strip">
              {kpis.map((k) => (
                <Card
                  key={k.label}
                  className={`kpi-tile cursor-pointer text-left transition-colors hover:border-primary/50 ${
                    quickFilter === k.filter ? "ring-1 ring-primary/50" : ""
                  }`}
                  data-testid="testing-kpi-tile"
                  role="button"
                  tabIndex={0}
                  aria-pressed={quickFilter === k.filter}
                  aria-label={`Filter strategy table by ${k.label}`}
                  onClick={() => setQuickFilter(k.filter)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setQuickFilter(k.filter);
                    }
                  }}
                >
                  <div className="kpi-tile__label">
                    <span>{k.label}</span>
                    {k.icon}
                  </div>
                  <p className={`kpi-tile__value ${k.tone}`}>{k.value}</p>
                  <p className="kpi-tile__sub">{k.sub}</p>
                </Card>
              ))}
            </div>
          </StaggerItem>

          <StaggerItem>
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Master Control
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Test All · Morning Check All · Failed Strategies · Loop Detection · Bug Monitor · Report Centre · Approval Centre · Emergency Stop
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    Parallel
                    <Input
                      type="number"
                      min={1}
                      max={5}
                      value={concurrency}
                      onChange={(e) => setConcurrency(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                      className="h-8 w-16 text-xs"
                    />
                  </label>
                  <Button
                    size="sm"
                    onClick={() => testAll.mutate()}
                    disabled={!canWrite || busy !== null}
                    title={!canWrite ? "Requires trader or admin" : "Run the full test suite for every strategy"}
                  >
                    {busy === "test-all" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />} Test All
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => morningAll.mutate()}
                    disabled={!canWrite || busy !== null}
                    title={!canWrite ? "Requires trader or admin" : "Run morning health checks for every strategy"}
                  >
                    {busy === "morning-all" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ListChecks className="mr-1.5 h-3.5 w-3.5" />} Morning Check All
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={!canWrite || busy !== null}
                    title={!canWrite ? "Requires trader or admin" : "Freeze ALL strategies and set release status BLOCKED"}
                    onClick={() => {
                      if (typeof window !== "undefined" && window.confirm("EMERGENCY STOP: freeze ALL strategies and set release status BLOCKED?")) {
                        emergencyAll.mutate("Master Control emergency stop");
                      }
                    }}
                  >
                    {busy === "emergency-all" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Square className="mr-1.5 h-3.5 w-3.5" />} Emergency Stop
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/40 pt-2 text-meta">
                <span className="text-muted-foreground">Jump to:</span>
                {[
                  { href: "#approval-centre", label: "Approval Centre" },
                  { href: "#testing-health-table", label: "Strategy table" },
                  { href: "#bug-monitor", label: "Bug monitor" },
                  { href: "#report-centre", label: "Report centre" },
                ].map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="rounded-md border border-border/60 px-2 py-0.5 text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
              {!canWrite && <p className="mt-2 text-xs text-muted-foreground">Read-only role ({user?.role ?? "viewer"}): test, morning check and emergency actions require trader or admin.</p>}
            </Card>
          </StaggerItem>

          <StaggerItem>
            <div id="approval-centre">
              <ApprovalCentre strategies={data?.strategies ?? []} />
            </div>
          </StaggerItem>

          <StaggerItem>
            <div className="grid gap-3 lg:grid-cols-2">
              <Card className="p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  <AlertTriangle className="h-3.5 w-3.5 text-market-bearish" /> Failed Strategies ({data?.masterControl.failedStrategies.length ?? 0})
                </h3>
                {(data?.masterControl.failedStrategies.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground">No failed or blocked strategies in the latest runs.</p>
                ) : (
                  <div className="space-y-1">
                    {data!.masterControl.failedStrategies.map((f: any) => (
                      <Link key={f.strategyId} href={`/testing/${f.strategyId}`} className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-[hsl(var(--surface-hover))]">
                        <span className="truncate font-medium">{f.name}</span>
                        <span className="flex shrink-0 items-center gap-2 font-mono text-xs">
                          <span className="text-market-bearish">failed {f.failed}</span>
                          <Badge variant={releaseBadgeVariant(f.releaseStatus)} size="sm">{releaseLabel(f.releaseStatus)}</Badge>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
              <Card className="p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  <ShieldAlert className="h-3.5 w-3.5 text-accent" /> Loop Detection ({data?.masterControl.loopAnomalies.length ?? 0})
                </h3>
                {(data?.loopDetection.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground">No loop-prevention results recorded yet.</p>
                ) : (
                  <div className="space-y-1">
                    {data!.loopDetection.slice(0, 8).map((l) => (
                      <Link key={l.strategyId} href={`/testing/${l.strategyId}`} className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-[hsl(var(--surface-hover))]">
                        <span className="truncate font-medium">{l.name}</span>
                        <span className={l.loopPreventionPassed && l.abnormalSignals.length === 0 ? "text-market-bullish" : "text-market-bearish"}>
                          {l.loopPreventionPassed && l.abnormalSignals.length === 0 ? "Controlled" : l.abnormalSignals.join(", ") || "Not verified"}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </StaggerItem>

          <StaggerItem>
            <Card id="testing-health-table" className="scroll-mt-[calc(var(--header-h)+var(--content-py))] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Strategy Health, Testing &amp; Release Status</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <Input placeholder="Search strategy…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-8 w-64 text-xs" />
                  <Button size="sm" variant="outline" onClick={() => void overviewQuery.refetch()} disabled={overviewQuery.isFetching} title="Re-run the overview query">
                    <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${overviewQuery.isFetching ? "animate-spin" : ""}`} />
                    Refresh
                  </Button>
                </div>
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
                {QUICK_FILTER_CHIPS.map((chip) => (
                  <button
                    key={chip.value}
                    type="button"
                    onClick={() => setQuickFilter(chip.value)}
                    aria-pressed={quickFilter === chip.value}
                    data-testid={`testing-filter-${chip.value}`}
                    className={
                      quickFilter === chip.value
                        ? "inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 text-meta font-medium text-primary"
                        : "inline-flex items-center gap-1 rounded-full border border-border/60 px-2.5 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
                    }
                  >
                    {chip.label}
                    <span className="font-mono tabular-nums opacity-80">{filterCounts[chip.value]}</span>
                  </button>
                ))}
                {(quickFilter !== "all" || search.trim()) && (
                  <button
                    type="button"
                    onClick={() => { setQuickFilter("all"); setSearch(""); }}
                    className="text-meta text-primary hover:underline"
                  >
                    Clear filter
                  </button>
                )}
                <span className="ml-auto text-meta text-muted-foreground">
                  {filtered.length} of {strategiesList.length} shown
                </span>
              </div>
              <div
                className="overflow-auto"
                tabIndex={0}
                aria-label="Strategy testing and release status table"
                data-testid="testing-table-scroll"
                data-table-scroll="viewport"
                style={{ maxHeight: "max(480px, calc(100dvh - 460px))" }}
              >
                <table className="w-full min-w-[1020px] text-left text-sm">
                  <thead className="sticky top-0 z-[var(--z-sticky)] bg-card">
                    <tr className="border-b border-border/50 text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="sticky left-0 z-[calc(var(--z-sticky)+1)] bg-card py-2 pr-2 shadow-[inset_-1px_0_0_hsl(var(--border))]">Strategy</th>
                      <th className="py-2 pr-2">Health</th>
                      <th className="py-2 pr-2">Release</th>
                      <th className="py-2 pr-2">Tests</th>
                      <th className="py-2 pr-2">Modules</th>
                      <th className="py-2 pr-2">Daily Check</th>
                      <th className="py-2 pr-2">Bugs</th>
                      <th className="py-2 pr-2">Latest Run</th>
                      <th className="py-2 pr-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewQuery.isLoading && (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-muted-foreground">
                          <Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden="true" />
                          Loading strategy testing status…
                        </td>
                      </tr>
                    )}
                    {!overviewQuery.isLoading && filtered.map((s: StrategyOverviewRow) => (
                      <tr key={s.strategyId} className="border-b border-border/20 align-top hover:bg-[hsl(var(--surface-hover))]">
                        <td className="sticky left-0 z-[1] bg-card py-2 pr-2 shadow-[inset_-1px_0_0_hsl(var(--border))]">
                          <Link href={`/testing/${s.strategyId}`} className="font-medium text-primary hover:underline">{s.name}</Link>
                          <p className="text-xs text-muted-foreground">{s.family ?? "—"} · v{s.version} · {s.folder}</p>
                          {s.emergencyStopped && <Badge variant="destructive" size="sm" className="mt-1">EMERGENCY STOPPED</Badge>}
                        </td>
                        <td className="py-2 pr-2">
                          <HealthScore score={s.healthScore} override={s.criticalSafetyOverride} />
                          {s.criticalSafetyOverride && (
                            <p className="text-xs text-market-bearish" title="Critical safety override caps health regardless of other scores">
                              critical override
                            </p>
                          )}
                        </td>
                        <td className="py-2 pr-2">
                          <Badge variant={releaseBadgeVariant(s.releaseStatus)} size="sm">{releaseLabel(s.releaseStatus)}</Badge>
                          {!s.latestRunId && <p className="mt-1 text-xs text-muted-foreground">not tested</p>}
                        </td>
                        <td className="py-2 pr-2 font-mono text-sm tabular-nums">
                          <span className="text-market-bullish">{s.counts.passed}</span> / <span className={s.counts.failed > 0 ? "text-market-bearish" : ""}>{s.counts.failed}</span> / {s.counts.total}
                          <p className="text-meta text-muted-foreground">pass / fail / total</p>
                        </td>
                        <td className="py-2 pr-2">
                          <div className="flex flex-wrap gap-1">
                            {s.modules.map((m) => (
                              <span key={m.module} title={`${m.label}: ${m.passed}/${m.total} (${m.percentage}%)`} className={`rounded px-1 py-0.5 font-mono text-xs ${m.percentage === 100 ? "bg-market-bullish/10 text-market-bullish" : m.failed > 0 ? "bg-market-bearish/10 text-market-bearish" : "bg-muted text-muted-foreground"}`}>
                                {m.module.slice(0, 4)} {m.percentage}%
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2 pr-2">
                          {s.dailyCheck ? (
                            <span className={s.dailyCheck.status === "PASSED" ? "text-market-bullish" : "text-market-bearish"}>
                              {s.dailyCheck.passedCount}/{s.dailyCheck.totalCount} {s.dailyCheck.status}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">not run</span>
                          )}
                        </td>
                        <td className="py-2 pr-2 font-mono">{s.openBugs > 0 ? <span className="text-market-bearish">{s.openBugs} open</span> : <span className="text-muted-foreground">0</span>}</td>
                        <td className="py-2 pr-2 text-xs text-muted-foreground">
                          {formatWhen(s.latestRunAt)}
                          {s.latestScope && <p className="font-mono text-xs">{s.latestScope}</p>}
                        </td>
                        <td className="py-2 pr-2">
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button size="sm" variant="outline" aria-label={`Run all tests for ${s.name}`} onClick={() => rowTest.mutate(s.strategyId)} disabled={!canWrite} title={!canWrite ? "Requires trader or admin" : "One-Click Test All"}>
                              <Play className="h-3 w-3" />
                            </Button>
                            <Button size="sm" variant="outline" aria-label={`Morning health check for ${s.name}`} onClick={() => rowMorning.mutate(s.strategyId)} disabled={!canWrite} title={!canWrite ? "Requires trader or admin" : "Morning health check"}>
                              <ListChecks className="h-3 w-3" />
                            </Button>
                            {s.emergencyStopped ? (
                              <Button size="sm" variant="outline" aria-label={`Reset emergency stop for ${s.name}`} onClick={() => rowEmergency.mutate({ strategyId: s.strategyId, reset: true })} disabled={!canWrite} title={!canWrite ? "Requires trader or admin" : "Reset emergency stop"}>
                                <RefreshCw className="h-3 w-3" />
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={!canWrite}
                                aria-label={`Emergency stop for ${s.name}`}
                                title={!canWrite ? "Requires trader or admin" : "Emergency stop"}
                                onClick={() => {
                                  if (typeof window !== "undefined" && window.confirm(`EMERGENCY STOP ${s.name}?`)) rowEmergency.mutate({ strategyId: s.strategyId });
                                }}
                              >
                                <Square className="h-3 w-3" />
                              </Button>
                            )}
                            <Link href={`/testing/${s.strategyId}`} className="inline-flex items-center rounded-md border border-border px-2 py-1 text-xs hover:bg-muted">
                              Open
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filtered.length === 0 && !overviewQuery.isLoading && (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-muted-foreground">
                          <p>No strategies match this filter.</p>
                          {(quickFilter !== "all" || search.trim()) ? (
                            <button
                              type="button"
                              onClick={() => { setQuickFilter("all"); setSearch(""); }}
                              className="mt-1 text-primary hover:underline"
                            >
                              Clear filter
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </StaggerItem>

          <StaggerItem>
            <div className="grid gap-3 lg:grid-cols-2">
              <Card id="bug-monitor" className="scroll-mt-[calc(var(--header-h)+var(--content-py))] p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  <Bug className="h-3.5 w-3.5" /> Bug Monitor ({openBugs.length} open)
                </h3>
                {openBugs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No open bugs recorded.</p>
                ) : (
                  <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {openBugs.slice(0, 25).map((b) => (
                      <Link key={b.id} href={`/testing/${b.strategyId}`} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-[hsl(var(--surface-hover))]">
                        <span className="truncate">{b.title}</span>
                        <Badge variant={b.severity === "CRITICAL" ? "destructive" : b.severity === "HIGH" ? "warning" : "neutral"} size="sm">{b.severity}</Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>

              <Card id="report-centre" className="scroll-mt-[calc(var(--header-h)+var(--content-py))] p-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  <FileText className="h-3.5 w-3.5" /> Report Centre ({reportCentre.length})
                </h3>
                {reportCentre.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No first-time test reports generated yet. Run Test All for a strategy.</p>
                ) : (
                  <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {reportCentre.slice(0, 25).map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-[hsl(var(--surface-hover))]">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{r.fileName}</p>
                          <p className="text-xs text-muted-foreground">{r.reportVersion} · {r.format} · {formatWhen(r.generatedAt)}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Download ${r.fileName}`}
                          title={`Download ${r.fileName}`}
                          onClick={() => {
                            void triggerReportDownload(r).catch((err) => addToast({ type: "error", title: "Download failed", message: errText(err) }));
                          }}
                        >
                          <Download className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </StaggerItem>

        </StaggerContainer>
      </AnimatedPage>
    </AppShell>
  );
}
