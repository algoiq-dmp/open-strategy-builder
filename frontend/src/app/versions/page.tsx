"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import {
  Card, CardContent, Badge, Button, AnimatedPage, StaggerContainer, StaggerItem,
  Tabs, TabsList, TabsTrigger, TabsContent, ConfirmDialog, EmptyState, useToast,
} from "@/components/ui";
import { StrategyService } from "@/services/backend-service";
import { PageHeader } from "@/components/layout";
import { formatCompactDateTime } from "@/lib/utils";

export default function VersionsPage() {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);
  const [compareTarget, setCompareTarget] = useState<string | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [tab, setTab] = useState("versions");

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
              <PageHeader helpTopic="versions"
                title="Version History"
                subtitle="Track changes, rollback and audit history"
                className="pb-0"
              />
            </StaggerItem>

            <StaggerItem>
              <Tabs value={tab} onValueChange={setTab}>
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
                    ) : (
                      <div className="divide-y divide-border">
                        {versions.map((v) => (
                          <div key={v.id} className="group flex flex-wrap items-center justify-between gap-3 p-3 transition-colors hover:bg-muted/30">
                            <div className="flex min-w-0 flex-1 items-center gap-4">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-xs font-bold text-muted-foreground">
                                v{v.version}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-foreground" title={v.strategyName}>{v.strategyName}</p>
                                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                  <span className="shrink-0">{v.date}</span>
                                  <span className="shrink-0">by {v.author}</span>
                                  <span className="min-w-0 max-w-full truncate" title={String(v.changes)}>{v.changes}</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-3">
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
                              <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label={`Compare ${v.strategyName} v${v.version}`}
                                  onClick={() => setCompareTarget(v.id)}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                                </Button>
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label={`Roll back to v${v.version}`}
                                  onClick={() => setRollbackTarget(v.id)}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" /></svg>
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
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-foreground">
                              {selected.strategyName} · v{selected.version}
                            </h3>
                            <Button variant="outline" size="sm" onClick={() => setCompareTarget(null)}>
                              Clear
                            </Button>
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
                                    <td className="w-40 p-3 text-xs font-medium text-muted-foreground">{field}</td>
                                    <td className="p-3 text-xs text-foreground">{value}</td>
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
                    ) : (
                      <div className="divide-y divide-border">
                        {auditLog.map((entry) => (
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
                                <span className="text-xs font-medium text-foreground">{entry.strategyName}</span>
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
        message="Restore this snapshot? The strategy configuration will be replaced by the selected version."
        confirmLabel={rollingBack ? "Restoring…" : "Roll back"}
        variant="destructive"
      />
    </AppShell>
  );
}
