"use client";

import React, { useState, useMemo } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { Card } from "@/components/ui";
import { docCategories, docsArticles, searchDocs, getDocsByCategory } from "@/data/docs-content";
import Link from "next/link";
import { Search, Book, Zap, Pen, Code, Layout, TrendingUp, Library, Brain, Plug } from "lucide-react";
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
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search documentation..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {filtered ? (
            <div className="space-y-3" data-testid="docs-search-results">
              <p className="text-sm text-muted-foreground">{filtered.length} result{filtered.length !== 1 ? "s" : ""}</p>
              <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {filtered.map((article) => (
                  <Link key={article.slug} href={`/docs/${article.slug}`}>
                    <Card className="h-full p-4 hover:border-primary/50 transition-colors cursor-pointer">
                      <h3 className="font-semibold">{article.title}</h3>
                      <p className="text-sm text-muted-foreground mt-1">{article.description}</p>
                    </Card>
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-6">
              {docCategories.map((cat) => {
                const articles = getDocsByCategory(cat.id);
                if (articles.length === 0) return null;
                return (
                  <div key={cat.id}>
                    <div className="flex items-center gap-2 mb-3">
                      {categoryIcons[cat.id]}
                      <h2 className="text-lg font-semibold">{cat.label}</h2>
                    </div>
                    <div data-testid="docs-category-grid">
                      <StaggerContainer className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {articles.map((article) => (
                          <StaggerItem key={article.slug}>
                            <Link href={`/docs/${article.slug}`}>
                              <Card className="p-4 h-full hover:border-primary/50 transition-colors cursor-pointer">
                                <h3 className="font-medium">{article.title}</h3>
                                <p className="text-sm text-muted-foreground mt-1">{article.description}</p>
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
