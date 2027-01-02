"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui";
import { apiGet } from "@/api/client";
import { useMarketLive } from "@/stores/market-live-store";
import {
  getIntegrationDocContent,
  integrationDocDownloadUrl,
  listIntegrationDocs,
  type IntegrationDocCategory,
  type IntegrationDocInfo,
} from "@/api/integration-docs";
import { ConnectivityConsole } from "@/components/connectivity/connectivity-console";
import { DxccEngineConnectivityPanel } from "@/components/connectivity/dxcc-engine-connectivity-panel";

type Tab = "lakshmi" | "dxcc" | "vega" | "engines" | "connectivity" | "api";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "lakshmi", label: "Lakshmi Connectivity" },
  { id: "dxcc", label: "DXCC Engine Live Status" },
  { id: "vega", label: "Vega Documentation" },
  { id: "engines", label: "Engine Registry" },
  { id: "connectivity", label: "API & Connectivity" },
  { id: "api", label: "API & Integration Docs" },
];

function formatSize(bytes: number): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function DocList({
  docs,
  loading,
  selectedKey,
  onView,
}: {
  docs: IntegrationDocInfo[];
  loading: boolean;
  selectedKey: string | null;
  onView: (key: string) => void;
}) {
  if (loading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (docs.length === 0) {
    return (
      <EmptyState
        title="No documents found"
        description="The preserved documentation files were not found on the server. The source repository documentation remains the reference."
      />
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead>
          <tr className="border-b border-border/60 text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Document</th>
            <th className="py-2 pr-3 font-medium">Path</th>
            <th className="py-2 pr-3 font-medium">Type</th>
            <th className="py-2 pr-3 text-right font-medium">Size</th>
            <th className="py-2 pr-3 font-medium">MD5</th>
            <th className="py-2 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((doc) => (
            <tr key={doc.key} className="border-b border-border/30 align-top">
              <td className="py-2 pr-3">
                <div className="font-medium text-foreground">{doc.title}</div>
                {!doc.available ? <Badge variant="warning" size="sm" className="mt-1">File missing</Badge> : null}
              </td>
              <td className="max-w-[300px] py-2 pr-3 break-all font-mono text-muted-foreground">{doc.relativePath}</td>
              <td className="py-2 pr-3 text-muted-foreground">{doc.fileType}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{formatSize(doc.size)}</td>
              <td className="py-2 pr-3 font-mono text-muted-foreground" title={doc.md5}>
                {doc.md5 ? `${doc.md5.slice(0, 10)}…` : "—"}
              </td>
              <td className="py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {doc.viewable && doc.available ? (
                    <Button
                      size="sm"
                      variant={selectedKey === doc.key ? "default" : "outline"}
                      onClick={() => onView(doc.key)}
                    >
                      {selectedKey === doc.key ? "Viewing" : "View"}
                    </Button>
                  ) : null}
                  {doc.available ? (
                    <a
                      href={integrationDocDownloadUrl(doc.key)}
                      className="rounded-md border border-border px-2 py-1 text-sm font-medium text-foreground hover:bg-muted"
                    >
                      Download
                    </a>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EngineConnectivity() {
  const [tab, setTab] = useState<Tab>("lakshmi");
  const [selectedDocKey, setSelectedDocKey] = useState<string | null>(null);
  const [probe, setProbe] = useState<unknown>(null);
  const [probing, setProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);

  const live = useMarketLive();
  const snapshot = live.snapshot;
  const status = snapshot?.status;
  const quotes = snapshot?.quotes ?? [];
  const subscriptions = status?.subscriptions ?? [];

  const docsQuery = useQuery({
    queryKey: ["integration-docs"],
    queryFn: listIntegrationDocs,
  });
  const docs = docsQuery.data?.documents ?? [];

  const docContentQuery = useQuery({
    queryKey: ["integration-doc-content", selectedDocKey],
    queryFn: () => getIntegrationDocContent(selectedDocKey!),
    enabled: Boolean(selectedDocKey),
  });

  const enginesQuery = useQuery({
    queryKey: ["engine-registry", "engines"],
    queryFn: () => apiGet<{ engines: Array<Record<string, any>>; ids: string[] }>("/engine-registry/engines"),
  });
  const engines = enginesQuery.data?.engines ?? [];

  const byCategory = useMemo(() => {
    const group = (category: IntegrationDocCategory) => docs.filter((d) => d.category === category);
    return {
      Vega: group("Vega"),
      Lakshmi: group("Lakshmi"),
      Integration: group("Integration"),
    };
  }, [docs]);

  const runProbe = async () => {
    setProbing(true);
    setProbeError(null);
    try {
      const result = await apiGet("/engine-registry/connectivity?ids=lakshmi,vega,kuber-alpha");
      setProbe(result);
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : "Connectivity probe failed");
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border/60 bg-card px-4 py-3 text-sm leading-6 text-muted-foreground">
        <strong className="text-foreground">Strategy Factory boundary:</strong> no live trading · no positions · no trade imports.
        All order placement, execution, operational positions, portfolio, RMS and live trading monitoring belong to{" "}
        <strong className="text-foreground">Kuber Alpha</strong>. <strong className="text-foreground">Vega</strong> is shared only for
        getting informed informational outputs (read-only). <strong className="text-foreground">DXCC</strong> is the read-only source
        for engine information and all live status (LIVE / DEGRADED / STALE / DISCONNECTED / UNAVAILABLE / NOT_CONFIGURED), heartbeat,
        latency, connections and connectivity alerts; Strategy Factory never probes engines or changes DXCC.
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Engine connectivity sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md border px-2.5 py-1.5 text-sm font-medium ${
              tab === t.id
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "lakshmi" ? (
        <div
          className="space-y-4"
          data-testid="market-live-stream"
          data-transport={live.transport}
          data-latency-ms={live.latencyMs ?? ""}
          data-tick-to-ui-ms={live.tickToUiMs ?? ""}
          data-max-tick-to-ui-ms={live.maxTickToUiMs ?? ""}
          data-frames-received={live.framesReceived}
          data-tick-age-seconds={status?.lastTickAgeSeconds ?? ""}
        >
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Lakshmi Algo WebSocket (read-only)</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Approved live market-data connection preserved for Strategy Factory. It never places orders or triggers strategies.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {status?.connected ? (
                  <Badge variant="success" size="sm">CONNECTED {status.socketState}</Badge>
                ) : (
                  <Badge variant={live.loading ? "neutral" : "warning"} size="sm">
                    {live.loading ? "CHECKING" : status?.enabled ? status.socketState || "OFFLINE" : "DISABLED"}
                  </Badge>
                )}
                {live.transport !== "idle" ? (
                  <Badge
                    variant={
                      live.transport === "sse"
                        ? "success"
                        : live.transport === "paused"
                          ? "neutral"
                          : live.transport === "poll"
                            ? "warning"
                            : "info"
                    }
                    size="sm"
                    title="Browser update transport: SSE push primary, REST polling fallback, paused while hidden/offline"
                  >
                    {live.transport === "sse"
                      ? "SSE PUSH"
                      : live.transport === "poll"
                        ? "POLL FALLBACK"
                        : live.transport.toUpperCase()}
                  </Badge>
                ) : null}
                <Button size="sm" variant="outline" onClick={() => void live.refresh()}>
                  Refresh
                </Button>
              </div>
            </div>

            {live.error && !snapshot ? (
              <p className="mt-3 text-sm text-destructive">
                Live feed status unavailable: {live.error}
              </p>
            ) : null}

            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { label: "Feed", value: status ? "LAKSHMI_WS · API v1.0" : "—" },
                { label: "Enabled", value: status ? (status.enabled ? "Yes" : "No") : "—" },
                { label: "Protocol", value: status ? `${status.protocolVersion ?? "—"} / expected ${status.expectedProtocolVersion}` : "—" },
                { label: "Protocol aligned", value: status ? (status.protocolAligned ? "Yes" : "No") : "—" },
                { label: "Server", value: status?.server ?? "—" },
                { label: "Last tick age", value: status?.lastTickAgeSeconds != null ? `${status.lastTickAgeSeconds} s` : "—" },
                { label: "Ticks received", value: status ? String(status.ticksReceived) : "—" },
                { label: "Subscriptions", value: status ? String(status.subscriptions?.length ?? 0) : "—" },
                { label: "Push transport", value: live.transport === "sse" ? "SSE" : live.transport === "poll" ? "REST fallback" : live.transport },
                { label: "Push latency", value: live.latencyMs != null ? `${Math.round(live.latencyMs)} ms` : "—" },
                { label: "Tick → UI", value: live.tickToUiMs != null ? `${Math.round(live.tickToUiMs)} ms` : "—" },
                { label: "Stream frames", value: String(live.framesReceived) },
              ].map((item) => (
                <div key={item.label} className="rounded-md border border-border/50 bg-muted/20 px-3 py-2">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">{item.label}</div>
                  <div className="mt-0.5 truncate font-mono text-sm text-foreground" title={item.value}>{item.value}</div>
                </div>
              ))}
            </div>

            {status?.lastError ? (
              <p className="mt-3 text-sm text-destructive">Last error: {status.lastError}</p>
            ) : null}
            {status?.lastWarning ? (
              <p className="mt-1 text-xs text-accent">Last warning: {status.lastWarning.code ?? ""} {status.lastWarning.message ?? ""}</p>
            ) : null}
            {status?.lastNack ? (
              <p className="mt-1 text-xs text-accent">Last NACK: {status.lastNack.errorCode ?? ""} {status.lastNack.message ?? ""}</p>
            ) : null}
            <p className="mt-3 text-sm text-muted-foreground">
              Stale threshold {status?.staleAfterSeconds ?? 15}s · reconnect delay {status?.reconnectDelaySeconds ?? 3}s ·
              reconnect attempts {status?.reconnectAttempts ?? 0} · endpoint {status?.url ?? "—"}
            </p>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Live index quotes (read-only)</h3>
              {quotes.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No live index quotes yet. The connector status above updates automatically.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-muted-foreground">
                        <th className="py-1.5 pr-2 font-medium">Index</th>
                        <th className="py-1.5 pr-2 text-right font-medium">LTP</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Change</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Age</th>
                        <th className="py-1.5 font-medium">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quotes.map((q) => (
                        <tr key={`${q.exchange}:${q.token}`} className="border-b border-border/30">
                          <td className="py-1.5 pr-2 font-medium text-foreground">{q.symbol}</td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">{formatNumber(q.price)}</td>
                          <td className={`py-1.5 pr-2 text-right tabular-nums ${q.changePercent >= 0 ? "text-market-bullish" : "text-market-bearish"}`}>
                            {q.changePercent >= 0 ? "+" : ""}{formatNumber(q.changePercent)}%
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums text-muted-foreground">{q.ageSeconds != null ? `${q.ageSeconds}s` : "—"}</td>
                          <td className="py-1.5">
                            <Badge variant={q.stale ? "warning" : "success"} size="sm">{q.stale ? "STALE" : "LIVE"}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="p-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Subscriptions ({subscriptions.length})
              </h3>
              {subscriptions.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No subscriptions configured/reported.</p>
              ) : (
                <div className="mt-2 max-h-[260px] overflow-y-auto" tabIndex={0} role="region" aria-label="Engine subscriptions">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-muted-foreground">
                        <th className="py-1.5 pr-2 font-medium">Exchange</th>
                        <th className="py-1.5 pr-2 font-medium">Segment</th>
                        <th className="py-1.5 pr-2 font-medium">Level</th>
                        <th className="py-1.5 font-medium">Token</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subscriptions.map((s, i) => (
                        <tr key={`${s.exchange}:${s.feedSegment}:${s.token}:${i}`} className="border-b border-border/30">
                          <td className="py-1.5 pr-2">{s.exchange === 1 ? "NSE" : s.exchange === 2 ? "BSE" : s.exchange}</td>
                          <td className="py-1.5 pr-2 font-mono">{s.feedSegment}</td>
                          <td className="py-1.5 pr-2">L{s.lvl}</td>
                          <td className="py-1.5 font-mono">{s.token}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Lakshmi documentation</h3>
              <Link href="/docs" className="text-sm font-medium text-primary hover:underline">All docs</Link>
            </div>
            <div className="mt-2">
              <DocList
                docs={byCategory.Lakshmi}
                loading={docsQuery.isLoading}
                selectedKey={selectedDocKey}
                onView={(key) => setSelectedDocKey(key)}
              />
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "dxcc" ? (
        <DxccEngineConnectivityPanel />
      ) : null}

      {tab === "connectivity" ? (
        <ConnectivityConsole />
      ) : null}

      {tab === "vega" ? (
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-semibold text-foreground">Vega documentation (preserved, read-only)</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Vega is shared with Strategy Factory only for getting informed informational outputs (read-only); its technical
              documentation is preserved unchanged with MD5 checksums. Strategy Factory does not run a Vega execution dashboard,
              does not send orders, does not import positions or trades, and never initiates live trading; Kuber Alpha is the sole
              order origin. Files are shown/served from their original repository paths and are never modified here.
            </p>
            <div className="mt-3">
              <DocList
                docs={byCategory.Vega}
                loading={docsQuery.isLoading}
                selectedKey={selectedDocKey}
                onView={(key) => setSelectedDocKey(key)}
              />
            </div>
          </Card>

          {selectedDocKey && docContentQuery.data ? (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{docContentQuery.data.title}</h3>
                  <p className="mt-0.5 font-mono text-sm text-muted-foreground">
                    {docContentQuery.data.relativePath} · MD5 {docContentQuery.data.md5}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={integrationDocDownloadUrl(selectedDocKey)}
                    className="rounded-md border border-border px-2 py-1 text-sm font-medium text-foreground hover:bg-muted"
                  >
                    Download
                  </a>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedDocKey(null)}>Close</Button>
                </div>
              </div>
              {docContentQuery.isLoading ? (
                <div className="mt-3 space-y-2">
                  <Skeleton className="h-6 w-full" />
                  <Skeleton className="h-40 w-full" />
                </div>
              ) : docContentQuery.isError ? (
                <p className="mt-3 text-sm text-destructive">
                  {docContentQuery.error instanceof Error ? docContentQuery.error.message : "Could not load document content."}
                </p>
              ) : (
                <pre className="mt-3 max-h-[560px] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/50 bg-muted/20 p-3 font-mono text-sm leading-6 text-foreground">
                  {docContentQuery.data.content}
                </pre>
              )}
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "engines" ? (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Engine Registry (verified metadata)</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Read-only registry of ecosystem engines and their documented capabilities. Probes never place orders or trigger strategies.
                </p>
              </div>
              <Button size="sm" variant="outline" disabled={probing} onClick={() => void runProbe()}>
                {probing ? "Probing…" : "Run read-only probe"}
              </Button>
            </div>

            {enginesQuery.isLoading ? (
              <div className="mt-3 space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : enginesQuery.isError ? (
              <p className="mt-3 text-sm text-destructive">
                {enginesQuery.error instanceof Error ? enginesQuery.error.message : "Engine registry unavailable."}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border/60 text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Engine</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Capabilities</th>
                      <th className="py-2 pr-3 font-medium">Evidence</th>
                      <th className="py-2 font-medium">Integration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {engines.map((engine) => (
                      <tr key={String(engine.id)} className="border-b border-border/30 align-top">
                        <td className="py-2 pr-3">
                          <div className="font-medium text-foreground">{String(engine.name ?? engine.id)}</div>
                          <div className="mt-0.5 font-mono text-muted-foreground">{String(engine.id)}</div>
                        </td>
                        <td className="py-2 pr-3 text-muted-foreground">{String(engine.category ?? "—")}</td>
                        <td className="py-2 pr-3 text-muted-foreground">
                          {Array.isArray(engine.capabilities) ? engine.capabilities.join(", ") : "—"}
                        </td>
                        <td className="py-2 pr-3 text-muted-foreground">{String(engine.capabilityEvidence ?? "—")}</td>
                        <td className="py-2">
                          <Badge
                            size="sm"
                            variant={
                              engine?.integration?.status === "INTEGRATED"
                                ? "success"
                                : engine?.integration?.status === "PARTIAL"
                                  ? "warning"
                                  : "neutral"
                            }
                          >
                            {String(engine?.integration?.status ?? "UNKNOWN")}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {probeError ? <p className="mt-3 text-sm text-destructive">{probeError}</p> : null}
            {probe ? (
              <div className="mt-3">
                <p className="text-sm font-medium uppercase tracking-wider text-muted-foreground">Latest read-only probe result</p>
                <pre className="mt-1 max-h-[320px] overflow-auto rounded-md border border-border/50 bg-muted/20 p-3 font-mono text-sm text-foreground">
                  {JSON.stringify(probe, null, 2)}
                </pre>
              </div>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tab === "api" ? (
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-semibold text-foreground">API &amp; Integration Documentation</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Integration contracts, canonical schema and architecture references. For guides and help articles use the
              Documentation hub.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Link href="/docs" className="rounded-md border border-border px-2.5 py-1.5 text-sm font-medium text-foreground hover:bg-muted">
                Open Documentation Hub
              </Link>
              <Link href="/readiness" className="rounded-md border border-border px-2.5 py-1.5 text-sm font-medium text-foreground hover:bg-muted">
                Kuber Alpha Readiness
              </Link>
            </div>
            <div className="mt-3">
              <DocList
                docs={byCategory.Integration}
                loading={docsQuery.isLoading}
                selectedKey={selectedDocKey}
                onView={(key) => setSelectedDocKey(key)}
              />
            </div>
          </Card>

          {selectedDocKey && docContentQuery.data ? (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">{docContentQuery.data.title}</h3>
                <Button size="sm" variant="ghost" onClick={() => setSelectedDocKey(null)}>Close</Button>
              </div>
              <pre className="mt-3 max-h-[560px] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/50 bg-muted/20 p-3 font-mono text-sm leading-6 text-foreground">
                {docContentQuery.data.content}
              </pre>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
