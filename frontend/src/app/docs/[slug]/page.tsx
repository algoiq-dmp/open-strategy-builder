"use client";

import React, { useEffect, useState } from "react";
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
import { ArrowLeft, ArrowRight, Check, Copy, List, Printer } from "lucide-react";
import { HelpTrigger } from "@/components/help";

function sectionId(index: number) {
  return `doc-section-${index + 1}`;
}

export default function DocArticlePage() {
  const params = useParams();
  const router = useRouter();
  const slug = params?.slug as string;
  const article = getDocBySlug(slug);
  const [activeSection, setActiveSection] = useState(0);
  const [readingProgress, setReadingProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<"yes" | "no" | null>(null);

  useEffect(() => {
    if (!article) return;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setReadingProgress(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [article]);

  useEffect(() => {
    if (!article) return;
    const sections = article.sections
      .map((_, index) => document.getElementById(sectionId(index)))
      .filter((el): el is HTMLElement => Boolean(el));
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          const index = sections.indexOf(visible[0].target as HTMLElement);
          if (index >= 0) setActiveSection(index);
        }
      },
      { rootMargin: "-120px 0px -65% 0px", threshold: 0 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [article]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };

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
  const articleIndex = docsArticles.findIndex((item) => item.slug === article.slug);
  const previousArticle = articleIndex > 0 ? docsArticles[articleIndex - 1] : null;
  const nextArticle = articleIndex >= 0 && articleIndex < docsArticles.length - 1 ? docsArticles[articleIndex + 1] : null;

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
            <div className="sticky top-[var(--header-h)] z-[var(--z-sticky)] -mx-1 h-1 overflow-hidden rounded bg-muted" aria-hidden="true">
              <div
                data-testid="docs-reading-progress"
                className="h-full bg-primary transition-[width] duration-150"
                style={{ width: `${readingProgress}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => router.push("/docs")}>
                  <ArrowLeft className="mr-1 h-4 w-4" /> Back to docs
                </Button>
                <span className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                  {getCategoryLabel(article.category)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => void copyLink()} title="Copy a direct link to this article">
                  {copied ? <Check className="mr-1 h-3.5 w-3.5 text-market-bullish" aria-hidden="true" /> : <Copy className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
                  {copied ? "Link copied" : "Copy link"}
                </Button>
                <Button variant="outline" size="sm" onClick={() => window.print()} title="Print or save this article as PDF">
                  <Printer className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Print / PDF
                </Button>
              </div>
            </div>

            <div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold 2xl:text-3xl">{article.title}</h1>
                <HelpTrigger topicId="docs-article" />
                <PageInfo description={article.description} />
              </div>
              <p className="mt-1 text-meta text-muted-foreground">
                {article.sections.length} section{article.sections.length === 1 ? "" : "s"} · updated documentation for Strategy Factory
              </p>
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
                    <div className="mt-3">
                      <div className="flex items-center justify-between rounded-t-lg border border-b-0 border-border/60 bg-muted/40 px-3 py-1 text-meta text-muted-foreground">
                        <span className="font-mono">snippet</span>
                        <button
                          type="button"
                          onClick={() => { void navigator.clipboard?.writeText(section.code || "").catch(() => undefined); }}
                          className="inline-flex items-center gap-1 hover:text-foreground"
                          aria-label={`Copy code snippet from ${section.heading}`}
                        >
                          <Copy className="h-3 w-3" aria-hidden="true" /> Copy
                        </button>
                      </div>
                      <pre className="overflow-x-auto rounded-b-lg bg-muted p-4 text-sm">
                        <code>{section.code}</code>
                      </pre>
                    </div>
                  )}
                </section>
              ))}
            </div>

            <section className="rounded-lg border border-border/60 bg-card p-4" aria-label="Article feedback and navigation">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">Was this article helpful?</p>
                  <p className="text-meta text-muted-foreground">Feedback stays on this page and is not submitted anywhere.</p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  {feedback ? (
                    <span className="text-meta text-market-bullish">Thanks for the feedback.</span>
                  ) : (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setFeedback("yes")}>Yes</Button>
                      <Button size="sm" variant="outline" onClick={() => setFeedback("no")}>No</Button>
                    </>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-3 text-sm">
                {previousArticle ? (
                  <Link href={`/docs/${previousArticle.slug}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {previousArticle.title}
                  </Link>
                ) : <span />}
                {nextArticle ? (
                  <Link href={`/docs/${nextArticle.slug}`} className="inline-flex items-center gap-1 text-right text-primary hover:underline">
                    {nextArticle.title} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </section>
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
                    onClick={() => setActiveSection(i)}
                    aria-current={activeSection === i ? "location" : undefined}
                    data-active={activeSection === i ? "true" : "false"}
                    className={
                      activeSection === i
                        ? "block rounded border-l-2 border-primary bg-primary/10 px-1.5 py-1 text-xs font-medium leading-5 text-primary"
                        : "block rounded px-1.5 py-1 text-xs leading-5 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                    }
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
