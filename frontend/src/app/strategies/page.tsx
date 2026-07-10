"use client";

import React, { useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  Card, Input, Select, Badge, Button,
  AnimatedPage, StaggerContainer, StaggerItem,
  Breadcrumb, EmptyState, ConfirmDialog, useToast,
} from "@/components/ui";

const strategies = [
  { id: "1", name: "Delta Neutral Iron Condor", market: "NIFTY", status: "ACTIVE", version: "2.1.0", updated: "2h ago", risk: "MEDIUM", owner: "Quant Desk" },
  { id: "2", name: "Bull Put Spread V2", market: "BANKNIFTY", status: "READY", version: "1.3.0", updated: "5h ago", risk: "LOW", owner: "Options Team" },
  { id: "3", name: "IV Crush Capture", market: "FINNIFTY", status: "DRAFT", version: "0.9.0", updated: "1d ago", risk: "HIGH", owner: "Vol Arb" },
  { id: "4", name: "Theta Decay Scalper", market: "SENSEX", status: "VALIDATING", version: "1.0.0", updated: "2d ago", risk: "EXTREME", owner: "Scalping Desk" },
  { id: "5", name: "Short Straddle Monthly", market: "NIFTY", status: "ACTIVE", version: "3.0.0", updated: "3d ago", risk: "HIGH", owner: "Income Desk" },
  { id: "6", name: "Ratio Spread Weekly", market: "BANKNIFTY", status: "DRAFT", version: "0.5.0", updated: "5d ago", risk: "MEDIUM", owner: "Quant Desk" },
];

const statusColors: Record<string, "success" | "warning" | "info" | "neutral" | "destructive"> = {
  ACTIVE: "success", READY: "info", DRAFT: "neutral", VALIDATING: "warning", DISABLED: "destructive",
};

export default function StrategiesPage() {
  const [items] = useState(strategies);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [isLoading] = useState(false);
  const { addToast } = useToast();

  const handleDelete = (id: string) => {
    addToast({ type: "success", title: "Strategy deleted", message: "The strategy has been removed." });
    setDeleteTarget(null);
  };

  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
          <div className="space-y-6">
            <StaggerContainer>
              <StaggerItem>
                <Breadcrumb items={[{ label: "Strategies", href: "/strategies" }, { label: "My Strategies" }]} />
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-2xl font-bold">My Strategies</h1>
                    <p className="text-sm text-muted-foreground mt-1">Manage your strategy portfolio</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Select
                      className="w-40"
                      options={[
                        { value: "all", label: "All Status" },
                        { value: "active", label: "Active" },
                        { value: "draft", label: "Draft" },
                        { value: "ready", label: "Ready" },
                      ]}
                    />
                    <Button size="sm">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                      New Strategy
                    </Button>
                  </div>
                </div>
              </StaggerItem>

              <StaggerItem>
                {isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
                    ))}
                  </div>
                ) : items.length === 0 ? (
                  <EmptyState
                    title="No strategies yet"
                    description="Create your first strategy to get started with the visual builder."
                    action={{ label: "Create Strategy", onClick: () => window.location.href = "/builder" }}
                  />
                ) : (
                  <Card>
                    <div className="divide-y divide-border">
                      {items.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-4">
                            <div>
                              <p className="text-sm font-medium text-foreground">{s.name}</p>
                              <div className="flex items-center gap-2 mt-1">
                                <Badge variant="outline" size="sm">{s.market}</Badge>
                                <span className="text-xs text-muted-foreground">v{s.version}</span>
                                <span className="text-xs text-muted-foreground">{s.owner}</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <Badge variant={statusColors[s.status] || "neutral"} size="sm">{s.status}</Badge>
                            <Badge variant={s.risk === "LOW" ? "success" : s.risk === "HIGH" ? "warning" : s.risk === "EXTREME" ? "destructive" : "info"} size="sm">{s.risk}</Badge>
                            <span className="text-xs text-muted-foreground">{s.updated}</span>
                            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button className="p-1 text-muted-foreground hover:text-foreground" aria-label="Edit strategy">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); setDeleteTarget(s.id); }}
                                className="p-1 text-muted-foreground hover:text-destructive"
                                aria-label="Delete strategy"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </PageContainer>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget)}
        title="Delete Strategy"
        message="Are you sure you want to delete this strategy? This action cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
      />
    </>
  );
}
