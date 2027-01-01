"use client";

import { useEffect, useState } from "react";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { loadTroubleshootingGuides } from "@/lib/static-data";
import type { TroubleshootingGuide } from "@/data/strategy-factory/troubleshooting";
import { motion, AnimatePresence } from "framer-motion";
import { Search, ChevronDown, AlertTriangle, AlertCircle, Info, ShieldAlert } from "lucide-react";

const severityIcons: Record<string, { icon: typeof AlertTriangle; color: string }> = {
  critical: { icon: ShieldAlert, color: "text-red-600 bg-red-50" },
  high: { icon: AlertTriangle, color: "text-orange-600 bg-orange-50" },
  medium: { icon: AlertCircle, color: "text-amber-600 bg-amber-50" },
  low: { icon: Info, color: "text-blue-600 bg-blue-50" },
};

export default function TroubleshootingPage() {
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [troubleshootingGuides, setTroubleshootingGuides] = useState<TroubleshootingGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Sprint 4: fetch the guide dataset on demand from /data.
  useEffect(() => {
    let cancelled = false;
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
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = troubleshootingGuides.filter((t) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      t.title.toLowerCase().includes(s) ||
      t.symptoms.some((sym) => sym.toLowerCase().includes(s)) ||
      t.rootCause.toLowerCase().includes(s) ||
      t.category.toLowerCase().includes(s)
    );
  });

  const sev = severityIcons[expandedId ? troubleshootingGuides.find((t) => t.id === expandedId)?.severity || "" : ""];

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-4xl mx-auto px-6 py-16 2xl:py-24">
        <div className="mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">Troubleshooting Guides</h1>
          <p className="text-xl text-gray-600 max-w-3xl mb-8">
            Comprehensive troubleshooting guides for common issues encountered while using Strategy Factory.
            Each guide includes symptoms, root cause analysis, diagnosis steps, and resolution procedures.
          </p>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search symptoms, causes, or categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-12 pr-4 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
        </div>

        <div className="space-y-4">
          {loading ? (
            <p className="py-10 text-center text-base text-gray-600" data-testid="troubleshooting-loading">
              Loading troubleshooting guides…
            </p>
          ) : null}
          {loadError ? (
            <p className="py-10 text-center text-sm text-red-600" role="alert">{loadError}</p>
          ) : null}
          {filtered.map((guide) => {
            const severity = severityIcons[guide.severity];
            const SevIcon = severity?.icon || AlertCircle;
            return (
              <motion.div
                key={guide.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="bg-white border border-gray-100 rounded-2xl overflow-hidden hover:border-gray-200 transition-all"
              >
                <button
                  onClick={() => setExpandedId(expandedId === guide.id ? null : guide.id)}
                  className="w-full px-6 py-5 text-left"
                >
                  <div className="flex items-center gap-3">
                    <span className={`p-1.5 rounded-lg ${severity?.color}`}>
                      <SevIcon className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 uppercase">
                          {guide.severity}
                        </span>
                        <span className="text-sm font-medium px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                          {guide.category}
                        </span>
                      </div>
                      <span className="font-medium text-gray-900">{guide.title}</span>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-gray-400 flex-shrink-0 transition-transform ${
                        expandedId === guide.id ? "rotate-180" : ""
                      }`}
                    />
                  </div>
                </button>
                <AnimatePresence>
                  {expandedId === guide.id && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="px-6 pb-6 border-t border-gray-50">
                        <div className="mt-4 space-y-4">
                          <div>
                            <h4 className="text-sm font-semibold text-gray-700 mb-2">Symptoms</h4>
                            <ul className="space-y-1">
                              {guide.symptoms.map((s, i) => (
                                <li key={i} className="text-base text-gray-600 flex items-start gap-2">
                                  <span className="text-red-400 mt-1">•</span> {s}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h4 className="text-sm font-semibold text-gray-700 mb-1">Root Cause</h4>
                            <p className="text-base text-gray-600">{guide.rootCause}</p>
                          </div>
                          <div>
                            <h4 className="text-sm font-semibold text-gray-700 mb-2">Diagnosis</h4>
                            <ol className="list-decimal list-inside space-y-1">
                              {guide.diagnosis.map((d, i) => (
                                <li key={i} className="text-base text-gray-600">{d}</li>
                              ))}
                            </ol>
                          </div>
                          <div>
                            <h4 className="text-sm font-semibold text-green-700 mb-2">Resolution</h4>
                            <ol className="list-decimal list-inside space-y-1">
                              {guide.resolution.map((r, i) => (
                                <li key={i} className="text-base text-gray-600">{r}</li>
                              ))}
                            </ol>
                          </div>
                          <div>
                            <h4 className="text-sm font-semibold text-blue-700 mb-1">Prevention</h4>
                            <p className="text-base text-gray-600">{guide.prevention}</p>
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
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
