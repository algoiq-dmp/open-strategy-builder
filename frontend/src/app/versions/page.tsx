"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import {
  Card, CardContent, Badge, Button, Input, AnimatedPage, StaggerContainer, StaggerItem,
  Tabs, TabsList, TabsTrigger, TabsContent, ConfirmDialog, EmptyState, useToast,
} from "@/components/ui";
import { StrategyService } from "@/services/backend-service";
import { PageHeader } from "@/components/layout";
import { formatCompactDateTime } from "@/lib/utils";
import { Download, Search } from "lucide-react";

export default function VersionsPage() {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);
  const [compareTarget, setCompareTarget] = useState<string | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [tab, setTab] = useState("versions");
  const [search, setSearch] = useState("");
  const [authorFilter, setAuthorFilter] = useState("all");

  useEffect(() => {
    try {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (urlTab && ["versions", "compare", "audit"].includes(urlTab)) setTab(urlTab);
    } catch { /* ignore */ }
  }, []);

  const changeTab = (next: string) => {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      if (next === "versions") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    } catch { /* ignore */ }
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["versions"],
    queryFn: async () => {
      const [versions, auditLog] = await Promise.all([
        StrategyService.getVersions(),
        StrategyService.getAuditLog(),
      ]);
      return { versions, auditLog };
    },
  });

  const versions = data?.versions ?? [];
  const auditLog = data?.auditLog ?? [];
  const selected = versions.find((v) => v.id === compareTarget) ?? null;
  const rollbackEntry = versions.find((v) => v.id === rollbackTarget) ?? null;
  const authors = useMemo(
    () => Array.from(new Set(versions.map((v) => v.author).filter(Boolean))),
    [versions],
  );
  const filteredVersions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return versions.filter((v) => {
      if (authorFilter !== "all" && v.author !== authorFilter) return false;
      if (!q) return true;
      return `${v.strategyName} ${v.version} ${v.status || ""} ${v.changes || ""} ${v.author || ""} ${v.date || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [versions, search, authorFilter]);
  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return auditLog;
    return auditLog.filter((entry) =>
      `${entry.action} ${entry.strategyName} ${entry.user} ${entry.version || ""}`.toLowerCase().includes(q),
    );
  }, [auditLog, search]);

  const exportVersionJson = (versionId: string) => {
    const entry = versions.find((v) => v.id === versionId);
    if (!entry) return;
    const blob = new Blob([JSON.stringify(entry, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(entry.strategyName || "strategy").replace(/\s+/g, "-").toLowerCase()}-v${entry.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRollback = async (versionId: string) => {
    const target = versions.find((v) => v.id === versionId);
    const strategyId = target?.strategyId;
    if (!target || !strategyId) {
      addToast({
        type: "error",
        title: "Rollback unavailable",
        message: "This version has no strategy reference to roll back to.",
      });
      setRollbackTarget(null);
      return;
    }
    setRollingBack(true);
    try {
      await StrategyService.rollbackVersion(strategyId, versionId);
      await queryClient.invalidateQueries({ queryKey: ["versions"] });
      await queryClient.invalidateQueries({ queryKey: ["strategies"] });
      addToast({
        type: "success",
        title: "Version restored",
        message: `${target.strategyName} was rolled back to v${target.version}.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Rollback failed",
        message: err instanceof Error ? err.message : "The backend rejected the rollback.",
      });
    } finally {
      setRollingBack(false);
      setRollbackTarget(null);
    }
  };

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-3">
          <StaggerContainer>
            <StaggerItem>
              <PageHeader
                helpTopic="versions"
                title="Version History"
                subtitle="Track saved strategy snapshots, inspect fields and roll back to an earlier version. Each rollback creates/restores a snapshot and is recorded in the audit log; it never activates a strategy or sends orders."
                meta={
                  <span>
                    {versions.length} version{versions.length === 1 ? "" : "s"} · {auditLog.length} audit entr{auditLog.length === 1 ? "y" : "ies"} · tabs are linkable with ?tab=
                  </span>
                }
                className="pb-0"
              />
            </StaggerItem>

            <StaggerItem>
              <div className="sticky top-[calc(var(--header-h)+0.25rem)] z-[var(--z-sticky)] flex flex-wrap items-center gap-2 rounded-lg border border-border/50 bg-card/95 p-2 backdrop-blur">
                <div className="relative min-w-52 flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search version, strategy, author or change…"
                    aria-label="Search versions and audit log"
                    className="h-8 w-full pl-8"
                  />
                </div>
                <select
                  value={authorFilter}
                  onChange={(e) => setAuthorFilter(e.target.value)}
                  aria-label="Filter versions by author"
                  className="h-8 rounded-md border border-border/50 bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">All authors</option>
                  {authors.map((author) => (
                    <option key={author} value={author}>{author}</option>
                  ))}
                </select>
                {(search.trim() || authorFilter !== "all") ? (
                  <button
                    type="button"
                    onClick={() => { setSearch(""); setAuthorFilter("all"); }}
                    className="text-meta text-primary hover:underline"
                  >
                    Clear filters
                  </button>
                ) : null}
                <span className="ml-auto text-meta text-muted-foreground">
                  {filteredVersions.length} of {versions.length} version{versions.length === 1 ? "" : "s"} shown
                </span>
              </div>
            </StaggerItem>

            <StaggerItem>
              <Tabs value={tab} onValueChange={changeTab}>
                <TabsList>
                  <TabsTrigger value="versions" badge={versions.length}>Versions</TabsTrigger>
                  <TabsTrigger value="compare">Compare</TabsTrigger>
                  <TabsTrigger value="audit" badge={auditLog.length}>Audit Log</TabsTrigger>
                </TabsList>

                <TabsContent value="versions">
                  <Card className="border border-border/50 bg-[hsl(var(--surface))]">
                    {isLoading ? (
                      <div className="space-y-px p-3">
                        {[1, 2, 3].map((i) => (
                          <div key={i} className="h-14 animate-pulse rounded bg-muted/30" />
                        ))}
                      </div>
                    ) : isError ? (
                      <EmptyState
                        title="Version history unavailable"
                        description="The backend did not respond."
                        action={{ label: "Retry", onClick: () => void refetch() }}
                      />
                    ) : versions.length === 0 ? (
                      <EmptyState
                        title="No versions recorded"
                        description="Saving a strategy creates its first version snapshot."
                      />
                    ) : filteredVersions.length === 0 ? (
                      <EmptyState
                        title="No versions match these filters"
                        description="Try a different search term or author, or clear the filters."
                        action={{ label: "Clear filters", onClick: () => { setSearch(""); setAuthorFilter("all"); } }}
                      />
                    ) : (
                      <div className="divide-y divide-border" data-testid="versions-timeline">
                        {filteredVersions.map((v, index) => (
                          <div key={v.id} data-testid="version-row" className="group flex flex-wrap items-center justify-between gap-3 p-3 transition-colors hover:bg-muted/30">
                            <div className="flex min-w-0 flex-1 items-center gap-4">
                              <div className="flex flex-col items-center gap-1">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-mono text-xs font-bold text-primary">
                                  v{v.version}
                                </div>
                                {index < filteredVersions.length - 1 ? <span className="h-4 w-px bg-border" aria-hidden="true" /> : null}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                                  <Link href={`/strategies/${encodeURIComponent(v.strategyId || "")}/docs`} className="truncate hover:text-primary hover:underline" title={v.strategyName}>
                                    {v.strategyName}
                                  </Link>
                                  {index === 0 ? <Badge variant="success" size="sm" title="Most recent snapshot in this list">Latest</Badge> : null}
                                </div>
                                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                  <span className="shrink-0">{v.date}</span>
                                  <span className="shrink-0">by {v.author}</span>
                                  <span className="min-w-0 max-w-full truncate" title={String(v.changes)}>{v.changes}</span>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-3 text-meta">
                                  <Link href={`/strategies/${encodeURIComponent(v.strategyId || "")}/docs`} className="text-primary hover:underline">Dossier</Link>
                                  <Link href={`/testing/${encodeURIComponent(v.strategyId || "")}`} className="text-primary hover:underline">Testing</Link>
                                  <Link href="/readiness" className="text-primary hover:underline">Readiness</Link>
                                  <button
                                    type="button"
                                    onClick={() => exportVersionJson(v.id)}
                                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                                    aria-label={`Download snapshot JSON for ${v.strategyName} v${v.version}`}
                                  >
                                    <Download className="h-3 w-3" aria-hidden="true" /> JSON
                                  </button>
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <Badge
                                variant={
                                  v.status === "ACTIVE" ? "success"
                                    : v.status === "READY" ? "info"
                                      : v.status === "DRAFT" ? "neutral"
                                        : "destructive"
                                }
                                size="sm"
                              >
                                {v.status || "SNAPSHOT"}
                              </Badge>
                              <div className="flex gap-1">
                                <Button
                                  size="icon-sm"
                                  variant="outline"
                                  aria-label={`Compare ${v.strategyName} v${v.version}`}
                                  title="Inspect this version"
                                  onClick={() => { setCompareTarget(v.id); changeTab("compare"); }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                                </Button>
                                <Button
                                  size="icon-sm"
                                  variant="outline"
                                  aria-label={`Roll back to v${v.version}`}
                                  title="Roll back to this snapshot"
                                  onClick={() => setRollbackTarget(v.id)}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" /></svg>
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </TabsContent>

                <TabsContent value="compare">
                  <Card className="border border-border/50 bg-[hsl(var(--surface))]">
                    <CardContent className="p-3">
                      {selected ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-foreground">
                              {selected.strategyName} · v{selected.version}
                            </h3>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link href={`/strategies/${encodeURIComponent(selected.strategyId || "")}/docs`} className="text-meta text-primary hover:underline">
                                Open dossier
                              </Link>
                              <Button variant="outline" size="sm" onClick={() => exportVersionJson(selected.id)}>
                                <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Export snapshot
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => setCompareTarget(null)}>
                                Clear
                              </Button>
                            </div>
                          </div>
                          <div className="overflow-hidden rounded-lg border border-border">
                            <table className="w-full text-sm">
                              <tbody className="divide-y divide-border">
                                {[
                                  ["Snapshot date", selected.date],
                                  ["Author", selected.author],
                                  ["Change", selected.changes],
                                  ["Status", selected.status || "SNAPSHOT"],
                                ].map(([field, value]) => (
                                  <tr key={field}>
                                    <td className="w-40 p-3 text-sm font-medium text-muted-foreground">{field}</td>
                                    <td className="p-3 text-sm text-foreground">{value}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Field-level diffs require both package snapshots; use Export in the
                            builder to compare generated packages offline.
                          </p>
                        </div>
                      ) : (
                        <div className="py-8 text-center">
                          <p className="text-sm text-muted-foreground">Select a version to inspect</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Use the compare icon on any version row.
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="audit">
                  <Card className="border border-border/50 bg-[hsl(var(--surface))]">
                    {auditLog.length === 0 ? (
                      <EmptyState
                        title="No audit entries"
                        description="Mutations are recorded here once the backend has history."
                      />
                    ) : filteredAudit.length === 0 ? (
                      <EmptyState
                        title="No audit entries match this search"
                        description="Try a different search term or clear the filters."
                        action={{ label: "Clear search", onClick: () => setSearch("") }}
                      />
                    ) : (
                      <div className="divide-y divide-border">
                        {filteredAudit.map((entry) => (
                          <div key={entry.id} className="flex items-start gap-3 p-3">
                            <div
                              className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                                entry.action.startsWith("VERSION") ? "bg-primary"
                                  : entry.action === "STRATEGY_UPDATED" ? "bg-accent"
                                    : "bg-market-bullish"
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" size="sm" className="font-mono text-xs">
                                  {entry.action}
                                </Badge>
                                <span className="text-sm font-medium text-foreground">{entry.strategyName}</span>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">Version {entry.version || "—"}</p>
                              <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                                {entry.user} · {formatCompactDateTime(entry.timestamp)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </TabsContent>
              </Tabs>
            </StaggerItem>
          </StaggerContainer>
        </div>
      </AnimatedPage>

      <ConfirmDialog
        open={!!rollbackTarget}
        onClose={() => (rollingBack ? null : setRollbackTarget(null))}
        onConfirm={() => rollbackTarget && void handleRollback(rollbackTarget)}
        title="Roll back version"
        message={
          rollbackEntry
            ? `Restore "${rollbackEntry.strategyName}" to v${rollbackEntry.version}? The strategy configuration becomes this snapshot, status may be downgraded for re-review, approvals/sync may need to be re-run, and the rollback is recorded in the audit log. This never activates a strategy or sends orders.`
            : "Restore this snapshot? The strategy configuration will be replaced by the selected version."
        }
        confirmLabel={rollingBack ? "Restoring…" : "Roll back"}
        variant="destructive"
      />
    </AppShell>
  );
}
