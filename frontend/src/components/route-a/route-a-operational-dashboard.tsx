"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, RefreshCw, Server, Waypoints } from "lucide-react";
import { Badge, Button, Card, ErrorState } from "@/components/ui";
import { getRouteADashboard, getRouteARemoteHealth } from "@/api/route-a";
import { formatCompactDateTime } from "@/lib/utils";

const CONNECTIVITY_TONE: Record<string, "success" | "warning" | "neutral" | "destructive"> = {
  OK: "success",
  READY_NOT_VERIFIED: "warning",
  DEGRADED: "destructive",
  CONFIG_INVALID: "destructive",
  NOT_CONFIGURED: "warning",
  DISABLED: "neutral",
};

function MetricTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "danger" | "warning" | "success";
}) {
  return (
    <div
      className="rounded-md border border-border/60 bg-muted/20 p-2.5"
      data-testid="route-a-dashboard-tile"
    >
      <p className="text-meta font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
          tone === "danger"
            ? "text-destructive"
            : tone === "warning"
              ? "text-accent"
              : tone === "success"
                ? "text-market-bullish"
                : "text-foreground"
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-meta leading-4 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/**
 * Read-only Route A operational lifecycle dashboard.
 *
 * Shows strategy validation, canonical deployment, callback/reconciliation,
 * failed/dead-letter items, source-wise signal status, Kuber connectivity and
 * last successful synchronization, plus a reason for every rejected/blocked
 * strategy. No activation, order or execution control exists here.
 */
export function RouteAOperationalDashboard() {
  const query = useQuery({
    queryKey: ["route-a", "dashboard"],
    queryFn: () => getRouteADashboard(),
    staleTime: 15000,
    retry: 1,
  });
  const data = query.data;
  const remoteHealth = useQuery({
    queryKey: ["route-a", "remote-health"],
    queryFn: () => getRouteARemoteHealth(),
    enabled: Boolean(data?.health.canonicalPushEnabled),
    staleTime: 15000,
    retry: 0,
  });

  return (
    <Card className="p-4" data-testid="route-a-operational-dashboard">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Waypoints className="mt-0.5 h-5 w-5 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-foreground">Route A operational lifecycle</h2>
            <p className="mt-0.5 max-w-3xl text-xs leading-5 text-muted-foreground">
              Strategy creation/validation → mapping → canonical S6 deployment → Kuber acknowledgement →
              status reconciliation → callback feedback → monitoring. Read-only; SF never activates
              strategies, orders or executes trades.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {data ? (
            <Badge variant={CONNECTIVITY_TONE[data.kuberConnectivity.state] ?? "neutral"} size="sm">
              Kuber: {data.kuberConnectivity.state}
            </Badge>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            aria-label="Refresh Route A operational dashboard"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {query.isError ? (
        <ErrorState
          className="mt-3"
          compact
          title="Route A operational dashboard unavailable"
          message={query.error instanceof Error ? query.error.message : "The dashboard endpoint did not respond."}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {query.isLoading && !data ? (
        <div className="mt-3 grid gap-2 md:grid-cols-4" role="status" aria-label="Loading Route A operational dashboard">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="h-16 animate-pulse rounded bg-muted/30" />
          ))}
        </div>
      ) : null}

      {data ? (
        <div className="mt-3 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5" data-testid="route-a-dashboard-metrics">
            <MetricTile
              label="Total strategies"
              value={data.strategies.total}
              hint={`${data.strategies.validated} validated · ${data.strategies.draft} draft · ${data.strategies.pendingValidation} pending validation`}
            />
            <MetricTile
              label="Draft strategies"
              value={data.strategies.draft}
              hint="Status DRAFT"
            />
            <MetricTile
              label="Validated strategies"
              value={data.strategies.validated}
              hint="Current-hash PAPER/LIVE approval"
              tone={data.strategies.validated > 0 ? "success" : undefined}
            />
            <MetricTile
              label="Deployment pending"
              value={data.deployment.pending}
              hint={`${data.deployment.mapped} mapped · ${data.deployment.canonicalAssigned} canonical assigned`}
              tone={data.deployment.pending > 0 ? "warning" : undefined}
            />
            <MetricTile
              label="Successfully deployed"
              value={data.deployment.deployed}
              hint="Kuber ACK with canonical STR- id"
              tone={data.deployment.deployed > 0 ? "success" : undefined}
            />
            <MetricTile
              label="Rejected strategies"
              value={data.deployment.rejected}
              hint="Latest push rejected/dead-letter or Kuber rejected"
              tone={data.deployment.rejected > 0 ? "danger" : undefined}
            />
            <MetricTile
              label="Blocked strategies"
              value={data.deployment.blocked}
              hint="Missing approval/mapping/owner/source"
              tone={data.deployment.blocked > 0 ? "warning" : undefined}
            />
            <MetricTile
              label="Callback pending"
              value={data.callbacks.pending}
              hint={`${data.callbacks.applied} applied · ${data.callbacks.gap} gap · ${data.callbacks.stale} stale`}
              tone={data.callbacks.pending > 0 ? "warning" : undefined}
            />
            <MetricTile
              label="Reconciliation pending"
              value={data.reconciliation.pending}
              hint={`${data.reconciliation.signalCandidates} signals · ${data.reconciliation.returnGaps} return gaps · ${data.reconciliation.enabled ? "worker ON" : "worker OFF"}`}
              tone={data.reconciliation.pending > 0 ? "warning" : undefined}
            />
            <MetricTile
              label="Failed / dead-letter"
              value={data.failedDeadLetter.total}
              hint={`push ${data.failedDeadLetter.canonicalPush.failed + data.failedDeadLetter.canonicalPush.deadLetter} · signals ${data.failedDeadLetter.signals.failed + data.failedDeadLetter.signals.deadLetter + data.failedDeadLetter.signals.unknown} · returns ${data.failedDeadLetter.returns.deadLetter} · source held ${data.failedDeadLetter.sourceEvents.held}`}
              tone={data.failedDeadLetter.total > 0 ? "danger" : undefined}
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-md border border-border/60 p-3" data-testid="route-a-dashboard-connectivity">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-primary" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">Kuber connectivity &amp; last synchronization</p>
                <Badge variant={CONNECTIVITY_TONE[data.kuberConnectivity.state] ?? "neutral"} size="sm">
                  {data.kuberConnectivity.state}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{data.kuberConnectivity.message}</p>
              <dl className="mt-2 grid gap-1.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Last successful synchronization</dt>
                  <dd className="font-medium text-foreground">
                    {data.kuberConnectivity.lastSuccessfulSyncAt
                      ? `${formatCompactDateTime(data.kuberConnectivity.lastSuccessfulSyncAt)} (${data.kuberConnectivity.lastSuccessfulSyncKind === "STATUS_RECONCILE" ? "status reconcile" : "canonical push"})`
                      : "Never yet"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Last attempt</dt>
                  <dd className="font-medium text-foreground">
                    {data.kuberConnectivity.lastAttemptAt
                      ? formatCompactDateTime(data.kuberConnectivity.lastAttemptAt)
                      : "None"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Endpoint</dt>
                  <dd className="break-all font-mono text-meta text-foreground">
                    {data.kuberConnectivity.baseUrl || "not configured"} · {data.kuberConnectivity.serviceId}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Environment</dt>
                  <dd className="font-medium text-foreground">{data.kuberConnectivity.environment}</dd>
                </div>
              </dl>
              {data.kuberConnectivity.lastErrorCode ? (
                <p className="mt-2 break-words rounded border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
                  Last error: {data.kuberConnectivity.lastErrorCode}
                  {data.kuberConnectivity.lastErrorMessage ? ` — ${data.kuberConnectivity.lastErrorMessage}` : ""}
                </p>
              ) : null}
              <p className="mt-2 text-xs text-muted-foreground">
                {data.health.canonicalPushEnabled
                  ? remoteHealth.isLoading
                    ? "Checking signed S6 health…"
                    : remoteHealth.isError
                      ? `S6 health probe failed: ${remoteHealth.error instanceof Error ? remoteHealth.error.message : "unavailable"}`
                      : remoteHealth.data
                        ? `Signed S6 health: ${remoteHealth.data.ok ? "OK" : "FAILED"} (HTTP ${remoteHealth.data.httpStatus}).`
                        : "Signed S6 health not checked."
                  : "Route A canonical push is OFF — remote connectivity is not probed or claimed."}
              </p>
            </div>

            <div className="rounded-md border border-border/60 p-3" data-testid="route-a-dashboard-source-status">
              <p className="text-sm font-medium text-foreground">Source-wise signal status</p>
              {data.sourceWiseSignalStatus.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  No source events or Route A signals recorded yet.
                </p>
              ) : (
                <div className="mt-2 max-h-56 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border/40">
                        <th className="py-1 pr-2 font-medium">Source</th>
                        <th className="py-1 pr-2 font-medium">Events (emitted/held)</th>
                        <th className="py-1 pr-2 font-medium">Signals (acc/pending/rej/fail/dead)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sourceWiseSignalStatus.map((row) => (
                        <tr key={row.sourceId} className="border-b border-border/20 last:border-0">
                          <td className="py-1 pr-2">
                            <span className="font-mono text-foreground">{row.sourceId}</span>
                            <span className="block text-meta text-muted-foreground">
                              {[row.provider, row.sourceType].filter(Boolean).join(" · ") || "—"}
                            </span>
                          </td>
                          <td className="py-1 pr-2 font-mono text-muted-foreground">
                            {row.sourceEvents.total} ({row.sourceEvents.emitted}/{row.sourceEvents.held})
                          </td>
                          <td className="py-1 pr-2 font-mono text-muted-foreground">
                            {row.signals.total} ({row.signals.accepted}/{row.signals.pendingMain}/{row.signals.rejected}/{row.signals.failed}/{row.signals.deadLetter})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-md border border-border/60 p-3" data-testid="route-a-dashboard-issues">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">
                  Rejected, blocked &amp; pending-deployment strategies ({data.strategyIssues.length})
                </p>
              </div>
              <Link href="/readiness" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                Open mapping &amp; deployment
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            {data.strategyIssues.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Every strategy is approved, mapped and acknowledged by Kuber Alpha.
              </p>
            ) : (
              <ul className="mt-2 max-h-64 space-y-1.5 overflow-auto">
                {data.strategyIssues.slice(0, 40).map((issue) => (
                  <li key={`${issue.strategyId}-${issue.reasonCode}`} className="flex flex-wrap items-start gap-2 text-xs">
                    <Badge
                      variant={issue.status === "REJECTED" ? "destructive" : issue.status === "BLOCKED" ? "warning" : "info"}
                      size="sm"
                    >
                      {issue.status.replace("_", " ")}
                    </Badge>
                    <span className="font-medium text-foreground">{issue.strategyName}</span>
                    <span className="font-mono text-meta text-muted-foreground">{issue.strategyStatus} · v{issue.strategyVersion || "—"}</span>
                    <span className="break-words text-muted-foreground">
                      {issue.reasonCode}: {issue.reasonMessage}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-meta text-muted-foreground">
            Metrics derive from Strategy, release approval, Route A mapping/canonical push, signal outbox,
            return events and source-event tables only. Queue creation is not counted as deployed; a
            strategy is deployed only after Kuber Alpha returns a canonical STR- id.
          </p>
        </div>
      ) : null}
    </Card>
  );
}
