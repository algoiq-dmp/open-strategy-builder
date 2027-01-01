"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useHelpStore } from "@/stores/help-store";
import {
  helpArticles,
  searchArticles,
  getArticleById,
  getArticlesByCategory,
  categoryLabels,
  categoryIcons,
  helpCategories,
} from "@/data/help-content";
import { cn } from "@/lib/utils";
import { renderRichText } from "./rich-text";

function HelpHomeView() {
  const { setSearchQuery, selectTopic, searchQuery } = useHelpStore();
  const results = searchQuery ? searchArticles(searchQuery) : null;

  if (results && results.length > 0) {
    return (
      <div className="space-y-0.5">
        <p className="text-xs text-muted-foreground px-1 pb-2">
          {results.length} article{results.length !== 1 ? "s" : ""} found
        </p>
        {results.map((article) => (
          <button
            key={article.id}
            onClick={() => selectTopic(article.id)}
            className="w-full text-left rounded-lg px-3 py-2.5 text-sm hover:bg-muted transition-colors"
          >
            <span className="text-foreground font-medium">{article.title}</span>
            <span className="ml-2 text-xs text-muted-foreground uppercase tracking-wider">
              {categoryLabels[article.category]}
            </span>
          </button>
        ))}
      </div>
    );
  }

  if (results && results.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <svg className="h-10 w-10 text-muted-foreground/30 mb-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
          <path d="M8 11h6" />
        </svg>
        <p className="text-sm text-muted-foreground">No articles found for &ldquo;{searchQuery}&rdquo;</p>
        <p className="text-xs text-muted-foreground/80 mt-1">Try different keywords</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <a
        href="/help/Strategy-Factory-Detailed-Help-Guide.pdf"
        target="_blank"
        rel="noopener noreferrer"
        download
        data-testid="help-pdf-download"
        className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 transition-colors hover:bg-primary/10"
      >
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/15 font-mono text-xs font-bold text-primary">PDF</span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-foreground">Detailed Help Guide (PDF)</span>
          <span className="block text-xs text-muted-foreground">
            Page-by-page working guide for every screen, approvals, testing, readiness, backtesting and troubleshooting.
          </span>
        </span>
      </a>
      {helpCategories.map((cat) => {
        const catArticles = getArticlesByCategory(cat);
        if (catArticles.length === 0) return null;
        return (
          <div key={cat}>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-sm">{categoryIcons[cat]}</span>
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                {categoryLabels[cat]}
              </h3>
              <span className="text-xs text-muted-foreground ml-auto">
                {catArticles.length}
              </span>
            </div>
            <div className="space-y-0.5">
              {catArticles.map((article) => (
                <button
                  key={article.id}
                  onClick={() => selectTopic(article.id)}
                  className="w-full text-left rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  {article.title}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HelpFeedback({ articleId }: { articleId: string }) {
  const [feedback, setFeedback] = useState<"yes" | "no" | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("help-feedback");
      if (raw) {
        const data = JSON.parse(raw);
        if (data[articleId]) {
          setFeedback(data[articleId]);
        }
      }
    } catch {}
  }, [articleId]);

  const handleFeedback = useCallback(
    (value: "yes" | "no") => {
      setFeedback(value);
      setSubmitted(true);
      try {
        const raw = localStorage.getItem("help-feedback");
        const data = raw ? JSON.parse(raw) : {};
        data[articleId] = value;
        localStorage.setItem("help-feedback", JSON.stringify(data));
      } catch {}
      setTimeout(() => setSubmitted(false), 2500);
    },
    [articleId],
  );

  return (
    <div className="border-t border-border pt-4 mt-6">
      <p className="text-xs text-muted-foreground mb-2">Was this helpful?</p>
      <div className="flex gap-2">
        <button
          onClick={() => handleFeedback("yes")}
          disabled={feedback !== null}
          className={cn(
            "text-sm rounded-md border px-3 py-1 transition-colors",
            feedback === "yes"
              ? "border-green-500/50 bg-green-500/10 text-green-600"
              : "border-border hover:border-green-500/40 hover:text-green-600",
          )}
        >
          Yes
        </button>
        <button
          onClick={() => handleFeedback("no")}
          disabled={feedback !== null}
          className={cn(
            "text-sm rounded-md border px-3 py-1 transition-colors",
            feedback === "no"
              ? "border-red-500/50 bg-red-500/10 text-red-600"
              : "border-border hover:border-red-500/40 hover:text-red-600",
          )}
        >
          No
        </button>
      </div>
      {submitted && (
        <p className="text-xs text-muted-foreground mt-2 animate-in fade-in">
          Thanks for your feedback!
        </p>
      )}
    </div>
  );
}

function HelpArticleView() {
  const { currentTopicId, goHome } = useHelpStore();
  const article = currentTopicId ? getArticleById(currentTopicId) : undefined;
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [currentTopicId]);

  if (!article) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm text-muted-foreground">Article not found</p>
        <button onClick={goHome} className="text-sm text-primary hover:underline mt-2">
          Back to help home
        </button>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="space-y-5 overflow-y-auto flex-1 pr-1">
      <div>
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {categoryLabels[article.category]} {categoryIcons[article.category]}
        </span>
        <h2 className="text-base font-semibold text-foreground mt-1">{article.title}</h2>
      </div>

      {article.sections.map((section, i) => (
        <div key={i}>
          <h3 className="text-sm font-medium text-foreground mb-1.5">{section.heading}</h3>
          {renderRichText(section.body)}
        </div>
      ))}

      {article.relatedTopics.length > 0 && (
        <div className="border-t border-border pt-4 mt-6">
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider mb-2">
            Related Topics
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {article.relatedTopics.map((id) => {
              const related = getArticleById(id);
              if (!related) return null;
              return (
                <button
                  key={id}
                  onClick={() => useHelpStore.getState().selectTopic(id)}
                  className="text-sm rounded-md border border-border bg-muted/30 px-2.5 py-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  {related.title}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <HelpFeedback articleId={article.id} />
    </div>
  );
}

export function HelpPanel() {
  const { open, view, searchQuery, setSearchQuery, closePanel, goHome } = useHelpStore();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        closePanel();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, closePanel]);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[85] flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/50"
            onClick={closePanel}
          />
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 350, damping: 30 }}
            className="relative w-full max-w-[420px] 2xl:max-w-[520px] bg-card border-l border-border shadow-2xl flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label="Help panel"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-4 h-14 shrink-0">
              <div className="flex items-center gap-2">
                {view === "article" && (
                  <button
                    onClick={goHome}
                    className="rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    aria-label="Back to help home"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                )}
                <h2 className="text-sm font-semibold text-foreground">
                  {view === "article" ? "Help Article" : "Help Centre"}
                </h2>
              </div>
              <button
                onClick={closePanel}
                className="rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                aria-label="Close help panel"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" /><path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            {/* Search */}
            <div className="px-4 py-3 shrink-0">
              <div className="relative">
                <svg
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/80"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  ref={inputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search help articles..."
                  className="w-full rounded-lg border border-border bg-muted/30 pl-9 pr-3 h-9 text-sm text-foreground placeholder:text-muted-foreground/80 focus:outline-none focus:border-primary/30 focus:bg-muted/50 transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear help search"
                    title="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/80 hover:text-foreground transition-colors"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6 6 18" /><path d="m6 6 12 12" />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-4 pb-6">
              {view === "home" ? <HelpHomeView /> : <HelpArticleView />}
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t border-border px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {helpArticles.length} articles
              </span>
              <a
                href="/help/Strategy-Factory-Detailed-Help-Guide.pdf"
                target="_blank"
                rel="noopener noreferrer"
                download
                className="text-sm font-medium text-primary hover:underline"
                data-testid="help-pdf-download-footer"
              >
                Detailed Help PDF
              </a>
              <kbd className="text-xs text-muted-foreground font-mono border border-border rounded px-1.5 py-0.5">
                ESC
              </kbd>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
