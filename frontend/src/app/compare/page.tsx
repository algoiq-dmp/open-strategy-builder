"use client";

import { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Plus, X, GitCompare, Info } from "lucide-react";
import { StrategyService } from "@/services/backend-service";
import type { StrategyListItem } from "@/services/backend-service";
import { PageHeader } from "@/components/layout";
import {
  compareEntryRuleCount,
  compareHedge,
  compareMarketLabel,
} from "@/components/compare/compare-helpers";

type CompareSlot = { id: number; strategyId: string | null };

const INITIAL_SLOTS: CompareSlot[] = [
  { id: 1, strategyId: null },
  { id: 2, strategyId: null },
];

function statusColor(status: string) {
  switch (status) {
    case "DRAFT": return "bg-muted text-muted-foreground";
    case "VALIDATING": return "bg-accent/20 text-accent";
    case "READY": return "bg-market-bullish/20 text-market-bullish";
    case "ACTIVE": return "bg-primary/20 text-primary";
    case "DISABLED": return "bg-destructive/20 text-destructive";
    case "ARCHIVED": return "bg-muted text-muted-foreground";
    default: return "bg-muted text-muted-foreground";
  }
}

function riskColor(risk: string) {
  switch (risk?.toUpperCase()) {
    case "LOW": return "bg-market-bullish/20 text-market-bullish";
    case "MEDIUM": return "bg-accent/20 text-accent";
    case "HIGH": return "bg-accent/20 text-accent";
    case "EXTREME": return "bg-destructive/20 text-destructive";
    default: return "bg-muted text-muted-foreground";
  }
}

function CompareContent() {
  const router = useRouter();
  const [strategies, setStrategies] = useState<StrategyListItem[]>([]);
  const [slots, setSlots] = useState<CompareSlot[]>(INITIAL_SLOTS);
  const [loaded, setLoaded] = useState<Record<string, Record<string, any>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    StrategyService.list()
      .then((data) => {
        if (cancelled) return;
        setStrategies(data || []);
      })
      .catch((err) => {
        if (cancelled) return;
        setStrategies([]);
        setError(err instanceof Error ? err.message : "Could not load strategies");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const loadFull = useCallback(async (id: string) => {
    if (loaded[id]) return;
    try {
      const data = await StrategyService.getById(id);
      if (data) {
        setLoaded((prev) => ({ ...prev, [id]: data }));
      }
    } catch {
      // silently fail - strategies without full details still work from list data
    }
  }, [loaded]);

  const handleSelect = (slotId: number, strategyId: string) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, strategyId: strategyId || null } : s)),
    );
    if (strategyId) loadFull(strategyId);
  };

  const handleRemove = (slotId: number) => {
    setSlots((prev) => {
      const filtered = prev.filter((s) => s.id !== slotId);
      return filtered.length >= 2 ? filtered : prev;
    });
  };

  const addSlot = () => {
    if (slots.length >= 4) return;
    const maxId = Math.max(...slots.map((s) => s.id), 0);
    setSlots((prev) => [...prev, { id: maxId + 1, strategyId: null }]);
  };

  const selectedIds = slots.map((s) => s.strategyId).filter(Boolean) as string[];
  const selectedData = selectedIds
    .map((id) => loaded[id] || strategies.find((s) => s.id === id))
    .filter(Boolean) as Record<string, any>[];

  if (loading) {
    return (
      <AppShell>
        <AnimatedPage>
          <div className="space-y-4 p-6">
            <div className="flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded" />
              <Skeleton className="h-6 w-48" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              {[1, 2].map((i) => (
                <Skeleton key={i} className="h-64 rounded-lg" />
              ))}
            </div>
          </div>
        </AnimatedPage>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <AnimatedPage>
          <div className="space-y-4 p-6">
            <div className="flex items-center gap-3">
              <ArrowLeftRight className="h-6 w-6 text-primary" />
              <PageHeader helpTopic="compare" title="Compare" className="pb-0" />
            </div>
            <Card className="border-destructive/40 p-4">
              <p className="text-sm text-destructive">Could not load strategies: {error}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Retry
              </Button>
            </Card>
          </div>
        </AnimatedPage>
      </AppShell>
    );
  }

  if (strategies.length < 2) {
    return (
      <AppShell>
        <AnimatedPage>
          <EmptyState
            icon={<GitCompare className="h-12 w-12 text-muted-foreground" />}
            title="Need More Strategies"
            description="Create at least 2 strategies to compare them side by side."
            action={{ label: "Go to Builder", onClick: () => router.push("/builder?new=1") }}
          />
        </AnimatedPage>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-6 p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ArrowLeftRight className="h-6 w-6 text-primary" />
              <PageHeader helpTopic="compare" title="Compare" className="pb-0" /></div>
            <div className="flex items-center gap-2">
              {slots.length < 4 && (
                <Button variant="outline" size="sm" onClick={addSlot}>
                  <Plus className="h-4 w-4 mr-1" />
                  Add Strategy
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${slots.length}, 1fr)` }}>
            {slots.map((slot) => (
              <Card key={slot.id} className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium text-muted-foreground">
                    Strategy {slot.id}
                  </span>
                  {slots.length > 2 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={() => handleRemove(slot.id)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                <Select
                  value={slot.strategyId || ""}
                  onChange={(e) => handleSelect(slot.id, e.target.value)}
                  options={strategies
                    .filter((s) => !selectedIds.includes(s.id) || s.id === slot.strategyId)
                    .map((s) => ({ value: s.id, label: s.name }))}
                  placeholder="Select a strategy..."
                />
              </Card>
            ))}
          </div>

          {selectedData.length >= 2 && (
            <div className="space-y-6">
              <ComparisonSection
                title="Identity & Metadata"
                strategies={selectedData}
                renderRow={(s) => ({
                  Name: s.info?.name || s.name || "—",
                  Family: s.info?.family || s.family || "—",
                  "Risk Profile": s.info?.riskProfile || s.riskProfile || s.risk || "—",
                  Status: s.status || "—",
                  Version: s.version ? `v${s.version}` : "—",
                  Market: compareMarketLabel(s),
                })}
                renderBadge={(key, val) => {
                  if (key === "Status") return statusColor(val);
                  if (key === "Risk Profile") return riskColor(val);
                  return "";
                }}
              />

              <ComparisonSection
                title="Leg Configuration"
                strategies={selectedData}
                renderRow={(s) => {
                  const legs = s.legs || [];
                  if (legs.length === 0) return { Legs: "No legs configured" };
                  const result: Record<string, string> = {};
                  legs.forEach((leg: any, i: number) => {
                    const action = leg.action || "—";
                    const side = leg.side || "—";
                    const method = leg.strikeMethod || "ATM";
                    const sd = leg.strikeDistance ?? 0;
                    const qty = leg.quantity ?? 1;
                    result[`Leg ${i + 1}`] = `${action} ${side} ${method}${sd > 0 ? ` ±${sd}` : ""} Qty:${qty}`;
                  });
                  return result;
                }}
              />

              <ComparisonSection
                title="Risk Parameters"
                strategies={selectedData}
                renderRow={(s) => {
                  const p = s.portfolioRules || s.portfolio || {};
                  const sl = s.stopLoss || s.stopLossConfig || {};
                  const ps = s.positionSizing || s.position || {};
                  return {
                    "Max Delta": p.maxDelta != null ? String(p.maxDelta) : "—",
                    "Max Gamma": p.maxGamma != null ? String(p.maxGamma) : "—",
                    "Max Vega": p.maxVega != null ? String(p.maxVega) : "—",
                    "Max Theta": p.maxTheta != null ? String(p.maxTheta) : "—",
                    "Stop Loss": sl.type ? `${sl.type}` : "—",
                    "Position Unit": ps.unit || "—",
                    "Max Margin": p.maxMargin != null ? String(p.maxMargin) : "—",
                  };
                }}
              />

              <ComparisonSection
                title="Entry & Exit Rules"
                strategies={selectedData}
                renderRow={(s) => {
                  const exit = s.exitConfig || s.exit || {};
                  const ruleCount = compareEntryRuleCount(s);
                  return {
                    "Entry Rules":
                      ruleCount === null
                        ? "—"
                        : ruleCount === 0
                          ? "None"
                          : `${ruleCount} rule(s)`,
                    "Exit Type": exit.type || "—",
                  };
                }}
              />

              <ComparisonSection
                title="Hedging & Adjustments"
                strategies={selectedData}
                renderRow={(s) => {
                  const hedge = compareHedge(s);
                  const adjusts = Array.isArray(s.adjustments) ? s.adjustments : [];
                  return {
                    "Hedge Type": hedge.type,
                    "Hedge Distance": hedge.distance,
                    Adjustments: adjusts.length ? `${adjusts.length} template(s)` : "—",
                  };
                }}
              />
            </div>
          )}

          {selectedIds.length < 2 && (
            <div className="rounded-lg border border-dashed border-border p-12 text-center">
              <Info className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">Select 2-4 strategies above to see a side-by-side comparison.</p>
            </div>
          )}
        </div>
      </AnimatedPage>
    </AppShell>
  );
}

function ComparisonSection({
  title,
  strategies,
  renderRow,
  renderBadge,
}: {
  title: string;
  strategies: Record<string, any>[];
  renderRow: (s: Record<string, any>) => Record<string, string>;
  renderBadge?: (key: string, val: string) => string;
}) {
  const rows = strategies.map(renderRow);
  const allKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));

  return (
    <Card className="overflow-hidden">
      <div className="bg-muted/50 px-4 py-2.5 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="px-4 py-2 text-left text-xs text-muted-foreground font-medium w-32">
                Property
              </th>
              {strategies.map((s, i) => (
                <th key={i} className="px-4 py-2 text-left text-xs text-muted-foreground font-medium">
                  {s.info?.name || s.name || `Strategy ${i + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {allKeys.map((key) => {
              const values = rows.map((r) => r[key] || "—");
              return (
                <tr key={key} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 text-xs text-muted-foreground font-medium">
                    {key}
                  </td>
                  {values.map((val, i) => {
                    const badgeCls = renderBadge?.(key, val) || "";
                    return (
                      <td
                        key={i}
                        className="px-4 py-2 text-xs text-foreground"
                      >
                        {badgeCls ? <Badge className={badgeCls}>{val}</Badge> : val}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function ComparePage() {
  return <CompareContent />;
}
