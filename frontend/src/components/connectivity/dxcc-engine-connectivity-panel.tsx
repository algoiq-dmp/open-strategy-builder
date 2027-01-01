"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Button, Card } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useVisibilityAwareInterval } from "@/lib/visibility";
import {
  ConnectivityServiceApi,
  type DxccEngineConnectivitySnapshot,
  type DxccEngineRow,
} from "@/api/connectivity";

const STATUS_TONE = (status: string): "success" | "warning" | "destructive" | "info" | "neutral" => {
  const s = String(status || "").toUpperCase();
  if (s === "LIVE" || s === "ACTIVE") return "success";
  if (s === "DEGRADED" || s === "DELAYED" || s === "STALE") return "warning";
  if (s === "DISCONNECTED" || s === "FAILED" || s === "UNAVAILABLE") return "destructive";
  if (s === "NOT_CONFIGURED" || s === "DISABLED") return "neutral";
  return "info";
};

function fmtTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

function fmtNum(value: unknown, digits = 2): string {
  if (value === null || value === undefined) return "—";
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-IN", { maximumFractionDigits: digits }) : "—";
}

function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const inputCls = "rounded border border-input bg-background px-2 py-1.5 text-sm";
const btnXs = "h-7 px-2 text-sm";

export function DxccEngineConnectivityPanel({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const canRefresh = user?.role === "admin" || user?.role === "trader";
  const [snapshot, setSnapshot] = useState<DxccEngineConnectivitySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [expandedEngine, setExpandedEngine] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const snap = await ConnectivityServiceApi.dxccEngines();
      setSnapshot(snap);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : "Could not load DXCC engine information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  // Sprint 4: pause the 15 s engine-status refresh while the tab is hidden/offline.
  useVisibilityAwareInterval(() => { void load(); }, 15000);

  const refresh = async () => {
    setBusy(true);
    setError(null);
    try {
      const snap = await ConnectivityServiceApi.refreshDxccEngines();
      setSnapshot(snap);
    } catch (err: any) {
      setError(err?.message || err?.data?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const engines = snapshot?.engines || [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return engines.filter((engine: DxccEngineRow) => {
      if (statusFilter && engine.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        engine.engineId, engine.engineName, engine.dxccIdentityKey, engine.dxccIdentityType,
        engine.category, engine.layer, engine.networkZone, engine.mappedEngineId, engine.mappedEngineId,
        engine.dxccStatus, engine.ownerUserId, engine.clientId,
      ].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [engines, search, statusFilter]);

  const summary = snapshot?.summary;
  const staleOrUnavailable = Boolean(snapshot && (!snapshot.available || snapshot.stale));
  const noCredential = snapshot?.errorCode === "DXCC_READ_CREDENTIAL_NOT_CONFIGURED";

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">DXCC Engine Information &amp; Live Status (read-only)</h2>
            <p className="mt-0.5 max-w-3xl text-sm leading-6 text-muted-foreground">
              DXCC is the single source of truth for registered engine information and live connectivity status
              (LIVE / DEGRADED / STALE / DISCONNECTED / UNAVAILABLE / NOT_CONFIGURED), heartbeat age, latency, connections
              and connectivity alerts. Strategy Factory reads DXCC read-only (consolidated v1 API when deployed, otherwise
              legacy read-only connections/identities/alerts endpoints labelled legacy-fallback) — it never probes engines,
              changes DXCC, places orders, imports positions/trades or triggers live trading.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {snapshot ? (
              <>
                <Badge variant={snapshot.available && !snapshot.stale ? "success" : "warning"} size="sm">
                  {snapshot.available && !snapshot.stale ? "DXCC AVAILABLE" : snapshot.stale ? "STALE SNAPSHOT" : "UNAVAILABLE"}
                </Badge>
                <Badge variant={snapshot.credentialConfigured ? "info" : "neutral"} size="sm">
                  {snapshot.credentialConfigured ? "READ KEY CONFIGURED" : "READ KEY NOT CONFIGURED"}
                </Badge>
              </>
            ) : null}
            <Button size="sm" variant="outline" className={btnXs} disabled={loading || busy} onClick={() => void load()}>Reload</Button>
            {canRefresh ? (
              <Button size="sm" className={btnXs} disabled={busy} onClick={() => void refresh()}>
                {busy ? "Refreshing DXCC…" : "Refresh DXCC Engines"}
              </Button>
            ) : null}
          </div>
        </div>

        {error ? <div className="mt-3 rounded border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">{error}</div> : null}
        {loading && !snapshot ? <div className="mt-3 text-sm text-muted-foreground">Loading DXCC engine information…</div> : null}

        {snapshot ? (
          <div className="mt-3 space-y-3">
            {snapshot.error || snapshot.stale || noCredential ? (
              <div className={`rounded-md border p-2.5 text-xs ${noCredential ? "border-warning/50 bg-warning/10 text-warning" : "border-destructive/40 bg-destructive/10 text-destructive"}`}>
                <div className="font-semibold">
                  {snapshot.errorCode || (snapshot.stale ? "DXCC_STALE_SNAPSHOT" : "DXCC_UNAVAILABLE")}
                </div>
                <div className="mt-0.5">{snapshot.error || snapshot.staleReason || snapshot.message}</div>
                {noCredential ? (
                  <div className="mt-1 text-xs">
                    Open the API &amp; Connectivity tab → Connections → conn-strategy-factory-dxcc → import either the DXCC
                    read-only API key (x-api-key with scope connectivity:read) or the legacy DXCC read-only username + password,
                    then Refresh DXCC Engines.
                  </div>
                ) : null}
                {snapshot.stale && snapshot.lastSuccessfulSyncUtc ? (
                  <div className="mt-1 text-xs">
                    Showing last successful DXCC synchronization from {fmtTime(snapshot.lastSuccessfulSyncUtc)} marked STALE.
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Source", `${snapshot.source} · API ${snapshot.apiMode} · schema ${snapshot.schemaVersion}`],
                ["DXCC base URL", snapshot.baseUrl || "—"],
                ["Last successful sync", fmtTime(snapshot.lastSuccessfulSyncUtc)],
                ["Last attempt", fmtTime(snapshot.lastAttemptUtc)],
                ["Next poll", fmtTime(snapshot.nextPollUtc)],
                ["Poll / stale thresholds", `${snapshot.pollIntervalSeconds}s poll · ${snapshot.staleAfterSeconds}s stale · policy ${snapshot.freshnessPolicy}`],
                ["Credential source", snapshot.credentialSource || (snapshot.credentialConfigured ? "configured" : "not configured")],
                ["Consecutive failures", String(snapshot.consecutiveFailures)],
                ["DXCC generated", fmtTime(snapshot.dxccGeneratedAtUtc)],
                ["Last refresh duration", snapshot.lastRefreshDurationMs != null ? `${fmtNum(snapshot.lastRefreshDurationMs, 1)} ms` : "—"],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-md border border-border/50 bg-muted/20 px-2.5 py-2">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
                  <div className="mt-0.5 truncate font-mono text-sm text-foreground" title={String(value)}>{value}</div>
                </div>
              ))}
            </div>

            {snapshot.warnings && snapshot.warnings.length > 0 ? (
              <div className="rounded border border-warning/40 bg-warning/10 p-2 text-sm text-warning">
                {snapshot.warnings.map((w, i) => <div key={i}>{w}</div>)}
              </div>
            ) : null}

            {summary ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {[
                  ["Registered engines", summary.totalEngines],
                  ["Live", summary.live],
                  ["Degraded", summary.degraded],
                  ["Stale", summary.stale],
                  ["Disconnected", summary.disconnected],
                  ["Unavailable", summary.unavailable],
                  ["Not configured", summary.notConfigured],
                  ["Active alerts", summary.activeAlerts],
                  ["Avg latency (ms)", summary.averageLatencyMs],
                  ["Connections active/total", `${summary.activeConnections}/${summary.totalConnections}`],
                  ["Degraded connections", summary.degradedConnections],
                  ["Failed connections", summary.failedConnections],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-lg border border-border bg-card p-2.5">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-foreground">
                      {typeof value === "number" ? fmtNum(value) : (value ?? "—")}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {!compact ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  className={inputCls}
                  style={{ width: 220 }}
                  placeholder="Search engine, identity, category, mapping…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search DXCC engines"
                />
                <select
                  className={inputCls}
                  style={{ width: "auto" }}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter DXCC engines by live status"
                >
                  <option value="">All live statuses</option>
                  {["LIVE", "DEGRADED", "STALE", "DISCONNECTED", "UNAVAILABLE", "NOT_CONFIGURED"].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <span className="text-muted-foreground">
                  Showing {filtered.length} of {engines.length} registered DXCC engine{engines.length === 1 ? "" : "s"}
                </span>
              </div>
            ) : null}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-muted-foreground">
                    <th className="py-1.5 pr-2">Engine</th>
                    <th className="py-1.5 pr-2">Category / Layer</th>
                    <th className="py-1.5 pr-2">Strategy Factory mapping</th>
                    <th className="py-1.5 pr-2">Live status</th>
                    <th className="py-1.5 pr-2">Heartbeat</th>
                    <th className="py-1.5 pr-2">Latency</th>
                    <th className="py-1.5 pr-2">API / WS / Worker</th>
                    <th className="py-1.5 pr-2">Connections</th>
                    <th className="py-1.5 pr-2">Alerts</th>
                    <th className="py-1.5">DXCC dashboard</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((engine) => {
                    const dashboardUrl = safeHttpUrl(engine.dashboardUrl);
                    const expanded = expandedEngine === engine.engineId;
                    const hasDetails = (engine.alerts?.length || 0) > 0 || (engine.connections?.length || 0) > 0 || Boolean(engine.notes);
                    return (
                      <React.Fragment key={engine.engineId}>
                        <tr className="border-b border-border/20 align-top">
                          <td className="py-2 pr-2">
                            <button
                              type="button"
                              className="text-left"
                              onClick={() => setExpandedEngine(expanded ? null : engine.engineId)}
                              disabled={!hasDetails}
                            >
                              <div className="font-medium text-foreground">{engine.engineName}</div>
                              <div className="font-mono text-sm text-muted-foreground">{engine.engineId}</div>
                              <div className="text-sm text-muted-foreground">{engine.dxccIdentityKey}</div>
                            </button>
                          </td>
                          <td className="py-2 pr-2 text-muted-foreground">
                            <div>{engine.category || "—"}</div>
                            <div className="text-xs">{engine.layer || "—"} {engine.networkZone ? `· ${engine.networkZone}` : ""}</div>
                          </td>
                          <td className="py-2 pr-2">
                            <div className="font-mono">{engine.mappedEngineId || "—"}</div>
                            <div className="text-sm text-muted-foreground">{engine.engineMappingStatus}</div>
                          </td>
                          <td className="py-2 pr-2">
                            <Badge variant={STATUS_TONE(engine.status)} size="sm">{engine.status}</Badge>
                            {engine.dxccStatus && engine.dxccStatus !== engine.status ? (
                              <div className="mt-0.5 text-sm text-muted-foreground">DXCC raw: {engine.dxccStatus}</div>
                            ) : null}
                          </td>
                          <td className="py-2 pr-2">
                            <div>{fmtTime(engine.lastHeartbeatUtc)}</div>
                            <div className="text-sm text-muted-foreground">
                              {engine.heartbeatAgeSeconds != null ? `age ${fmtNum(engine.heartbeatAgeSeconds, 1)}s` : "age —"}
                              {engine.heartbeatSource ? ` · ${engine.heartbeatSource}` : ""}
                            </div>
                          </td>
                          <td className="py-2 pr-2">
                            {engine.averageLatencyMs != null || engine.connectionLatencyMs != null
                              ? `${fmtNum(engine.averageLatencyMs ?? engine.connectionLatencyMs)} ms`
                              : "—"}
                            {engine.latencySource ? <div className="text-sm text-muted-foreground">{engine.latencySource}</div> : null}
                          </td>
                          <td className="py-2 pr-2 text-muted-foreground">
                            <div>API: {engine.apiStatus || "—"}</div>
                            <div>WS: {engine.websocketStatus || "—"}</div>
                            <div>Worker: {engine.workerStatus || "—"}</div>
                            {engine.healthProbeStatus ? <div>Probe: {engine.healthProbeStatus}</div> : null}
                          </td>
                          <td className="py-2 pr-2">
                            <div>{engine.connectionsTotal ?? engine.connections?.length ?? 0} total</div>
                            {engine.worstConnectionStatus ? <div className="text-sm text-muted-foreground">worst {engine.worstConnectionStatus}</div> : null}
                          </td>
                          <td className="py-2 pr-2">
                            <Badge variant={engine.activeAlerts > 0 ? "destructive" : "neutral"} size="sm">{engine.activeAlerts}</Badge>
                          </td>
                          <td className="py-2">
                            {dashboardUrl ? (
                              <a href={dashboardUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                                Open {engine.dashboardPath}
                              </a>
                            ) : "—"}
                          </td>
                        </tr>
                        {expanded && hasDetails ? (
                          <tr className="border-b border-border/30 bg-muted/20">
                            <td colSpan={10} className="px-2 py-2 text-xs">
                              {engine.notes ? <div className="text-muted-foreground">Notes: {engine.notes}</div> : null}
                              {engine.alerts && engine.alerts.length > 0 ? (
                                <div className="mt-1 space-y-1">
                                  <div className="font-semibold">Active alerts ({engine.alerts.length})</div>
                                  {engine.alerts.map((a) => (
                                    <div key={a.alertId || `${a.title}-${a.createdAtUtc}`} className="text-muted-foreground">
                                      <Badge variant={STATUS_TONE(String(a.severity || ""))} size="sm">{a.severity || a.rawSeverity || "ALERT"}</Badge>{" "}
                                      {a.title || a.message || "DXCC alert"} · {a.status || "open"} · {fmtTime(a.createdAtUtc)}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                              {engine.connections && engine.connections.length > 0 ? (
                                <div className="mt-1 space-y-1">
                                  <div className="font-semibold">DXCC connections ({engine.connections.length})</div>
                                  {engine.connections.map((c) => (
                                    <div key={c.connectionId} className="font-mono text-sm text-muted-foreground">
                                      {c.connectionId} · {c.name || "—"} · role {c.role || "—"} · {c.protocol || "—"}/{c.mode || "—"} · status {c.dxccStatus || "—"} · auth {c.authStatus || "—"} · latency {c.averageLatencyMs != null ? `${fmtNum(c.averageLatencyMs)} ms` : "—"} · last heartbeat {fmtTime(c.lastHeartbeatUtc)}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        ) : null}
                      </React.Fragment>
                    );
                  })}
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-4 text-center text-muted-foreground">
                        {engines.length === 0
                          ? "No DXCC engine information available yet. Configure the DXCC read-only API key and refresh, or check DXCC availability."
                          : "No DXCC engines match the current filter."}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

export default DxccEngineConnectivityPanel;

