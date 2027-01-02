"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { loadFaqs } from "@/lib/static-data";
import type { FaqEntry } from "@/data/strategy-factory/faqs";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { CopyTextButton } from "@/components/strategy-factory/copy-button";
import { motion, AnimatePresence } from "framer-motion";
import { Search, ChevronDown, ExternalLink, X } from "lucide-react";

export default function FaqPage() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [faqs, setFaqs] = useState<FaqEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    loadFaqs()
      .then((entries) => {
        if (cancelled) return;
        setFaqs(entries);
        // Deep-link support: #faq-<id> opens the matching answer.
        try {
          const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
          if (hash.startsWith("faq-")) {
            const id = hash.slice(4);
            if (entries.some((entry) => entry.id === id)) {
              setExpandedIds(new Set([id]));
              requestAnimationFrame(() => document.getElementById(`faq-${id}`)?.scrollIntoView({ block: "start" }));
            }
          }
        } catch { /* ignore malformed hash */ }
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "FAQs unavailable");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const categories = useMemo(() => Array.from(new Set(faqs.map((f) => f.category))), [faqs]);
  const categoryCount = (cat: string | null) =>
    faqs.filter((f) => !cat || f.category === cat).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((f) => {
      const matchesSearch = !q || f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q);
      const matchesCategory = !activeCategory || f.category === activeCategory;
      return matchesSearch && matchesCategory;
    });
  }, [faqs, search, activeCategory]);

  const toggle = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    try {
      const url = new URL(window.location.href);
      url.hash = expandedIds.has(id) ? "" : `faq-${id}`;
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    } catch { /* ignore */ }
  };

  const expandAll = useCallback(() => setExpandedIds(new Set(filtered.map((f) => f.id))), [filtered]);
  const collapseAll = useCallback(() => setExpandedIds(new Set()), []);

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-4xl px-6 py-16 2xl:py-24">
        <div className="mb-8">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="mb-2 text-4xl font-bold text-gray-900 md:text-5xl">Frequently Asked Questions</h1>
              <p className="max-w-3xl text-lg text-gray-600">
                Answers about strategy creation, testing, approvals, handover to Kuber Alpha and troubleshooting.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-medium">
              <button type="button" onClick={expandAll} disabled={filtered.length === 0} className="rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-50">Expand all</button>
              <button type="button" onClick={collapseAll} disabled={expandedIds.size === 0} className="rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-50">Collapse all</button>
            </div>
          </div>
          <p className="mb-4 text-sm text-gray-500">
            {faqs.length} questions across {categories.length} categories · group by role or task using the category chips below.
          </p>

          <BoundaryBanner compact className="mb-6" />

          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search questions and answers…"
              aria-label="Search FAQs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setSearch(""); }}
              className="w-full rounded-xl border border-gray-200 bg-white py-3 pl-12 pr-24 text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear FAQ search"
                className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg px-2 py-1 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              >
                <X className="h-4 w-4" aria-hidden="true" /> Clear
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="FAQ categories">
            <button
              type="button"
              onClick={() => setActiveCategory(null)}
              aria-pressed={!activeCategory}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${
                !activeCategory ? "bg-blue-600 text-white shadow-sm" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              All <span className="ml-1 font-mono text-xs opacity-80">{categoryCount(null)}</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                aria-pressed={activeCategory === cat}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${
                  activeCategory === cat ? "bg-blue-600 text-white shadow-sm" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {cat} <span className="ml-1 font-mono text-xs opacity-80">{categoryCount(cat)}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-sm text-gray-500">{filtered.length} of {faqs.length} questions shown</p>
        </div>

        <div className="space-y-4">
          {loading ? (
            <div className="space-y-2" data-testid="faq-loading" role="status" aria-label="Loading FAQs">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-gray-100" />)}
            </div>
          ) : null}
          {loadError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center" role="alert">
              <p className="text-sm font-medium text-red-700">FAQs could not be loaded: {loadError}</p>
              <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="mt-2 rounded-md border border-red-200 bg-white px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50">
                Retry
              </button>
            </div>
          ) : null}
          {!loading && !loadError && filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center" data-testid="faq-empty">
              <p className="text-sm font-medium text-gray-900">No FAQs match {search.trim() ? `“${search.trim()}”` : "this category"}</p>
              <p className="mt-1 text-sm text-gray-500">Try a shorter search term or browse all categories. For issues beyond the FAQ, use troubleshooting or contact your administrator.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-3 text-sm">
                <button type="button" onClick={() => { setSearch(""); setActiveCategory(null); }} className="font-medium text-blue-600 hover:underline">Clear filters</button>
                <Link href="/strategy-factory/troubleshooting" className="text-gray-600 hover:text-gray-900">Troubleshooting guides</Link>
                <Link href="/strategy-factory/docs" className="text-gray-600 hover:text-gray-900">Documentation</Link>
              </div>
            </div>
          ) : null}
          {filtered.map((faq) => {
            const expanded = expandedIds.has(faq.id);
            return (
              <motion.div
                key={faq.id}
                id={`faq-${faq.id}`}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="scroll-mt-24 overflow-hidden rounded-2xl border border-gray-100 bg-white transition-all hover:border-gray-200"
              >
                <button
                  type="button"
                  onClick={() => toggle(faq.id)}
                  aria-expanded={expanded}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">{faq.category}</span>
                    <span className="font-medium text-gray-900">{faq.question}</span>
                  </div>
                  <ChevronDown className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                <AnimatePresence>
                  {expanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-gray-50 px-6 pb-5 pt-4">
                        <p className="mb-4 leading-relaxed text-gray-600">{faq.answer}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {faq.relatedLinks.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {faq.relatedLinks.map((link) => (
                                <span key={link} className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-600">
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" /> {link}
                                </span>
                              ))}
                            </div>
                          )}
                          <CopyTextButton
                            text={`${faq.question}\n\n${faq.answer}`}
                            label="Copy answer"
                            ariaLabel={`Copy answer for ${faq.question}`}
                            className="ml-auto inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-500 hover:bg-gray-50 hover:text-gray-900"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
