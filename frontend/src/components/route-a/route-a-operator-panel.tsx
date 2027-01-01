"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  UploadCloud,
  Workflow,
} from "lucide-react";
import { Badge, Button, Card, Input, useToast } from "@/components/ui";
import {
  enqueueRouteACanonicalPush,
  getRouteAStatus,
  processRouteACanonicalPush,
  reconcileRouteACanonicalStatuses,
  refreshRouteACanonicalStatus,
  retryRouteACanonicalPush,
  upsertRouteAMapping,
} from "@/api/route-a";
import { useAuth } from "@/lib/auth-context";
import { routeAContractLabel } from "@/lib/route-a";

export interface RouteAOperatorStrategy {
  id: string;
  name: string;
  status?: string | null;
  version?: string | number | null;
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const record = error as { message?: unknown; data?: { message?: unknown; error?: unknown } };
    if (typeof record.data?.message === "string" && record.data.message.trim()) return record.data.message;
    if (typeof record.message === "string" && record.message.trim()) return record.message;
  }
  return "Route A action failed";
}

function defaultExternalId(strategyId: string): string {
  return `SF-STRAT-${strategyId}`;
}

/**
 * Route A mapping & canonical publication operator panel.
 *
 * Engineering/configuration controls only:
 * - explicit owner/source/externalStrategyId mapping (PUT, audited),
 * - S6 canonical push enqueue/process/retry/refresh/reconcile (admin/trader,
 *   fail-closed while the canonical push flag is OFF),
 *
 * No strategy activation, order, execution, position or broker control exists
 * here; Main Kuber Alpha remains the activation/execution authority.
 */
export function RouteAOperatorPanel({
  strategies = [],
}: {
  strategies?: RouteAOperatorStrategy[];
}) {
  const { hasAccess, user } = useAuth();
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ["route-a", "status"],
    queryFn: () => getRouteAStatus(100),
    staleTime: 15000,
    retry: 1,
  });
  const status = statusQuery.data;
  const pushEnabled = Boolean(status?.config.flags.canonicalPush);

  const orderedStrategies = useMemo(
    () => strategies.slice().sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id))),
    [strategies],
  );
  const [selectedStrategyId, setSelectedStrategyId] = useState("");
  const [ownerSubLogin, setOwnerSubLogin] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [externalStrategyId, setExternalStrategyId] = useState("");

  const selectedMapping = useMemo(
    () => status?.mappings.find((item) => item.strategyId === selectedStrategyId) ?? null,
    [status, selectedStrategyId],
  );

  const refreshStatus = () => {
    void queryClient.invalidateQueries({ queryKey: ["route-a", "status"] });
  };

  const toastError = (title: string, error: unknown) => {
    addToast({ type: "error", title, message: errorMessage(error) });
  };

  const selectStrategy = (id: string) => {
    setSelectedStrategyId(id);
    const mapping = status?.mappings.find((item) => item.strategyId === id);
    setOwnerSubLogin(mapping?.ownerSubLogin ?? "");
    setSourceId(mapping?.sourceId ?? "");
    setExternalStrategyId(mapping?.externalStrategyId ?? (id ? defaultExternalId(id) : ""));
  };

  const saveMapping = useMutation({
    mutationFn: () => {
      if (!selectedStrategyId) throw new Error("Select a strategy first.");
      const owner = ownerSubLogin.trim();
      const source = sourceId.trim();
      const external = externalStrategyId.trim();
      return upsertRouteAMapping(selectedStrategyId, {
        ...(owner ? { ownerSubLogin: owner } : {}),
        sourceId: source || null,
        ...(external ? { externalStrategyId: external } : {}),
      });
    },
    onSuccess: (row) => {
      addToast({
        type: "success",
        title: "Route A mapping saved",
        message: `${row.strategy?.name ?? row.strategyId} mapped as ${row.externalStrategyId} (owner ${row.ownerSubLogin}${row.sourceId ? `, source ${row.sourceId}` : ""}).`,
      });
      refreshStatus();
    },
    onError: (error) => toastError("Route A mapping not saved", error),
  });

  const enqueue = useMutation({
    mutationFn: () => enqueueRouteACanonicalPush(selectedStrategyId, { exportedBy: user?.name || undefined }),
    onSuccess: (row) => {
      addToast({
        type: "success",
        title: "Canonical push queued",
        message: `Outbox ${row.status}. The strategy is published to Main Kuber Alpha only; SF never activates or orders.`,
      });
      refreshStatus();
    },
    onError: (error) => toastError("Canonical push not queued", error),
  });

  const processQueue = useMutation({
    mutationFn: () => processRouteACanonicalPush(20),
    onSuccess: (summary) => {
      addToast({
        type: summary.failed > 0 || summary.rejected > 0 || summary.deadLetter > 0 ? "warning" : "success",
        title: "Canonical push pass complete",
        message: `processed ${summary.processed}, sent ${summary.sent}, pending ${summary.pendingAck}, rejected ${summary.rejected}, failed ${summary.failed}, dead-letter ${summary.deadLetter}.`,
      });
      refreshStatus();
    },
    onError: (error) => toastError("Canonical push pass failed", error),
  });

  const refreshRemote = useMutation({
    mutationFn: () => refreshRouteACanonicalStatus(selectedStrategyId),
    onSuccess: (result) => {
      addToast({
        type: "success",
        title: "Remote status refreshed",
        message: `Mapping ${result.mapping.externalStrategyId}: ${result.mapping.kuberStrategyStatus ?? result.mapping.mapStatus ?? "status updated"}.`,
      });
      refreshStatus();
    },
    onError: (error) => toastError("Remote status refresh failed", error),
  });

  const reconcile = useMutation({
    mutationFn: () => reconcileRouteACanonicalStatuses(50),
    onSuccess: (result) => {
      addToast({
        type: result.failed > 0 ? "warning" : "success",
        title: "Canonical reconciliation complete",
        message: `checked ${result.checked}, succeeded ${result.succeeded}, failed ${result.failed}.`,
      });
      refreshStatus();
    },
    onError: (error) => toastError("Canonical reconciliation failed", error),
  });

  const retry = useMutation({
    mutationFn: (outboxId: string) => retryRouteACanonicalPush(outboxId),
    onSuccess: () => {
      addToast({ type: "success", title: "Canonical push reset", message: "The same outbox row is queued for retry." });
      refreshStatus();
    },
    onError: (error) => toastError("Canonical push retry failed", error),
  });

  const busy =
    saveMapping.isPending ||
    enqueue.isPending ||
    processQueue.isPending ||
    refreshRemote.isPending ||
    reconcile.isPending ||
    retry.isPending;
  const retryableRows = (status?.outbox ?? []).filter((row) =>
    ["ACK_REJECTED", "FAILED", "DEAD_LETTER"].includes(String(row.status).toUpperCase()),
  );

  return (
    <Card className="p-4" data-testid="route-a-operator-panel">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Workflow className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Route A mapping &amp; canonical deployment
          </h2>
          <p className="mt-0.5 max-w-3xl text-xs text-muted-foreground">
            Configure the explicit owner/source mapping and publish approved strategies to Main
            Kuber Alpha S6. No activation, order or execution control exists here; SF never
            activates a strategy and the Kuber Alpha four-eyes lifecycle remains separate.
          </p>
        </div>
        <Badge variant={pushEnabled ? "success" : "neutral"} size="sm">
          Canonical push: {pushEnabled ? "ON" : "OFF"}
        </Badge>
      </div>

      {!canWrite ? (
        <p className="mt-3 rounded-md border border-border/60 bg-muted/20 p-3 text-xs text-muted-foreground" data-testid="route-a-operator-readonly-note">
          Mapping and canonical deployment actions require the admin or trader role. Ask an
          authorised operator to configure the mapping; read-only status remains visible above.
        </p>
      ) : null}

      {statusQuery.isError ? (
        <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          Route A status unavailable: {errorMessage(statusQuery.error)}
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="route-a-operator-strategy" className="text-xs font-medium text-muted-foreground">
              Strategy
            </label>
            <select
              id="route-a-operator-strategy"
              data-testid="route-a-operator-strategy"
              aria-label="Route A strategy"
              className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={selectedStrategyId}
              onChange={(event) => selectStrategy(event.target.value)}
            >
              <option value="">Select a strategy…</option>
              {orderedStrategies.map((strategy) => (
                <option key={strategy.id} value={strategy.id}>
                  {strategy.name || strategy.id}
                  {strategy.status ? ` · ${strategy.status}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="route-a-operator-owner" className="text-xs font-medium text-muted-foreground">
              ownerSubLogin
            </label>
            <Input
              id="route-a-operator-owner"
              data-testid="route-a-operator-owner"
              className="mt-1 h-8 text-xs"
              placeholder="K01-01"
              value={ownerSubLogin}
              onChange={(event) => setOwnerSubLogin(event.target.value)}
              aria-label="Route A owner Sub Login"
            />
          </div>
          <div>
            <label htmlFor="route-a-operator-source" className="text-xs font-medium text-muted-foreground">
              sourceId (optional)
            </label>
            <Input
              id="route-a-operator-source"
              data-testid="route-a-operator-source"
              className="mt-1 h-8 text-xs"
              placeholder="SRC-…"
              value={sourceId}
              onChange={(event) => setSourceId(event.target.value)}
              aria-label="Route A sourceId"
            />
          </div>
          <div>
            <label htmlFor="route-a-operator-external" className="text-xs font-medium text-muted-foreground">
              externalStrategyId
            </label>
            <Input
              id="route-a-operator-external"
              data-testid="route-a-operator-external"
              className="mt-1 h-8 text-xs font-mono"
              placeholder="SF-STRAT-…"
              value={externalStrategyId}
              onChange={(event) => setExternalStrategyId(event.target.value)}
              aria-label="Route A external strategy id"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid="route-a-operator-save-mapping"
            disabled={!canWrite || !selectedStrategyId || busy}
            onClick={() => saveMapping.mutate()}
          >
            {saveMapping.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
            Save mapping
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="route-a-operator-enqueue"
            disabled={!canWrite || !selectedStrategyId || !pushEnabled || busy}
            onClick={() => enqueue.mutate()}
          >
            {enqueue.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="mr-1.5 h-3.5 w-3.5" />}
            Queue S6 push
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="route-a-operator-process"
            disabled={!canWrite || !pushEnabled || busy}
            onClick={() => processQueue.mutate()}
          >
            {processQueue.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
            Process queue
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="route-a-operator-refresh"
            disabled={!canWrite || !selectedStrategyId || !pushEnabled || busy}
            onClick={() => refreshRemote.mutate()}
          >
            {refreshRemote.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1.5 h-3.5 w-3.5" />}
            Refresh remote status
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="route-a-operator-reconcile"
            disabled={!canWrite || !pushEnabled || busy}
            onClick={() => reconcile.mutate()}
          >
            {reconcile.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
            Reconcile mappings
          </Button>
        </div>

        <p className="text-xs text-muted-foreground" data-testid="route-a-operator-mode-note">
          Environment {status?.config.environment ?? "DISABLED"} · contract{" "}
          {routeAContractLabel(status?.config.contractStatus)}. Mapping can be prepared now;
          S6 push actions stay disabled while `ROUTE_A_CANONICAL_PUSH_ENABLED` is OFF and require
          PAPER-only configuration + written approval before sending.
        </p>

        {selectedMapping ? (
          <p className="text-xs text-muted-foreground" data-testid="route-a-operator-current-mapping">
            Current mapping: {selectedMapping.externalStrategyId} · owner {selectedMapping.ownerSubLogin} ·{" "}
            canonical {selectedMapping.canonicalStrategyId ?? "not assigned"} · config version{" "}
            {selectedMapping.configVersion ?? "—"} · {selectedMapping.kuberStrategyStatus ?? selectedMapping.mapStatus ?? "no status"}.
          </p>
        ) : selectedStrategyId ? (
          <p className="text-xs text-muted-foreground" data-testid="route-a-operator-current-mapping">
            No Route A mapping saved for the selected strategy yet.
          </p>
        ) : null}

        {retryableRows.length > 0 ? (
          <div className="rounded-md border border-border/60 p-2">
            <p className="text-xs font-medium text-foreground">Canonical push rows needing attention</p>
            <ul className="mt-1 space-y-1">
              {retryableRows.slice(0, 5).map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">{row.externalStrategyId}</span>
                  <Badge variant="destructive" size="sm">{row.status}</Badge>
                  <span className="break-words">{row.reasonMessage || row.lastError || row.reasonCode || "—"}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto"
                    data-testid={`route-a-operator-retry-${row.id}`}
                    disabled={!canWrite || !pushEnabled || busy}
                    onClick={() => retry.mutate(row.id)}
                  >
                    Retry
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
