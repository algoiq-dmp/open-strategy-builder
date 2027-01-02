"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
  Select,
  Skeleton,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import {
  bindSourceMapping,
  getSourceCatalog,
  getExternalSource,
  getSourceRouteABinding,
  listRuleTemplates,
  listSourceMappings,
  setSourceEnabled,
  syncSourceCatalog,
  testSourceConnection,
  unbindSourceMapping,
  type CatalogEntry,
  type ExternalMapping,
  type RuleTemplate,
} from "@/api/external-sources";
import {
  SOURCE_STATUS_META,
  TEMPLATE_STATUS_META,
  describeRiskConfig,
  formatWhen,
} from "@/lib/external-sources";
import { connectorMatrixMeta, routeABindingLabel } from "@/lib/route-a";
import { SourceDialog } from "@/components/external-sources/source-dialog";
import { RotateCredentialsDialog } from "@/components/external-sources/rotate-credentials-dialog";
import { RiskTemplateDialog } from "@/components/external-sources/risk-template-dialog";
import { ArrowLeft, KeyRound, Pencil, PlugZap, RefreshCw, Settings2 } from "lucide-react";

type Tab = "catalog" | "mappings";

/**
 * Sprint 23 — one external source: its catalog, configured rule templates,
 * mappings and inbound signals (Part 3.2 / 3.3 / 3.4 / 9).
 */
export default function ExternalSourceDetailPage() {
  const params = useParams<{ id: string }>();
  const sourceId = params?.id ?? "";
  const { hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<Tab>("catalog");
  const [bindingOpen, setBindingOpen] = useState(canWrite);
  const [copiedId, setCopiedId] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    try {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (urlTab === "catalog" || urlTab === "mappings") setTab(urlTab);
    } catch { /* ignore */ }
  }, []);

  const changeTab = (next: Tab) => {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      if (next === "catalog") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    } catch { /* ignore */ }
  };

  const copySourceId = async () => {
    try {
      await navigator.clipboard.writeText(sourceId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1600);
    } catch { /* clipboard unavailable */ }
  };
  const [editSourceOpen, setEditSourceOpen] = useState(false);
  const [rotateOpen, setRotateOpen] = useState(false);
  const [templatePreset, setTemplatePreset] = useState<{
    sourceId: string;
    externalStrategyId: string;
    name?: string;
    description?: string | null;
  } | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<RuleTemplate | null>(null);
  const [unbinding, setUnbinding] = useState<ExternalMapping | null>(null);
  const [bindChoice, setBindChoice] = useState<Record<string, string>>({});

  const sourceQuery = useQuery({
    queryKey: ["external-source", sourceId],
    queryFn: () => getExternalSource(sourceId),
    enabled: Boolean(sourceId),
  });
  const catalogQuery = useQuery({
    queryKey: ["external-source", sourceId, "catalog"],
    queryFn: () => getSourceCatalog(sourceId),
    enabled: Boolean(sourceId),
  });
  const mappingsQuery = useQuery({
    queryKey: ["external-source", sourceId, "mappings"],
    queryFn: () => listSourceMappings(sourceId),
    enabled: Boolean(sourceId),
  });
  const templatesQuery = useQuery({
    queryKey: ["external-source", sourceId, "templates"],
    queryFn: () => listRuleTemplates({ sourceId }),
    enabled: Boolean(sourceId),
  });
  const routeABindingQuery = useQuery({
    queryKey: ["external-source", sourceId, "route-a"],
    queryFn: () => getSourceRouteABinding(sourceId),
    enabled: Boolean(sourceId),
    retry: 1,
  });

  const source = sourceQuery.data;
  const catalog = catalogQuery.data ?? [];
  const mappings = mappingsQuery.data ?? [];
  const templates = templatesQuery.data ?? [];

  const templateById = useMemo(
    () => new Map(templates.map((template) => [template.id, template])),
    [templates],
  );

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["external-source", sourceId] });
    await queryClient.invalidateQueries({ queryKey: ["external-sources"] });
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      await refreshAll();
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

  const handleTest = () =>
    run("test", async () => {
      const result = await testSourceConnection(sourceId);
      addToast({
        type: result.ok ? "success" : "error",
        title: result.ok ? "Connection OK" : `Connection failed${result.code ? ` (${result.code})` : ""}`,
        message: result.latencyMs ? `${result.message} · ${result.latencyMs} ms` : result.message,
      });
    });

  const handleSync = () =>
    run("sync", async () => {
      const result = await syncSourceCatalog(sourceId);
      addToast({
        type: "success",
        title: "Catalog synced",
        message: `${result.created} new, ${result.updated} updated, ${result.retired} retired.`,
      });
    });

  const handleToggle = () =>
    run("toggle", async () => {
      if (!source) return;
      await setSourceEnabled(source.id, !source.isEnabled);
      addToast({
        type: "info",
        title: source.isEnabled ? "Source disabled" : "Source enabled",
        message: source.isEnabled
          ? "New signals for this source will be rejected."
          : "This source can accept signals again.",
      });
    });

  const handleBindExisting = (entry: CatalogEntry) =>
    run(`bind-${entry.externalStrategyId}`, async () => {
      const templateId = bindChoice[entry.externalStrategyId];
      if (!templateId) {
        addToast({ type: "warning", title: "Choose a template first", message: "Pick a saved template to bind." });
        return;
      }
      const result = await bindSourceMapping(sourceId, {
        externalStrategyId: entry.externalStrategyId,
        ruleTemplateId: templateId,
      });
      addToast({
        type: "success",
        title: "Mapping saved",
        message: `${entry.name} → ${result.template.templateCode}.`,
      });
    });

  const handleUnbind = async () => {
    if (!unbinding) return;
    const target = unbinding;
    setUnbinding(null);
    await run(`unbind-${target.id}`, async () => {
      await unbindSourceMapping(sourceId, target.id);
      addToast({
        type: "info",
        title: "Mapping deactivated",
        message: `${target.catalog.name} signals will now be held until a live mapping exists.`,
      });
    });
  };

  if (sourceQuery.isLoading) {
    return (
      <AppShell>
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </AppShell>
    );
  }

  if (sourceQuery.isError || !source) {
    return (
      <AppShell>
        <EmptyState
          title="Source not found"
          description={
            sourceQuery.error instanceof Error
              ? sourceQuery.error.message
              : "This external source could not be loaded."
          }
          action={{ label: "Retry", onClick: () => void sourceQuery.refetch() }}
        />
      </AppShell>
    );
  }

  const statusMeta = SOURCE_STATUS_META[source.status] ?? { label: source.status, variant: "neutral" as const };

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-4">
          <div>
            <Link
              href="/external-sources"
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3 w-3" /> External Sources
            </Link>
          </div>

          <PageHeader helpTopic="external-sources-detail"
            title={source.name}
            subtitle="Provider connection, strategy catalog, mappings and incoming signals (configuration only; runtime signals are handled by Kuber Alpha). Tabs are linkable with ?tab=catalog or ?tab=mappings. Credentials remain sealed write-only and are never displayed."
            meta={
              <>
                <span className="break-all font-mono text-xs">{source.provider} · {source.apiBaseUrl}</span>
                <Badge variant={source.isEnabled ? statusMeta.variant : "neutral"} size="sm">
                  {source.isEnabled ? statusMeta.label : "Disabled"}
                </Badge>
                <span className="inline-flex items-center gap-1 font-mono text-meta">
                  sourceId {sourceId}
                  <button
                    type="button"
                    onClick={() => void copySourceId()}
                    className="rounded border border-border px-1.5 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Copy source ID"
                  >
                    {copiedId ? "Copied" : "Copy ID"}
                  </button>
                </span>
                <span>
                  Credentials: sealed · key v{source.credential.keyVersion ?? "?"} · rotated{" "}
                  {formatWhen(source.credential.rotatedAt)}
                </span>
                <span>Last sync {formatWhen(source.lastSyncAt)}</span>
                {!canWrite ? <Badge variant="neutral" size="sm">Read-only role</Badge> : null}
              </>
            }
            actions={
              canWrite ? (
                <>
                  <Button size="sm" variant="outline" disabled={busy === "test"} onClick={() => void handleTest()}>
                    <PlugZap className="h-3.5 w-3.5" />
                    {busy === "test" ? "Testing…" : "Test connection"}
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy === "sync" || !source.isEnabled} onClick={() => void handleSync()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    {busy === "sync" ? "Syncing…" : "Sync strategies"}
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy === "toggle"} onClick={() => void handleToggle()}>
                    {source.isEnabled ? "Disable" : "Enable"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditSourceOpen(true)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="outline" title="Replace the sealed provider secret" onClick={() => setRotateOpen(true)}>
                    <KeyRound className="h-3.5 w-3.5" /> Rotate credentials
                  </Button>
                </>
              ) : (
                <span className="text-meta text-muted-foreground">Read-only: test, sync, edit, rotate and enable/disable require trader or admin.</span>
              )
            }
          />

          {source.lastErrorMessage && (
            <Card className="border-destructive/40 p-3">
              <p className="text-xs text-destructive">
                <span className="font-mono">{source.lastErrorCode}</span> · {source.lastErrorMessage}
              </p>
            </Card>
          )}

          {!source.isEnabled && (
            <Card className="border-accent/40 p-3">
              <p className="text-xs text-accent">
                This source configuration is disabled. Enable it to use the provider configuration again.
              </p>
            </Card>
          )}

          {(() => {
            const binding = routeABindingQuery.data?.binding;
            const bindingMeta = routeABindingLabel(binding);
            const matrix = connectorMatrixMeta(source.provider, source.settings?.providerProfile);
            return (
              <Card className="p-3" data-testid="source-route-a-binding">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => setBindingOpen((v) => !v)}
                      aria-expanded={bindingOpen}
                      data-testid="source-route-a-toggle"
                      className="text-left text-xs font-semibold text-foreground hover:text-primary"
                    >
                      Route A binding &amp; connector matrix (read-only) · {bindingOpen ? "Hide" : "Show"}
                    </button>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Non-secret source binding used when Route A intake is enabled; provider
                      credentials stay sealed write-only.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={bindingMeta.tone} size="sm">
                      {bindingMeta.label}
                    </Badge>
                    <Badge variant={matrix.tone} size="sm">
                      {matrix.label}
                    </Badge>
                  </div>
                </div>
                {bindingOpen ? (
                <>
                <p className="mt-2 text-xs text-muted-foreground">{bindingMeta.detail}</p>
                <p className="mt-1 text-xs text-muted-foreground">{matrix.blocker}</p>
                {routeABindingQuery.isError ? (
                  <p className="mt-1 text-xs text-destructive">
                    Route A binding status unavailable:{" "}
                    {routeABindingQuery.error instanceof Error
                      ? routeABindingQuery.error.message
                      : "request failed"}
                  </p>
                ) : null}
                {binding ? (
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    <Badge variant="outline" size="sm">
                      sourceId {binding.sourceId}
                    </Badge>
                    <Badge variant="outline" size="sm">
                      type {binding.sourceType}
                    </Badge>
                    <Badge variant="outline" size="sm">
                      owner {binding.ownerSubLogin || "not configured"}
                    </Badge>
                    <Badge variant="outline" size="sm">
                      allowlist {binding.strategyAllowlist.length}
                    </Badge>
                    <Badge variant="outline" size="sm">
                      polling {binding.pollingEnabled ? "ON" : "OFF"}
                    </Badge>
                    <Badge variant={binding.paperTestSource ? "warning" : "neutral"} size="sm">
                      paper test source {binding.paperTestSource ? "YES" : "NO"}
                    </Badge>
                    {Object.entries(binding.executionDefaults ?? {}).map(([key, value]) => (
                      <Badge key={key} variant="secondary" size="sm">
                        {key} {String(value)}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  Route A feature flags are OFF by default; the binding only takes effect when
                  Route A source intake is enabled for PAPER. This card is informational and
                  never activates a strategy or sends orders.
                </p>
                </>
                ) : null}
              </Card>
            );
          })()}

          <div
            className="sticky top-[calc(var(--header-h)+0.25rem)] z-[var(--z-sticky)] flex flex-wrap items-center gap-1 rounded-lg border border-border/50 bg-card/95 p-1.5 backdrop-blur"
            role="tablist"
            aria-label="Source sections"
            data-testid="source-detail-tabs"
          >
            {(
              [
                { id: "catalog" as const, label: `Catalog (${catalog.length})` },
                { id: "mappings" as const, label: `Mappings (${mappings.filter((m) => m.isActive).length} active / ${mappings.length} total)` },
              ]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => changeTab(item.id)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  tab === item.id
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === "catalog" && (
            <Card className="p-0">
              <DataTable
                tableId={`source-catalog-${sourceId}`}
                rows={catalog}
                loading={catalogQuery.isLoading}
                rowKey={(row) => row.id}
                caption="Discovered external strategies"
                empty={
                  <EmptyState
                    title="No strategies discovered"
                    description="Run Sync strategies to retrieve this provider's catalog through its documented endpoint. Nothing is hardcoded."
                    action={canWrite ? { label: "Sync strategies", onClick: () => void handleSync() } : undefined}
                  />
                }
                columns={[
                  {
                    key: "strategy",
                    header: "External strategy",
                    sortable: true,
                    sortValue: (row) => row.name,
                    render: (row) => (
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-foreground">{row.name}</div>
                        <div className="mt-0.5 font-mono text-xs text-muted-foreground">{row.externalStrategyId}</div>
                        {row.description && (
                          <div className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground" title={row.description}>
                            {row.description}
                          </div>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "type",
                    header: "Type",
                    sortable: true,
                    sortValue: (row) => row.strategyType ?? "",
                    render: (row) => (
                      <span className="text-xs text-muted-foreground">{row.strategyType ?? "—"}</span>
                    ),
                  },
                  {
                    key: "tradable",
                    header: "Provider status",
                    render: (row) => (
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={row.isTradable ? "success" : "neutral"} size="sm">
                          {row.isTradable ? "Tradable" : "Not tradable"}
                        </Badge>
                        {row.providerStatus && (
                          <span className="text-xs text-muted-foreground">{row.providerStatus}</span>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "mapped",
                    header: "Rule template",
                    render: (row) => {
                      const template = row.ruleTemplateId ? templateById.get(row.ruleTemplateId) : undefined;
                      if (!row.isMapped) {
                        return <Badge variant="warning" size="sm">Not configured</Badge>;
                      }
                      return (
                        <div className="text-xs">
                          <div className="font-mono text-foreground">
                            {template?.templateCode ?? row.ruleTemplateId?.slice(0, 8)}
                          </div>
                          {template && (
                            <div className="mt-0.5 text-muted-foreground">
                              v{template.configVersion} · {describeRiskConfig(template.riskConfig)}
                            </div>
                          )}
                        </div>
                      );
                    },
                  },
                  {
                    key: "actions",
                    header: "",
                    render: (row) => {
                      if (!canWrite) return null;
                      const template = row.ruleTemplateId ? templateById.get(row.ruleTemplateId) : undefined;
                      const bindBusy = busy === `bind-${row.externalStrategyId}`;
                      return (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {row.isMapped && template ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEditingTemplate(template)}
                            >
                              <Settings2 className="h-3.5 w-3.5" /> Edit rules
                            </Button>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                onClick={() =>
                                  setTemplatePreset({
                                    sourceId,
                                    externalStrategyId: row.externalStrategyId,
                                    name: `${source.provider} ${row.name}`,
                                    description: row.description,
                                  })
                                }
                              >
                                Configure rules
                              </Button>
                              {templates.length > 0 && (
                                <div className="flex items-center gap-1">
                                  <Select
                                    className="h-8 w-44 text-xs"
                                    value={bindChoice[row.externalStrategyId] ?? ""}
                                    placeholder="Use saved template"
                                    onChange={(e) =>
                                      setBindChoice((prev) => ({
                                        ...prev,
                                        [row.externalStrategyId]: e.target.value,
                                      }))
                                    }
                                    options={templates
                                      .filter((template) => template.isActive)
                                      .map((template) => ({
                                        value: template.id,
                                        label: `${template.templateCode} v${template.configVersion}`,
                                      }))}
                                  />
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={bindBusy || !bindChoice[row.externalStrategyId]}
                                    onClick={() => void handleBindExisting(row)}
                                  >
                                    {bindBusy ? "Binding…" : "Bind"}
                                  </Button>
                                </div>
                              )}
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

          {tab === "mappings" && (
            <Card className="p-0">
              <DataTable
                tableId={`source-mappings-${sourceId}`}
                rows={mappings}
                loading={mappingsQuery.isLoading}
                rowKey={(row) => row.id}
                caption="External strategy → rule template mappings"
                empty={
                  <EmptyState
                    title="No mappings yet"
                    description="Open the Catalog tab and configure Algo IQ rules for an external strategy. The mapping is created once and reused for every signal."
                  />
                }
                columns={[
                  {
                    key: "strategy",
                    header: "External strategy",
                    sortable: true,
                    sortValue: (row) => row.catalog.name,
                    render: (row) => (
                      <div>
                        <div className="text-sm font-medium text-foreground">{row.catalog.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {row.externalStrategyId}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "template",
                    header: "Rule template",
                    sortable: true,
                    sortValue: (row) => row.ruleTemplate.templateCode,
                    render: (row) => (
                      <div className="text-xs">
                        <div className="font-mono text-foreground">{row.ruleTemplate.templateCode}</div>
                        <div className="text-muted-foreground">
                          {row.ruleTemplate.name} · v{row.ruleTemplate.configVersion}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    render: (row) => {
                      const meta = TEMPLATE_STATUS_META[row.ruleTemplate.status] ?? {
                        label: row.ruleTemplate.status,
                        variant: "neutral" as const,
                      };
                      return (
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={row.isActive ? "success" : "neutral"} size="sm">
                            {row.isActive ? "Active" : "Inactive"}
                          </Badge>
                          <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                        </div>
                      );
                    },
                  },
                  {
                    key: "mappedAt",
                    header: "Mapped",
                    sortable: true,
                    sortValue: (row) => row.mappedAt,
                    render: (row) => (
                      <span className="text-xs text-muted-foreground">{formatWhen(row.mappedAt)}</span>
                    ),
                  },
                  {
                    key: "actions",
                    header: "",
                    render: (row) => {
                      if (!canWrite) return null;
                      const template = templateById.get(row.ruleTemplate.id);
                      return (
                        <div className="flex justify-end gap-1.5">
                          {row.isActive && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                if (template) setEditingTemplate(template);
                                else addToast({ type: "warning", title: "Template not loaded", message: "Refresh the page and try again." });
                              }}
                            >
                              Edit rules
                            </Button>
                          )}
                          {row.isActive && (
                            <Button size="sm" variant="ghost" onClick={() => setUnbinding(row)}>
                              Deactivate
                            </Button>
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
        open={editSourceOpen}
        source={source}
        onClose={() => setEditSourceOpen(false)}
        onSaved={() => void refreshAll()}
      />
      <RotateCredentialsDialog
        open={rotateOpen}
        source={source}
        onClose={() => setRotateOpen(false)}
        onRotated={() => void refreshAll()}
      />
      <RiskTemplateDialog
        open={Boolean(templatePreset)}
        preset={templatePreset}
        onClose={() => setTemplatePreset(null)}
        onSaved={() => void refreshAll()}
      />
      <RiskTemplateDialog
        open={Boolean(editingTemplate)}
        template={editingTemplate}
        onClose={() => setEditingTemplate(null)}
        onSaved={() => void refreshAll()}
      />
      <ConfirmDialog
        open={Boolean(unbinding)}
        onClose={() => setUnbinding(null)}
        onConfirm={() => void handleUnbind()}
        title="Deactivate mapping?"
        message={
          unbinding
            ? `The mapping for ${unbinding.catalog.name} will be deactivated until it is activated again.`
            : ""
        }
        confirmLabel="Deactivate"
        variant="destructive"
      />
    </AppShell>
  );
}
