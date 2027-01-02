"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import {
  AnimatedPage,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  Select,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import {
  activateRuleTemplate,
  deactivateRuleTemplate,
  listRuleTemplates,
  type CreationMode,
  type RuleTemplate,
} from "@/api/external-sources";
import {
  CREATION_MODE_META,
  TEMPLATE_STATUS_META,
  describeRiskConfig,
  formatWhen,
} from "@/lib/external-sources";
import { RiskTemplateDialog } from "@/components/external-sources/risk-template-dialog";
import { TemplateVersionsDialog } from "@/components/external-sources/template-versions-dialog";
import { FileCog, History, Pencil, Search } from "lucide-react";

/**
 * Sprint 23 — reusable strategy rule templates across all three creation modes
 * (Part 3.3 / Part 6.8 / Part 9). External templates are configured from a
 * source's catalog; manual templates are mirrored from the builder; AI templates
 * will land here in Sprint 24 through the same save path.
 */
export default function RuleTemplatesPage() {
  const router = useRouter();
  const { hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const [modeFilter, setModeFilter] = useState<"all" | CreationMode>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<RuleTemplate | null>(null);
  const [viewingVersions, setViewingVersions] = useState<RuleTemplate | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ["rule-templates"],
    queryFn: () => listRuleTemplates(),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["rule-templates"] });

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return templates.filter((template) => {
      if (modeFilter !== "all" && template.creationMode !== modeFilter) return false;
      if (!needle) return true;
      return (
        template.name.toLowerCase().includes(needle) ||
        template.templateCode.toLowerCase().includes(needle) ||
        (template.externalStrategyId ?? "").toLowerCase().includes(needle) ||
        (template.source?.name ?? "").toLowerCase().includes(needle)
      );
    });
  }, [templates, modeFilter, search]);

  const selectedTemplate =
    filtered.find((template) => template.id === selectedId) ?? filtered[0] ?? null;

  const toggleActive = async (template: RuleTemplate) => {
    setBusy(template.id);
    try {
      if (template.isActive) {
        await deactivateRuleTemplate(template.id);
        addToast({
          type: "info",
          title: "Template deactivated",
          message: `${template.templateCode} no longer accepts new signals; open instances are untouched.`,
        });
      } else {
        await activateRuleTemplate(template.id);
        addToast({
          type: "success",
          title: "Template activated",
          message: `${template.templateCode} can be mapped to signals again.`,
        });
      }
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

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-4">
          <PageHeader helpTopic="rule-templates"
            title="Risk Templates"
            subtitle="Configure reusable risk envelopes once and apply them to every signal — one vocabulary for external, manual and AI strategies. These are distinct from the read-only Legacy Templates catalogue and from per-strategy adjustments in Builder Step 6. Editing creates a new configuration version; activation never sends orders or activates a strategy."
            meta={
              <span>
                {templates.length} template{templates.length === 1 ? "" : "s"} ·{" "}
                {templates.filter((t) => t.isActive).length} active
                {!canWrite ? ` · read-only role (${templates.length > 0 ? "trader or admin required for edits" : "view only"})` : ""}
              </span>
            }
            actions={
              <Link
                href="/external-sources"
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Configure from a source
              </Link>
            }
          />

          <div className="workbench-grid" data-testid="rule-templates-workbench">
            {/* Zone 1: filter & summary rail */}
            <Card className="workbench-pane p-4" data-zone="rail">
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Filters
                  </p>
                  <Select
                    className="mt-2 h-9 w-full"
                    value={modeFilter}
                    onChange={(e) => setModeFilter(e.target.value as "all" | CreationMode)}
                    aria-label="Filter by creation mode"
                    options={[
                      { value: "all", label: "All creation modes" },
                      { value: "EXTERNAL_SOURCE", label: "External source" },
                      { value: "MANUAL", label: "Manual builder" },
                      { value: "AI_ASSISTED", label: "AI assisted" },
                    ]}
                  />
                  <div className="relative mt-2">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search name, code, strategy..."
                      aria-label="Search rule templates"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="h-9 w-full pl-8"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{filtered.length} of {templates.length} shown</span>
                    {(search.trim() || modeFilter !== "all") ? (
                      <button
                        type="button"
                        onClick={() => { setSearch(""); setModeFilter("all"); }}
                        className="text-primary hover:underline"
                      >
                        Clear filters
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-md border border-border/50 p-2">
                  <p className="mb-1.5 text-meta font-semibold uppercase tracking-wider text-muted-foreground">
                    Status legend
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.entries(TEMPLATE_STATUS_META) as Array<[string, { label: string; variant: "success" | "warning" | "info" | "neutral" | "destructive" }]>).map(([key, meta]) => (
                      <Badge key={key} variant={meta.variant} size="sm" title={`Template status: ${meta.label}`}>
                        {meta.label}
                      </Badge>
                    ))}
                    <Badge variant="neutral" size="sm" title="Inactive templates do not accept new signals; open instances are untouched.">Inactive</Badge>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="kpi-tile p-3">
                    <p className="kpi-tile__label"><span>Total</span></p>
                    <p className="kpi-tile__value text-lg">{templates.length}</p>
                  </div>
                  <div className="kpi-tile p-3">
                    <p className="kpi-tile__label"><span>Active</span></p>
                    <p className="kpi-tile__value text-lg">{templates.filter((t) => t.isActive).length}</p>
                  </div>
                  <div className="kpi-tile p-3">
                    <p className="kpi-tile__label"><span>External</span></p>
                    <p className="kpi-tile__value text-lg">{templates.filter((t) => t.creationMode === "EXTERNAL_SOURCE").length}</p>
                  </div>
                  <div className="kpi-tile p-3">
                    <p className="kpi-tile__label"><span>Manual / AI</span></p>
                    <p className="kpi-tile__value text-lg">{templates.filter((t) => t.creationMode !== "EXTERNAL_SOURCE").length}</p>
                  </div>
                </div>

                <p className="text-sm leading-6 text-muted-foreground">
                  Select a template row to inspect its risk rules, scope and version in the
                  context pane.
                </p>
              </div>
            </Card>

            {/* Zone 2: full-width data table */}
            <Card className="workbench-pane overflow-hidden p-0" data-zone="main">
              <DataTable
                tableId="rule-templates"
                rows={filtered}
                loading={isLoading}
                rowKey={(template) => template.id}
                caption="Reusable rule templates"
                fillViewport
                stickyFirstColumn
                onRowClick={(template) => setSelectedId(template.id)}
                rowClassName={(template) =>
                  selectedTemplate?.id === template.id ? "bg-muted/30" : ""
                }
                empty={
                  <EmptyState
                    icon={<FileCog className="h-10 w-10 text-muted-foreground/80" />}
                    title={templates.length === 0 ? "No rule templates yet" : "No templates match these filters"}
                    description={
                      templates.length === 0
                        ? "Configure risk rules for an external strategy from its source catalog. Saving the manual builder with a stop loss or target also creates a template here."
                        : "Try a different creation mode or clear the search."
                    }
                    hint={
                      templates.length === 0
                        ? "Risk Templates hold reusable limits (max lots, quantity, capital, daily loss, instrument allow-list, execution policy) and every risk change creates a new version."
                        : undefined
                    }
                    action={
                      templates.length === 0
                        ? { label: "Open External Sources", onClick: () => router.push("/external-sources") }
                        : { label: "Clear filters", onClick: () => { setSearch(""); setModeFilter("all"); } }
                    }
                  />
                }
                columns={[
                  {
                    key: "template",
                    header: "Template",
                    sortable: true,
                    sortValue: (template) => template.name,
                    render: (template) => (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{template.name}</span>
                          <Badge
                            variant={CREATION_MODE_META[template.creationMode]?.variant ?? "neutral"}
                            size="sm"
                          >
                            {CREATION_MODE_META[template.creationMode]?.label ?? template.creationMode}
                          </Badge>
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                          {template.templateCode}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    sortable: true,
                    sortValue: (template) => template.status,
                    render: (template) => {
                      const meta = TEMPLATE_STATUS_META[template.status] ?? {
                        label: template.status,
                        variant: "neutral" as const,
                      };
                      return (
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={template.isActive ? meta.variant : "neutral"} size="sm">
                            {template.isActive ? meta.label : "Inactive"}
                          </Badge>
                          <span className="text-xs text-muted-foreground">v{template.configVersion}</span>
                        </div>
                      );
                    },
                  },
                  {
                    key: "rules",
                    header: "Risk rules",
                    render: (template) => (
                      <span className="text-xs text-muted-foreground">
                        {describeRiskConfig(template.riskConfig)}
                      </span>
                    ),
                  },
                  {
                    key: "appliesTo",
                    header: "Applies to",
                    render: (template) => (
                      <div className="text-xs">
                        {template.source ? (
                          <>
                            <Link
                              href={`/external-sources/${template.source.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-primary hover:underline"
                            >
                              {template.source.name}
                            </Link>
                            <div className="font-mono text-muted-foreground">
                              {template.externalStrategyId ?? "—"}
                            </div>
                          </>
                        ) : template.baseStrategyId ? (
                          <div className="text-muted-foreground">
                            Manual strategy{" "}
                            <Link
                              href={`/strategies/${encodeURIComponent(template.baseStrategyId)}/docs`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-mono text-primary hover:underline"
                            >
                              {template.baseStrategyId.slice(0, 8)}…
                            </Link>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "updated",
                    header: "Updated",
                    sortable: true,
                    sortValue: (template) => template.updatedAt,
                    render: (template) => (
                      <span className="text-xs text-muted-foreground">
                        {formatWhen(template.updatedAt)}
                      </span>
                    ),
                  },
                  {
                    key: "actions",
                    header: "",
                    render: (template) => (
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingVersions(template);
                          }}
                          title="Configuration history"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Button>
                        {canWrite && template.status !== "ARCHIVED" && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditing(template);
                              }}
                              title="Edit rules (creates a new version)"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === template.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleActive(template);
                              }}
                            >
                              {busy === template.id ? "…" : template.isActive ? "Deactivate" : "Activate"}
                            </Button>
                          </>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>

            {/* Zone 3: context pane */}
            <Card
              className="workbench-pane p-4 2xl:sticky 2xl:top-[calc(var(--header-h)+var(--content-py))]"
              data-zone="context"
              data-testid="template-detail-pane"
            >
              {selectedTemplate ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      Selected template
                    </p>
                    <h2 className="mt-1 text-base font-semibold text-foreground">
                      {selectedTemplate.name}
                    </h2>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      {selectedTemplate.templateCode} · v{selectedTemplate.configVersion}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={CREATION_MODE_META[selectedTemplate.creationMode]?.variant ?? "neutral"}
                        size="sm"
                      >
                        {CREATION_MODE_META[selectedTemplate.creationMode]?.label ?? selectedTemplate.creationMode}
                      </Badge>
                      <Badge variant={selectedTemplate.isActive ? "success" : "neutral"} size="sm">
                        {selectedTemplate.isActive ? "Active" : "Inactive"}
                      </Badge>
                      <Badge variant="outline" size="sm">{selectedTemplate.status}</Badge>
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      Risk rules
                    </p>
                    <p className="mt-1 text-sm leading-5 text-foreground">
                      {describeRiskConfig(selectedTemplate.riskConfig)}
                    </p>
                  </div>

                  <dl className="space-y-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Applies to</dt>
                      <dd className="mt-0.5 text-foreground">
                        {selectedTemplate.source
                          ? `${selectedTemplate.source.name} · ${selectedTemplate.externalStrategyId ?? "—"}`
                          : selectedTemplate.baseStrategyId
                            ? `Manual strategy · ${selectedTemplate.baseStrategyId.slice(0, 8)}…`
                            : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Updated</dt>
                      <dd className="mt-0.5 text-foreground">{formatWhen(selectedTemplate.updatedAt)}</dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setViewingVersions(selectedTemplate)}>
                      <History className="h-3.5 w-3.5" /> Versions
                    </Button>
                    {canWrite && selectedTemplate.status !== "ARCHIVED" && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setEditing(selectedTemplate)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy === selectedTemplate.id}
                          onClick={() => void toggleActive(selectedTemplate)}
                        >
                          {busy === selectedTemplate.id
                            ? "…"
                            : selectedTemplate.isActive
                              ? "Deactivate"
                              : "Activate"}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  No template selected. Choose a row from the table to inspect its rules and history.
                </div>
              )}
            </Card>
          </div>
        </div>
      </AnimatedPage>

      <RiskTemplateDialog
        open={Boolean(editing)}
        template={editing}
        onClose={() => setEditing(null)}
        onSaved={() => void refresh()}
      />
      <TemplateVersionsDialog
        open={Boolean(viewingVersions)}
        template={viewingVersions}
        onClose={() => setViewingVersions(null)}
      />
    </AppShell>
  );
}
