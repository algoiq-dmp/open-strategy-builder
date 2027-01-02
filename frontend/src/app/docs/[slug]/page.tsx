"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { PageInfo } from "@/components/layout/page-header";
import { AnimatedPage } from "@/components/ui/animated-page";
import { Button } from "@/components/ui";
import {
  docCategories,
  docsArticles,
  getDocBySlug,
  getCategoryLabel,
} from "@/data/docs-content";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, List } from "lucide-react";
import { HelpTrigger } from "@/components/help";

function sectionId(index: number) {
  return `doc-section-${index + 1}`;
}

export default function DocArticlePage() {
  const params = useParams();
  const router = useRouter();
  const slug = params?.slug as string;
  const article = getDocBySlug(slug);

  if (!article) {
    return (
      <AppShell>
        <div className="mx-auto max-w-xl p-8 text-center">
          <h1 className="text-2xl font-bold">Article Not Found</h1>
          <p className="text-muted-foreground mt-2">
            The documentation page &ldquo;{slug}&rdquo; does not exist.
          </p>
          <Button className="mt-4" onClick={() => router.push("/docs")}>Back to Docs</Button>
        </div>
      </AppShell>
    );
  }

  const related = docsArticles
    .filter((item) => item.slug !== article.slug && item.category === article.category)
    .slice(0, 5);

  return (
    <AppShell>
      <AnimatedPage>
        <div className="reading-layout" data-testid="docs-article-layout">
          {/* Left: documentation navigation */}
          <aside
            className="reading-layout__nav hidden rounded-lg border border-border/60 bg-card p-3 xl:block"
            data-zone="nav"
            data-testid="docs-nav"
            aria-label="Documentation navigation"
          >
            <Link
              href="/docs"
              className="management-rail__link"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All documentation
            </Link>
            <nav className="mt-2 space-y-3 border-t border-border/40 pt-2">
              {docCategories.map((cat) => {
                const articles = docsArticles.filter((item) => item.category === cat.id);
                if (articles.length === 0) return null;
                return (
                  <div key={cat.id}>
                    <p className="px-2.5 pb-1 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      {cat.label}
                    </p>
                    <div className="space-y-0.5">
                      {articles.map((item) => (
                        <Link
                          key={item.slug}
                          href={`/docs/${item.slug}`}
                          aria-current={item.slug === article.slug ? "page" : undefined}
                          className={
                            item.slug === article.slug
                              ? "management-rail__link bg-primary/10 text-primary"
                              : "management-rail__link"
                          }
                        >
                          {item.title}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </nav>
          </aside>

          {/* Center: article */}
          <article
            className="reading-layout__article min-w-0 space-y-6"
            data-zone="article"
            data-testid="docs-article"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => router.push("/docs")}>
                <ArrowLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <span className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                {getCategoryLabel(article.category)}
              </span>
            </div>

            <div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold 2xl:text-3xl">{article.title}</h1>
                <HelpTrigger topicId="docs-article" />
                <PageInfo description={article.description} />
              </div>
            </div>

            <div className="space-y-8">
              {article.sections.map((section, i) => (
                <section
                  key={i}
                  id={sectionId(i)}
                  className="scroll-mt-[calc(var(--header-h)+var(--content-py))]"
                >
                  <h2 className="text-xl font-semibold mb-3">{section.heading}</h2>
                  <p className="text-muted-foreground leading-relaxed whitespace-pre-line">{section.body}</p>
                  {section.code && (
                    <pre className="mt-3 p-4 rounded-lg bg-muted overflow-x-auto text-sm">
                      <code>{section.code}</code>
                    </pre>
                  )}
                </section>
              ))}
            </div>
          </article>

          {/* Right: on this page + article metadata */}
          <aside
            className="reading-layout__aside hidden space-y-4 xl:block"
            data-zone="aside"
            data-testid="docs-toc"
            aria-label="On this page"
          >
            <div className="rounded-lg border border-border/60 bg-card p-3">
              <p className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                On this page
              </p>
              <nav className="mt-2 space-y-1">
                {article.sections.map((section, i) => (
                  <a
                    key={i}
                    href={`#${sectionId(i)}`}
                    className="block rounded px-1.5 py-1 text-xs leading-5 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                  >
                    {section.heading}
                  </a>
                ))}
              </nav>
            </div>

            <div className="rounded-lg border border-border/60 bg-card p-3">
              <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Article info
              </p>
              <dl className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Category</dt>
                  <dd className="text-right font-medium text-foreground">{getCategoryLabel(article.category)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Sections</dt>
                  <dd className="font-mono text-foreground">{article.sections.length}</dd>
                </div>
              </dl>
            </div>

            {related.length > 0 && (
              <div className="rounded-lg border border-border/60 bg-card p-3">
                <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Related articles
                </p>
                <div className="mt-2 space-y-1">
                  {related.map((item) => (
                    <Link
                      key={item.slug}
                      href={`/docs/${item.slug}`}
                      className="block rounded px-1.5 py-1 text-xs leading-5 text-foreground transition-colors hover:bg-muted/50 hover:text-primary"
                    >
                      {item.title}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </AnimatedPage>
    </AppShell>
  );
}
