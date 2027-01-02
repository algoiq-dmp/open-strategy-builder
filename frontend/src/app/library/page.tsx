"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { Badge, Tabs, TabsList, TabsTrigger, TabsContent, Input } from "@/components/ui";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { LibraryService } from "@/services/backend-service";
import { PageHeader } from "@/components/layout";

/**
 * P1-04 repaired read-only strategy library.
 * Contract: GET /templates/library returns LibraryItem[] (READY/ACTIVE saved
 * strategies). Cards link to the read-only strategy dossier; no editing here.
 */
export default function LibraryPage() {
  const [tab, setTab] = useState("strategies");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "market" | "complexity">("name");

  useEffect(() => {
    try {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (urlTab && ["strategies", "components", "rules"].includes(urlTab)) setTab(urlTab);
    } catch { /* ignore */ }
  }, []);

  const changeTab = (next: string) => {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      if (next === "strategies") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    } catch { /* ignore */ }
  };

  const { data: items = [], isLoading: loading, isError, refetch } = useQuery({
    queryKey: ["library"],
    queryFn: LibraryService.list,
  });

  const list = Array.isArray(items) ? items : [];

  const sortItems = (rows: typeof list) => {
    const copy = [...rows];
    copy.sort((a, b) => {
      if (sortBy === "market") return String(a.market || "").localeCompare(String(b.market || ""));
      if (sortBy === "complexity") return String(a.complexity || "").localeCompare(String(b.complexity || ""));
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    return copy;
  };

  const visibleFor = (type: string) => {
    const q = search.trim().toLowerCase();
    return sortItems(
      list.filter((i) => {
        if (i.type !== type) return false;
        if (!q) return true;
        return `${i.name || ""} ${i.description || ""} ${i.market || ""} ${i.category || ""} ${i.complexity || ""}`
          .toLowerCase()
          .includes(q);
      }),
    );
  };

  const renderGrid = (type: string) => {
    const filtered = visibleFor(type);
    if (filtered.length === 0 && search.trim()) {
      return (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/50 py-10 text-center">
          <p className="text-sm font-medium text-foreground">No library items match “{search.trim()}”</p>
          <button type="button" onClick={() => setSearch("")} className="mt-1 text-meta text-primary hover:underline">
            Clear search
          </button>
        </div>
      );
    }
    if (filtered.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border/50 py-10 text-center" data-testid="library-empty-state">
          <p className="max-w-xl text-xs text-muted-foreground">
            {type === "Strategy"
              ? "No READY or ACTIVE strategies found. Saved strategies appear here read-only; create or test one in Strategy Bank."
              : `No ${type.toLowerCase()} items found. Components and Rules are not supplied by the read-only library API; use Rule Templates for reusable rule configuration.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 text-meta">
            <Link href="/strategies" className="text-primary hover:underline">Open Strategy Bank</Link>
            <Link href="/rule-templates" className="text-primary hover:underline">Open Risk Templates</Link>
            <Link href="/docs" className="text-muted-foreground hover:text-foreground">Read docs</Link>
          </div>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="library-grid">
        {filtered.map((item) => {
          const href = item.type === "Strategy" ? `/strategies/${encodeURIComponent(item.id)}/docs` : "/rule-templates";
          return (
            <Link
              key={item.id}
              href={href}
              className="group flex h-full flex-col rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="library-item-card"
            >
              <div className="mb-1.5 flex items-start justify-between gap-2">
                <Badge variant="info" size="sm">{item.category}</Badge>
                {item.complexity ? (
                  <Badge variant={item.complexity === "HIGH" ? "warning" : "info"} size="sm">{item.complexity}</Badge>
                ) : null}
              </div>
              <h3 className="text-sm font-medium text-foreground group-hover:text-primary">{item.name}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Market: {item.market || "Unspecified"}</p>
              {item.description ? (
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
              ) : null}
              <p className="mt-auto pt-2 text-meta font-medium text-primary">
                Open dossier →
              </p>
            </Link>
          );
        })}
      </div>
    );
  };

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-3">
          <StaggerContainer>
            <StaggerItem>
              <PageHeader
                helpTopic="library"
                title="Strategy Library"
                subtitle="Read-only catalogue of READY/ACTIVE saved strategies (import/export packages are not generated here). Cards open the read-only strategy dossier; no editing, activation or orders happen from this page."
                meta={
                  <span>
                    {list.length} item{list.length === 1 ? "" : "s"} · {list.filter((i) => i.type === "Strategy").length} strateg{list.filter((i) => i.type === "Strategy").length === 1 ? "y" : "ies"} · read-only
                  </span>
                }
                className="pb-0"
              />
            </StaggerItem>

            <StaggerItem>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/50 bg-card p-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search library by name, market, category…"
                  aria-label="Search library"
                  className="h-8 w-full sm:w-72"
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  aria-label="Sort library items"
                  className="h-8 rounded-md border border-border/50 bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="name">Sort: Name</option>
                  <option value="market">Sort: Market</option>
                  <option value="complexity">Sort: Complexity</option>
                </select>
                <span className="ml-auto flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                  <Badge variant="info" size="sm">READY / ACTIVE only</Badge>
                  <Link href="/compare" className="text-primary hover:underline">Compare strategies</Link>
                  <Link href="/strategies" className="text-primary hover:underline">Open Strategy Bank</Link>
                </span>
              </div>
            </StaggerItem>

            {loading ? (
              <StaggerItem>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-20 animate-pulse rounded border border-border/50 bg-muted/30" />
                  ))}
                </div>
              </StaggerItem>
            ) : isError ? (
              <StaggerItem>
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-xs">
                  <p className="font-medium text-destructive">Library unavailable</p>
                  <p className="mt-1 text-muted-foreground">The backend did not respond. Use Strategy Bank or retry.</p>
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    className="mt-2 rounded-md border border-border px-2 py-1 text-sm text-foreground hover:bg-muted"
                  >
                    Retry
                  </button>
                </div>
              </StaggerItem>
            ) : (
              <StaggerItem>
                <Tabs value={tab} onValueChange={changeTab}>
                  <TabsList>
                    <TabsTrigger value="strategies" badge={list.filter((i) => i.type === "Strategy").length}>{list.filter((i) => i.type === "Strategy").length} Strategies</TabsTrigger>
                    <TabsTrigger value="components" badge={list.filter((i) => i.type === "Component").length}>{list.filter((i) => i.type === "Component").length} Components</TabsTrigger>
                    <TabsTrigger value="rules" badge={list.filter((i) => i.type === "Rule").length}>{list.filter((i) => i.type === "Rule").length} Rules</TabsTrigger>
                  </TabsList>

                  <TabsContent value="strategies">{renderGrid("Strategy")}</TabsContent>
                  <TabsContent value="components">{renderGrid("Component")}</TabsContent>
                  <TabsContent value="rules">{renderGrid("Rule")}</TabsContent>
                </Tabs>
              </StaggerItem>
            )}
          </StaggerContainer>
        </div>
      </AnimatedPage>
    </AppShell>
  );
}
