"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, useToast } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useVisibilityAwareInterval } from "@/lib/visibility";
import {
  ConnectivityServiceApi,
  copyText,
  downloadConnectivityDoc,
  type ConnectivityAlert,
  type ConnectivityApiKey,
  type ConnectivityApiKeyCreated,
  type ConnectivityConnection,
  type ConnectivityOverview,
  type ConnectivityScreener,
} from "@/api/connectivity";
import { DxccEngineConnectivityPanel } from "@/components/connectivity/dxcc-engine-connectivity-panel";

type Tab = "dashboard" | "dxcc" | "keys" | "screeners" | "connections" | "alerts" | "audit" | "docs";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "dashboard", label: "Connection Overview" },
  { id: "dxcc", label: "DXCC Engines" },
  { id: "keys", label: "API Keys" },
  { id: "screeners", label: "Screeners" },
  { id: "connections", label: "Connections" },
  { id: "alerts", label: "Persistent Alerts" },
  { id: "audit", label: "Audit" },
  { id: "docs", label: "API Documentation" },
];

const STATUS_TONE = (status: string): "success" | "warning" | "destructive" | "info" | "neutral" => {
  const s = String(status || "").toUpperCase();
  if (s === "ACTIVE" || s === "HEALTHY" || s === "SUCCESS" || s === "AUTHENTICATED" || s === "RESOLVED" || s === "GRACE") return "success";
  if (s === "FAILED" || s === "REVOKED" || s === "EXPIRED" || s === "FAILURE" || s === "DISABLED" || s === "AUTH_FAILED") return "destructive";
  if (s === "DEGRADED" || s === "RECONNECTING" || s === "CONNECTING" || s === "AUTHENTICATING" || s === "HANDSHAKE_PENDING" || s === "OPEN" || s === "ACKNOWLEDGED") return "warning";
  if (s === "DISCONNECTED" || s === "UNKNOWN" || s === "NOT_CONFIGURED") return "neutral";
  return "info";
};

function fmtTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}
function fmtNum(value: unknown, digits = 2): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-IN", { maximumFractionDigits: digits }) : "—";
}

const inputCls = "w-full rounded border border-input bg-background px-2 py-1.5 text-sm";
const btnXs = "h-7 px-2 text-sm";

function SecretReveal({ created, onDismiss }: { created: ConnectivityApiKeyCreated | null; onDismiss: () => void }) {
  const toast = useToast();
  if (!created) return null;
  const config = created.connectionConfigJson || JSON.stringify(created.connectionConfig || {}, null, 2);
  return (
    <Card className="border border-primary/50 bg-primary/5">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">Copy secret now — shown once</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        <div className="rounded bg-background p-2 font-mono break-all">{created.secret}</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className={btnXs} onClick={async () => { toast.addToast({ type: (await copyText(created.secret)) ? "success" : "error", title: "Copy API key" }); }}>Copy API Key</Button>
          <Button size="sm" variant="outline" className={btnXs} onClick={async () => { toast.addToast({ type: (await copyText(config)) ? "success" : "error", title: "Copy Connection Configuration" }); }}>Copy Connection Configuration</Button>
          <Button size="sm" variant="ghost" className={btnXs} onClick={onDismiss}>Dismiss</Button>
        </div>
        <p className="text-sm text-muted-foreground">{created.warning || "Secrets are never returned by list/detail APIs and never included in alert payloads."}</p>
      </CardContent>
    </Card>
  );
}

export function ConnectivityConsole({ compact = false }: { compact?: boolean }) {
  const { user, hasAccess } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === "admin";
  const isOperator = isAdmin || user?.role === "trader";
  const canRead = hasAccess("analyst");
  const [tab, setTab] = useState<Tab>(compact ? "dashboard" : "dashboard");
  const [overview, setOverview] = useState<ConnectivityOverview | null>(null);
  const [identities, setIdentities] = useState<Array<Record<string, any>>>([]);
  const [keys, setKeys] = useState<ConnectivityApiKey[]>([]);
  const [catalog, setCatalog] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [created, setCreated] = useState<ConnectivityApiKeyCreated | null>(null);
  const [filters, setFilters] = useState({ engine: "", screener: "", status: "", user: "", client: "" });
  const [keyForm, setKeyForm] = useState({ identityId: "ganesh", label: "primary", validityDays: "90", scopes: "" });
  const [screenerForm, setScreenerForm] = useState({ screenerId: "", name: "", ownerUserId: "", clientId: "", description: "" });
  const [strategyForm, setStrategyForm] = useState<{ screenerId: string; strategyName: string; strategyId: string; configJson: string }>({ screenerId: "", strategyName: "", strategyId: "", configJson: "{\n  \"family\": \"CUSTOM\"\n}" });
  const [selectedConnection, setSelectedConnection] = useState<string>("");
  const [credentialForm, setCredentialForm] = useState({ keyId: "", secret: "", expiresAtUtc: "" });
  const [readCredentialForm, setReadCredentialForm] = useState({ keyId: "", username: "", secret: "", expiresAtUtc: "" });
  const [logs, setLogs] = useState<Record<string, any> | null>(null);
  const [audit, setAudit] = useState<Array<Record<string, any>>>([]);
  const [selectedScreener, setSelectedScreener] = useState<string>("");
  const [events, setEvents] = useState<Array<Record<string, any>>>([]);
  const [includeResolved, setIncludeResolved] = useState(false);
  const [latencySeries, setLatencySeries] = useState<Array<Record<string, any>>>([]);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const loadOverview = useCallback(async (activeFilters = filtersRef.current) => {
    try {
      const ov = await ConnectivityServiceApi.overview(activeFilters);
      setOverview(ov);
      setLatencySeries(Array.isArray(ov.series?.heartbeatHistory) ? ov.series.heartbeatHistory.slice(-40) : []);
      setError(null);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : "Could not load connectivity state.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStatic = useCallback(async () => {
    try {
      const [ids, ks, cat] = await Promise.all([
        ConnectivityServiceApi.identities(),
        ConnectivityServiceApi.keys(),
        ConnectivityServiceApi.catalog(),
      ]);
      const identityRows = Array.isArray(ids.identities) ? ids.identities : [];
      setIdentities(identityRows);
      setKeys(Array.isArray(ks.keys) ? ks.keys : []);
      setCatalog(Array.isArray(cat.components) ? cat.components : []);
      if (identityRows.length) {
        setKeyForm((f) => (f.identityId ? f : { ...f, identityId: identityRows[0].identityId }));
      }
    } catch (err: any) {
      setError(err instanceof Error ? err.message : "Could not load connectivity state.");
    }
  }, []);

  const load = useCallback(async () => {
    if (!canRead) return;
    await Promise.all([loadOverview(filtersRef.current), loadStatic()]);
  }, [canRead, loadOverview, loadStatic]);

  useEffect(() => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    void loadStatic();
  }, [canRead, loadStatic]);

  // Debounce filter typing: only the overview query depends on filters.
  useEffect(() => {
    if (!canRead) return;
    const timer = setTimeout(() => { void loadOverview(filters); }, 250);
    return () => clearTimeout(timer);
  }, [canRead, filters, loadOverview]);

  // Sprint 4: pause the 5 s overview refresh while the tab is hidden/offline.
  useVisibilityAwareInterval(
    () => { void loadOverview(filtersRef.current); },
    5000,
    { enabled: canRead },
  );

  useEffect(() => {
    if (tab === "audit" && canRead) {
      void ConnectivityServiceApi.audit(300).then((r) => setAudit(Array.isArray(r.entries) ? r.entries : [])).catch(() => undefined);
    }
  }, [tab, canRead]);
  useEffect(() => {
    if (!selectedScreener) return;
    void ConnectivityServiceApi.screenerEvents(selectedScreener).then((r) => setEvents(Array.isArray(r.events) ? r.events : [])).catch(() => setEvents([]));
  }, [selectedScreener, overview?.generatedAtUtc]);

  const run = async (key: string, fn: () => Promise<void>, successMessage?: string) => {
    setBusy(key);
    try {
      await fn();
      if (successMessage) toast.addToast({ type: "success", title: "API & Connectivity", message: successMessage });
      await load();
    } catch (err: any) {
      const message = err?.message || err?.data?.message || err?.data?.error?.message || String(err);
      toast.addToast({ type: "error", title: "Connectivity action failed", message });
    } finally {
      setBusy(null);
    }
  };

  if (!canRead) {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          API &amp; Connectivity requires analyst, trader, risk approver or admin access. Your current role cannot view
          or manage keys, connections or connectivity audit data.
        </CardContent>
      </Card>
    );
  }

  const screeners: ConnectivityScreener[] = overview?.screeners || [];
  const connections: ConnectivityConnection[] = overview?.connections || [];
  const alerts: ConnectivityAlert[] = overview?.alerts || [];
  const selectedConnectionRow = connections.find((c) => c.connectionId === selectedConnection) || null;

  const tabs = compact ? TABS.filter((t) => t.id === "dashboard" || t.id === "dxcc" || t.id === "keys" || t.id === "connections") : TABS;

  return (
    <div className="space-y-4">
      {alerts.length > 0 ? (
        <div className="fixed bottom-4 right-4 z-[90] w-[min(420px,calc(100vw-2rem))] rounded-lg border border-destructive bg-card p-3 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-destructive">Persistent connection alert ({alerts[0].notificationCount}×)</div>
              <div className="mt-1 text-sm text-foreground">{alerts[0].title}</div>
              <div className="text-sm text-muted-foreground">{alerts[0].errorDescription}</div>
              <div className="mt-1 text-sm text-muted-foreground">
                Failure {fmtTime(alerts[0].failureTimestampUtc)} · last heartbeat {fmtTime(alerts[0].lastSuccessfulHeartbeatUtc)} · retries {alerts[0].retryCount} · credential {alerts[0].credentialStatus}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">Corrective action: {alerts[0].correctiveAction}</div>
              <div className="mt-1 text-sm text-muted-foreground">Repeats every {alerts[0].repeatSeconds}s until recovered or resolved.</div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {isAdmin || user?.role === "trader" ? (
              <Button size="sm" variant="outline" className={btnXs} disabled={busy !== null} onClick={() => void run("ack", async () => { await ConnectivityServiceApi.ackAlert(alerts[0].alertId); }, "Alert acknowledged (monitoring continues)")}>
                Acknowledge
              </Button>
            ) : null}
            {isAdmin ? (
              <Button size="sm" variant="destructive" className={btnXs} disabled={busy !== null} onClick={() => void run("resolve", async () => { await ConnectivityServiceApi.resolveAlert(alerts[0].alertId, "Resolved by operator"); }, "Alert resolved")}>
                Resolve incident
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm leading-6 text-muted-foreground">
        <strong className="text-foreground">Strategy Factory boundary:</strong> no live trading · no positions · no trade imports.
        Kuber Alpha owns execution, orders and operational positions. Vega is shared only for getting informed informational
        outputs (read-only); DXCC is the read-only source for engine information and all live status.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="API and Connectivity sections">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
              className={`rounded-md border px-2.5 py-1.5 text-sm font-medium ${tab === t.id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted"}`}
              onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className={btnXs} onClick={() => void load()} disabled={loading}>Refresh</Button>
          {!compact ? null : <Link href="/connectivity" className="text-sm text-primary hover:underline">Open central dashboard</Link>}
        </div>
      </div>

      {error ? <div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">{error}</div> : null}
      {loading && !overview ? <div className="text-sm text-muted-foreground">Loading API &amp; Connectivity dashboard…</div> : null}
      <SecretReveal created={created} onDismiss={() => setCreated(null)} />

      {tab === "dashboard" && overview ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {[
              ["Registered engines", overview.totals.registeredEngines],
              ["Screeners", overview.totals.registeredScreeners],
              ["Strategies", overview.totals.registeredStrategies],
              ["Configured connections", overview.totals.configuredConnections],
              ["Active", overview.totals.activeConnections],
              ["Disconnected", overview.totals.disconnectedConnections],
              ["Degraded", overview.totals.degradedConnections],
              ["Failed", overview.totals.failedConnections],
              ["Expired/revoked keys", overview.totals.expiredApiKeys],
              ["Auth failures", overview.totals.authenticationFailures],
              ["Avg latency (ms)", overview.totals.averageLatencyMs],
              ["Total downtime (s)", overview.totals.totalDowntimeSeconds],
              ["Pending alerts", overview.totals.pendingAlerts],
              ["Screener events", overview.totals.totalScreenerEvents],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-border bg-card p-2.5">
                <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-foreground">{typeof value === "number" ? fmtNum(value) : (value ?? "—")}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={STATUS_TONE(overview.overallStatus)} size="sm">Overall: {overview.overallStatus}</Badge>
            <select className={inputCls} style={{ width: "auto" }} value={filters.engine} onChange={(e) => setFilters({ ...filters, engine: e.target.value })} aria-label="Filter by engine">
              <option value="">All engines</option>
              {identities.map((i) => <option key={i.identityId} value={i.identityId}>{i.identityId}</option>)}
            </select>
            <select className={inputCls} style={{ width: "auto" }} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Filter by connection status">
              <option value="">All statuses</option>
              {["ACTIVE", "DISCONNECTED", "DISABLED", "DEGRADED", "RECONNECTING", "FAILED", "HANDSHAKE_PENDING"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input className={inputCls} style={{ width: 140 }} placeholder="Screener ID" value={filters.screener} onChange={(e) => setFilters({ ...filters, screener: e.target.value })} />
            <input className={inputCls} style={{ width: 140 }} placeholder="User ID" value={filters.user} onChange={(e) => setFilters({ ...filters, user: e.target.value })} />
            <input className={inputCls} style={{ width: 140 }} placeholder="Client ID" value={filters.client} onChange={(e) => setFilters({ ...filters, client: e.target.value })} />
            <Button size="sm" variant="ghost" className={btnXs} onClick={() => setFilters({ engine: "", screener: "", status: "", user: "", client: "" })}>Clear filters</Button>
          </div>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Connections ({connections.length})</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead><tr className="border-b border-border/50 text-muted-foreground"><th className="py-1">Connection</th><th>Source → Destination</th><th>Type</th><th>Status</th><th>Auth</th><th>Last heartbeat</th><th>Latency</th><th>Alerts</th><th /></tr></thead>
                <tbody>
                  {connections.map((c) => (
                    <tr key={c.connectionId} className="border-b border-border/20">
                      <td className="py-1.5 font-mono">{c.connectionId}</td>
                      <td>{c.sourceEngineId} → {c.destinationEngineId}</td>
                      <td>{c.adapter} · {c.direction} · {c.protocol}</td>
                      <td><Badge variant={STATUS_TONE(c.status)} size="sm">{c.status}</Badge></td>
                      <td><Badge variant={STATUS_TONE(c.authStatus)} size="sm">{c.authStatus}</Badge></td>
                      <td>{fmtTime(c.lastHeartbeatAtUtc)}</td>
                      <td>{c.lastLatencyMs !== null && c.lastLatencyMs !== undefined ? `${fmtNum(c.lastLatencyMs)} ms` : "—"}</td>
                      <td>{c.pendingAlerts}</td>
                      <td><Button size="sm" variant="ghost" className={btnXs} onClick={() => { setTab("connections"); setSelectedConnection(c.connectionId); }}>Inspect</Button></td>
                    </tr>
                  ))}
                  {connections.length === 0 ? <tr><td colSpan={9} className="py-3 text-center text-muted-foreground">No connections match the filter.</td></tr> : null}
                </tbody>
              </table>
            </CardContent>
          </Card>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Heartbeat / latency history</CardTitle></CardHeader>
              <CardContent>
                {latencySeries.length === 0 ? <p className="text-sm text-muted-foreground">No heartbeats recorded yet. Configure a connection credential and test connection.</p> : (
                  <div className="flex h-24 items-end gap-0.5">
                    {latencySeries.map((h, idx) => {
                      const max = Math.max(1, ...latencySeries.map((x) => Number(x.latencyMs) || 1));
                      const height = Math.max(4, Math.round(((Number(h.latencyMs) || 1) / max) * 90));
                      return <div key={idx} title={`${fmtTime(h.atUtc)} · ${h.ok ? "OK" : "FAIL"} · ${fmtNum(h.latencyMs)}ms`} className={`w-2 rounded-t ${h.ok ? "bg-primary/70" : "bg-destructive"}`} style={{ height }} />;
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Authentication failures &amp; recovery</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm text-muted-foreground">
                <div>Failed auth events: {overview.series.authFailures.length} · Recovery events: {overview.series.recovery.length}</div>
                {overview.series.authFailures.slice(-5).reverse().map((a, idx) => (
                  <div key={idx}>{fmtTime(a.atUtc)} · {a.operation} · {a.identity || "—"} · {a.reason || "—"}</div>
                ))}
                {overview.series.recovery.slice(-5).reverse().map((r, idx) => (
                  <div key={`rec-${idx}`}>Recovered {fmtTime(r.recoveredAtUtc)} · {r.connectionId} · downtime {r.downtimeSeconds}s · retries {r.retries}</div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "dxcc" ? (
        <DxccEngineConnectivityPanel compact={compact} />
      ) : null}

      {tab === "keys" ? (
        <div className="space-y-4">
          {isAdmin ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Generate API key</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <label className="space-y-1 text-sm">Identity / Engine
                    <select className={inputCls} value={keyForm.identityId} onChange={(e) => setKeyForm({ ...keyForm, identityId: e.target.value })}>
                      {identities.filter((i) => i.kind !== "SCREENER").map((i) => <option key={i.identityId} value={i.identityId}>{i.identityId} ({i.kind})</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm">Label
                    <input className={inputCls} value={keyForm.label} onChange={(e) => setKeyForm({ ...keyForm, label: e.target.value })} placeholder="primary" />
                  </label>
                  <label className="space-y-1 text-sm">Validity (days, blank = never)
                    <input className={inputCls} type="number" min={1} value={keyForm.validityDays} onChange={(e) => setKeyForm({ ...keyForm, validityDays: e.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm">Scopes (comma, blank = default)
                    <input className={inputCls} value={keyForm.scopes} onChange={(e) => setKeyForm({ ...keyForm, scopes: e.target.value })} placeholder="engine.handshake,engine.heartbeat" />
                  </label>
                </div>
                <Button size="sm" disabled={busy !== null} onClick={() => void run("create-key", async () => {
                  const scopes = keyForm.scopes.split(",").map((s) => s.trim()).filter(Boolean);
                  const res = await ConnectivityServiceApi.createKey({
                    identityId: keyForm.identityId, label: keyForm.label, validityDays: keyForm.validityDays ? Number(keyForm.validityDays) : undefined,
                    ...(scopes.length ? { scopes } : {}),
                  });
                  setCreated(res);
                }, "API key generated. Copy the secret now — it will not be shown again.")}>Create API Key</Button>
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">API keys ({keys.length}) — masked, secret never returned</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead><tr className="border-b border-border/50 text-muted-foreground"><th className="py-1">Key ID</th><th>Identity</th><th>Label</th><th>Status</th><th>Scopes</th><th>Created</th><th>Expires</th><th>Last used</th><th>Uses</th><th>Actions</th></tr></thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.keyId} className="border-b border-border/20 align-top">
                      <td className="py-1.5 font-mono">{k.keyId}</td>
                      <td>{k.identityId}</td>
                      <td>{k.label}</td>
                      <td><Badge variant={STATUS_TONE(k.status)} size="sm">{k.status}</Badge>{k.expiryWarning ? <div className="text-sm text-warning">expires soon</div> : null}</td>
                      <td className="max-w-[200px] break-words text-sm text-muted-foreground">{k.scopes.join(", ")}</td>
                      <td>{fmtTime(k.createdAtUtc)}</td>
                      <td>{k.expiresAtUtc ? fmtTime(k.expiresAtUtc) : "Never"}</td>
                      <td>{fmtTime(k.lastUsedAtUtc)}</td>
                      <td>{k.useCount}</td>
                      <td className="space-x-1 whitespace-nowrap">
                        <button type="button" className="underline text-primary" onClick={async () => { await copyText(k.keyId); toast.addToast({ type: "success", title: "Copied key ID" }); }}>Copy ID</button>
                        {isAdmin ? (
                          <>
                            <button type="button" className="underline" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("test-key", async () => { await ConnectivityServiceApi.testKey(k.keyId); }, "Key authentication test passed")}>Test</button>
                            <button type="button" className="underline" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("rotate-key", async () => { const res = await ConnectivityServiceApi.rotateKey(k.keyId, { graceSeconds: 300 }); setCreated(res); }, "Key rotated; previous key usable during grace")}>Rotate</button>
                            {k.status === "DISABLED" ? (
                              <button type="button" className="underline" disabled={busy !== null} onClick={() => void run("enable-key", async () => { await ConnectivityServiceApi.enableKey(k.keyId); }, "Key reactivated")}>Activate</button>
                            ) : (
                              <button type="button" className="underline" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("disable-key", async () => { await ConnectivityServiceApi.disableKey(k.keyId); }, "Key deactivated")}>Deactivate</button>
                            )}
                            <button type="button" className="underline text-destructive" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("revoke-key", async () => { await ConnectivityServiceApi.revokeKey(k.keyId, "Revoked in Settings"); }, "Key revoked immediately")}>Revoke</button>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {keys.length === 0 ? <tr><td colSpan={10} className="py-3 text-center text-muted-foreground">No API keys yet. Generate one for an engine/application or create a Screener Master API key.</td></tr> : null}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "screeners" ? (
        <div className="space-y-4">
          {isAdmin ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Register Screener &amp; generate Master API Key</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="space-y-1 text-sm">Screener ID (optional)
                    <input className={inputCls} value={screenerForm.screenerId} onChange={(e) => setScreenerForm({ ...screenerForm, screenerId: e.target.value })} placeholder="SCN001" />
                  </label>
                  <label className="space-y-1 text-sm">Name
                    <input className={inputCls} value={screenerForm.name} onChange={(e) => setScreenerForm({ ...screenerForm, name: e.target.value })} placeholder="Alpha Screener" />
                  </label>
                  <label className="space-y-1 text-sm">Owner User ID (blank = current admin)
                    <input className={inputCls} value={screenerForm.ownerUserId} onChange={(e) => setScreenerForm({ ...screenerForm, ownerUserId: e.target.value })} placeholder="trader user ID" />
                  </label>
                  <label className="space-y-1 text-sm">Client ID (blank = owner client mapping)
                    <input className={inputCls} value={screenerForm.clientId} onChange={(e) => setScreenerForm({ ...screenerForm, clientId: e.target.value })} />
                  </label>
                  <label className="space-y-1 text-xs sm:col-span-2">Description
                    <input className={inputCls} value={screenerForm.description} onChange={(e) => setScreenerForm({ ...screenerForm, description: e.target.value })} />
                  </label>
                </div>
                <Button size="sm" disabled={busy !== null} onClick={() => void run("create-screener", async () => {
                  const res = await ConnectivityServiceApi.createScreener(screenerForm);
                  setCreated(res.createdKey);
                  setScreenerForm({ screenerId: "", name: "", ownerUserId: "", clientId: "", description: "" });
                }, "Screener registered with its first Master API key. Copy the secret now.")}>Create Screener + Master Key</Button>
              </CardContent>
            </Card>
          ) : null}
          {screeners.map((s) => (
            <Card key={s.screenerId}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold">{s.screenerId} — {s.name} <span className="font-normal text-muted-foreground">(owner {s.ownerUserId} · client {s.clientId})</span></CardTitle>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" className={btnXs} onClick={() => void downloadConnectivityDoc(`/connectivity/docs/screener/${encodeURIComponent(s.screenerId)}?format=md`, `algoiq-connectivity-screener-${s.screenerId}.md`).catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>MD docs</Button>
                    <Button size="sm" variant="outline" className={btnXs} onClick={() => void downloadConnectivityDoc(`/connectivity/docs/screener/${encodeURIComponent(s.screenerId)}?format=pdf`, `algoiq-connectivity-screener-${s.screenerId}.pdf`).catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>PDF docs</Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>Strategies: <strong>{s.strategyCount}</strong> · Events: <strong>{s.eventCount}</strong> · Active keys: <strong>{s.activeKeys}</strong> / {s.totalKeys} · Last event: {fmtTime(s.lastEventAtUtc)}</div>
                  {isAdmin ? <Button size="sm" className={btnXs} disabled={busy !== null} onClick={() => void run("screener-key", async () => { const res = await ConnectivityServiceApi.createScreenerKey(s.screenerId, { label: "Master API Key" }); setCreated(res); }, "Additional Screener Master API key generated")}>New Master Key</Button> : null}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead><tr className="border-b border-border/40 text-muted-foreground"><th className="py-1">Key ID</th><th>Label</th><th>Status</th><th>Scopes</th><th>Expires</th><th>Uses</th><th>Actions</th></tr></thead>
                    <tbody>
                      {s.keys.map((k) => (
                        <tr key={k.keyId} className="border-b border-border/20">
                          <td className="py-1 font-mono">{k.keyId}</td><td>{k.label}</td>
                          <td><Badge variant={STATUS_TONE(k.status)} size="sm">{k.status}</Badge></td>
                          <td className="max-w-[170px] break-words text-sm">{k.scopes.join(", ")}</td>
                          <td>{k.expiresAtUtc ? fmtTime(k.expiresAtUtc) : "Never"}</td><td>{k.useCount}</td>
                          <td className="space-x-1 whitespace-nowrap">
                            {isAdmin ? (
                              <>
                                <button type="button" className="underline" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("test-sk", async () => { await ConnectivityServiceApi.testScreenerKey(s.screenerId, k.keyId); }, "Screener key test passed")}>Test</button>
                                <button type="button" className="underline" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("rotate-sk", async () => { const res = await ConnectivityServiceApi.rotateScreenerKey(s.screenerId, k.keyId, { graceSeconds: 300 }); setCreated(res); }, "Screener key rotated")}>Rotate</button>
                                <button type="button" className="underline text-destructive" disabled={busy !== null || k.status === "REVOKED"} onClick={() => void run("revoke-sk", async () => { await ConnectivityServiceApi.revokeScreenerKey(s.screenerId, k.keyId, "Revoked in Settings"); }, "Screener key revoked")}>Revoke</button>
                              </>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="rounded border border-border/50 p-2">
                  <div className="mb-1 font-semibold">Strategies ({s.strategies.length})</div>
                  <div className="space-y-1">
                    {s.strategies.map((st) => (
                      <div key={st.strategyId} className="flex flex-wrap items-center justify-between gap-2">
                        <span><strong>{st.strategyName}</strong> · <span className="font-mono">{st.strategyId}</span> · {st.lifecycleStatus} · provenance {st.provenanceHash.slice(0, 12)}…</span>
                        <Badge variant={STATUS_TONE(st.lifecycleStatus)} size="sm">{st.kuberAlphaRegistrationStatus}</Badge>
                      </div>
                    ))}
                  </div>
                  {isAdmin || user?.role === "trader" ? (
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <input className={inputCls} placeholder="Strategy Name" value={strategyForm.screenerId === s.screenerId ? strategyForm.strategyName : ""} onChange={(e) => setStrategyForm({ ...strategyForm, screenerId: s.screenerId, strategyName: e.target.value })} />
                      <input className={inputCls} placeholder="Existing Strategy ID (optional)" value={strategyForm.screenerId === s.screenerId ? strategyForm.strategyId : ""} onChange={(e) => setStrategyForm({ ...strategyForm, screenerId: s.screenerId, strategyId: e.target.value })} />
                      <input className={inputCls} placeholder='Config JSON (e.g. {"family":"CUSTOM"})' value={strategyForm.screenerId === s.screenerId ? strategyForm.configJson : '{"family":"CUSTOM"}'} onChange={(e) => setStrategyForm({ ...strategyForm, screenerId: s.screenerId, configJson: e.target.value })} />
                      <Button size="sm" className={btnXs} disabled={busy !== null} onClick={() => void run("register-strategy", async () => {
                        let config: Record<string, any> = {};
                        try { config = JSON.parse(strategyForm.configJson || "{}"); } catch { throw new Error("Config JSON is invalid"); }
                        await ConnectivityServiceApi.registerScreenerStrategy(s.screenerId, {
                          strategyName: strategyForm.strategyName, strategyId: strategyForm.strategyId || undefined, config,
                        });
                      }, "Strategy provenance registered (inactive; normal validation/governance required)")}>Register Strategy</Button>
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" className={btnXs} onClick={() => setSelectedScreener(selectedScreener === s.screenerId ? "" : s.screenerId)}>{selectedScreener === s.screenerId ? "Hide events" : "View events"}</Button>
                </div>
                {selectedScreener === s.screenerId ? (
                  <div className="max-h-52 overflow-auto rounded border border-border/40 p-2">
                    {events.length === 0 ? <div className="text-muted-foreground">No authenticated events for this screener yet.</div> : events.map((e) => (
                      <div key={e.eventId} className="border-b border-border/20 py-1">
                        <span className="font-mono">{e.eventId}</span> · {e.eventType} · {e.strategyId} · {e.strategyName} · {e.ownerUserId}/{e.clientId} · verified={String(e.signatureVerified)} · {fmtTime(e.receivedAtUtc)} · forward={e.forwardedToKuberAlpha || "—"}
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === "connections" ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Connections — heartbeat, recovery &amp; actions</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead><tr className="border-b border-border/50 text-muted-foreground"><th className="py-1">Connection</th><th>Source → Destination</th><th>Status</th><th>Auth</th><th>Credential</th><th>Last success</th><th>Latency</th><th>Retries</th><th>Actions</th></tr></thead>
                <tbody>
                  {connections.map((c) => (
                    <tr key={c.connectionId} className="border-b border-border/20 align-top">
                      <td className="py-1.5"><div className="font-mono">{c.connectionId}</div><div className="text-sm text-muted-foreground">{c.adapter} · {c.baseUrl || "baseUrl not set"}</div></td>
                      <td>{c.sourceEngineId} → {c.destinationEngineId}<div className="text-sm text-muted-foreground">{c.direction} · {c.protocol} · remote {c.remoteEngineId}</div></td>
                      <td><Badge variant={STATUS_TONE(c.status)} size="sm">{c.status}</Badge>{c.lastError ? <div className="text-sm text-destructive">{c.lastErrorCode}: {c.lastError}</div> : null}</td>
                      <td><Badge variant={STATUS_TONE(c.authStatus)} size="sm">{c.authStatus}</Badge></td>
                      <td>{c.credential ? <>{c.credential.provider} · <span className="font-mono">{c.credential.keyId}</span><div className="text-sm text-muted-foreground">{c.credential.status} · expires {c.credential.expiresAtUtc ? fmtTime(c.credential.expiresAtUtc) : "never"}</div></> : <span className="text-warning">not configured</span>}</td>
                      <td>{fmtTime(c.lastSuccessAtUtc)}</td>
                      <td>{c.lastLatencyMs !== null && c.lastLatencyMs !== undefined ? `${fmtNum(c.lastLatencyMs)} ms` : "—"}</td>
                      <td>{c.retryCount} / {c.heartbeat?.maxRetryAttempts ?? "—"}</td>
                      <td className="space-x-1 whitespace-nowrap">
                        {isOperator ? (
                          <button type="button" className="underline" disabled={busy !== null} onClick={() => void run(`test-${c.connectionId}`, async () => { const res = await ConnectivityServiceApi.connectionAction(c.connectionId, "test"); if (!res.ok) throw new Error(res.code || "Connection test failed"); }, "Connection test passed")}>Test</button>
                        ) : null}
                        {isAdmin ? (
                          <>
                            <button type="button" className="underline" disabled={busy !== null} onClick={() => void run("validate-key", async () => { await ConnectivityServiceApi.connectionAction(c.connectionId, "validate-key"); }, "Connection credential validated")}>Validate Key</button>
                            <button type="button" className="underline" disabled={busy !== null} onClick={() => void run("handshake", async () => { await ConnectivityServiceApi.connectionAction(c.connectionId, "handshake"); }, "Handshake performed")}>Handshake</button>
                            <button type="button" className="underline" disabled={busy !== null} onClick={() => void run("heartbeat", async () => { const r = await ConnectivityServiceApi.connectionAction(c.connectionId, "heartbeat"); if (!r.ok) throw new Error(r.message || r.code || "Heartbeat failed"); }, "Heartbeat acknowledged")}>Heartbeat</button>
                            <button type="button" className="underline" disabled={busy !== null} onClick={() => void run("reconnect", async () => { await ConnectivityServiceApi.connectionAction(c.connectionId, "reconnect"); }, "Reconnect attempted")}>Reconnect</button>
                            <button type="button" className="underline" disabled={busy !== null} onClick={() => void run("restart-worker", async () => { await ConnectivityServiceApi.connectionAction(c.connectionId, "restart-worker"); }, "Connection worker restarted safely")}>Restart Worker</button>
                            <button type="button" className="underline text-destructive" disabled={busy !== null} onClick={() => void run("disconnect", async () => { await ConnectivityServiceApi.connectionAction(c.connectionId, "disconnect"); }, "Connection disconnected")}>Disconnect</button>
                          </>
                        ) : null}
                        <button type="button" className="underline" onClick={() => { setSelectedConnection(c.connectionId); void ConnectivityServiceApi.connectionLogs(c.connectionId).then(setLogs).catch(() => setLogs(null)); }}>Logs</button>
                        <button type="button" className="underline" onClick={() => void ConnectivityServiceApi.connectionClientConfig(c.connectionId).then(async (cfg) => { await copyText(JSON.stringify(cfg, null, 2)); toast.addToast({ type: "success", title: "Connection configuration copied (no secret)" }); }).catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>Copy config</button>
                        <button type="button" className="underline" onClick={() => { setSelectedConnection(c.connectionId); void downloadConnectivityDoc(`/connectivity/docs/engine/${encodeURIComponent(c.adapter === "kuber-alpha" ? "kuber-alpha" : c.destinationEngineId)}?format=md`, `algoiq-connectivity-${c.destinationEngineId}.md`).catch(() => undefined); }}>Docs</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {isAdmin && selectedConnectionRow ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Connection configuration — {selectedConnectionRow.connectionId}</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="space-y-1 text-sm">Base URL
                    <input className={inputCls} defaultValue={selectedConnectionRow.baseUrl} onBlur={(e) => void run("update-base", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { baseUrl: e.target.value }); }, "Connection updated")} />
                  </label>
                  <label className="space-y-1 text-sm">Heartbeat interval (s)
                    <input className={inputCls} type="number" min={1} defaultValue={selectedConnectionRow.heartbeat?.intervalSeconds} onBlur={(e) => void run("update-hb", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { heartbeat: { intervalSeconds: Number(e.target.value) } }); }, "Heartbeat interval updated")} />
                  </label>
                  <label className="space-y-1 text-sm">Timeout (s)
                    <input className={inputCls} type="number" min={1} defaultValue={selectedConnectionRow.heartbeat?.timeoutSeconds} onBlur={(e) => void run("update-timeout", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { heartbeat: { timeoutSeconds: Number(e.target.value) } }); }, "Timeout updated")} />
                  </label>
                  <label className="space-y-1 text-sm">Max retry attempts
                    <input className={inputCls} type="number" min={1} defaultValue={selectedConnectionRow.heartbeat?.maxRetryAttempts} onBlur={(e) => void run("update-retries", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { heartbeat: { maxRetryAttempts: Number(e.target.value) } }); }, "Retry policy updated")} />
                  </label>
                  <label className="space-y-1 text-sm">Alert repeat (s)
                    <input className={inputCls} type="number" min={5} defaultValue={selectedConnectionRow.heartbeat?.alertRepeatSeconds} onBlur={(e) => void run("update-repeat", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { heartbeat: { alertRepeatSeconds: Number(e.target.value) } }); }, "Alert repeat updated")} />
                  </label>
                  <label className="space-y-1 text-sm">Remote engine ID
                    <input className={inputCls} defaultValue={selectedConnectionRow.remoteEngineId} onBlur={(e) => void run("update-remote", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { remoteEngineId: e.target.value }); }, "Remote engine id updated")} />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" defaultChecked={selectedConnectionRow.autoReconnect} onChange={(e) => void run("update-auto", async () => { await ConnectivityServiceApi.updateConnection(selectedConnectionRow.connectionId, { autoReconnect: e.target.checked }); }, "Auto-reconnect updated")} /> Auto-reconnect with exponential backoff + jitter</label>
                  {selectedConnectionRow.adapter === "kuber-alpha" ? (
                    <Button size="sm" className={btnXs} disabled={busy !== null} onClick={() => void run("provision", async () => { await ConnectivityServiceApi.provisionCredential(selectedConnectionRow.connectionId, {}); }, "Kuber Alpha engine key provisioned and sealed")}>Provision Kuber Alpha Key</Button>
                  ) : null}
                </div>
                <div className="rounded border border-border/50 p-2">
                  <div className="mb-1 text-sm font-semibold">Import provider credential (sealed, never returned)</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input className={inputCls} placeholder="Provider Key ID (optional)" value={credentialForm.keyId} onChange={(e) => setCredentialForm({ ...credentialForm, keyId: e.target.value })} />
                    <input className={inputCls} type="password" placeholder="Secret (required)" value={credentialForm.secret} onChange={(e) => setCredentialForm({ ...credentialForm, secret: e.target.value })} />
                    <input className={inputCls} type="datetime-local" value={credentialForm.expiresAtUtc} onChange={(e) => setCredentialForm({ ...credentialForm, expiresAtUtc: e.target.value })} />
                  </div>
                  <Button size="sm" variant="secondary" className={`${btnXs} mt-2`} disabled={busy !== null || !credentialForm.secret} onClick={() => void run("import-cred", async () => {
                    await ConnectivityServiceApi.importCredential(selectedConnectionRow.connectionId, {
                      keyId: credentialForm.keyId || undefined, secret: credentialForm.secret,
                      expiresAtUtc: credentialForm.expiresAtUtc ? new Date(credentialForm.expiresAtUtc).toISOString() : undefined,
                    });
                    setCredentialForm({ keyId: "", secret: "", expiresAtUtc: "" });
                  }, "Credential sealed and stored")}>Import Credential</Button>
                </div>
                {selectedConnectionRow.adapter === "dxcc" ? (
                  <div className="rounded border border-border/50 p-2">
                    <div className="mb-1 text-sm font-semibold">DXCC read-only API key — for engine information &amp; all live status</div>
                    <div className="mb-2 text-sm text-muted-foreground">
                      Imports a separate sealed read-only credential used only for DXCC engine information &amp; live status. Use an{" "}
                      <code>x-api-key</code> with scope <code>connectivity:read</code> for DXCC v1, or a legacy DXCC read-only
                      username + password for DXCC hosts where the consolidated v1 API is not deployed (Strategy Factory automatically
                      falls back to read-only <code>/api/connectivity/connections|identities</code> + alerts when legacy credentials are
                      present). Never returned, never used for orders, positions, trades or live trading. Current:{" "}
                      {selectedConnectionRow.readCredential
                        ? `${selectedConnectionRow.readCredential.provider} · ${selectedConnectionRow.readCredential.keyId} · ${selectedConnectionRow.readCredential.authMode || "API_KEY"}${selectedConnectionRow.readCredential.username ? ` · user ${selectedConnectionRow.readCredential.username}` : ""} · ${selectedConnectionRow.readCredential.status}`
                        : "not configured"}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <input className={inputCls} placeholder="DXCC read key ID (optional)" value={readCredentialForm.keyId} onChange={(e) => setReadCredentialForm({ ...readCredentialForm, keyId: e.target.value })} />
                      <input className={inputCls} placeholder="DXCC read-only username (legacy fallback; blank for x-api-key)" value={readCredentialForm.username} onChange={(e) => setReadCredentialForm({ ...readCredentialForm, username: e.target.value })} />
                      <input className={inputCls} type="password" placeholder="DXCC read-only API key or legacy password (required)" value={readCredentialForm.secret} onChange={(e) => setReadCredentialForm({ ...readCredentialForm, secret: e.target.value })} />
                      <input className={inputCls} type="datetime-local" value={readCredentialForm.expiresAtUtc} onChange={(e) => setReadCredentialForm({ ...readCredentialForm, expiresAtUtc: e.target.value })} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" className={btnXs} disabled={busy !== null || !readCredentialForm.secret} onClick={() => void run("import-read-cred", async () => {
                        await ConnectivityServiceApi.importReadCredential(selectedConnectionRow.connectionId, {
                          keyId: readCredentialForm.keyId || undefined,
                          username: readCredentialForm.username || undefined,
                          secret: readCredentialForm.secret,
                          expiresAtUtc: readCredentialForm.expiresAtUtc ? new Date(readCredentialForm.expiresAtUtc).toISOString() : undefined,
                        });
                        setReadCredentialForm({ keyId: "", username: "", secret: "", expiresAtUtc: "" });
                      }, "DXCC read-only credential sealed and stored")}>Import DXCC Read-Only Credential</Button>
                      <Button size="sm" variant="outline" className={btnXs} disabled={busy !== null} onClick={() => void run("refresh-dxcc", async () => { await ConnectivityServiceApi.refreshDxccEngines(); }, "DXCC engine information refreshed")}>Refresh DXCC Engines</Button>
                      <Button size="sm" variant="ghost" className={btnXs} onClick={() => setTab("dxcc")}>Open DXCC Engines</Button>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          {logs ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Connection logs — {logs.connectionId}</CardTitle></CardHeader>
              <CardContent className="max-h-72 overflow-auto space-y-1 text-xs">
                {(logs.lifecycleLog || []).slice(-30).reverse().map((l: any, idx: number) => (
                  <div key={idx}>{fmtTime(l.atUtc)} · <strong>{l.from} → {l.to}</strong> · {l.reason}</div>
                ))}
                {(logs.heartbeatHistory || []).slice(-10).reverse().map((h: any, idx: number) => (
                  <div key={`hb-${idx}`} className="text-muted-foreground">{fmtTime(h.atUtc)} · heartbeat {h.ok ? "OK" : "FAIL"} · {fmtNum(h.latencyMs)}ms · {h.status}</div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "alerts" ? (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold">Persistent alerts ({alerts.length} open)</CardTitle>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={includeResolved} onChange={(e) => setIncludeResolved(e.target.checked)} /> Include resolved</label>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[...alerts, ...(includeResolved ? (overview?.resolvedAlerts || []) : [])].map((a) => (
              <div key={a.alertId} className={`rounded border p-2 ${a.status === "RESOLVED" ? "border-border/40 opacity-80" : "border-destructive/50 bg-destructive/5"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><strong>{a.title}</strong> <Badge variant={STATUS_TONE(a.status)} size="sm">{a.status}</Badge> <Badge variant={STATUS_TONE(a.severity)} size="sm">{a.severity}</Badge></div>
                  <div className="space-x-1">
                    {a.status !== "RESOLVED" && (isAdmin || user?.role === "trader") ? <Button size="sm" variant="outline" className={btnXs} disabled={busy !== null} onClick={() => void run("ack-a", async () => { await ConnectivityServiceApi.ackAlert(a.alertId); }, "Alert acknowledged; monitoring continues")}>Acknowledge</Button> : null}
                    {a.status !== "RESOLVED" && isAdmin ? <Button size="sm" variant="destructive" className={btnXs} disabled={busy !== null} onClick={() => void run("res-a", async () => { await ConnectivityServiceApi.resolveAlert(a.alertId, "Resolved by admin"); }, "Alert resolved")}>Resolve</Button> : null}
                  </div>
                </div>
                <div className="mt-1 text-muted-foreground">{a.sourceEngineId} → {a.destinationEngineId} · code {a.errorCode} · {a.errorDescription}</div>
                <div className="text-muted-foreground">Failure {fmtTime(a.failureTimestampUtc)} · last heartbeat {fmtTime(a.lastSuccessfulHeartbeatUtc)} · retries {a.retryCount} · credential {a.credentialStatus} · repeat {a.repeatSeconds}s · notifications {a.notificationCount} · last popup {fmtTime(a.lastNotifiedAtUtc)}</div>
                <div className="text-muted-foreground">Corrective action: {a.correctiveAction}</div>
                {a.status === "RESOLVED" ? <div className="text-muted-foreground">Resolved {fmtTime(a.resolvedAtUtc)} by {a.resolvedBy || "—"} · downtime {a.downtimeSeconds ?? 0}s · total retries {a.totalRetriesAtResolution ?? "—"} · recovery notification {fmtTime(a.recoveryNotificationAtUtc)}</div> : null}
              </div>
            ))}
            {alerts.length === 0 && (!includeResolved || (overview?.resolvedAlerts || []).length === 0) ? <p className="text-muted-foreground">No connection alerts.</p> : null}
          </CardContent>
        </Card>
      ) : null}

      {tab === "audit" ? (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Connectivity audit trail ({audit.length})</CardTitle></CardHeader>
          <CardContent className="max-h-[520px] overflow-auto text-xs">
            {audit.map((a) => (
              <div key={a.auditId} className="border-b border-border/20 py-1">
                <div><strong>{a.operation}</strong> · <Badge variant={STATUS_TONE(a.result)} size="sm">{a.result}</Badge> · {fmtTime(a.timestampUtc)} · actor {a.actor} ({a.actorRole || "—"})</div>
                <div className="text-muted-foreground">identity {a.identity || a.screenerId || "—"} · key {a.keyId || "—"} · source {a.sourceEngineId || "—"} → dest {a.destinationEngineId || "—"} · owner {a.ownerUserId || "—"} / client {a.clientId || "—"}{a.failureReason ? ` · failure ${a.failureReason}` : ""}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {tab === "docs" ? (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Downloadable integration documentation (MD + PDF)</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="text-sm text-muted-foreground">Generated live from the implemented catalog/endpoints/protocol. No hypothetical endpoints are presented as working APIs.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className={btnXs} onClick={() => void downloadConnectivityDoc("/connectivity/docs/overview?format=md", "algoiq-connectivity-strategy-factory.md").catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>Strategy Factory overview MD</Button>
              <Button size="sm" variant="outline" className={btnXs} onClick={() => void downloadConnectivityDoc("/connectivity/docs/overview?format=pdf", "algoiq-connectivity-strategy-factory.pdf").catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>Strategy Factory overview PDF</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead><tr className="border-b border-border/50 text-muted-foreground"><th className="py-1">Component / Engine</th><th>Direction / protocol</th><th>Auth</th><th>Documentation</th></tr></thead>
                <tbody>
                  {catalog.map((c) => (
                    <tr key={c.id} className="border-b border-border/20">
                      <td className="py-1"><strong>{c.name}</strong> <span className="font-mono text-sm text-muted-foreground">{c.id}</span></td>
                      <td>{c.direction} · {c.protocol}</td>
                      <td className="max-w-[320px] text-sm text-muted-foreground">{c.docs?.auth}</td>
                      <td className="space-x-1 whitespace-nowrap">
                        <button type="button" className="underline text-primary" onClick={() => void downloadConnectivityDoc(`/connectivity/docs/engine/${encodeURIComponent(c.id)}?format=md`, `algoiq-connectivity-${c.id}.md`).catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>MD</button>
                        <button type="button" className="underline text-primary" onClick={() => void downloadConnectivityDoc(`/connectivity/docs/engine/${encodeURIComponent(c.id)}?format=pdf`, `algoiq-connectivity-${c.id}.pdf`).catch((e) => toast.addToast({ type: "error", title: String(e.message || e) }))}>PDF</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export default ConnectivityConsole;

