"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader, PageInfo } from "@/components/layout";
import { Badge, Button, Card, Input, Label, Select, useToast } from "@/components/ui";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { useAuth } from "@/lib/auth-context";
import {
  StrategyTestingService,
  type BugRow,
  type SafetyConfigRow,
  type StrategyTestingDashboard,
  
} from "@/api/strategy-testing";
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  XCircle,
} from "lucide-react";
import { formatWhen, healthTone, releaseBadgeVariant, releaseLabel, triggerReportDownload } from "@/lib/strategy-testing-ui";

const SAFETY_FIELDS: Array<{ key: keyof SafetyConfigRow; label: string; type: "number" | "text" | "boolean"; hint?: string }> = [
  { key: "maxOpenPositions", label: "Max open positions", type: "number" },
  { key: "maxEntries", label: "Max entries", type: "number" },
  { key: "maxOrdersPerDay", label: "Max orders / day", type: "number" },
  { key: "maxQuantity", label: "Max quantity", type: "number" },
  { key: "maxLossAmount", label: "Max loss (INR)", type: "number" },
  { key: "maxRetries", label: "Max retries", type: "number" },
  { key: "cooldownSeconds", label: "Cooldown (seconds)", type: "number" },
  { key: "entryWindowStart", label: "Entry window start (HH:MM)", type: "text" },
  { key: "entryWindowEnd", label: "Entry window end (HH:MM)", type: "text" },
  { key: "exitDeadline", label: "Exit deadline (HH:MM)", type: "text" },
  { key: "maxDataAgeSeconds", label: "Max data age (seconds)", type: "number" },
  { key: "maxOrderFrequencyPerMinute", label: "Max order frequency / min", type: "number" },
  { key: "circuitBreakerThreshold", label: "Circuit breaker threshold", type: "number" },
  { key: "duplicateProtection", label: "Duplicate protection", type: "boolean" },
];

function moduleLabel(module: string): string {
  return ({
    CONFIGURATION: "Configuration validation",
    FUNCTIONAL: "Functional testing",
    SCENARIO: "Scenario testing",
    LOOP_PREVENTION: "Loop prevention",
    STRESS_REGRESSION: "Stress, regression & integration",
    DOCUMENTATION: "Documentation & approval",
  } as Record<string, string>)[module] ?? module;
}

function statusIcon(status: string) {
  if (status === "PASS") return <CheckCircle2 className="h-3.5 w-3.5 text-market-bullish" />;
  if (status === "FAIL") return <XCircle className="h-3.5 w-3.5 text-market-bearish" />;
  return <AlertTriangle className="h-3.5 w-3.5 text-accent" />;
}

export default function StrategyTestingDashboardPage() {
  const params = useParams<{ id: string }>();
  const strategyId = Array.isArray(params?.id) ? params.id[0] : String(params?.id ?? "");
  const { addToast } = useToast();
  const { user, hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const isAdmin = user?.role === "admin";
  const isAnalyst = user?.role === "analyst";
  const isTrader = user?.role === "trader";
  // Release approval actions have exact-role checks in StrategyTestingService
  // (DEVELOPER_SIGN_OFF/PAPER_APPROVE/REVOKE: admin or trader; QA: admin or analyst;
  // LIVE_APPROVE: admin). Keep the UI aligned with the server checks.
  const canReleaseOperate = isAdmin || isTrader;
  const queryClient = useQueryClient();
  const [safetyForm, setSafetyForm] = useState<Record<string, any>>({});
  const [bugTitle, setBugTitle] = useState("");
  const [bugSeverity, setBugSeverity] = useState("HIGH");
  const [bugDescription, setBugDescription] = useState("");
  const [approvalNotes, setApprovalNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const dashQuery = useQuery({
    queryKey: ["strategy-testing-dashboard", strategyId],
    queryFn: () => StrategyTestingService.dashboard(strategyId),
    enabled: Boolean(strategyId),
    refetchInterval: 15000,
    // Sprint 4: never refetch on a timer while the tab is hidden.
    refetchIntervalInBackground: false,
  });
  const data: StrategyTestingDashboard | undefined = dashQuery.data;

  useEffect(() => {
    if (data?.safetyConfig) setSafetyForm({ ...data.safetyConfig });
  }, [data?.safetyConfig]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["strategy-testing-dashboard", strategyId] });
    void queryClient.invalidateQueries({ queryKey: ["strategy-testing-overview"] });
  };
  const errText = (err: any) => {
    const blockers = err?.data?.blockers ?? err?.response?.data?.blockers;
    const base = err?.data?.message || err?.message || "Unknown error";
    return Array.isArray(blockers) && blockers.length > 0 ? `${base}: ${blockers.join("; ")}` : base;
  };

  const testAll = useMutation({
    mutationFn: () => StrategyTestingService.testAll(strategyId),
    onMutate: () => setBusy("test-all"),
    onSuccess: (res) => {
      addToast({ type: res.summary.failedTests > 0 ? "warning" : "success", title: "One-Click Test All complete", message: `${res.summary.passedTests}/${res.summary.totalTests} passed · health ${res.summary.healthScore}/100 · ${releaseLabel(res.summary.releaseStatus)}` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Test All failed", message: errText(err) }),
    onSettled: () => setBusy(null),
  });

  const morningCheck = useMutation({
    mutationFn: () => StrategyTestingService.morningCheck(strategyId),
    onMutate: () => setBusy("morning"),
    onSuccess: (res) => {
      addToast({ type: res.status === "PASSED" ? "success" : "warning", title: "Morning health check", message: `${res.passedCount}/${res.totalCount} passed · critical failed ${res.criticalFailedCount} · activation ${res.activationAllowed ? "allowed" : "blocked"}` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Morning check failed", message: errText(err) }),
    onSettled: () => setBusy(null),
  });

  const saveSafety = useMutation({
    mutationFn: () => {
      const payload: Record<string, any> = { ...safetyForm };
      for (const f of SAFETY_FIELDS) {
        if (f.type === "number") payload[f.key] = Number(payload[f.key]);
        if (f.type === "boolean") payload[f.key] = Boolean(payload[f.key]);
      }
      delete payload.strategyId;
      delete payload.emergencyStopped;
      delete payload.emergencyReason;
      delete payload.emergencyBy;
      delete payload.emergencyAt;
      delete payload.updatedBy;
      delete payload.updatedAt;
      delete payload.updatedAt;
      return StrategyTestingService.updateSafetyConfig(strategyId, payload);
    },
    onSuccess: () => {
      addToast({ type: "success", title: "Safety configuration saved", message: "Individual safety limits updated; affected safety regression triggered." });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Safety config rejected", message: errText(err) }),
  });

  const emergency = useMutation({
    mutationFn: (reset?: boolean) => reset ? StrategyTestingService.emergencyReset(strategyId) : StrategyTestingService.emergencyStop(strategyId, "Dashboard emergency stop"),
    onSuccess: (_r, reset) => {
      addToast({ type: "warning", title: reset ? "Emergency stop cleared" : "EMERGENCY STOP engaged" });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Emergency action failed", message: errText(err) }),
  });

  const approval = useMutation({
    mutationFn: (action: string) => StrategyTestingService.approvalAction(strategyId, action, approvalNotes || undefined),
    onMutate: (action) => setBusy(`approval-${action}`),
    onSuccess: (res, action) => {
      addToast({ type: res.releaseStatus === "BLOCKED" ? "warning" : "success", title: "Approval recorded", message: `${action.replace(/_/g, " ")} recorded. Release status: ${releaseLabel(res.releaseStatus)}` });
      invalidate();
    },
    onError: (err, action) => addToast({ type: "error", title: `${action.replace(/_/g, " ")} blocked`, message: errText(err) }),
    onSettled: () => setBusy(null),
  });

  const createBug = useMutation({
    mutationFn: () => StrategyTestingService.createBug(strategyId, { title: bugTitle, severity: bugSeverity, description: bugDescription }),
    onSuccess: () => {
      addToast({ type: "success", title: "Bug recorded" });
      setBugTitle("");
      setBugDescription("");
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Could not create bug", message: errText(err) }),
  });

  const resolveBug = useMutation({
    mutationFn: (bug: BugRow) => StrategyTestingService.resolveBug(bug.id, "Fixed and verified by automatic regression run"),
    onSuccess: (res) => {
      addToast({ type: "success", title: "Bug resolved after passing retest", message: `Verified in run ${res.verificationRun?.runId ?? ""}` });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Bug remains OPEN — retest failed", message: errText(err) }),
  });

  const reportsMut = useMutation({
    mutationFn: () => StrategyTestingService.regenerateReports(strategyId),
    onSuccess: () => {
      addToast({ type: "success", title: "New immutable report version generated" });
      invalidate();
    },
    onError: (err) => addToast({ type: "error", title: "Report generation failed", message: errText(err) }),
  });

  const latest = data?.latestRun;
  const testCases = latest?.testCases ?? [];
  const failedCases = testCases.filter((c) => c.status === "FAIL");
  const modules = latest?.moduleSummary ?? [];
  const safetyResult = (latest?.safetyResult ?? {}) as Record<string, any>;
  const safetyFlags = Object.entries(safetyResult).filter(([k, v]) => k !== "details" && typeof v === "boolean") as Array<[string, boolean]>;
  const reportsSorted = useMemo(() => [...(data?.reports ?? [])].sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime()), [data?.reports]);
  const latestPdf = reportsSorted.find((r) => r.format === "PDF");
  const latestMd = reportsSorted.find((r) => r.format === "MD");
  const approvalRow = data?.approval;
  const sameAsDev = Boolean(
    approvalRow?.developerSignoffBy && (
      (user?.email && approvalRow.developerSignoffBy.toLowerCase() === user.email.toLowerCase()) ||
      (user?.id && approvalRow.developerSignoffBy === user.id)
    ),
  );
  const health = latest?.health;
  const displayHealthScore = data?.currentHealthScore ?? latest?.healthScore ?? 0;
  const displayHealthOverride = data?.currentHealthOverride ?? Boolean(latest?.criticalSafetyOverride);
  const tone = healthTone(displayHealthScore, displayHealthOverride);

  if (!strategyId) {
    return <AppShell><div className="p-6 text-sm text-destructive">Missing strategy id</div></AppShell>;
  }

  return (
    <AppShell>
      <AnimatedPage>
        <StaggerContainer>
          <StaggerItem>
            <div className="mb-2 text-xs text-muted-foreground">
              <Link href="/testing" className="text-primary hover:underline">← Strategy Testing & Safety Master Control</Link>
            </div>
            <PageHeader
              sticky
              helpTopic="strategy-testing-detail"
              title={data ? `${data.strategy.name} — Strategy Testing Dashboard` : "Strategy Testing Dashboard"}
              subtitle="Test results, health score, release approvals, open bugs, morning checks and reports for this strategy."
              meta={
                data ? (
                  <>
                    <span className="font-mono text-xs">{data.strategy.family ?? "—"} · {data.strategy.id} · v{data.strategy.version} · {data.strategy.enabledLegs}/{data.strategy.legsCount} legs · {data.strategy.folder}</span>
                    <Badge variant={releaseBadgeVariant(data.releaseStatus)} size="sm">{releaseLabel(data.releaseStatus)}</Badge>
                    {data.safetyConfig.emergencyStopped && <Badge variant="destructive" size="sm">EMERGENCY STOPPED</Badge>}
                    {!data.latestConfigHashMatches && data.latestRun && <Badge variant="warning" size="sm">CONFIG CHANGED — RETEST REQUIRED</Badge>}
                    <span className="font-mono text-xs">config {String(data.configHash).slice(0, 12)}…</span>
                  </>
                ) : undefined
              }
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => void dashQuery.refetch()} disabled={dashQuery.isFetching}>
                    <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${dashQuery.isFetching ? "animate-spin" : ""}`} /> Refresh
                  </Button>
                  <Button size="sm" onClick={() => testAll.mutate()} disabled={!canWrite || busy !== null} title="Run all six testing stages for this strategy">
                    {busy === "test-all" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />} One-Click Test All
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => morningCheck.mutate()} disabled={!canWrite || busy !== null}>
                    {busy === "morning" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />} Run Morning Check
                  </Button>
                  {latestPdf && (
                    <Button size="sm" variant="outline" onClick={() => void triggerReportDownload(latestPdf).catch((e) => addToast({ type: "error", title: "Download failed", message: errText(e) }))}>
                      <Download className="mr-1.5 h-3.5 w-3.5" /> PDF
                    </Button>
                  )}
                  {latestMd && (
                    <Button size="sm" variant="outline" onClick={() => void triggerReportDownload(latestMd).catch((e) => addToast({ type: "error", title: "Download failed", message: errText(e) }))}>
                      <Download className="mr-1.5 h-3.5 w-3.5" /> Markdown
                    </Button>
                  )}
                  {data?.safetyConfig.emergencyStopped ? (
                    <Button size="sm" variant="outline" onClick={() => emergency.mutate(true)} disabled={!canWrite}>Reset emergency stop</Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!canWrite}
                      onClick={() => {
                        if (typeof window !== "undefined" && window.confirm("EMERGENCY STOP this strategy? It will be frozen and set BLOCKED.")) emergency.mutate(false);
                      }}
                    >
                      <Square className="mr-1.5 h-3.5 w-3.5" /> Emergency Stop
                    </Button>
                  )}
                </div>
              }
            />
          </StaggerItem>

          {dashQuery.isError && (
            <StaggerItem>
              <Card className="flex flex-wrap items-center justify-between gap-2 border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive" role="alert">
                <span>Failed to load testing dashboard: {errText(dashQuery.error)}</span>
                <Button size="sm" variant="outline" onClick={() => void dashQuery.refetch()}>
                  Retry
                </Button>
              </Card>
            </StaggerItem>
          )}

          <StaggerItem>
            <nav
              data-testid="testing-detail-nav"
              aria-label="On this page"
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/50 bg-card px-2 py-1.5 text-meta"
            >
              <span className="px-1 font-semibold text-muted-foreground">Jump to:</span>
              {[
                { href: "#td-overview", label: "Overview" },
                { href: "#td-approvals", label: "Approvals" },
                { href: "#td-morning", label: "Morning check" },
                { href: "#td-bugs", label: "Bugs" },
                { href: "#td-reports", label: "Reports" },
                { href: "#td-history", label: "History" },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="rounded px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </StaggerItem>

          {data && !data.latestConfigHashMatches && data.latestRun && (
            <StaggerItem>
              <Card
                data-testid="testing-config-hash-banner"
                className="flex flex-wrap items-center justify-between gap-3 border-accent/40 bg-accent/5 p-3"
              >
                <div className="text-sm">
                  <p className="font-medium text-accent">Configuration changed — retest required</p>
                  <p className="mt-0.5 text-meta text-muted-foreground">
                    The latest saved strategy configuration (hash v2) no longer matches the tested run. Run the full suite again before relying on approvals or health scores; earlier approvals are not inherited after logic or safety changes.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => testAll.mutate()}
                  disabled={!canWrite || busy !== null}
                  title={!canWrite ? "Requires trader or admin" : "Run all six testing stages for the current configuration"}
                >
                  {busy === "test-all" ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Run Test All for current config
                </Button>
              </Card>
            </StaggerItem>
          )}

          {data && latest && (
            <>
              <StaggerItem>
                <div id="td-overview" className="grid scroll-mt-[calc(var(--header-h)+6rem)] grid-cols-2 gap-3 md:grid-cols-6">
                  <Card className="p-3" title="Health is a weighted 7-component score. Critical safety failures or a failed daily check can cap it — approval gates remain separate.">
                    <p className="flex items-center gap-1 text-xs uppercase tracking-wider text-muted-foreground">
                      Health Score
                      <PageInfo
                        label="Why health can be capped"
                        description="Health is a weighted 7-component score across the six testing stages. Critical safety failures, open critical bugs, an active emergency stop or a failed daily check cap or override the displayed score — the strategy cannot be treated as approved while a cap applies."
                      />
                    </p>
                    <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${tone.className}`}>{Math.round(displayHealthScore * 10) / 10}<span className="text-xs text-muted-foreground font-normal">/100</span></p>
                    <p className={`text-xs ${tone.className}`}>{displayHealthOverride ? `Critical/daily safety override applied${latest.healthScore !== displayHealthScore ? ` (run score ${latest.healthScore})` : ""} — NOT APPROVED` : tone.label}</p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Tests passed</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-market-bullish">{latest.passedTests}</p>
                    <p className="text-xs text-muted-foreground">of {latest.totalTests} total</p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Tests failed</p>
                    <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${latest.failedTests > 0 ? "text-market-bearish" : "text-foreground"}`}>{latest.failedTests}</p>
                    <p className="text-xs text-muted-foreground">{latest.criticalFailures} critical</p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Pending tests</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-accent">{latest.pendingTests}</p>
                    <p className="text-xs text-muted-foreground">scope {latest.scope}</p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Open bugs</p>
                    <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${(data.openBugs?.length ?? 0) > 0 ? "text-market-bearish" : "text-foreground"}`}>{data.openBugs?.length ?? 0}</p>
                    <p className="text-xs text-muted-foreground">{data.openBugs?.filter((b) => b.severity === "CRITICAL").length ?? 0} critical</p>
                  </Card>
                  <Card className="p-3">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Latest / Previous</p>
                    <p className="mt-1 text-sm font-semibold">{releaseLabel(data.releaseStatus)}</p>
                    <p className="text-xs text-muted-foreground">latest run: {releaseLabel(latest.releaseStatus)} · {latest.healthScore}/100</p>
                    <p className="text-xs text-muted-foreground">previous: {data.previousRun ? `${releaseLabel(data.previousRun.releaseStatus)} · ${data.previousRun.healthScore}/100` : "none"}</p>
                    <p className="text-xs text-muted-foreground">latest: {formatWhen(latest.startedAt)}</p>
                  </Card>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid gap-3 lg:grid-cols-3">
                  <Card className="p-4 lg:col-span-2">
                    <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Testing modules — 6 stages</h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {modules.map((m) => (
                        <div key={m.module}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-medium">{moduleLabel(m.module)}</span>
                            <span className={`font-mono tabular-nums ${m.percentage === 100 ? "text-market-bullish" : m.failed > 0 ? "text-market-bearish" : "text-accent"}`}>{m.percentage}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div className={`h-full ${m.percentage === 100 ? "bg-market-bullish" : m.failed > 0 ? "bg-market-bearish" : "bg-accent"}`} style={{ width: `${m.percentage}%` }} />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{m.passed} passed · {m.failed} failed · {m.pending} pending of {m.total}</p>
                        </div>
                      ))}
                    </div>
                    {health?.breakdown && (
                      <div className="mt-4 border-t border-border/40 pt-3">
                        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Health score breakdown (weighted /100)</h3>
                        <div className="grid gap-1 sm:grid-cols-2">
                          {health.breakdown.map((b) => (
                            <div key={b.key} className="flex items-center justify-between text-xs">
                              <span className="text-muted-foreground">{b.label} (w{b.weight})</span>
                              <span className="font-mono tabular-nums">{b.earned.toFixed(1)} / {b.weight} · {b.percent}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </Card>

                  <Card className="p-4">
                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Loop Prevention & Execution Safety</h2>
                    <div className="grid gap-1">
                      {safetyFlags.map(([key, value]) => (
                        <div key={key} className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground">{key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}</span>
                          <span className={value ? "text-market-bullish" : "text-market-bearish"}>{value ? "Verified" : "FAILED"}</span>
                        </div>
                      ))}
                    </div>
                    {latest.metrics && (
                      <div className="mt-3 border-t border-border/40 pt-2 text-xs text-muted-foreground">
                        <p>Latency p99: {String((latest.metrics as any)?.executionLatencyMs?.p99 ?? "—")} ms · samples {String((latest.metrics as any)?.executionLatencyMs?.samples ?? "—")}</p>
                        <p>Broker probe: {String((latest.metrics as any)?.brokerProbeMode ?? "CONTROLLED_SIMULATION")}</p>
                        <p>Scenario count: {String((latest.metrics as any)?.scenarioCount ?? "—")} · Stress ticks: {String((latest.metrics as any)?.stressTicks ?? "—")}</p>
                      </div>
                    )}
                  </Card>
                </div>
              </StaggerItem>

              {data.eligibility.blockers.length > 0 && (
                <StaggerItem>
                  <Card className="border-accent/40 bg-accent/5 p-3">
                    <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold text-accent"><AlertTriangle className="h-3.5 w-3.5" /> Release blockers / eligibility</h3>
                    <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                      {data.eligibility.blockers.map((b, i) => <li key={i}>{b}</li>)}
                    </ul>
                  </Card>
                </StaggerItem>
              )}

              <StaggerItem>
                <Card id="td-approvals" className="scroll-mt-[calc(var(--header-h)+6rem)] p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      <ShieldCheck className="h-3.5 w-3.5" /> Release Approval System — Developer sign-off · Independent QA · Paper / Live approval
                    </h2>
                    <Link href="/testing#approval-centre" className="text-sm text-primary hover:underline">Approval Centre (all strategies) →</Link>
                  </div>
                  <div className="grid gap-2 text-xs md:grid-cols-2">
                    <div className="rounded-md border border-border/50 p-2">
                      <p><span className="text-muted-foreground">Developer sign-off:</span> {approvalRow?.developerSignoffBy ? <span className="text-market-bullish">Given — {approvalRow.developerSignoffBy} · {formatWhen(approvalRow.developerSignoffAt)}</span> : <span className="text-accent">PENDING</span>}</p>
                      <p><span className="text-muted-foreground">Independent QA approval:</span> {approvalRow?.qaApprovedBy ? <span className="text-market-bullish">Given — {approvalRow.qaApprovedBy} · {formatWhen(approvalRow.qaApprovedAt)}</span> : <span className="text-accent">PENDING</span>}</p>
                      <p><span className="text-muted-foreground">Validation stage (PAPER):</span> {approvalRow?.paperTradingVerifiedBy ? <span className="text-market-bullish">Given — {approvalRow.paperTradingVerifiedBy} · {formatWhen(approvalRow.paperTradingVerifiedAt)}</span> : <span className="text-accent">PENDING</span>}</p>
                      <p><span className="text-muted-foreground">Authorised release approval:</span> {approvalRow?.releaseApprovedBy ? <span className="text-market-bullish">Given — {approvalRow.releaseApprovedBy} · {formatWhen(approvalRow.releaseApprovedAt)}</span> : <span className="text-accent">PENDING</span>}</p>
                    </div>
                    <div className="space-y-2">
                      <Input placeholder="Approval notes (optional)" value={approvalNotes} onChange={(e) => setApprovalNotes(e.target.value)} className="h-8 text-xs" />
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" disabled={!canReleaseOperate || busy !== null || !latest || latest.failedTests > 0 || Boolean(approvalRow?.developerSignoffBy)} title={approvalRow?.developerSignoffBy ? "Developer sign-off already given" : "Requires complete ALL-scope test run with 0 failures"} onClick={() => approval.mutate("DEVELOPER_SIGN_OFF")}>{approvalRow?.developerSignoffBy ? "Developer sign-off recorded" : "Developer sign-off"}</Button>
                        <Button size="sm" variant="outline" disabled={!(isAdmin || isAnalyst) || busy !== null || !approvalRow?.developerSignoffBy || Boolean(approvalRow?.qaApprovedBy) || sameAsDev} title={sameAsDev ? "Independent QA must use a different account from developer sign-off" : !approvalRow?.developerSignoffBy ? "Developer sign-off required first" : "Independent QA approval"} onClick={() => approval.mutate("QA_APPROVE")}>{approvalRow?.qaApprovedBy ? "QA approved" : "QA approve"}</Button>
                        <Button size="sm" variant="outline" disabled={!canReleaseOperate || busy !== null || !approvalRow?.qaApprovedBy || Boolean(approvalRow?.paperTradingVerifiedBy)} title={!approvalRow?.qaApprovedBy ? "Independent QA approval required first" : "Validation (PAPER stage) approval requires eligible gates and fresh daily check"} onClick={() => approval.mutate("PAPER_APPROVE")}>{approvalRow?.paperTradingVerifiedBy ? "Validation approved" : "Validation approve (PAPER stage)"}</Button>
                        <Button size="sm" disabled={!isAdmin || busy !== null || !approvalRow?.paperTradingVerifiedBy || Boolean(approvalRow?.releaseApprovedBy)} title={!isAdmin ? "LIVE approval requires admin" : !approvalRow?.paperTradingVerifiedBy ? "PAPER approval required first" : "Manual admin LIVE approval after PAPER + passing daily check"} onClick={() => approval.mutate("LIVE_APPROVE")}>{approvalRow?.releaseApprovedBy ? "Release approved" : "LIVE approve"}</Button>
                        <Button size="sm" variant="destructive" disabled={!canReleaseOperate || busy !== null} onClick={() => approval.mutate("REVOKE")}>Revoke</Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Developer sign-off requires all tests passing. QA approver must be independent from the developer (different account). PAPER approval requires a fresh passing daily morning check. LIVE approval additionally requires a passing daily morning checklist and an admin release signature. Sign-off never activates live trading; Gate 4 remains separate.
                      </p>
                    </div>
                  </div>
                </Card>
              </StaggerItem>

              <StaggerItem>
                <div className="grid gap-3 lg:grid-cols-2">
                  <Card className="p-4">
                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Failed Test Cases ({failedCases.length})</h2>
                    {failedCases.length === 0 ? (
                      <p className="text-xs text-market-bullish">All executed test cases passed in the latest run.</p>
                    ) : (
                      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                        {failedCases.map((c) => (
                          <div key={c.testCaseId} className="rounded-md border border-market-bearish/30 bg-market-bearish/5 p-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold">{c.testCaseId} · {moduleLabel(c.module)}</span>
                              <Badge variant={c.severity === "CRITICAL" ? "destructive" : "warning"} size="sm">{c.severity}</Badge>
                            </div>
                            <p className="mt-0.5 font-medium">{c.title}</p>
                            <p className="text-muted-foreground">Expected: {c.expectedBehavior}</p>
                            <p className="text-market-bearish">Actual: {c.actualBehavior}</p>
                            {c.errorDetails && <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">{c.errorDetails}</pre>}
                          </div>
                        ))}
                      </div>
                    )}
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm font-medium text-primary">All test cases ({testCases.length}) — test case inventory</summary>
                      <div className="mt-2 max-h-80 overflow-auto">
                        <table className="w-full text-left text-sm">
                          <thead><tr className="border-b border-border/40 text-xs uppercase text-muted-foreground"><th className="py-1 pr-2">ID</th><th className="py-1 pr-2">Module</th><th className="py-1 pr-2">Severity</th><th className="py-1 pr-2">Status</th><th className="py-1 pr-2">Title / Actual</th></tr></thead>
                          <tbody>
                            {testCases.map((c) => (
                              <tr key={c.testCaseId} className="border-b border-border/20 align-top">
                                <td className="py-1 pr-2 font-mono">{c.testCaseId}</td>
                                <td className="py-1 pr-2">{moduleLabel(c.module)}</td>
                                <td className="py-1 pr-2">{c.severity}</td>
                                <td className="py-1 pr-2"><span className="inline-flex items-center gap-1">{statusIcon(c.status)}{c.status}</span></td>
                                <td className="py-1 pr-2"><span className="font-medium">{c.title}</span><p className="text-muted-foreground">{c.actualBehavior}</p></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  </Card>

                  <Card id="td-morning" className="scroll-mt-[calc(var(--header-h)+6rem)] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                        Daily Morning Health Checklist ({data.dailyCheck ? `${data.dailyCheck.passedCount}/${data.dailyCheck.totalCount} · ${data.dailyCheck.status}` : "not run"})
                      </h2>
                      {data.dailyCheck && (
                        <Badge variant={data.dailyCheck.status === "PASSED" ? "success" : "destructive"} size="sm">
                          {data.dailyCheck.activationAllowed ? "ACTIVATION ALLOWED" : "STRATEGY DISABLED"}
                        </Badge>
                      )}
                    </div>
                    {!data.dailyCheck ? (
                      <p className="text-xs text-muted-foreground">No daily morning check recorded. Run Morning Check to execute the 20 automated pre-market checks.</p>
                    ) : (
                      <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                        {data.dailyCheck.items?.map((item) => (
                          <div key={item.key} className={`rounded-md border p-2 text-xs ${item.passed ? "border-border/40" : "border-market-bearish/30 bg-market-bearish/5"}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 font-medium">{item.passed ? <CheckCircle2 className="h-3.5 w-3.5 text-market-bullish" /> : <XCircle className="h-3.5 w-3.5 text-market-bearish" />}{item.label}</span>
                              {item.critical && <Badge variant="neutral" size="sm">CRITICAL</Badge>}
                            </div>
                            <p className="mt-0.5 text-muted-foreground">{item.detail}</p>
                            {!item.passed && (
                              <div className="mt-1 text-xs text-market-bearish">
                                {item.errorLog && <p>Error: {item.errorLog}</p>}
                                {item.correctiveAction && <p className="text-muted-foreground">Corrective action: {item.correctiveAction} · Owner: {item.responsibleRole}</p>}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {data.dailyChecks.length > 1 && (
                      <p className="mt-2 text-xs text-muted-foreground">History: {data.dailyChecks.slice(0, 5).map((d) => `${d.checkDate} ${d.status} (${d.passedCount}/${d.totalCount})`).join(" · ")}</p>
                    )}
                  </Card>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid gap-3 lg:grid-cols-2">
                  <Card className="p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Individual Strategy Safety Configuration</h2>
                      <Button size="sm" variant="outline" onClick={() => saveSafety.mutate()} disabled={!canWrite || saveSafety.isPending}>
                        {saveSafety.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null} Save safety config
                      </Button>
                    </div>
                    <p className="mb-2 text-xs text-muted-foreground">Stored against this Strategy ID only. Changing safety parameters triggers the affected safety regression suite; critical components require re-testing.</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {SAFETY_FIELDS.map((f) => (
                        <div key={String(f.key)}>
                          {f.type === "boolean" ? (
                            <label className="flex items-center gap-2 text-xs">
                              <input type="checkbox" checked={Boolean(safetyForm[f.key])} onChange={(e) => setSafetyForm((s) => ({ ...s, [f.key]: e.target.checked }))} disabled={!canWrite} />
                              {f.label}
                            </label>
                          ) : (
                            <>
                              <Label className="text-xs text-muted-foreground">{f.label}</Label>
                              <Input
                                type={f.type === "number" ? "number" : "text"}
                                value={safetyForm[f.key] ?? ""}
                                onChange={(e) => setSafetyForm((s) => ({ ...s, [f.key]: f.type === "number" ? e.target.value : e.target.value }))}
                                disabled={!canWrite}
                                className="mt-0.5 h-8 text-xs"
                              />
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">Re-entry rule: {JSON.stringify(safetyForm.reentryRule ?? null)}</p>
                  </Card>

                  <Card id="td-reports" className="scroll-mt-[calc(var(--header-h)+6rem)] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Reports — First-Time Testing (PDF + Markdown, immutable & versioned)</h2>
                      <Button size="sm" variant="outline" onClick={() => reportsMut.mutate()} disabled={!canWrite || reportsMut.isPending}>
                        {reportsMut.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <FileText className="mr-1 h-3 w-3" />} Generate new version
                      </Button>
                    </div>
                    {reportsSorted.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No reports yet. Run One-Click Test All to generate Strategy_Test_Report.pdf and .md.</p>
                    ) : (
                      <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                        {reportsSorted.map((r) => (
                          <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border border-border/40 px-2 py-1.5 text-xs">
                            <div className="min-w-0">
                              <p className="truncate font-mono font-medium">{r.fileName}</p>
                              <p className="text-xs text-muted-foreground">{r.reportVersion} · {r.format} · v{r.version} · {Math.round(r.sizeBytes / 1024)} KB · {formatWhen(r.generatedAt)} · sha {r.sha256.slice(0, 10)}…</p>
                            </div>
                            <Button size="sm" variant="outline" onClick={() => void triggerReportDownload(r).catch((e) => addToast({ type: "error", title: "Download failed", message: errText(e) }))}>
                              <Download className="h-3 w-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground">Saved under {data.strategy.folder}/Testing/First_Time_Testing/ with Test_Cases.json, Test_Execution_Logs/ and Version_History/. Previous versions are never overwritten.</p>
                  </Card>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid gap-3 lg:grid-cols-2">
                  <Card id="td-bugs" className="scroll-mt-[calc(var(--header-h)+6rem)] p-4">
                    <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground"><Bug className="h-3.5 w-3.5" /> Bug Register ({data.openBugs?.length ?? 0} open / {data.bugs?.length ?? 0} total)</h2>
                    <div className="mb-2 grid gap-1.5 sm:grid-cols-4">
                      <Input className="h-8 text-xs sm:col-span-2" placeholder="Bug title" value={bugTitle} onChange={(e) => setBugTitle(e.target.value)} />
                      <Select
                        className="h-8 text-xs"
                        value={bugSeverity}
                        onChange={(e) => setBugSeverity(e.target.value)}
                        options={[
                          { value: "CRITICAL", label: "CRITICAL" },
                          { value: "HIGH", label: "HIGH" },
                          { value: "MEDIUM", label: "MEDIUM" },
                          { value: "LOW", label: "LOW" },
                        ]}
                      />
                      <Button size="sm" variant="outline" disabled={!canWrite || !bugTitle.trim() || createBug.isPending} onClick={() => createBug.mutate()}>Record bug</Button>
                      <Input className="h-8 text-xs sm:col-span-4" placeholder="Description (optional)" value={bugDescription} onChange={(e) => setBugDescription(e.target.value)} />
                    </div>
                    <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                      {(data.bugs ?? []).length === 0 && <p className="text-xs text-muted-foreground">No bugs recorded. Failed critical/high test cases are auto-registered here.</p>}
                      {(data.bugs ?? []).map((b) => (
                        <div key={b.id} className="flex items-start justify-between gap-2 rounded-md border border-border/40 p-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-medium"><span className="font-mono">{b.testCaseId ? `[${b.testCaseId}] ` : ""}{b.title}</span></p>
                            <p className="text-muted-foreground">{b.severity} · {b.status} · {formatWhen(b.createdAt)}</p>
                            {b.resolutionNotes && <p className="text-xs text-muted-foreground">{b.resolutionNotes}</p>}
                          </div>
                          {b.status !== "RESOLVED" && (
                            <Button size="sm" variant="outline" disabled={!canWrite || resolveBug.isPending} onClick={() => resolveBug.mutate(b)} title="Resolve only after retest passes">
                              Retest & resolve
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card id="td-history" className="scroll-mt-[calc(var(--header-h)+6rem)] p-4">
                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Test History & Version-Wise Testing ({data.runs?.length ?? 0} runs)</h2>
                    <div className="max-h-80 overflow-y-auto">
                      <table className="w-full text-left text-sm">
                        <thead><tr className="border-b border-border/40 text-xs uppercase text-muted-foreground"><th className="py-1 pr-2">Started</th><th className="py-1 pr-2">Version</th><th className="py-1 pr-2">Trigger</th><th className="py-1 pr-2">Scope</th><th className="py-1 pr-2">Health</th><th className="py-1 pr-2">Pass/Fail</th><th className="py-1 pr-2">Release</th></tr></thead>
                        <tbody>
                          {(data.runs ?? []).map((r) => (
                            <tr key={r.id} className="border-b border-border/20">
                              <td className="py-1 pr-2 text-muted-foreground">{formatWhen(r.startedAt)}</td>
                              <td className="py-1 pr-2 font-mono">{r.strategyVersion}</td>
                              <td className="py-1 pr-2">{r.trigger}</td>
                              <td className="py-1 pr-2 font-mono">{r.scope}</td>
                              <td className="py-1 pr-2 font-mono">{r.healthScore}/100</td>
                              <td className="py-1 pr-2 font-mono">{r.passedTests}/{r.failedTests}</td>
                              <td className="py-1 pr-2"><Badge variant={releaseBadgeVariant(r.releaseStatus)} size="sm">{releaseLabel(r.releaseStatus)}</Badge></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">A new version or configuration change does not inherit previous approval; affected tests run automatically after logic/safety changes and the full suite must be rerun for release.</p>
                  </Card>
                </div>
              </StaggerItem>
            </>
          )}

          {data && !latest && (
            <StaggerItem>
              <Card className="p-6 text-center">
                <p className="text-sm font-medium">This strategy has not been tested yet.</p>
                <p className="mt-1 text-xs text-muted-foreground">Run One-Click Test All to execute the mandatory six-stage suite and generate the first-time PDF/Markdown reports.</p>
                <Button className="mt-3" size="sm" onClick={() => testAll.mutate()} disabled={!canWrite || busy !== null}>
                  {busy === "test-all" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />} One-Click Test All
                </Button>
              </Card>
            </StaggerItem>
          )}
        </StaggerContainer>
      </AnimatedPage>
    </AppShell>
  );
}
