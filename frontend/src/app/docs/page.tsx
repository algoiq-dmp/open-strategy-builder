"use client";

import React, { useState, useMemo } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { Card, Badge } from "@/components/ui";
import { docCategories, docsArticles, searchDocs, getDocsByCategory } from "@/data/docs-content";
import Link from "next/link";
import { Search, Book, Zap, Pen, Code, Layout, TrendingUp, Library, Brain, Plug, X } from "lucide-react";
import { PageHeader } from "@/components/layout";

const categoryIcons: Record<string, React.ReactNode> = {
  overview: <Book className="h-5 w-5" />,
  builder: <Zap className="h-5 w-5" />,
  strategies: <Pen className="h-5 w-5" />,
  compiler: <Code className="h-5 w-5" />,
  templates: <Layout className="h-5 w-5" />,
  backtesting: <TrendingUp className="h-5 w-5" />,
  knowledge: <Library className="h-5 w-5" />,
  concepts: <Brain className="h-5 w-5" />,
  integration: <Plug className="h-5 w-5" />,
};

export default function DocsPage() {
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return null;
    return searchDocs(searchQuery);
  }, [searchQuery]);

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-6">
          <div>
            <PageHeader
              helpTopic="docs-hub"
              title="Documentation"
              subtitle="Complete guide to the Options Strategy Factory"
              className="pb-0"
              actions={
                <a
                  href="/help/Strategy-Factory-Detailed-Help-Guide.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  data-testid="docs-help-pdf-download"
                >
                  Detailed Help PDF
                </a>
              }
            />
          </div>

          <div className="relative max-w-xl 2xl:max-w-3xl">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search documentation… try &quot;Kuber Alpha&quot; or &quot;stop loss&quot;"
              aria-label="Search documentation"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setSearchQuery(""); }}
              className="w-full rounded-lg border border-input bg-background py-2.5 pl-10 pr-20 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear documentation search"
                className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded px-1.5 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 py-0.5 font-mono text-meta text-muted-foreground sm:inline">
                Esc clears
              </kbd>
            )}
          </div>

          {!filtered ? (
            <section
              data-testid="docs-start-here"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4"
              aria-label="Start here"
            >
              <div>
                <h2 className="text-base font-semibold text-foreground">Start here</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  New to Strategy Factory? Read the builder overview, then check readiness and the testing guide.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link href="/docs/builder-overview" className="rounded-md border border-border bg-card px-2.5 py-1.5 font-medium text-primary hover:bg-muted">
                  Builder overview
                </Link>
                <Link href="/docs/runtime-operations-safety" className="rounded-md border border-border bg-card px-2.5 py-1.5 font-medium text-foreground hover:bg-muted">
                  Runtime &amp; safety guide
                </Link>
                <a href="/help/Strategy-Factory-Detailed-Help-Guide.pdf" download className="text-primary hover:underline">
                  Offline PDF guide
                </a>
              </div>
            </section>
          ) : null}

          {filtered ? (
            <div className="space-y-3" data-testid="docs-search-results">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  {filtered.length} result{filtered.length !== 1 ? "s" : ""} for “{searchQuery.trim()}”
                </p>
                <button type="button" onClick={() => setSearchQuery("")} className="text-meta text-primary hover:underline">
                  Reset search
                </button>
              </div>
              {filtered.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border/60 p-8 text-center">
                  <p className="text-sm font-medium text-foreground">No documentation matches your search</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Try a shorter term or browse categories below. You can also open the in-app Help panel or the offline PDF guide.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
                    <button type="button" onClick={() => setSearchQuery("")} className="text-primary hover:underline">
                      Browse all categories
                    </button>
                    <Link href="/strategy-factory/faq" className="text-muted-foreground hover:text-foreground">
                      Open FAQ
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                  {filtered.map((article) => (
                    <Link key={article.slug} href={`/docs/${article.slug}`}>
                      <Card className="h-full p-4 transition-colors hover:border-primary/50">
                        <h3 className="font-semibold">{article.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{article.description}</p>
                        <p className="mt-2 text-meta font-medium text-primary">Open article →</p>
                      </Card>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-6">
              {docCategories.map((cat) => {
                const articles = getDocsByCategory(cat.id);
                if (articles.length === 0) return null;
                return (
                  <div key={cat.id}>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      {categoryIcons[cat.id]}
                      <h2 className="text-lg font-semibold">{cat.label}</h2>
                      <Badge variant="outline" size="sm" className="ml-auto font-mono">
                        {articles.length} article{articles.length === 1 ? "" : "s"}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => setSearchQuery(cat.label)}
                        className="text-meta text-muted-foreground hover:text-primary hover:underline"
                      >
                        Filter this category
                      </button>
                    </div>
                    <div data-testid="docs-category-grid">
                      <StaggerContainer className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {articles.map((article) => (
                          <StaggerItem key={article.slug}>
                            <Link href={`/docs/${article.slug}`} className="block h-full">
                              <Card className="h-full p-4 transition-colors hover:border-primary/50">
                                <h3 className="font-medium">{article.title}</h3>
                                <p className="mt-1 text-sm text-muted-foreground">{article.description}</p>
                                <p className="mt-2 text-meta font-medium text-primary">Open article →</p>
                              </Card>
                            </Link>
                          </StaggerItem>
                        ))}
                      </StaggerContainer>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AnimatedPage>
    </AppShell>
  );
}
