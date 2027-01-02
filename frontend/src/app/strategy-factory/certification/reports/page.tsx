"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { useReportStore } from "@/stores/certification/report-store";
import { usePersistedStoreHydration } from "@/stores/certification/hydration";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import {
  FileText,
  Trash2,
  Eye,
  FolderOpen,
  Plus,
  ArrowRight,
  Calendar,
  GitBranch,
  Search,
  X,
} from "lucide-react";

export default function ReportsListPage() {
  const { reports, deleteReport } = useReportStore();
  const hydrated = usePersistedStoreHydration(useReportStore);
  const entries = hydrated ? Object.entries(reports) : [];
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "name">("newest");
  const visibleEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = entries.filter(([name, report]) =>
      !q || `${name} ${report.strategyName} ${report.version}`.toLowerCase().includes(q),
    );
    const copy = [...rows];
    copy.sort((a, b) => {
      if (sortBy === "name") return a[1].strategyName.localeCompare(b[1].strategyName);
      const diff = new Date(b[1].generatedAt).getTime() - new Date(a[1].generatedAt).getTime();
      return sortBy === "newest" ? diff : -diff;
    });
    return copy;
  }, [entries, query, sortBy]);

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Certification Reports</h1>
            <p className="mt-1 text-gray-500">Saved strategy certification documents and test results — stored in this browser; reports are internal records, not live-trading authorisation.</p>
          </div>
          <Link
            href="/strategy-factory/certification"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> New Certification
          </Link>
        </div>

        <BoundaryBanner compact className="mb-6" />

        {hydrated && entries.length > 0 ? (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search reports by strategy name or version…"
                aria-label="Search saved certification reports"
                className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-20 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {query ? (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear report search" className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-900">
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
                </button>
              ) : null}
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort saved reports"
              className="h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-sm text-gray-700 outline-none focus:border-blue-500"
            >
              <option value="newest">Sort: Newest first</option>
              <option value="oldest">Sort: Oldest first</option>
              <option value="name">Sort: Strategy name</option>
            </select>
            <span className="text-xs text-gray-500">{visibleEntries.length} of {entries.length} reports shown</span>
          </div>
        ) : null}

        {!hydrated ? (
          <div className="space-y-3" role="status" aria-label="Loading saved reports" data-testid="reports-hydrating">
            {[1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-gray-100" />)}
          </div>
        ) : entries.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-20"
          >
            <FolderOpen className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-gray-700 mb-2">No Reports Yet</h2>
            <p className="text-gray-500 mb-6">Complete a strategy certification to generate reports.</p>
            <Link
              href="/strategy-factory/certification"
              className="text-blue-600 hover:text-blue-700 font-medium inline-flex items-center gap-2"
            >
              Start Certification <ArrowRight className="w-4 h-4" />
            </Link>
          </motion.div>
        ) : visibleEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center" data-testid="reports-empty-filter">
            <p className="text-sm font-medium text-gray-900">No saved reports match “{query.trim()}”</p>
            <button type="button" onClick={() => setQuery("")} className="mt-2 text-sm font-medium text-blue-600 hover:underline">
              Clear search
            </button>
          </div>
        ) : (
          <div className="grid gap-4" data-testid="reports-list">
            {visibleEntries.map(([name, report], i) => (
              <motion.div
                key={name}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="bg-white border border-gray-100 rounded-2xl p-5 hover:border-gray-200 hover:shadow-sm transition-all"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="p-2 rounded-xl bg-blue-50">
                      <FileText className="w-6 h-6 text-blue-600" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-gray-900 truncate">{report.strategyName}</h3>
                      <div className="flex items-center gap-3 text-sm text-gray-500 mt-1">
                        <span className="flex items-center gap-1">
                          <GitBranch className="w-3 h-3" /> v{report.version}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {new Date(report.generatedAt).toLocaleDateString("en-IN")}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/strategy-factory/certification/reports/${encodeURIComponent(name)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 hover:text-blue-700"
                      aria-label={`Open saved report for ${name}`}
                      title="Open saved report"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Open
                    </Link>
                    <a
                      href={`/strategy-factory/certification/reports/${encodeURIComponent(name)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      title="Open report to download or print"
                    >
                      PDF / print
                    </a>
                    <button
                      onClick={() => deleteReport(name)}
                      className="p-2 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                      aria-label={`Delete saved report for ${name}`}
                      title="Delete saved report"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {[
                    "SRD", "SDD", "Functional", "Triggers", "Alerts",
                    "Orders", "Risk", "Logic", "API", "Broker",
                    "UAT", "Validation (Kuber Alpha)", "Live Pilot", "Certificate", "Go-Live",
                    "Performance", "Post-Release", "Rollback"
                  ].map((label) => (
                    <span key={label} className="text-xs px-2 py-0.5 rounded-md bg-gray-50 text-gray-500 font-medium">
                      {label}
                    </span>
                  ))}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
