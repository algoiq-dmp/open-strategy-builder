"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import {
  AnimatedPage,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import {
  deleteExternalSource,
  listExternalSources,
  setSourceEnabled,
  syncSourceCatalog,
  testSourceConnection,
  type ExternalSource,
} from "@/api/external-sources";
import {
  SOURCE_STATUS_META,
  formatWhen,
} from "@/lib/external-sources";
import { connectorMatrixMeta, routeABindingLabel } from "@/lib/route-a";
import { SourceDialog } from "@/components/external-sources/source-dialog";
import { RotateCredentialsDialog } from "@/components/external-sources/rotate-credentials-dialog";
import { PlugZap, Plus, RefreshCw, KeyRound, Pencil, Trash2 } from "lucide-react";

/**
 * Sprint 23 — Part 3.1 / Part 9 external source screen.
 *
 * Lists connected providers, credential state, last sync and last error. Every
 * mutation is sent to the backend as-is; a disabled source stops accepting
 * signals immediately (Part 12).
 */
function routeABindingFromSource(source: ExternalSource) {
  const raw = source.settings?.routeA;
  if (!raw) return null;
  const profile = String(source.settings?.providerProfile ?? "").toUpperCase();
  return {
    enabled: raw.enabled === true,
    sourceId: raw.sourceId || source.id,
    sourceType:
      raw.sourceType ||
      (source.provider.toUpperCase().includes("AALAP") || profile === "AALAP" ? "AALAP_CALL" : "OTHER"),
    ownerSubLogin: String(raw.ownerSubLogin ?? "").toUpperCase(),
    strategyAllowlist: raw.strategyAllowlist ?? [],
    paperTestSource: raw.paperTestSource === true,
    pollingEnabled: raw.pollingEnabled === true,
    executionDefaults: raw.executionDefaults ?? {},
  };
}

export default function ExternalSourcesPage() {
  const { hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ExternalSource | null>(null);
  const [rotating, setRotating] = useState<ExternalSource | null>(null);
  const [deleting, setDeleting] = useState<ExternalSource | null>(null);
  const [busy, setBusy] = useState<{ id: string; action: string } | null>(null);
  const [sourceSearch, setSourceSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: sources = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["external-sources"],
    queryFn: listExternalSources,
  });

  const statusOptions = useMemo(() => {
    const keys = new Set<string>(Object.keys(SOURCE_STATUS_META));
    sources.forEach((s) => keys.add(s.status));
    return Array.from(keys);
  }, [sources]);

  const visibleSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return sources.filter((s) => {
      if (statusFilter === "disabled") {
        if (s.isEnabled) return false;
      } else if (statusFilter !== "all" && s.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return `${s.name} ${s.provider} ${s.apiBaseUrl} ${s.status} ${s.lastErrorCode ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [sources, sourceSearch, statusFilter]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["external-sources"] });

  const run = async (source: ExternalSource, action: string, fn: () => Promise<void>) => {
    setBusy({ id: source.id, action });
    try {
      await fn();
      await refresh();
    } catch (err) {
      addToast({
        type: "error",
        title: "Action failed",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = (source: ExternalSource) =>
    run(source, "test", async () => {
      const result = await testSourceConnection(source.id);
      addToast({
        type: result.ok ? "success" : "error",
        title: result.ok ? "Connection OK" : `Connection failed${result.code ? ` (${result.code})` : ""}`,
        message: result.latencyMs ? `${result.message} · ${result.latencyMs} ms` : result.message,
      });
    });

  const handleSync = (source: ExternalSource) =>
    run(source, "sync", async () => {
      const result = await syncSourceCatalog(source.id);
      addToast({
        type: "success",
        title: "Catalog synced",
        message: `${result.created} new, ${result.updated} updated, ${result.retired} retired${
          result.complete ? "" : " · retirement skipped (list not marked complete)"
        }.`,
      });
    });

  const handleToggle = (source: ExternalSource) =>
    run(source, "toggle", async () => {
      await setSourceEnabled(source.id, !source.isEnabled);
      addToast({
        type: "info",
        title: source.isEnabled ? "Source disabled" : "Source enabled",
        message: source.isEnabled
          ? `${source.name} configuration is disabled until it is enabled again.`
          : `${source.name} configuration is enabled again.`,
      });
    });

  const handleDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    await run(target, "delete", async () => {
      await deleteExternalSource(target.id);
      addToast({ type: "success", title: "Source deleted", message: `${target.name} was removed.` });
    });
  };

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-4">
          <PageHeader helpTopic="external-sources"
            title="External Sources"
            subtitle="Configure provider connections, strategy catalog and reusable rule templates (configuration only; runtime signals are handled by Kuber Alpha)"
            meta={
              <span>
                {sources.length} source{sources.length === 1 ? "" : "s"} · {sources.filter((s) => s.isEnabled).length} enabled
                {" "}· configuration only — Kuber Alpha handles runtime signals and execution
                {!canWrite ? " · read-only role" : ""}
              </span>
            }
            actions={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditing(null);
                    setDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Register source
                </Button>
              ) : null
            }
          />

          <div
            data-testid="external-sources-banner"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm"
          >
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">Configuration only.</span>{" "}
              Provider connections, credentials (vault-sealed, write-only), catalogs and reusable risk templates are configured here; runtime signals and execution belong exclusively to Kuber Alpha.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success" size="sm" title="Source is enabled and tested">READY</Badge>
              <Badge variant="warning" size="sm" title="Needs review, test or configuration">Attention</Badge>
              <Badge variant="destructive" size="sm" title="Connection or configuration error">Blocked / error</Badge>
              <Link href="/rule-templates" className="font-medium text-primary hover:underline">Risk Templates</Link>
              <Link href="/docs/kuber-alpha-integration" className="text-primary hover:underline">Docs</Link>
            </div>
          </div>

          {!canWrite && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="neutral" size="sm">Read-only</Badge>
              <span>Changing sources, credentials or toggles requires the trader or admin role. You can search, inspect and open source details.</span>
            </div>
          )}

          {isError ? (
            <ErrorState
              title="External sources unavailable"
              message={error instanceof Error ? error.message : "The API did not respond."}
              onRetry={() => void refetch()}
            />
          ) : null}

          <div className="kpi-strip" data-testid="sources-kpi-strip">
            <div className="kpi-tile" data-testid="sources-kpi-tile">
              <p className="kpi-tile__label"><span>Sources</span><PlugZap className="h-4 w-4" /></p>
              <p className="kpi-tile__value">{isLoading ? "…" : sources.length}</p>
              <p className="kpi-tile__sub">Configured providers</p>
            </div>
            <div className="kpi-tile" data-testid="sources-kpi-tile">
              <p className="kpi-tile__label"><span>Enabled</span></p>
              <p className="kpi-tile__value">{isLoading ? "…" : sources.filter((s) => s.isEnabled).length}</p>
              <p className="kpi-tile__sub">Accepting configuration updates</p>
            </div>
            <div className="kpi-tile" data-testid="sources-kpi-tile">
              <p className="kpi-tile__label"><span>Credentials sealed</span></p>
              <p className="kpi-tile__value">{isLoading ? "…" : sources.filter((s) => s.credential.configured).length}</p>
              <p className="kpi-tile__sub">Vault-protected connections</p>
            </div>
            <div className="kpi-tile" data-testid="sources-kpi-tile">
              <p className="kpi-tile__label"><span>Catalog strategies</span></p>
              <p className="kpi-tile__value">{isLoading ? "…" : sources.reduce((sum, s) => sum + (s.catalogSize ?? 0), 0)}</p>
              <p className="kpi-tile__sub">{sources.reduce((sum, s) => sum + (s.mappedStrategies ?? 0), 0)} mapped to templates</p>
            </div>
          </div>

          {isError ? null : (
          <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center gap-2 border-b border-border/40 p-3">
              <input
                value={sourceSearch}
                onChange={(e) => setSourceSearch(e.target.value)}
                placeholder="Search sources by name, provider, URL, error code…"
                aria-label="Search external sources"
                className="h-8 w-full rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-80"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter sources by status"
                className="h-8 rounded-md border border-border/50 bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="all">All statuses</option>
                <option value="disabled">Disabled</option>
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {(SOURCE_STATUS_META as Record<string, { label: string }>)[status]?.label ?? status}
                  </option>
                ))}
              </select>
              <span className="text-meta text-muted-foreground">
                {visibleSources.length} of {sources.length} shown
              </span>
              {(sourceSearch.trim() || statusFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => { setSourceSearch(""); setStatusFilter("all"); }}
                  className="text-meta text-primary hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
            <DataTable
              tableId="external-sources"
              rows={visibleSources}
              loading={isLoading}
              rowKey={(s) => s.id}
              caption="Configured external sources"
              fillViewport
              stickyFirstColumn
              empty={
                <EmptyState
                  icon={<PlugZap className="h-10 w-10 text-muted-foreground/80" />}
                  title={sources.length === 0 ? "No external sources yet" : "No sources match these filters"}
                  description={
                    sources.length === 0
                      ? "Register a provider (for example Aalap) with its documented API base URL, authentication and endpoint paths. Credentials are sealed by the vault and never returned in plaintext."
                      : "Try a different search or clear the filters."
                  }
                  hint={
                    sources.length === 0
                      ? "After registering: Test connection → Sync catalog → configure Risk Templates for each external strategy → bind mapping. Signals are executed by Kuber Alpha, never here."
                      : undefined
                  }
                  action={
                    sources.length === 0
                      ? canWrite
                        ? {
                            label: "Register source",
                            onClick: () => {
                              setEditing(null);
                              setDialogOpen(true);
                            },
                          }
                        : { label: "Read integration docs", onClick: () => { window.location.href = "/docs/kuber-alpha-integration"; } }
                      : { label: "Clear filters", onClick: () => { setSourceSearch(""); setStatusFilter("all"); } }
                  }
                />
              }
              columns={[
                {
                  key: "source",
                  header: "Source",
                  sortable: true,
                  sortValue: (s) => `${s.provider} ${s.name}`,
                  render: (s) => (
                    <div className="min-w-0">
                      <Link
                        href={`/external-sources/${s.id}`}
                        className="text-sm font-medium text-foreground hover:underline"
                      >
                        {s.name}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <Badge variant="outline" size="sm">{s.provider}</Badge>
                        <span className="break-all text-xs text-muted-foreground">
                          {s.apiBaseUrl}
                        </span>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  sortable: true,
                  sortValue: (s) => s.status,
                  render: (s) => {
                    const meta = SOURCE_STATUS_META[s.status] ?? { label: s.status, variant: "neutral" as const };
                    return (
                      <div>
                        <Badge variant={meta.variant} size="sm">{s.isEnabled ? meta.label : "Disabled"}</Badge>
                        {s.lastErrorMessage && (
                          <p className="mt-1 break-words text-xs text-destructive" title={s.lastErrorMessage}>
                            {s.lastErrorCode}: {s.lastErrorMessage}
                          </p>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: "credentials",
                  header: "Credentials",
                  render: (s) => (
                    <div className="text-xs">
                      {s.credential.configured ? (
                        <>
                          <span className="text-foreground">Sealed · key v{s.credential.keyVersion ?? "?"}</span>
                          <div className="text-muted-foreground">Rotated {formatWhen(s.credential.rotatedAt)}</div>
                          {s.credential.rotationDue && (
                            <Badge variant="warning" size="sm" className="mt-1">Rotation due</Badge>
                          )}
                        </>
                      ) : (
                        <Badge variant="destructive" size="sm">Not configured</Badge>
                      )}
                    </div>
                  ),
                },
                {
                  key: "catalog",
                  header: "Catalog",
                  align: "right",
                  sortable: true,
                  sortValue: (s) => s.catalogSize ?? 0,
                  render: (s) => (
                    <div className="text-right text-xs tabular-nums">
                      <div>{s.catalogSize ?? 0} strategies</div>
                      <div className="text-xs text-muted-foreground">{s.mappedStrategies ?? 0} mapped</div>
                    </div>
                  ),
                },
                {
                  key: "routeA",
                  header: "Route A",
                  sortable: true,
                  sortValue: (s) => routeABindingLabel(routeABindingFromSource(s)).label,
                  render: (s) => {
                    const bindingMeta = routeABindingLabel(routeABindingFromSource(s));
                    const matrix = connectorMatrixMeta(s.provider, s.settings?.providerProfile);
                    return (
                      <div className="min-w-0">
                        <Badge variant={bindingMeta.tone} size="sm">
                          {bindingMeta.label}
                        </Badge>
                        <p className="mt-1 break-words text-xs text-muted-foreground">
                          {matrix.label}
                        </p>
                      </div>
                    );
                  },
                },
                {
                  key: "lastSync",
                  header: "Last sync",
                  sortable: true,
                  sortValue: (s) => s.lastSyncAt ?? "",
                  render: (s) => (
                    <div className="text-xs text-muted-foreground">
                      <div>{formatWhen(s.lastSyncAt)}</div>
                      <div>OK {formatWhen(s.lastSuccessAt)}</div>
                    </div>
                  ),
                },
                {
                  key: "actions",
                  header: "",
                  render: (s) => {
                    const isBusy = busy?.id === s.id;
                    return (
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Link
                          href={`/external-sources/${s.id}`}
                          className="rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-muted"
                        >
                          Open
                        </Link>
                        {canWrite && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => void handleTest(s)}
                              title="Test connection"
                            >
                              <PlugZap className="h-4 w-4" aria-hidden="true" />
                              {busy?.id === s.id && busy.action === "test" ? "Testing…" : "Test"}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy || !s.isEnabled}
                              onClick={() => void handleSync(s)}
                              title="Sync strategy catalog"
                            >
                              <RefreshCw className="h-4 w-4" aria-hidden="true" />
                              {busy?.id === s.id && busy.action === "sync" ? "Syncing…" : "Sync"}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => void handleToggle(s)}
                            >
                              {s.isEnabled ? "Disable" : "Enable"}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => {
                                setEditing(s);
                                setDialogOpen(true);
                              }}
                              title="Edit source"
                              aria-label={`Edit ${s.name}`}
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => setRotating(s)}
                              title="Rotate credentials"
                              aria-label={`Rotate credentials for ${s.name}`}
                            >
                              <KeyRound className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => setDeleting(s)}
                              title="Delete source"
                              aria-label={`Delete ${s.name}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </div>
                    );
                  },
                },
              ]}
            />
          </Card>
          )}
        </div>
      </AnimatedPage>

      <SourceDialog
        open={dialogOpen}
        source={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={() => void refresh()}
      />
      <RotateCredentialsDialog
        open={Boolean(rotating)}
        source={rotating}
        onClose={() => setRotating(null)}
        onRotated={() => void refresh()}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        title="Delete external source?"
        message={
          deleting
            ? `${deleting.name} will be removed. Sources with signal or instance history cannot be deleted — disable them instead (historical data belongs to Kuber Alpha).`
            : ""
        }
        confirmLabel="Delete source"
        variant="destructive"
      />
    </AppShell>
  );
}
