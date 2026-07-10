"use client";

import React, { useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  Card, CardContent, Badge, Button, Separator,
  AnimatedPage, StaggerContainer, StaggerItem, Breadcrumb,
  Tabs, TabsList, TabsTrigger, TabsContent, ConfirmDialog, useToast,
} from "@/components/ui";

interface VersionEntry {
  id: string;
  strategy: string;
  version: number;
  status: string;
  date: string;
  changes: string;
  author: string;
  snapshot?: Record<string, unknown>;
}

const versions: VersionEntry[] = [
  { id: "v1", strategy: "Delta Neutral Iron Condor", version: 7, status: "ACTIVE", date: "2026-07-10", changes: "Updated hedge parameters", author: "Quant Desk" },
  { id: "v2", strategy: "Bull Put Spread V2", version: 3, status: "READY", date: "2026-07-08", changes: "Added trailing stop", author: "Options Team" },
  { id: "v3", strategy: "IV Crush Capture", version: 2, status: "DRAFT", date: "2026-07-05", changes: "Adjustment order changed", author: "Vol Arb" },
  { id: "v4", strategy: "Delta Neutral Iron Condor", version: 6, status: "ARCHIVED", date: "2026-07-01", changes: "Risk limits updated", author: "Quant Desk" },
  { id: "v5", strategy: "Short Straddle Monthly", version: 5, status: "ACTIVE", date: "2026-06-28", changes: "Exit logic refined", author: "Income Desk" },
];

const auditLog = [
  { id: "a1", action: "VERSION_CREATED", strategy: "Delta Neutral Iron Condor", detail: "v7 created", user: "Quant Desk", timestamp: "2026-07-10T14:30:00Z" },
  { id: "a2", action: "STRATEGY_UPDATED", strategy: "Bull Put Spread V2", detail: "Stop loss modified", user: "Options Team", timestamp: "2026-07-08T11:20:00Z" },
  { id: "a3", action: "VERSION_ROLLBACK", strategy: "IV Crush Capture", detail: "Rolled back to v1", user: "Vol Arb", timestamp: "2026-07-05T09:15:00Z" },
  { id: "a4", action: "STRATEGY_CLONED", strategy: "Theta Decay Scalper", detail: "Cloned from Short Straddle v5", user: "Scalping Desk", timestamp: "2026-07-03T16:45:00Z" },
  { id: "a5", action: "STRATEGY_EXPORTED", strategy: "Delta Neutral Iron Condor", detail: "Exported as JSON", user: "Quant Desk", timestamp: "2026-07-02T10:00:00Z" },
];

const compareVersions = [
  { field: "Entry Rules", v6: "RSI > 70, Price < EMA20", v7: "RSI > 65, Price < EMA20, Volume > 1.5x" },
  { field: "Stop Loss", v6: "Combined Premium: 5000", v7: "Combined Premium: 4500, ATR Trailing" },
  { field: "Hedge", v6: "Fixed 2% OTM", v7: "Dynamic Delta Hedge" },
  { field: "Position Size", v6: "Fixed 2 Lots", v7: "Capital %: 15%" },
  { field: "Adjustments", v6: "1 template", v7: "3 templates (Price, Delta, Premium)" },
];

export default function VersionsPage() {
  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);
  const [compareTarget, setCompareTarget] = useState<string | null>(null);
  const { addToast } = useToast();

  const handleRollback = (id: string) => {
    addToast({ type: "success", title: "Version restored", message: "Strategy has been rolled back to the selected version." });
    setRollbackTarget(null);
  };

  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
          <div className="space-y-6">
            <StaggerContainer>
              <StaggerItem>
                <Breadcrumb items={[{ label: "Version History" }]} />
                <div>
                  <h1 className="text-2xl font-bold">Version History</h1>
                  <p className="text-sm text-muted-foreground mt-1">Track changes, rollback, and compare versions</p>
                </div>
              </StaggerItem>

              <StaggerItem>
                <Tabs value="versions" onValueChange={() => {}}>
                  <TabsList>
                    <TabsTrigger value="versions" badge={versions.length}>Versions</TabsTrigger>
                    <TabsTrigger value="compare">Compare</TabsTrigger>
                    <TabsTrigger value="audit" badge={auditLog.length}>Audit Log</TabsTrigger>
                  </TabsList>

                  <TabsContent value="versions">
                    <Card>
                      <div className="divide-y divide-border">
                        {versions.map((v) => (
                          <div key={v.id} className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors group">
                            <div className="flex items-center gap-4">
                              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-xs font-mono font-bold text-muted-foreground">
                                v{v.version}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-foreground">{v.strategy}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-xs text-muted-foreground">{v.date}</span>
                                  <span className="text-xs text-muted-foreground">by {v.author}</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <Badge variant={v.status === "ACTIVE" ? "success" : v.status === "READY" ? "info" : v.status === "DRAFT" ? "neutral" : "destructive"} size="sm">
                                {v.status}
                              </Badge>
                              <span className="text-xs text-muted-foreground max-w-[180px] truncate hidden sm:block">{v.changes}</span>
                              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={() => setCompareTarget(v.id)}
                                  className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted"
                                  aria-label="Compare version"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                                </button>
                                <button
                                  onClick={() => setRollbackTarget(v.id)}
                                  className="p-1.5 rounded text-muted-foreground hover:text-yellow-400 hover:bg-yellow-500/10"
                                  aria-label="Rollback to this version"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" /></svg>
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  </TabsContent>

                  <TabsContent value="compare">
                    <Card>
                      <CardContent className="p-4">
                        {compareTarget ? (
                          <div className="space-y-4">
                            <div className="flex items-center justify-between mb-2">
                              <h3 className="text-sm font-semibold text-foreground">
                                Delta Neutral Iron Condor: v6 vs v7
                              </h3>
                              <Button variant="outline" size="sm" onClick={() => setCompareTarget(null)}>
                                Clear
                              </Button>
                            </div>
                            <div className="overflow-hidden rounded-lg border border-border">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="border-b border-border bg-muted/50">
                                    <th className="text-left p-3 text-xs font-medium text-muted-foreground">Component</th>
                                    <th className="text-left p-3 text-xs font-medium text-muted-foreground">v6 (Previous)</th>
                                    <th className="text-left p-3 text-xs font-medium text-muted-foreground">v7 (Current)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                  {compareVersions.map((cmp) => (
                                    <tr key={cmp.field} className="hover:bg-muted/20">
                                      <td className="p-3 text-xs font-medium text-foreground">{cmp.field}</td>
                                      <td className="p-3 text-xs text-muted-foreground">{cmp.v6}</td>
                                      <td className="p-3 text-xs text-foreground">{cmp.v7}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : (
                          <div className="text-center py-8">
                            <p className="text-sm text-muted-foreground">Select a version to compare</p>
                            <p className="text-xs text-muted-foreground mt-1">Click the compare icon on any version to see changes</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  <TabsContent value="audit">
                    <Card>
                      <div className="divide-y divide-border">
                        {auditLog.map((entry) => (
                          <div key={entry.id} className="flex items-start gap-4 p-4">
                            <div className={`mt-0.5 h-2 w-2 rounded-full shrink-0 ${
                              entry.action.startsWith("VERSION") ? "bg-blue-400" :
                              entry.action === "STRATEGY_UPDATED" ? "bg-yellow-400" :
                              "bg-green-400"
                            }`} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" size="sm" className="font-mono text-[10px]">
                                  {entry.action}
                                </Badge>
                                <span className="text-xs font-medium text-foreground">{entry.strategy}</span>
                              </div>
                              <p className="text-xs text-muted-foreground mt-0.5">{entry.detail}</p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                {entry.user} · {new Date(entry.timestamp).toLocaleString()}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  </TabsContent>
                </Tabs>
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </PageContainer>

      <ConfirmDialog
        open={!!rollbackTarget}
        onClose={() => setRollbackTarget(null)}
        onConfirm={() => rollbackTarget && handleRollback(rollbackTarget)}
        title="Rollback Version"
        message="Are you sure you want to rollback to this version? The current configuration will be replaced."
        confirmLabel="Rollback"
        variant="destructive"
      />
    </>
  );
}
