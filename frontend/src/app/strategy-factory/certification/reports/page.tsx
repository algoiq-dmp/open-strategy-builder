"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { useReportStore } from "@/stores/certification/report-store";
import { usePersistedStoreHydration } from "@/stores/certification/hydration";
import {
  FileText,
  Trash2,
  Eye,
  FolderOpen,
  Plus,
  ArrowRight,
  Calendar,
  GitBranch,
} from "lucide-react";

export default function ReportsListPage() {
  const { reports, deleteReport } = useReportStore();
  const hydrated = usePersistedStoreHydration(useReportStore);
  const entries = hydrated ? Object.entries(reports) : [];

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Certification Reports</h1>
            <p className="text-gray-500 mt-1">Strategy certification documents and test results</p>
          </div>
          <Link
            href="/strategy-factory/certification"
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> New Certification
          </Link>
        </div>

        {!hydrated ? (
          <p className="text-center py-20 text-base text-gray-600" data-testid="reports-hydrating">Loading saved reports…</p>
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
        ) : (
          <div className="grid gap-4">
            {entries.map(([name, report], i) => (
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
                      className="p-2 rounded-lg hover:bg-gray-50 text-gray-500 hover:text-blue-600 transition-colors"
                      aria-label={`Open saved report for ${name}`}
                      title="Open saved report"
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    </Link>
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
