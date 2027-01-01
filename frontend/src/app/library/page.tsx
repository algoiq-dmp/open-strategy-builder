"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { Badge, Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui";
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

  const { data: items = [], isLoading: loading, isError, refetch } = useQuery({
    queryKey: ["library"],
    queryFn: LibraryService.list,
  });

  const list = Array.isArray(items) ? items : [];

  const renderGrid = (type: string) => {
    const filtered = list.filter((i) => i.type === type);
    if (filtered.length === 0) {
      return (
        <div className="flex items-center justify-center rounded border border-dashed border-border/50 py-10">
          <p className="text-xs text-muted-foreground">
            {type === "Strategy"
              ? "No READY or ACTIVE strategies found. Saved strategies appear here read-only; create or test one in Strategy Bank."
              : `No ${type.toLowerCase()} items found. Components and Rules are not supplied by the read-only library API; use Rule Templates for reusable rule configuration.`}
          </p>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => {
          const href = item.type === "Strategy" ? `/strategies/${encodeURIComponent(item.id)}/docs` : "/rule-templates";
          return (
            <Link
              key={item.id}
              href={href}
              className="block rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3 transition-colors hover:border-primary/40"
              data-testid="library-item-card"
            >
              <div className="mb-1.5 flex items-start justify-between gap-2">
                <Badge variant="info" size="sm">{item.category}</Badge>
                {item.complexity ? (
                  <Badge variant={item.complexity === "HIGH" ? "warning" : "info"} size="sm">{item.complexity}</Badge>
                ) : null}
              </div>
              <h3 className="text-sm font-medium text-foreground">{item.name}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Market: {item.market || "Unspecified"}</p>
              {item.description ? (
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
              ) : null}
              <p className="mt-1 text-xs text-primary">Open read-only details</p>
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
                subtitle="Read-only catalogue of READY/ACTIVE saved strategies (import/export packages are not generated here)"
                className="pb-0"
              />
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
                <Tabs value={tab} onValueChange={setTab}>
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
