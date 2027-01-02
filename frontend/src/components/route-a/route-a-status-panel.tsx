"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { getRouteAStatus } from "@/api/route-a";
import { formatWhen } from "@/lib/external-sources";
import {
  ROUTE_A_EXTERNAL_BLOCKERS,
  routeAContractLabel,
  routeAFlagEntries,
  routeAHealthTone,
  routeARemoteStatusTone,
  routeAReturnStatusTone,
  routeASignalRawStatuses,
  routeASignalStatusTone,
  routeASourceEventTone,
  summarizeRouteAStatus,
} from "@/lib/route-a";

/**
 * Sprint 6 - read-only Route A alignment visibility (readiness page).
 *
 * Shows feature flags, contract status, canonical mappings, signal outbox,
 * return-feedback event ledger, source intake summary and reconciliation
 * candidates. This component only calls GET endpoints and has a single Refresh
 * control: it never activates, deploys, orders or writes execution state.
 */
export function RouteAStatusPanel() {
  const query = useQuery({
    queryKey: ["route-a", "status"],
    queryFn: () => getRouteAStatus(100),
    staleTime: 15000,
    retry: 1,
  });

  const status = query.data;
  const summary = status ? summarizeRouteAStatus(status) : null;

  return (
    <Card className="p-4" data-testid="route-a-status-panel">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Route A alignment (read-only)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Source intake, canonical strategy push and signal publication to Main Kuber Alpha
            only. Return events are consumed as read-only feedback; the mapping/deployment
            actions live in the operator panel above, and there are no trading controls here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status ? (
            <Badge variant={routeAHealthTone(status.healthStatus)} size="sm">
              {summary?.healthLabel ?? status.healthStatus}
            </Badge>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            aria-label="Refresh Route A status"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {query.isError ? (
        <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
          <p className="font-medium text-destructive">Route A status unavailable</p>
          <p className="mt-1 text-muted-foreground">
            {query.error instanceof Error
              ? query.error.message
              : "The Route A status endpoint did not respond."}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {!status && query.isLoading ? (
        <p className="mt-3 text-xs text-muted-foreground">Loading Route A status…</p>
      ) : null}

      {status && summary ? (
        <div className="mt-3 space-y-4">
          <div className="grid gap-2 md:grid-cols-2">
            <div className="rounded-md border border-border/60 bg-muted/20 p-3">
              <p className="text-sm font-medium text-foreground">Feature flags</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Environment {status.config.environment} · contract{" "}
                {routeAContractLabel(status.config.contractStatus)} · PAPER only{" "}
                {status.config.paperOnly ? "yes" : "no"}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {routeAFlagEntries(status.config).map((flag) => (
                  <Badge
                    key={flag.key}
                    variant={flag.enabled ? "success" : "neutral"}
                    size="sm"
                    title={flag.description}
                  >
                    {flag.label}: {flag.enabled ? "ON" : "OFF"}
                  </Badge>
                ))}
              </div>
              <p className="mt-2 break-all text-xs text-muted-foreground">
                Target {status.config.baseUrl || "not configured"} · service{" "}
                {status.config.serviceId} · service secret{" "}
                {status.config.hasServiceSecret ? "configured" : "not configured"} · callback
                secret {status.config.hasReturnCallbackSecret ? "configured" : "not configured"}
              </p>
            </div>
            <div className="rounded-md border border-border/60 bg-muted/20 p-3">
              <p className="text-sm font-medium text-foreground">Gates and blockers</p>
              {status.configurationErrors.length > 0 ? (
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-destructive">
                  {status.configurationErrors.map((error) => (
                    <li key={error} className="break-words">
                      {error}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  No Route A configuration errors.
                </p>
              )}
              {status.routeA.blockers.length > 0 ? (
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                  {status.routeA.blockers.map((blocker) => (
                    <li key={blocker} className="break-words">
                      {blocker}
                    </li>
                  ))}
                </ul>
              ) : null}
              <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {ROUTE_A_EXTERNAL_BLOCKERS.map((blocker) => (
                  <li key={blocker} className="break-words">
                    {blocker}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="kpi-strip" data-testid="route-a-kpi-strip">
            <div className="kpi-tile">
              <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Canonical mappings
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                {summary.mappingCount}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.canonicalSent} sent / {summary.canonicalAttention} attention
              </p>
            </div>
            <div className="kpi-tile">
              <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Signal outbox
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                {summary.signalTotal}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.signalAttention} need attention
              </p>
            </div>
            <div className="kpi-tile">
              <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Return events
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                {summary.returnTotal}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.returnApplied} applied · {summary.returnAttention} stale/gap ·{" "}
                {summary.returnDeadLetter} dead-letter
              </p>
            </div>
            <div className="kpi-tile">
              <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Source events
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                {summary.sourceTotal}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.sourceHeld} held · reconcile candidates{" "}
                {summary.reconciliationCandidates} · reconciliation{" "}
                {status.routeA.reconciliation.enabled ? "ON" : "OFF"}
              </p>
            </div>
          </div>

          <div className="grid gap-3 xl:grid-cols-2">
            <div className="rounded-md border border-border/60">
              <div className="border-b border-border/60 px-3 py-2">
                <p className="text-sm font-medium text-foreground">
                  Canonical strategy mappings (S6)
                </p>
              </div>
              {status.mappings.length === 0 ? (
                <p className="px-3 py-3 text-xs text-muted-foreground">
                  No Route A strategy mappings yet.
                </p>
              ) : (
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border/40">
                        <th className="px-3 py-1.5 font-medium">Strategy</th>
                        <th className="px-3 py-1.5 font-medium">External ID</th>
                        <th className="px-3 py-1.5 font-medium">Canonical ID</th>
                        <th className="px-3 py-1.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.mappings.slice(0, 10).map((mapping) => (
                        <tr key={mapping.id} className="border-b border-border/20 last:border-0">
                          <td className="px-3 py-1.5 text-foreground">
                            {mapping.strategy?.name ?? mapping.strategyId}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">
                            {mapping.externalStrategyId}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">
                            {mapping.canonicalStrategyId ?? "—"}
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {mapping.kuberStrategyStatus ?? mapping.mapStatus ?? "—"}
                            {mapping.configVersion ? ` · v${mapping.configVersion}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-md border border-border/60">
              <div className="border-b border-border/60 px-3 py-2">
                <p className="text-sm font-medium text-foreground">Recent return events</p>
              </div>
              {status.routeA.returns.recent.length === 0 ? (
                <p className="px-3 py-3 text-xs text-muted-foreground">
                  No signed return events received yet.
                </p>
              ) : (
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border/40">
                        <th className="px-3 py-1.5 font-medium">Event</th>
                        <th className="px-3 py-1.5 font-medium">Seq</th>
                        <th className="px-3 py-1.5 font-medium">Processing</th>
                        <th className="px-3 py-1.5 font-medium">Signal</th>
                        <th className="px-3 py-1.5 font-medium">Received</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.routeA.returns.recent.slice(0, 10).map((event) => (
                        <tr key={event.id} className="border-b border-border/20 last:border-0">
                          <td className="px-3 py-1.5 text-foreground">{event.eventType}</td>
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">
                            {event.sequence}
                          </td>
                          <td className="px-3 py-1.5">
                            <Badge variant={routeAReturnStatusTone(event.processingStatus)} size="sm">
                              {event.processingStatus}
                            </Badge>
                            {event.rejectionReason ? (
                              <p className="mt-0.5 break-words text-xs text-muted-foreground">
                                {event.rejectionReason}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">
                            {event.signalId}
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {formatWhen(event.receivedAt ?? null)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-md border border-border/60">
              <div className="border-b border-border/60 px-3 py-2">
                <p className="text-sm font-medium text-foreground">Recent signal outbox rows</p>
              </div>
              {status.routeA.signals.recent.length === 0 ? (
                <p className="px-3 py-3 text-xs text-muted-foreground">
                  No Route A signals persisted yet.
                </p>
              ) : (
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border/40">
                        <th className="px-3 py-1.5 font-medium">Signal</th>
                        <th className="px-3 py-1.5 font-medium">Type</th>
                        <th className="px-3 py-1.5 font-medium">Status</th>
                        <th className="px-3 py-1.5 font-medium">Feedback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.routeA.signals.recent.slice(0, 10).map((signal) => (
                        <tr key={signal.id} className="border-b border-border/20 last:border-0">
                          <td className="px-3 py-1.5">
                            <div className="font-mono text-foreground">{signal.signalId}</div>
                            <div className="text-muted-foreground">
                              {signal.strategy?.name ?? signal.sourceId}
                            </div>
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {signal.signalType}
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={routeASignalStatusTone(signal.status)} size="sm">
                                {signal.status}
                              </Badge>
                              {routeASignalRawStatuses(signal).map((rawStatus) => (
                                <Badge
                                  key={rawStatus}
                                  variant={routeARemoteStatusTone(rawStatus)}
                                  size="sm"
                                  title="Raw status reported by Main Kuber Alpha"
                                >
                                  Kuber: {rawStatus}
                                </Badge>
                              ))}
                            </div>
                            {signal.reasonCode ? (
                              <p className="mt-1 break-words text-xs text-muted-foreground">
                                {signal.reasonCode}
                                {signal.reasonMessage ? ` — ${signal.reasonMessage}` : ""}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {signal.latestReturnStatus ?? "—"}
                            {signal.lastReturnSequence ? ` · seq ${signal.lastReturnSequence}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-md border border-border/60">
              <div className="border-b border-border/60 px-3 py-2">
                <p className="text-sm font-medium text-foreground">Recent source intake events</p>
              </div>
              {status.routeA.sourceEvents.recent.length === 0 ? (
                <p className="px-3 py-3 text-xs text-muted-foreground">
                  No Route A source events recorded yet.
                </p>
              ) : (
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border/40">
                        <th className="px-3 py-1.5 font-medium">Source</th>
                        <th className="px-3 py-1.5 font-medium">Status</th>
                        <th className="px-3 py-1.5 font-medium">Reason</th>
                        <th className="px-3 py-1.5 font-medium">Received</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.routeA.sourceEvents.recent.slice(0, 10).map((event) => (
                        <tr key={event.id} className="border-b border-border/20 last:border-0">
                          <td className="px-3 py-1.5 text-foreground">
                            {event.provider}
                            <div className="font-mono text-xs text-muted-foreground">
                              {event.sourceId}
                            </div>
                          </td>
                          <td className="px-3 py-1.5">
                            <Badge variant={routeASourceEventTone(event.status)} size="sm">
                              {event.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-1.5 break-words text-muted-foreground">
                            {event.reasonCode ?? "—"}
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {formatWhen(event.receivedAt ?? null)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            This status view is read-only: no strategy activation, deployment, order or position
            action exists on this panel. Mapping and canonical-push actions are available in the
            operator panel above (admin/trader, flag-gated); reconciliation is a signed status
            query to Main Kuber Alpha performed under explicit admin/trader endpoints.
            {status.routeA.reconciliation.lastReconcileHint
              ? ` ${status.routeA.reconciliation.lastReconcileHint}`
              : ""}
          </p>
        </div>
      ) : null}
    </Card>
  );
}
