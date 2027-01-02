"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Download, Plus, X, GitCompare, Info } from "lucide-react";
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

type SectionDef = {
  title: string;
  renderRow: (s: Record<string, any>) => Record<string, string>;
  renderBadge?: (key: string, val: string) => string;
};

const COMPARISON_SECTIONS: SectionDef[] = [
  {
    title: "Identity & Metadata",
    renderRow: (s) => ({
      Name: s.info?.name || s.name || "—",
      Family: s.info?.family || s.family || "—",
      "Risk Profile": s.info?.riskProfile || s.riskProfile || s.risk || "—",
      Status: s.status || "—",
      Version: s.version ? `v${s.version}` : "—",
      Market: compareMarketLabel(s),
    }),
    renderBadge: (key, val) => {
      if (key === "Status") return statusColor(val);
      if (key === "Risk Profile") return riskColor(val);
      return "";
    },
  },
  {
    title: "Leg Configuration",
    renderRow: (s) => {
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
    },
  },
  {
    title: "Risk Parameters",
    renderRow: (s) => {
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
    },
  },
  {
    title: "Entry & Exit Rules",
    renderRow: (s) => {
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
    },
  },
  {
    title: "Hedging & Adjustments",
    renderRow: (s) => {
      const hedge = compareHedge(s);
      const adjusts = Array.isArray(s.adjustments) ? s.adjustments : [];
      return {
        "Hedge Type": hedge.type,
        "Hedge Distance": hedge.distance,
        Adjustments: adjusts.length ? `${adjusts.length} template(s)` : "—",
      };
    },
  },
];

function CompareContent() {
  const router = useRouter();
  const [strategies, setStrategies] = useState<StrategyListItem[]>([]);
  const [slots, setSlots] = useState<CompareSlot[]>(INITIAL_SLOTS);
  const [loaded, setLoaded] = useState<Record<string, Record<string, any>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [urlReady, setUrlReady] = useState(false);
  const initialisedFromUrl = useRef(false);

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

  // Restore a shareable comparison from ?ids=a,b,c once strategies load.
  useEffect(() => {
    if (loading || initialisedFromUrl.current) return;
    initialisedFromUrl.current = true;
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("ids");
      const ids = (raw ? raw.split(",") : [])
        .map((id) => id.trim())
        .filter((id) => id && strategies.some((s) => s.id === id))
        .slice(0, 4);
      if (ids.length > 0) {
        const nextSlots: CompareSlot[] = ids.map((strategyId, index) => ({
          id: index + 1,
          strategyId,
        }));
        while (nextSlots.length < 2) {
          nextSlots.push({ id: nextSlots.length + 1, strategyId: null });
        }
        setSlots(nextSlots);
      }
    } catch {
      /* ignore malformed URL */
    }
    setUrlReady(true);
  }, [loading, strategies]);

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

  const selectedIds = useMemo(
    () => slots.map((s) => s.strategyId).filter(Boolean) as string[],
    [slots],
  );

  // Load full details for URL-restored slots as well.
  useEffect(() => {
    selectedIds.forEach((id) => void loadFull(id));
  }, [selectedIds, loadFull]);

  // Keep the URL shareable (?ids=...) without adding history entries.
  useEffect(() => {
    if (!urlReady) return;
    try {
      const url = new URL(window.location.href);
      const ids = slots.map((s) => s.strategyId).filter(Boolean) as string[];
      if (ids.length > 0) url.searchParams.set("ids", ids.join(","));
      else url.searchParams.delete("ids");
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    } catch {
      /* ignore */
    }
  }, [slots, urlReady]);

  const handleSelect = (slotId: number, strategyId: string) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, strategyId: strategyId || null } : s)),
    );
    if (strategyId) void loadFull(strategyId);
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

  const selectedData = selectedIds
    .map((id) => loaded[id] || strategies.find((s) => s.id === id))
    .filter(Boolean) as Record<string, any>[];

  const exportCSV = () => {
    if (selectedData.length < 2) return;
    const headers = [
      "Property",
      ...selectedData.map((s, i) => s.info?.name || s.name || `Strategy ${i + 1}`),
    ];
    const lines: string[][] = [headers];
    for (const section of COMPARISON_SECTIONS) {
      const rows = selectedData.map((s) => section.renderRow(s));
      const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
      for (const key of keys) {
        lines.push([
          `${section.title}: ${key}`,
          ...rows.map((r) => r[key] || "—"),
        ]);
      }
    }
    const csv = lines
      .map((line) => line.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "strategy-comparison.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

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
              <PageHeader
                helpTopic="compare"
                title="Compare Strategies"
                subtitle="Compare up to four strategies side by side. Comparison is advisory only and never grants approval or authorisation."
                className="pb-0"
              />
            </div>
            <Card className="border-destructive/40 p-4" role="alert">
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
          <div className="space-y-4 p-6">
            <PageHeader
              helpTopic="compare"
              title="Compare Strategies"
              subtitle="Compare up to four strategies side by side. Comparison is advisory only and never grants approval or authorisation."
            />
            <EmptyState
              icon={<GitCompare className="h-12 w-12 text-muted-foreground" />}
              title="Need more strategies"
              description="Create at least 2 strategies to compare them side by side. Comparison stays advisory and never approves or activates a strategy."
              hint="You can compare saved strategies from the Strategy Bank or build a new one."
              action={{ label: "Go to Builder", onClick: () => router.push("/builder?new=1") }}
            />
            <div className="flex justify-center gap-3 text-sm">
              <Link href="/strategies" className="text-primary hover:underline">Open Strategy Bank</Link>
              <Link href="/docs" className="text-muted-foreground hover:text-foreground">Read docs</Link>
            </div>
          </div>
        </AnimatedPage>
      </AppShell>
    );
  }

  const gridClass =
    slots.length === 2
      ? "grid gap-4 sm:grid-cols-2"
      : slots.length === 3
        ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        : "grid gap-4 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <ArrowLeftRight className="mt-1 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
              <PageHeader
                helpTopic="compare"
                title="Compare Strategies"
                subtitle="Compare up to four strategies side by side. Comparison is advisory only and never grants approval or authorisation."
                meta={<span>{selectedIds.length} of up to 4 strategies selected · shareable link keeps your selection</span>}
                className="pb-0"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={differencesOnly}
                  onChange={(e) => setDifferencesOnly(e.target.checked)}
                  data-testid="compare-differences-only"
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Differences only
              </label>
              <Button variant="outline" size="sm" onClick={exportCSV} disabled={selectedData.length < 2} title="Export the comparison table as CSV">
                <Download className="mr-1 h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
              {slots.length < 4 && (
                <Button variant="outline" size="sm" onClick={addSlot}>
                  <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
                  Add Strategy
                </Button>
              )}
            </div>
          </div>

          <div className={gridClass}>
            {slots.map((slot, index) => (
              <Card key={slot.id} className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-muted-foreground">
                    Strategy {index + 1}
                  </span>
                  {slots.length > 2 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      aria-label={`Remove strategy slot ${index + 1}`}
                      onClick={() => handleRemove(slot.id)}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <Select
                  aria-label={`Choose strategy for slot ${index + 1}`}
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
            <div className="space-y-5">
              {COMPARISON_SECTIONS.map((section) => (
                <ComparisonSection
                  key={section.title}
                  title={section.title}
                  strategies={selectedData}
                  differencesOnly={differencesOnly}
                  renderRow={section.renderRow}
                  renderBadge={section.renderBadge}
                />
              ))}
            </div>
          )}

          {selectedIds.length < 2 && (
            <Card
              data-testid="compare-empty-selection"
              className="border-dashed p-10 text-center"
            >
              <Info className="mx-auto mb-3 h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                Select 2–4 strategies above to see a side-by-side comparison.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Pick saved strategies from the dropdowns, or open the Strategy Bank to choose candidates.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
                <Button size="sm" variant="outline" onClick={() => router.push("/strategies")}>
                  Open Strategy Bank
                </Button>
                <Link href="/readiness" className="text-primary hover:underline">
                  Review readiness
                </Link>
              </div>
            </Card>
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
  differencesOnly,
}: {
  title: string;
  strategies: Record<string, any>[];
  renderRow: (s: Record<string, any>) => Record<string, string>;
  renderBadge?: (key: string, val: string) => string;
  differencesOnly: boolean;
}) {
  const rows = strategies.map(renderRow);
  const allKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const visibleKeys = allKeys.filter((key) => {
    if (!differencesOnly) return true;
    const values = rows.map((r) => r[key] || "—");
    return values.some((val) => val !== values[0]);
  });
  const hiddenCount = allKeys.length - visibleKeys.length;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {differencesOnly ? (
          <span className="text-meta text-muted-foreground">
            {visibleKeys.length} differing row{visibleKeys.length === 1 ? "" : "s"}
            {hiddenCount > 0 ? ` · ${hiddenCount} identical hidden` : ""}
          </span>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="sticky left-0 z-[1] w-36 bg-card px-4 py-2 text-left text-xs font-medium text-muted-foreground">
                Property
              </th>
              {strategies.map((s, i) => {
                const id = s.id || s.info?.id || "";
                return (
                  <th key={i} className="bg-card px-4 py-2 text-left text-xs font-medium text-muted-foreground">
                    <div className="flex flex-col gap-0.5">
                      {id ? (
                        <Link
                          href={`/strategies/${id}/docs`}
                          className="text-sm font-semibold text-foreground hover:text-primary hover:underline"
                        >
                          {s.info?.name || s.name || `Strategy ${i + 1}`}
                        </Link>
                      ) : (
                        <span className="text-sm font-semibold text-foreground">
                          {s.info?.name || s.name || `Strategy ${i + 1}`}
                        </span>
                      )}
                      {id ? (
                        <span className="flex flex-wrap items-center gap-2 text-meta font-normal">
                          <Link href={`/testing/${id}`} className="text-primary hover:underline">
                            Testing
                          </Link>
                          <Link href="/readiness" className="text-primary hover:underline">
                            Readiness
                          </Link>
                        </span>
                      ) : null}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleKeys.map((key) => {
              const values = rows.map((r) => r[key] || "—");
              const differs = values.some((val) => val !== values[0]);
              return (
                <tr
                  key={key}
                  className={`border-b border-border last:border-0 ${differs ? "bg-accent/5" : ""}`}
                >
                  <td className="sticky left-0 z-[1] bg-card px-4 py-2 text-xs font-medium text-muted-foreground">
                    {key}
                  </td>
                  {values.map((val, i) => {
                    const badgeCls = renderBadge?.(key, val) || "";
                    return (
                      <td key={i} className="px-4 py-2 text-xs text-foreground">
                        {badgeCls ? <Badge className={badgeCls}>{val}</Badge> : val}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {visibleKeys.length === 0 ? (
              <tr>
                <td colSpan={strategies.length + 1} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  No differences in {title.toLowerCase()}.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function ComparePage() {
  return <CompareContent />;
}
