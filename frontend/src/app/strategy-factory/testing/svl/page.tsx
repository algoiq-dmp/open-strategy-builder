"use client";

import { useEffect, useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { loadSvlData } from "@/lib/static-data";
import type { SVLModule, SVLTestCase, SVLEvidence, SVLTestCategory } from "@/data/strategy-factory/svl-types";
import {
  Beaker,
  Shield,
  Target,
  AlertTriangle,
  Activity,
  RefreshCw,
  TrendingUp,
  ArrowRight,
  ChevronDown,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Zap,
  Globe,
  Search,
  Printer,
} from "lucide-react";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
const iconMap: Record<string, typeof Beaker> = {
  entry: Target, target: CheckCircle2, "stop-loss": Shield,
  exit: ArrowRight, "partial-exit": Activity, "re-entry": RefreshCw,
  hedge: Shield, "trailing-stop": TrendingUp, "time-exit": Clock,
  greeks: Zap, risk: AlertTriangle, "live-market": Globe,
};

const statusColor: Record<string, string> = {
  pass: "text-green-600 bg-green-50 border-green-200",
  fail: "text-red-600 bg-red-50 border-red-200",
  pending: "text-gray-400 bg-gray-50 border-gray-200",
  blocked: "text-purple-600 bg-purple-50 border-purple-200",
};

export default function SVLPage() {
  const [activeModule, setActiveModule] = useState<SVLTestCategory>("entry");
  const [svlModules, setSvlModules] = useState<SVLModule[]>([]);
  const [tests, setTests] = useState<SVLTestCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // Sprint 4: fetch the large validation catalog on demand from /data instead
  // of shipping ~230 kB of TS data in the route bundle.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    loadSvlData()
      .then((data) => {
        if (cancelled) return;
        setSvlModules(data.modules);
        setTests(data.testCases);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Validation catalog unavailable");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const moduleTests = useMemo(
    () =>
      tests.filter((t) => {
        if (t.category !== activeModule) return false;
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return `${t.id} ${t.title} ${t.description} ${t.priority} ${t.status}`.toLowerCase().includes(q);
      }),
    [tests, activeModule, query],
  );
  const moduleMeta = svlModules.find((m) => m.id === activeModule);
  const passed = moduleTests.filter((t) => t.status === "pass").length;
  const failed = moduleTests.filter((t) => t.status === "fail").length;
  const allModuleIds = useMemo(
    () => tests.filter((t) => t.category === activeModule).map((t) => t.id),
    [tests, activeModule],
  );

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const expandAllVisible = () =>
    setExpandedIds((prev) => new Set(Array.from(prev).concat(moduleTests.map((t) => t.id))));
  const collapseAll = () => setExpandedIds(new Set());

  const overallPassed = tests.filter((t) => t.status === "pass").length;
  const overallFailed = tests.filter((t) => t.status === "fail").length;
  const passPercent = tests.length > 0 ? Math.round((overallPassed / tests.length) * 100) : 0;

  const updateStatus = (id: string, status: "pending" | "pass" | "fail" | "blocked") => {
    setTests((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
  };

  const updateEvidence = (id: string, key: keyof SVLEvidence, value: boolean) => {
    setTests((prev) => prev.map((t) => {
      if (t.id !== id) return t;
      return { ...t, evidence: { ...t.evidence, [key]: value } };
    }));
  };

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 p-2">
                <Beaker className="w-6 h-6 text-white" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">Strategy Validation Lab (SVL)</h1>
                <p className="text-base text-gray-600">{svlModules.length} modules · {tests.length} validation test cases (reference catalogue)</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={expandAllVisible} disabled={moduleTests.length === 0} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50">Expand module</button>
              <button type="button" onClick={collapseAll} disabled={expandedIds.size === 0} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50">Collapse all</button>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print checklist
              </button>
            </div>
          </div>
          <p data-testid="svl-scope-note" className="mb-3 rounded-xl border border-purple-200 bg-purple-50 px-3 py-2 text-sm text-purple-900">
            <span className="font-semibold">Reference test catalogue:</span> SVL lists validation cases and evidence checklists for design review and test planning. Marking a status or ticking evidence here stays in this browser session and never approves a strategy, activates trading or sends orders. Live validation and execution belong to Kuber Alpha.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="w-4 h-4 text-green-600" />
              <span className="font-medium text-green-600">{overallPassed}</span>
              <span className="text-gray-500">passed</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <XCircle className="w-4 h-4 text-red-600" />
              <span className="font-medium text-red-600">{overallFailed}</span>
              <span className="text-gray-500">failed</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Clock className="w-4 h-4 text-gray-400" />
              <span className="font-medium text-gray-500">{tests.length - overallPassed - overallFailed}</span>
              <span className="text-gray-500">pending</span>
            </div>
            <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-purple-500 to-pink-600 rounded-full transition-all" style={{ width: `${passPercent}%` }} />
            </div>
            <span className="text-sm font-mono font-bold text-purple-600">{passPercent}%</span>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Module Sidebar */}
          <div className="lg:w-64 shrink-0">
            <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden sticky top-24">
              {svlModules.map((mod) => {
                const Icon = iconMap[mod.id] || Beaker;
                const modTests = tests.filter((t) => t.category === mod.id);
                const modPassed = modTests.filter((t) => t.status === "pass").length;
                const isActive = activeModule === mod.id;
                return (
                  <button
                    key={mod.id}
                    onClick={() => setActiveModule(mod.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all border-b border-gray-50 last:border-0
                      ${isActive ? "bg-purple-50 border-l-2 border-l-purple-600" : "hover:bg-gray-50"}`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? "text-purple-600" : "text-gray-400"}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-900 truncate">{mod.title}</div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-gray-400">{modPassed}/{mod.testCount}</span>
                        <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${mod.priority === "critical" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"}`}>
                          {mod.priority.toUpperCase()}
                        </span>
                      </div>
                    </div>
                    {isActive && <ChevronDown className="w-4 h-4 text-purple-600" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Test Cases */}
          <div className="flex-1 min-w-0">
            <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{moduleMeta?.title}</h2>
                  <p className="text-base text-gray-600">{moduleMeta?.description} — {moduleMeta?.testCount} test cases, {moduleMeta?.requiredPassRate}% pass required</p>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="font-medium text-green-600">{passed} passed</span>
                  <span className="font-medium text-red-600">{failed} failed</span>
                </div>
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="relative min-w-52 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter test cases by id, title or status…"
                    aria-label="Filter SVL test cases"
                    className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-9 pr-3 text-sm text-gray-900 placeholder-gray-400 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/30"
                  />
                </div>
                <span className="text-meta text-gray-500">{moduleTests.length} of {allModuleIds.length} cases shown</span>
                {query ? (
                  <button type="button" onClick={() => setQuery("")} className="text-xs font-medium text-purple-600 hover:underline">Clear filter</button>
                ) : null}
              </div>

              <div className="max-h-[600px] space-y-3 overflow-y-auto pr-2">
                {loading ? (
                  <p className="py-10 text-center text-base text-gray-600" data-testid="svl-loading">
                    Loading validation cases…
                  </p>
                ) : loadError ? (
                  <div className="py-10 text-center" role="alert">
                    <p className="text-sm text-red-600">{loadError}</p>
                    <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="mt-2 rounded-md border border-gray-200 px-3 py-1 text-sm text-gray-700 hover:bg-gray-50">Retry</button>
                  </div>
                ) : moduleTests.length === 0 && !loading ? (
                  <div className="py-8 text-center text-sm text-gray-500">
                    No test cases match{query ? ` “${query}”` : " this filter"}.
                    <button type="button" onClick={() => setQuery("")} className="ml-2 font-medium text-purple-600 hover:underline">Clear filter</button>
                  </div>
                ) : null}
                {moduleTests.map((tc) => {
                  const isExpanded = expandedIds.has(tc.id);
                  return (
                    <div key={tc.id} className={`border rounded-xl p-4 ${statusColor[tc.status]}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-mono text-gray-500">{tc.id}</span>
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${tc.priority === "critical" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                              {tc.priority.toUpperCase()}
                            </span>
                          </div>
                          <h4 className="text-sm font-semibold text-gray-900">{tc.title}</h4>
                          <p className="text-sm text-gray-600 mt-1">{tc.description}</p>
                          {isExpanded && (
                            <div className="mt-3 space-y-2 border-t border-gray-100 pt-3">
                              <p className="text-xs font-semibold text-gray-700">Expected Behaviors:</p>
                              {tc.expectedBehavior.map((b, i) => (
                                <div key={i} className="flex items-start gap-2 text-sm text-gray-600">
                                  <span className="text-green-500 mt-0.5">•</span>
                                  <span>{b}</span>
                                </div>
                              ))}

                              <p className="text-xs font-semibold text-gray-700 mt-3">Evidence Checklist:</p>
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
                                {(Object.keys(tc.evidence) as (keyof SVLEvidence)[]).map((key) => (
                                  <label key={key} className="flex items-center gap-1.5 text-sm text-gray-600 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={tc.evidence[key]}
                                      onChange={(e) => updateEvidence(tc.id, key, e.target.checked)}
                                      className="w-3 h-3 rounded accent-purple-600"
                                    />
                                    <span className="truncate">{key.replace(/([A-Z])/g, " $1")}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={tc.status}
                            onChange={(e) => updateStatus(tc.id, e.target.value as any)}
                            className="text-sm border border-gray-200 rounded-lg px-2 py-1 bg-white"
                          >
                            <option value="pending">Pending</option>
                            <option value="pass">Pass</option>
                            <option value="fail">Fail</option>
                            <option value="blocked">Blocked</option>
                          </select>
                          <button
                            onClick={() => toggleExpanded(tc.id)}
                            className="p-1 rounded hover:bg-gray-100 text-gray-400"
                            aria-label={isExpanded ? `Hide details for ${tc.id}` : `Show details for ${tc.id}`}
                            aria-expanded={isExpanded}
                            title={isExpanded ? "Hide details" : "Show details"}
                          >
                            <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Digital Twin Concept */}
            <div className="bg-gradient-to-br from-purple-50 to-pink-50 border border-purple-100 rounded-2xl p-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-purple-600 flex items-center justify-center shrink-0">
                  <RefreshCw className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 mb-2">Strategy Digital Twin</h2>
                  <p className="text-sm text-gray-700 mb-3 leading-relaxed">
                    The Digital Twin continuously compares expected vs actual live behavior for every trade — replaying decisions tick-by-tick, detecting deviations in entry/exit/logic, measuring slippage and latency, and automatically producing a <strong>Strategy Health Score (0-100)</strong> per session.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: "Slippage", value: "—", target: "< 0.5%" },
                      { label: "Latency", value: "—", target: "< 100ms" },
                      { label: "Deviations", value: "—", target: "0" },
                      { label: "Health Score", value: "—", target: "> 90" },
                    ].map((m) => (
                      <div key={m.label} className="bg-white rounded-xl p-3 text-center border border-purple-100">
                        <div className="text-lg font-bold text-gray-900">{m.value}</div>
                        <div className="text-sm text-gray-500">{m.label}</div>
                        <div className="text-xs text-purple-600 font-medium">{m.target}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
