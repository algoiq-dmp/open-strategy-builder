"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { loadTroubleshootingGuides } from "@/lib/static-data";
import type { TroubleshootingGuide } from "@/data/strategy-factory/troubleshooting";
import { CopyTextButton } from "@/components/strategy-factory/copy-button";
import { motion, AnimatePresence } from "framer-motion";
import { Search, ChevronDown, AlertTriangle, AlertCircle, Info, ShieldAlert, X } from "lucide-react";

const severityIcons: Record<string, { icon: typeof AlertTriangle; color: string }> = {
  critical: { icon: ShieldAlert, color: "text-red-600 bg-red-50" },
  high: { icon: AlertTriangle, color: "text-orange-600 bg-orange-50" },
  medium: { icon: AlertCircle, color: "text-amber-600 bg-amber-50" },
  low: { icon: Info, color: "text-blue-600 bg-blue-50" },
};

export default function TroubleshootingPage() {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [troubleshootingGuides, setTroubleshootingGuides] = useState<TroubleshootingGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    loadTroubleshootingGuides()
      .then((guides) => {
        if (!cancelled) setTroubleshootingGuides(guides);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "Troubleshooting guides unavailable");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const categories = useMemo(
    () => Array.from(new Set(troubleshootingGuides.map((g) => g.category))),
    [troubleshootingGuides],
  );

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return troubleshootingGuides.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (!s) return true;
      return (
        t.title.toLowerCase().includes(s) ||
        t.symptoms.some((sym) => sym.toLowerCase().includes(s)) ||
        t.rootCause.toLowerCase().includes(s) ||
        t.category.toLowerCase().includes(s)
      );
    });
  }, [troubleshootingGuides, search, categoryFilter]);

  const clearFilters = useCallback(() => { setSearch(""); setCategoryFilter("all"); }, []);
  const activeGuide = expandedId ? troubleshootingGuides.find((t) => t.id === expandedId) : null;

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-4xl px-6 py-16 2xl:py-24">
        <div className="mb-8">
          <h1 className="mb-2 text-4xl font-bold text-gray-900 md:text-5xl">Troubleshooting Guides</h1>
          <p className="mb-4 max-w-3xl text-lg text-gray-600">
            Guides grouped by symptom and area with root cause, diagnosis, resolution and prevention steps. Use category chips and search to narrow down.
          </p>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search symptoms, causes, categories or codes…"
              aria-label="Search troubleshooting guides"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setSearch(""); }}
              className="w-full rounded-xl border border-gray-200 bg-white py-3 pl-12 pr-24 text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search ? (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear troubleshooting search" className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg px-2 py-1 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-900">
                <X className="h-4 w-4" aria-hidden="true" /> Clear
              </button>
            ) : null}
          </div>
          {categories.length > 0 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Troubleshooting categories">
              <button type="button" onClick={() => setCategoryFilter("all")} aria-pressed={categoryFilter === "all"} className={categoryFilter === "all" ? "rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white" : "rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-200"}>
                All {troubleshootingGuides.length}
              </button>
              {categories.map((cat) => (
                <button key={cat} type="button" onClick={() => setCategoryFilter(cat)} aria-pressed={categoryFilter === cat} className={categoryFilter === cat ? "rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white" : "rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-200"}>
                  {cat} {troubleshootingGuides.filter((g) => g.category === cat).length}
                </button>
              ))}
            </div>
          ) : null}
          <p className="mt-3 text-sm text-gray-500">{filtered.length} of {troubleshootingGuides.length} guides shown</p>
        </div>

        <div className="space-y-4">
          {loading ? (
            <div className="space-y-2" data-testid="troubleshooting-loading" role="status" aria-label="Loading troubleshooting guides">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-gray-100" />)}
            </div>
          ) : null}
          {loadError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center" role="alert">
              <p className="text-sm font-medium text-red-700">Guides unavailable: {loadError}</p>
              <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="mt-2 rounded-md border border-red-200 bg-white px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50">
                Retry
              </button>
            </div>
          ) : null}
          {!loading && !loadError && filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center" data-testid="troubleshooting-empty">
              <p className="text-sm font-medium text-gray-900">No troubleshooting guides match these filters</p>
              <p className="mt-1 text-sm text-gray-500">Try a different symptom or category. If the issue persists, collect the evidence checklist below and contact support/your administrator.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-3 text-sm">
                <button type="button" onClick={clearFilters} className="font-medium text-blue-600 hover:underline">Clear filters</button>
                <Link href="/strategy-factory/faq" className="text-gray-600 hover:text-gray-900">Browse FAQ</Link>
                <Link href="/strategy-factory/docs" className="text-gray-600 hover:text-gray-900">Documentation</Link>
              </div>
            </div>
          ) : null}
          {filtered.map((guide) => {
            const severity = severityIcons[guide.severity];
            const SevIcon = severity?.icon || AlertCircle;
            const expanded = expandedId === guide.id;
            return (
              <motion.div
                key={guide.id}
                id={`guide-${guide.id}`}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="scroll-mt-24 overflow-hidden rounded-2xl border border-gray-100 bg-white transition-all hover:border-gray-200"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : guide.id)}
                  aria-expanded={expanded}
                  className="w-full px-6 py-5 text-left"
                >
                  <div className="flex items-center gap-3">
                    <span className={`rounded-lg p-1.5 ${severity?.color}`}>
                      <SevIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium uppercase text-gray-600">{guide.severity}</span>
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">{guide.category}</span>
                      </div>
                      <span className="text-sm font-medium text-gray-900">{guide.title}</span>
                    </div>
                    <ChevronDown className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </div>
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
                      <div className="border-t border-gray-50 px-6 pb-6">
                        <div className="mt-4 space-y-4">
                          <div>
                            <h4 className="mb-2 text-sm font-semibold text-gray-700">Symptoms</h4>
                            <ul className="space-y-1">
                              {guide.symptoms.map((s, i) => (
                                <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" aria-hidden="true" /> {s}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h4 className="mb-1 text-sm font-semibold text-gray-700">Root Cause</h4>
                            <p className="text-sm leading-6 text-gray-600">{guide.rootCause}</p>
                          </div>
                          <div>
                            <h4 className="mb-2 text-sm font-semibold text-gray-700">Diagnosis</h4>
                            <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
                              {guide.diagnosis.map((d, i) => <li key={i}>{d}</li>)}
                            </ol>
                          </div>
                          <div>
                            <h4 className="mb-2 text-sm font-semibold text-green-700">Resolution</h4>
                            <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
                              {guide.resolution.map((r, i) => <li key={i}>{r}</li>)}
                            </ol>
                          </div>
                          <div>
                            <h4 className="mb-1 text-sm font-semibold text-blue-700">Prevention</h4>
                            <p className="text-sm leading-6 text-gray-600">{guide.prevention}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                            <CopyTextButton
                              text={`${guide.title}\n\nSymptoms:\n${guide.symptoms.map((s) => `- ${s}`).join("\n")}\n\nRoot cause: ${guide.rootCause}\n\nResolution:\n${guide.resolution.map((r, i) => `${i + 1}. ${r}`).join("\n")}\n\nPrevention: ${guide.prevention}`}
                              label="Copy guide"
                              ariaLabel={`Copy troubleshooting guide ${guide.title}`}
                              className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
                            />
                            <Link href="/strategy-factory/faq" className="text-xs font-medium text-blue-600 hover:underline">Related FAQ</Link>
                            <Link href="/strategy-factory/docs" className="text-xs font-medium text-blue-600 hover:underline">Documentation</Link>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>

        <section className="mt-10 rounded-2xl border border-gray-100 bg-gray-50 p-5 text-sm leading-6 text-gray-600" aria-label="Still blocked evidence checklist">
          <h2 className="mb-2 text-base font-semibold text-gray-900">Still blocked? Collect this evidence</h2>
          <ul className="grid gap-1 sm:grid-cols-2">
            {[
              "Exact error code and message shown in the UI",
              "Timestamp, workspace role and page URL",
              "Strategy ID / version / config hash where relevant",
              "Screenshot or exported report (no passwords or secrets)",
              "Relevant API health or connectivity status",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" aria-hidden="true" />{item}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-500">Do not include credentials, tokens or full configuration secrets in support messages. Solutions here describe platform behaviour truthfully; no guide enables live trading.</p>
          {activeGuide ? <p className="sr-only">Expanded guide: {activeGuide.title}</p> : null}
        </section>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
