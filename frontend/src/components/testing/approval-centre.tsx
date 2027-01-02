"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Badge, Button, Card, Input, useToast } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { formatWhen, releaseBadgeVariant, releaseLabel } from "@/lib/strategy-testing-ui";
import {
  StrategyTestingService,
  type ReleaseStatus,
  type StrategyOverviewRow,
} from "@/api/strategy-testing";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

type ApprovalAction = "DEVELOPER_SIGN_OFF" | "QA_APPROVE" | "PAPER_APPROVE" | "LIVE_APPROVE";

const STAGE_META: Record<ApprovalAction, { label: string; short: string; description: string }> = {
  DEVELOPER_SIGN_OFF: {
    label: "Developer sign-off",
    short: "Dev sign-off",
    description: "Confirms the complete ALL-scope test run passes (admin or trader).",
  },
  QA_APPROVE: {
    label: "Independent QA approval",
    short: "QA approve",
    description: "Must be a different account from the developer sign-off (admin or analyst).",
  },
  PAPER_APPROVE: {
    label: "Validation approval (PAPER stage)",
    short: "Validation approve",
    description: "Requires developer + independent QA, passing fresh daily check, no blocking failures (admin or trader).",
  },
  LIVE_APPROVE: {
    label: "LIVE approval",
    short: "LIVE approve",
    description: "Validation stage approval (backend PAPER stage) after eligible gates and a passing daily check; Gate 4 remains separate.",
  },
};
const ACTION_ORDER: ApprovalAction[] = [
  "DEVELOPER_SIGN_OFF",
  "QA_APPROVE",
  "PAPER_APPROVE",
  "LIVE_APPROVE",
];

function stageDone(row: StrategyOverviewRow, action: ApprovalAction): boolean {
  const approval = row.approval;
  if (action === "DEVELOPER_SIGN_OFF") return Boolean(approval?.developerSignoffBy);
  if (action === "QA_APPROVE") return Boolean(approval?.qaApprovedBy);
  if (action === "PAPER_APPROVE") {
    return Boolean(approval?.paperTradingVerifiedBy) || row.releaseStatus === "PAPER_APPROVED" || row.releaseStatus === "LIVE_APPROVED";
  }
  return Boolean(approval?.releaseApprovedBy) || row.releaseStatus === "LIVE_APPROVED";
}

function stageActorAndAt(row: StrategyOverviewRow, action: ApprovalAction): { actor?: string | null; at?: string | null } {
  const a = row.approval;
  if (action === "DEVELOPER_SIGN_OFF") return { actor: a?.developerSignoffBy, at: a?.developerSignoffAt };
  if (action === "QA_APPROVE") return { actor: a?.qaApprovedBy, at: a?.qaApprovedAt };
  if (action === "PAPER_APPROVE") return { actor: a?.paperTradingVerifiedBy, at: a?.paperTradingVerifiedAt };
  return { actor: a?.releaseApprovedBy, at: a?.releaseApprovedAt };
}

function testsReady(row: StrategyOverviewRow): boolean {
  return Boolean(
    row.latestRunId &&
    row.latestConfigHashMatches &&
    row.latestScope === "ALL" &&
    row.counts.failed === 0 &&
    (row.counts.criticalFailures ?? 0) === 0 &&
    !(row.runCriticalSafetyOverride ?? false),
  );
}

function dailyPassed(row: StrategyOverviewRow): boolean {
  return row.dailyCheck?.status === "PASSED";
}

function sameIdentity(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function errText(err: unknown): string {
  const anyErr = err as any;
  const data = anyErr?.data ?? anyErr?.response?.data;
  const blockers = data?.blockers;
  const base = data?.message || (err instanceof Error ? err.message : "Unknown error");
  if (Array.isArray(blockers) && blockers.length > 0) return `${base}: ${blockers.join("; ")}`;
  const details = data?.details;
  if (Array.isArray(details) && details.length > 0) return `${base}: ${details.join("; ")}`;
  return base;
}

export function ApprovalCentre({ strategies }: { strategies: StrategyOverviewRow[] }) {
  const { addToast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const role = String(user?.role ?? "").toLowerCase();
  const isAdmin = role === "admin";
  const isAnalyst = role === "analyst";
  const isTrader = role === "trader";
  const canDev = isAdmin || isTrader;
  const canQa = isAdmin || isAnalyst;
  const canPaper = isAdmin || isTrader;
  const canLive = isAdmin;

  const [tab, setTab] = useState<"pending" | "given" | "all">("pending");
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<ApprovalAction | null>(null);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["strategy-testing-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["strategy-testing-dashboard"] }),
    ]);
  };

  const eligibility = (row: StrategyOverviewRow, action: ApprovalAction): { available: boolean; reason: string } => {
    if (stageDone(row, action)) return { available: false, reason: "Approval already given" };
    const a = row.approval;
    const sameAsDev = Boolean(a?.developerSignoffBy) && (
      sameIdentity(a?.developerSignoffBy, user?.email) ||
      sameIdentity(a?.developerSignoffBy, user?.id)
    );
    const readTests = testsReady(row);
    const dailyOk = dailyPassed(row);
    if (action === "DEVELOPER_SIGN_OFF") {
      if (!canDev) return { available: false, reason: "Developer sign-off requires admin or trader" };
      if (!readTests) return { available: false, reason: "Complete ALL-scope test run with 0 failures on current config is required" };
      return { available: true, reason: "" };
    }
    if (action === "QA_APPROVE") {
      if (!a?.developerSignoffBy) return { available: false, reason: "Developer sign-off must be recorded first" };
      if (!canQa) return { available: false, reason: "QA approval requires admin or analyst" };
      if (sameAsDev) return { available: false, reason: "Independent QA must use a different account from the developer sign-off" };
      return { available: true, reason: "" };
    }
    if (action === "PAPER_APPROVE") {
      if (!canPaper) return { available: false, reason: "Validation approval requires admin or trader" };
      if (!a?.developerSignoffBy) return { available: false, reason: "Developer sign-off is pending" };
      if (!a?.qaApprovedBy) return { available: false, reason: "Independent QA approval is pending" };
      if (!readTests) return { available: false, reason: "Latest test run does not match current config or has failures" };
      if (row.emergencyStopped) return { available: false, reason: "Emergency stop is active" };
      if ((row.openCriticalBugs ?? 0) > 0) return { available: false, reason: "Open critical bug(s) must be resolved" };
      if (!dailyOk) return { available: false, reason: "Fresh daily morning check must PASS first (live tick <= 5s)" };
      return { available: true, reason: "" };
    }
    if (!canLive) return { available: false, reason: "LIVE approval requires admin" };
    if (!a?.paperTradingVerifiedBy && row.releaseStatus !== "PAPER_APPROVED" && row.releaseStatus !== "LIVE_APPROVED") {
      return { available: false, reason: "Validation approval (PAPER stage) must be recorded first" };
    }
    if (!readTests) return { available: false, reason: "Latest test run does not match current config or has failures" };
    if (row.emergencyStopped) return { available: false, reason: "Emergency stop is active" };
    if (!dailyOk) return { available: false, reason: "Passing daily morning checklist is required" };
    return { available: true, reason: "" };
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return strategies.filter((row) => {
      const paperDone = stageDone(row, "PAPER_APPROVE");
      if (tab === "pending" && paperDone) return false;
      if (tab === "given" && !paperDone) return false;
      if (!q) return true;
      return `${row.name} ${row.family ?? ""} ${row.strategyId} ${row.releaseStatus}`.toLowerCase().includes(q);
    });
  }, [strategies, tab, search]);

  const pendingRows = strategies.filter((r) => !stageDone(r, "PAPER_APPROVE"));
  const givenRows = strategies.filter((r) => stageDone(r, "PAPER_APPROVE"));
  const liveCount = strategies.filter((r) => r.releaseStatus === "LIVE_APPROVED").length;
  const blockedDaily = strategies.filter((r) => r.dailyCheck?.status === "FAILED").length;

  const bulkTargets = (action: ApprovalAction) =>
    strategies.filter((row) => eligibility(row, action).available);

  const executeAction = async (row: StrategyOverviewRow, action: ApprovalAction) => {
    if (action === "LIVE_APPROVE" && typeof window !== "undefined") {
      const ok = window.confirm(
        `Give LIVE approval for ${row.name}? This is manual admin approval only; it does not sign Gate 4 or activate trading.`,
      );
      if (!ok) return;
    }
    setBusy(`${row.strategyId}:${action}`);
    try {
      const res = await StrategyTestingService.approvalAction(row.strategyId, action, notes.trim() || undefined);
      addToast({
        type: "success",
        title: "Approval recorded",
        message: `${STAGE_META[action].label} recorded for ${row.name}. Release status: ${releaseLabel(res.releaseStatus as ReleaseStatus)}`,
      });
      await refresh();
    } catch (err) {
      addToast({
        type: "error",
        title: `${STAGE_META[action].label} blocked`,
        message: errText(err),
      });
    } finally {
      setBusy(null);
    }
  };

  const executeBulk = async (action: ApprovalAction) => {
    const targets = bulkTargets(action);
    if (targets.length === 0) {
      addToast({
        type: "info",
        title: "No eligible strategies",
        message: `No strategies are currently eligible for ${STAGE_META[action].label}.`,
      });
      return;
    }
    if (action === "LIVE_APPROVE" && typeof window !== "undefined") {
      const ok = window.confirm(
        `Give LIVE approval to ${targets.length} eligible strateg${targets.length === 1 ? "y" : "ies"}? Manual admin action only; Gate 4 remains separate and trading is not activated.`,
      );
      if (!ok) return;
    }
    setBulkBusy(action);
    let succeeded = 0;
    const failures: string[] = [];
    for (const row of targets) {
      try {
        await StrategyTestingService.approvalAction(row.strategyId, action, notes.trim() || undefined);
        succeeded += 1;
      } catch (err) {
        failures.push(`${row.name}: ${errText(err)}`);
      }
    }
    await refresh();
    addToast({
      type: failures.length > 0 ? "warning" : "success",
      title: `${STAGE_META[action].label}: ${succeeded}/${targets.length} approval(s) recorded`,
      message: failures.length > 0 ? `${failures.length} blocked — ${failures.slice(0, 3).join(" | ")}` : "All eligible approvals given.",
    });
    setBulkBusy(null);
  };

  const busyAny = busy !== null || bulkBusy !== null;

  return (
    <Card className="p-4" data-testid="approval-centre">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-primary" /> Approval Centre — Pending &amp; Given
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Check pending approvals, give approval with one click, and verify the recorded approver/time. Server rules remain authoritative:
            developer sign-off and validation approval require admin/trader; independent QA requires a different admin/analyst account;
            LIVE approval is manual admin-only after validation approval + passing daily check. Gate 4 remains separate.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search strategy..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 w-52 text-xs"
            aria-label="Search approval strategies"
          />
          <Input
            placeholder="Approval notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="h-8 w-52 text-xs"
            aria-label="Approval notes"
          />
          <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={busyAny} title="Refresh approval status">
            <RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-border/50 bg-muted/20 p-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Pending approvals</p>
          <p className="mt-1 font-mono text-lg font-semibold text-accent" data-testid="approval-pending-count">{pendingRows.length}</p>
          <p className="text-xs text-muted-foreground">Validation approval not yet given</p>
        </div>
        <div className="rounded-md border border-border/50 bg-muted/20 p-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Approval given (validation+)</p>
          <p className="mt-1 font-mono text-lg font-semibold text-market-bullish" data-testid="approval-given-count">{givenRows.length}</p>
          <p className="text-xs text-muted-foreground">Validation or release approved</p>
        </div>
        <div className="rounded-md border border-border/50 bg-muted/20 p-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Live approved</p>
          <p className="mt-1 font-mono text-lg font-semibold">{liveCount}</p>
          <p className="text-xs text-muted-foreground">Manual admin approvals</p>
        </div>
        <div className="rounded-md border border-border/50 bg-muted/20 p-2">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Daily check failed</p>
          <p className="mt-1 font-mono text-lg font-semibold text-market-bearish">{blockedDaily}</p>
          <p className="text-xs text-muted-foreground">Needs fresh tick pass before validation/release</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Approval filter">
          {([
            ["pending", `Pending (${pendingRows.length})`],
            ["given", `Approval given (${givenRows.length})`],
            ["all", `All (${strategies.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              data-testid={`approval-tab-${key}`}
              onClick={() => setTab(key)}
              className={`rounded-md px-2.5 py-1 text-sm font-medium transition-colors ${tab === key ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Bulk give approval:</span>
          {ACTION_ORDER.map((action) => {
            const count = bulkTargets(action).length;
            const roleAllowed =
              action === "DEVELOPER_SIGN_OFF" ? canDev :
              action === "QA_APPROVE" ? canQa :
              action === "PAPER_APPROVE" ? canPaper : canLive;
            return (
              <Button
                key={action}
                size="sm"
                variant={action === "LIVE_APPROVE" ? "default" : "outline"}
                disabled={busyAny || !roleAllowed || count === 0}
                title={roleAllowed ? `Give ${STAGE_META[action].label} to ${count} eligible strateg${count === 1 ? "y" : "ies"}` : `${STAGE_META[action].label} is not allowed for your role (${user?.role ?? "unknown"})`}
                data-testid={`approval-bulk-${action}`}
                onClick={() => void executeBulk(action)}
              >
                {bulkBusy === action ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : action === "LIVE_APPROVE" ? <ShieldCheck className="mr-1 h-3 w-3" /> : <UserCheck className="mr-1 h-3 w-3" />}
                {STAGE_META[action].short} ({count})
              </Button>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Signed in as <span className="font-medium text-foreground">{user?.name ?? user?.email ?? "unknown"}</span> ({user?.role ?? "unknown"}).
        One account cannot complete both developer sign-off and independent QA; switch to a different admin/analyst account for QA.
      </p>

      <div className="mt-3 overflow-auto rounded-md border border-border/50" style={{ maxHeight: "560px" }}>
        <table className="w-full min-w-[1180px] text-left text-sm">
          <thead className="sticky top-0 z-[var(--z-sticky)] bg-card">
            <tr className="border-b border-border/50 text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2 pl-2 pr-2">Strategy</th>
              <th className="py-2 pr-2">Release</th>
              <th className="py-2 pr-2">Tests / Daily</th>
              <th className="py-2 pr-2">Approval stages (pending / given)</th>
              <th className="py-2 pr-2">Next pending / blockers</th>
              <th className="py-2 pr-2 text-right">Give approval</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => {
              const pendingStages = ACTION_ORDER.filter((a) => !stageDone(row, a));
              const blockers = row.blockers ?? [];
              const paperDone = stageDone(row, "PAPER_APPROVE");
              return (
                <tr key={row.strategyId} className="border-b border-border/20 align-top hover:bg-[hsl(var(--surface-hover))]" data-testid={`approval-row-${row.strategyId}`}>
                  <td className="py-2 pl-2 pr-2">
                    <Link href={`/testing/${row.strategyId}`} className="font-medium text-primary hover:underline">
                      {row.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">{row.family ?? "—"} · v{row.version} · {row.strategyId}</p>
                  </td>
                  <td className="py-2 pr-2">
                    <Badge variant={releaseBadgeVariant(row.releaseStatus)} size="sm">{releaseLabel(row.releaseStatus)}</Badge>
                    {row.latestConfigHashMatches ? (
                      <p className="mt-1 text-xs text-market-bullish">current hash verified</p>
                    ) : (
                      <p className="mt-1 text-xs text-market-bearish">test hash stale</p>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    <p className="font-mono text-xs">
                      {row.counts.passed}/{row.counts.total} passed
                      {row.counts.failed > 0 && <span className="text-market-bearish"> · {row.counts.failed} failed</span>}
                    </p>
                    <p className={`mt-1 text-xs ${dailyPassed(row) ? "text-market-bullish" : "text-market-bearish"}`}>
                      Daily: {row.dailyCheck ? `${row.dailyCheck.status} (${row.dailyCheck.passedCount}/${row.dailyCheck.totalCount})` : "not run"}
                    </p>
                    {row.emergencyStopped && <Badge variant="destructive" size="sm" className="mt-1">EMERGENCY STOPPED</Badge>}
                  </td>
                  <td className="py-2 pr-2">
                    <div className="flex flex-wrap gap-1">
                      {ACTION_ORDER.map((action) => {
                        const done = stageDone(row, action);
                        const { actor, at } = stageActorAndAt(row, action);
                        const title = done
                          ? `${STAGE_META[action].label} given${actor ? ` by ${actor}` : ""}${at ? ` at ${formatWhen(at)}` : ""}`
                          : `${STAGE_META[action].label}: PENDING`;
                        return (
                          <span
                            key={action}
                            data-testid={`approval-stage-${action}-${row.strategyId}`}
                            data-done={done ? "true" : "false"}
                            title={title}
                            aria-label={title}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs ${done ? "bg-market-bullish/10 text-market-bullish" : "bg-muted text-muted-foreground"}`}
                          >
                            {done ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                            {STAGE_META[action].short.split(" ")[0]} {done ? "Given" : "Pending"}
                          </span>
                        );
                      })}
                    </div>
                    {pendingStages.length === 0 && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-market-bullish"><CheckCircle2 className="h-3 w-3" /> All approvals given</p>
                    )}
                  </td>
                  <td className="max-w-[260px] py-2 pr-2">
                    {paperDone ? (
                      <span className="text-market-bullish">Approval complete (validation{givenRows.some((r) => r.strategyId === row.strategyId && r.releaseStatus === "LIVE_APPROVED") ? "+LIVE" : ""})</span>
                    ) : (
                      <p className="font-medium text-accent">
                        Pending: {pendingStages[0] ? STAGE_META[pendingStages[0]].label : "—"}
                      </p>
                    )}
                    {blockers.length > 0 && (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={blockers.join("; ")}>
                        <AlertTriangle className="mr-1 inline h-3 w-3 text-accent" /> {blockers[0]}
                        {blockers.length > 1 ? ` (+${blockers.length - 1} more)` : ""}
                      </p>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    <div className="flex flex-wrap justify-end gap-1">
                      {ACTION_ORDER.map((action) => {
                        if (stageDone(row, action)) return null;
                        const state = eligibility(row, action);
                        const key = `${row.strategyId}:${action}`;
                        const isLoading = busy === key;
                        return (
                          <Button
                            key={action}
                            size="sm"
                            variant={action === "LIVE_APPROVE" ? "default" : "outline"}
                            disabled={busyAny || !state.available}
                            title={state.available ? `Give ${STAGE_META[action].label} for ${row.name}` : state.reason}
                            data-testid={`approval-action-${action}-${row.strategyId}`}
                            onClick={() => void executeAction(row, action)}
                          >
                            {isLoading ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <ClipboardCheck className="mr-1 h-3 w-3" />}
                            {STAGE_META[action].short}
                          </Button>
                        );
                      })}
                      <Link href={`/testing/${row.strategyId}`} className="inline-flex items-center rounded-md border border-border px-2 py-1 text-xs hover:bg-muted">
                        Open
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted-foreground">
                  {tab === "pending"
                    ? "No pending approvals in this filter. Switch to Approval given to see recorded approvals."
                    : "No strategies match this filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
