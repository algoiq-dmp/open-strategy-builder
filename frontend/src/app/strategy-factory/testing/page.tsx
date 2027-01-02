"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { testingPhases, testingFlow } from "@/data/strategy-factory/testing";
import {
  Beaker,
  BarChart3,
  TrendingUp,
  Shuffle,
  Globe,
  FileText,
  CheckSquare,
  Shield,
  Terminal,
  Rocket,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
} from "lucide-react";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
const iconMap: Record<string, typeof Beaker> = {
  "bar-chart": BarChart3,
  "trending-up": TrendingUp,
  shuffle: Shuffle,
  globe: Globe,
  "file-text": FileText,
  "check-square": CheckSquare,
  shield: Shield,
  terminal: Terminal,
  rocket: Rocket,
};

export default function TestingHubPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        {/* Header */}
        <div className="mb-12">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600">
              <Beaker className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Testing &amp; Validation Hub</h1>
              <p className="text-gray-500 text-sm">The mandatory gateway between strategy design and handover — testing in Strategy Factory, trading validation in Kuber Alpha</p>
            </div>
          </div>
          <div data-testid="testing-hub-links" className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <Link href="/testing" className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700">Open live Test &amp; Validate</Link>
            <Link href="/docs" className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50">In-app documentation</Link>
            <Link href="/strategy-factory/testing/paper-trading" className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50">Validation guidance</Link>
            <Link href="/strategy-factory/testing/uat" className="text-gray-600 hover:text-gray-900">Scenario testing</Link>
          </div>
        </div>

        <BoundaryBanner className="mb-8" />

        {/* Flow Pipeline */}
        <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-10 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max justify-center">
            {testingFlow.map((item, i) => {
              const Icon = iconMap[item.icon] || Beaker;
              const isTestPhase = item.step <= 6;
              const isCertPhase = item.step === 7;
              const isExecPhase = item.step >= 8;
              return (
                <div key={item.step} className="flex items-center gap-2">
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.08 }}
                    className={`flex flex-col items-center gap-1 px-3 py-3 rounded-xl min-w-[90px] ${
                      isTestPhase ? "bg-amber-50 border border-amber-200" :
                      isCertPhase ? "bg-blue-50 border border-blue-200" :
                      "bg-green-50 border border-green-200"
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${isTestPhase ? "text-amber-600" : isCertPhase ? "text-blue-600" : "text-green-600"}`} />
                    <span className="text-xs font-semibold text-gray-900">{item.phase}</span>
                    <span className="text-sm text-gray-500">{item.desc}</span>
                  </motion.div>
                  {i < testingFlow.length - 1 && (
                    <ArrowRight className="w-4 h-4 text-gray-300 shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-6 mt-4 text-sm text-gray-500">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-200" /> Testing (6 phases)</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-200" /> Certification</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-200" /> Execution</span>
          </div>
        </div>

        {/* SVL Highlight Card */}
        <div className="mb-10 bg-gradient-to-r from-purple-50 to-pink-50 border border-purple-200 rounded-2xl p-8">
          <div className="flex flex-col lg:flex-row items-start gap-6">
            <div className="w-14 h-14 rounded-2xl bg-purple-600 flex items-center justify-center shrink-0">
              <Beaker className="w-7 h-7 text-white" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h2 className="text-xl font-bold text-gray-900">Strategy Validation Lab (SVL)</h2>
                <span className="text-xs font-bold px-2 py-1 rounded-md bg-red-100 text-red-700">CRITICAL</span>
                <span className="text-xs font-bold px-2 py-1 rounded-md bg-purple-100 text-purple-700">564 Tests</span>
              </div>
              <p className="text-gray-700 text-sm mb-4 leading-relaxed">
                Institutional-grade live validation across 12 modules: Entry (42), Target (52), Stop Loss (62), Exit (52),
                Partial Exit (42), Re-entry (52), Hedge (42), Trailing Stop (52), Time Exit (32), Greeks (42),
                Risk Management (62), and Live Market Behavior (82). Every test includes evidence capture for tick data,
                decision logs, order trails, position snapshots, and full audit trails.
              </p>
              <Link
                href="/strategy-factory/testing/svl"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-purple-600 text-white text-sm font-semibold rounded-xl hover:bg-purple-700 transition-colors"
              >
                <Beaker className="w-4 h-4" /> Open Validation Lab
              </Link>
            </div>
          </div>
        </div>

        {/* Testing Phases Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {testingPhases.map((phase, i) => {
            const Icon = iconMap[phase.icon] || Beaker;
            return (
              <motion.div
                key={phase.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="bg-white border border-gray-100 rounded-2xl p-6 hover:border-gray-200 hover:shadow-md transition-all group"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Icon className="w-5 h-5 text-amber-600" />
                  </div>
                  {phase.required ? (
                    <span className="text-xs font-bold px-2 py-1 rounded-md bg-red-50 text-red-600 border border-red-200">REQUIRED</span>
                  ) : (
                    <span className="text-xs font-bold px-2 py-1 rounded-md bg-gray-50 text-gray-500">Optional</span>
                  )}
                </div>
                <h3 className="font-semibold text-gray-900 mb-1">{phase.title}</h3>
                <p className="text-base text-gray-600 mb-3">{phase.description}</p>
                <div className="flex items-center gap-2 text-xs text-gray-400 mb-4">
                  <Clock className="w-3 h-3" />
                  <span>{phase.duration}</span>
                </div>

                {/* Metrics */}
                <div className="mb-4">
                  <h4 className="text-xs font-semibold text-gray-700 uppercase mb-2">Acceptance Criteria</h4>
                  <div className="space-y-1">
                    {phase.metrics.slice(0, 4).map((m) => (
                      <div key={m.label} className="flex items-center justify-between text-xs">
                        <span className="text-gray-600">{m.label}</span>
                        <span className="font-mono font-medium text-gray-900">{m.target}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Checklist Preview */}
                <div className="mb-4">
                  <h4 className="text-xs font-semibold text-gray-700 uppercase mb-2">Checklist ({phase.checklist.length} items)</h4>
                  <div className="space-y-1">
                    {phase.checklist.slice(0, 3).map((c, j) => (
                      <div key={j} className="flex items-center gap-2 text-sm text-gray-600">
                        <div className="w-3.5 h-3.5 rounded border border-gray-300 shrink-0" />
                        <span className="truncate">{c}</span>
                      </div>
                    ))}
                    {phase.checklist.length > 3 && (
                      <p className="text-xs text-gray-400">+{phase.checklist.length - 3} more items</p>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Deliverables Matrix */}
        <div className="mb-10 bg-white border border-gray-100 rounded-2xl p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-green-600" />
            Certification Deliverables (reference checklist)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {[
              "1. Strategy Requirement Document (SRD)",
              "2. Strategy Design Document (SDD)",
              "3. Strategy Checklist (5 matrices)",
              "4. Trigger Validation Matrix (23 × 6)",
              "5. Alert Validation Matrix (17 alerts)",
              "6. Risk Validation Matrix (12 controls)",
              "7. Order Management Test Suite (14 types)",
              "8. UAT Test Case Repository (102 tests)",
              "9. Trading Validation Report (Kuber Alpha)",
              "10. Live Pilot Report",
              "11. Performance Benchmark Report",
              "12. Strategy Release Certificate",
              "13. Go-Live Approval Checklist (13 gates)",
              "14. Post-Release Monitoring Report",
              "15. Rollback & Emergency Recovery Plan",
            ].map((d, i) => (
              <div key={d} className="flex items-center gap-2 text-xs text-gray-700 p-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
                <span>{d}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Gateway Warning */}
        <div className="mt-8 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-8">
          <div className="flex items-start gap-4">
            <AlertTriangle className="w-8 h-8 text-amber-600 shrink-0 mt-1" />
            <div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">Testing Gateway — 564 SVL Tests + 102 UAT + 6 Validation Phases</h2>
              <p className="text-gray-700 mb-4 leading-relaxed">
                All testing phases are <strong>mandatory prerequisites</strong> for certification. 
                The Strategy Validation Lab (SVL) adds 564 institutional-grade live validation tests across 12 modules.
                A strategy cannot proceed to the Go-Live gate until every test phase is completed with all acceptance criteria met.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/strategy-factory/testing/backtest"
                  className="px-4 py-2 bg-amber-600 text-white text-sm font-medium rounded-xl hover:bg-amber-700 transition-colors flex items-center gap-2"
                >
                  <BarChart3 className="w-4 h-4" /> Start Backtesting
                </Link>
                <Link
                  href="/strategy-factory/certification"
                  className="px-4 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
                >
                  <Shield className="w-4 h-4" /> Go to Certification
                </Link>
                <Link
                  href="/testing"
                  className="px-4 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-50 transition-colors flex items-center gap-2"
                >
                  <BarChart3 className="w-4 h-4" /> Open Test &amp; Validate
                </Link>
              </div>
              <p className="mt-3 text-xs text-amber-800">Kuber Alpha owns paper/live validation, activation and orders. Gate 4 is not signed — no strategy is authorised for live trading.</p>
            </div>
          </div>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
