"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { CopyTextButton } from "@/components/strategy-factory/copy-button";
import { motion } from "framer-motion";
import { Download, Search } from "lucide-react";

const scenarios = [
  "Bullish market (uptrend)", "Bearish market (downtrend)", "Sideways consolidation",
  "Gap up opening", "Gap down opening", "Volatility expansion (VIX spike)",
  "Volatility crush (post-event)", "Expiry day", "Monthly expiry",
  "Holiday session", "Half session (e.g., Saturday)", "Circuit / trading halt",
  "Illiquid option strike", "Wide bid-ask spread", "High slippage environment",
];

type ScenarioCategory = "all" | "trend" | "gap" | "volatility" | "expiry" | "liquidity" | "session";

function categoryOf(scenario: string): ScenarioCategory {
  const s = scenario.toLowerCase();
  if (s.includes("bullish") || s.includes("bearish") || s.includes("sideways")) return "trend";
  if (s.includes("gap")) return "gap";
  if (s.includes("volatility")) return "volatility";
  if (s.includes("expiry")) return "expiry";
  if (s.includes("illiquid") || s.includes("slippage") || s.includes("bid-ask")) return "liquidity";
  return "session";
}

const CATEGORY_LABELS: Record<ScenarioCategory, string> = {
  all: "All",
  trend: "Trend",
  gap: "Gap",
  volatility: "Volatility",
  expiry: "Expiry",
  liquidity: "Liquidity",
  session: "Session",
};

export default function ScenarioPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ScenarioCategory>("all");
  const counts = useMemo(() => {
    const result: Record<ScenarioCategory, number> = { all: scenarios.length, trend: 0, gap: 0, volatility: 0, expiry: 0, liquidity: 0, session: 0 };
    scenarios.forEach((scenario) => { result[categoryOf(scenario)] += 1; });
    return result;
  }, []);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scenarios.filter((scenario) => {
      if (category !== "all" && categoryOf(scenario) !== category) return false;
      return !q || scenario.toLowerCase().includes(q);
    });
  }, [query, category]);

  const exportCsv = () => {
    const lines = [["scenario"], ...scenarios.map((s) => [s])];
    const csv = lines.map((line) => line.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "strategy-scenarios.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-4xl px-6 py-12">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-2 text-3xl font-bold text-gray-900">Scenario Testing Checklist</h1>
            <p className="text-gray-600">{scenarios.length} market scenarios — a strategy design should be reviewed against all conditions before handover.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyTextButton text={scenarios.map((s, i) => `${i + 1}. ${s}`).join("\n")} label="Copy checklist" ariaLabel="Copy scenario checklist" />
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </button>
          </div>
        </div>

        <p className="mb-4 text-sm text-gray-500">
          Reference catalogue, not automated execution: manual review is expected. UAT and paper/live validation are recorded in the testing workflow and Kuber Alpha — this page never approves or activates a strategy.
        </p>

        <BoundaryBanner compact className="mb-6" />

        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter scenarios…"
              aria-label="Filter scenarios"
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Scenario categories">
            {(Object.keys(CATEGORY_LABELS) as ScenarioCategory[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategory(key)}
                aria-pressed={category === key}
                className={
                  category === key
                    ? "rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white"
                    : "rounded-md bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-200"
                }
              >
                {CATEGORY_LABELS[key]} {counts[key]}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 p-8 text-center">
            <p className="text-sm font-medium text-gray-900">No scenarios match these filters</p>
            <button type="button" onClick={() => { setQuery(""); setCategory("all"); }} className="mt-1 text-sm font-medium text-blue-600 hover:underline">
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="scenario-grid">
            {filtered.map((s, i) => (
              <motion.div
                key={s}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 8) * 0.03 }}
                className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white p-4"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-700">
                  {scenarios.indexOf(s) + 1}
                </span>
                <span className="flex-1 text-sm text-gray-700">{s}</span>
                <Link href="/strategy-factory/testing/paper-trading" className="text-xs text-blue-600 hover:underline" title="How scenario readiness feeds handover validation">
                  Guide
                </Link>
              </motion.div>
            ))}
          </div>
        )}
        <p className="mt-6 text-sm text-gray-500">
          {filtered.length} of {scenarios.length} scenarios shown · Related:{" "}
          <Link href="/testing" className="text-blue-600 hover:underline">open in-app Test &amp; Validate</Link> ·{" "}
          <Link href="/strategy-factory/faq" className="text-blue-600 hover:underline">approval FAQ</Link>
        </p>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
