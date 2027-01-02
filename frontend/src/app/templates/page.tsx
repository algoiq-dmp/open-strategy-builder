"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { Badge, Input, AnimatedPage, StaggerContainer, StaggerItem, EmptyState } from "@/components/ui";
import { TemplateService } from "@/services/backend-service";
import { PageHeader } from "@/components/layout";

/**
 * P1-04 repaired read-only legacy adjustment-template catalogue.
 * Cards are informational (no click affordance); active reusable rule templates
 * live at /rule-templates. Fields shown are real; no fabricated usage/rating metrics.
 */
export default function TemplatesPage() {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const { data: templates = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["templates"],
    queryFn: TemplateService.list,
  });

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: templates.length, strategy: 0, adjustment: 0 };
    for (const t of templates) {
      const key = String(t.type ?? "").toLowerCase();
      if (key in counts) counts[key] += 1;
    }
    return counts;
  }, [templates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      const matchesType = typeFilter === "all" || String(t.type ?? "").toLowerCase() === typeFilter;
      const matchesSearch =
        !q ||
        String(t.name ?? "").toLowerCase().includes(q) ||
        String(t.description ?? "").toLowerCase().includes(q) ||
        String(t.action ?? "").toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [templates, search, typeFilter]);

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-3">
          <StaggerContainer>
            <StaggerItem>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <PageHeader
                  helpTopic="templates"
                  title="Legacy Templates"
                  subtitle="Read-only legacy adjustment template catalogue. Use Risk Templates for active reusable configuration or Adjustments for strategy-level adjustment authoring."
                  meta={
                    <span className="flex flex-wrap items-center gap-2">
                      <span>{templates.length} legacy adjustment template{templates.length === 1 ? "" : "s"} (read-only)</span>
                      <Badge variant="neutral" size="sm" title="Legacy templates cannot be edited here; use Risk Templates or Adjustments instead">Read-only</Badge>
                    </span>
                  }
                  className="pb-0"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/rule-templates"
                    className="inline-flex h-8 items-center rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-medium text-primary hover:bg-primary/20"
                  >
                    Manage Rule Templates
                  </Link>
                  <Input
                    placeholder="Search templates..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-9 w-52"
                    aria-label="Search templates"
                  />
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div
                data-testid="legacy-templates-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm"
              >
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">This catalogue is read-only.</span>{" "}
                  Active reusable templates live in Risk Templates; strategy-level adjustments are authored in Builder Step 6 and Adjustments.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/rule-templates" className="font-medium text-primary hover:underline">
                    Open Risk Templates
                  </Link>
                  <Link href="/adjustments" className="text-primary hover:underline">
                    Open Adjustments
                  </Link>
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { value: "all", label: "All types" },
                  { value: "strategy", label: "Strategy" },
                  { value: "adjustment", label: "Adjustment" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setTypeFilter(option.value)}
                    aria-pressed={typeFilter === option.value}
                    className={
                      typeFilter === option.value
                        ? "inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-2.5 py-1 text-sm font-medium text-primary"
                        : "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                    }
                  >
                    {option.label}
                    <span className="font-mono text-xs tabular-nums opacity-80">
                      {typeCounts[option.value] ?? 0}
                    </span>
                  </button>
                ))}
                <span className="ml-auto text-meta text-muted-foreground">
                  {filtered.length} of {templates.length} shown
                </span>
                {(search.trim() || typeFilter !== "all") && (
                  <button
                    type="button"
                    onClick={() => { setSearch(""); setTypeFilter("all"); }}
                    className="text-meta text-primary hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </StaggerItem>

            <StaggerItem>
              {isLoading ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-24 animate-pulse rounded border border-border/50 bg-muted/30" />
                  ))}
                </div>
              ) : isError ? (
                <EmptyState
                  title="Templates unavailable"
                  description="The backend did not respond. Check your connection and retry."
                  action={{ label: "Retry", onClick: () => void refetch() }}
                />
              ) : filtered.length === 0 ? (
                <EmptyState
                  title={templates.length === 0 ? "No legacy adjustment templates" : "No templates match your filters"}
                  description={
                    templates.length === 0
                      ? "This read-only catalogue lists legacy AdjustmentTemplate rows. For active reusable rule templates (risk limits, versions, execution policy) open Rule Templates."
                      : "Try a different search term or type. For active reusable configuration use Rule Templates."
                  }
                  hint="Edit or activate templates in Risk Templates; strategy-level adjustments are authored in Builder Step 6."
                  action={{ label: "Open Rule Templates", onClick: () => { window.location.href = "/rule-templates"; } }}
                />
              ) : (
                <div className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((t) => (
                    <article
                      key={t.id}
                      className="flex h-full flex-col rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3"
                      data-testid="legacy-template-card"
                      title="Legacy catalogue entry — read-only here. Use Risk Templates or Builder adjustments instead."
                    >
                      <div className="mb-1.5 flex items-start justify-between gap-2">
                        <Badge variant="outline" size="sm">{t.type}</Badge>
                        <Badge variant={t.enabled === false ? "neutral" : "info"} size="sm">
                          {t.enabled === false ? "Disabled" : "Legacy row"}
                        </Badge>
                      </div>
                      <h3 className="text-sm font-medium text-foreground">{t.name}</h3>
                      {t.description ? (
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">{t.description}</p>
                      ) : null}
                      <p className="mt-2 text-meta text-muted-foreground">
                        {t.action ? `Action: ${t.action}` : "Action: —"}
                        {t.priority ? ` · priority ${t.priority}` : ""}
                      </p>
                      <p className="mt-auto pt-2 text-xs text-muted-foreground">
                        Read-only legacy catalogue · active rule templates are managed in{" "}
                        <Link href="/rule-templates" className="text-primary underline underline-offset-2">
                          Rule Templates
                        </Link>
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </StaggerItem>
          </StaggerContainer>
        </div>
      </AnimatedPage>
    </AppShell>
  );
}
