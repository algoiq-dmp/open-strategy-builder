"use client";

import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { ShieldCheck, FlaskConical, ArrowRight, Users } from "lucide-react";

const validationChecks = [
  { label: "Configuration validation", detail: "Legs, strikes, hedging, entry/exit rules and risk limits are complete and valid." },
  { label: "Strategy test suite", detail: "Health and safety checks run against the saved configuration (Strategy Factory Test & Validate)." },
  { label: "Risk governance", detail: "Seven mandatory governance fields validated and approved (maker-checker) before READY for Kuber Alpha." },
  { label: "Canonical publication", detail: "Canonical definition synchronised to Kuber Alpha; import never activates a strategy." },
  { label: "Documentation", detail: "Strategy documentation and version history are generated and retained in the Strategy Bank." },
  { label: "Trading validation", detail: "Paper/live trading validation, positions, orders and execution monitoring are performed in Kuber Alpha." },
];

/**
 * Public validation guidance page. Strategy Factory does not run a paper
 * trading engine or virtual execution — trading validation belongs to Kuber
 * Alpha (KuberAlpha paper environment).
 */
export default function ValidationGuidancePage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="mb-2 flex items-center gap-2">
          <FlaskConical className="h-6 w-6 text-blue-600" />
          <h1 className="text-3xl font-bold text-gray-900">Validation &amp; Testing Guidance</h1>
        </div>
        <p className="mb-4 text-base leading-7 text-gray-600">
          Strategy Factory validates strategy configuration and documentation. It does not run a paper-trading or virtual-execution
          engine — trading validation and execution are handled by <strong>Kuber Alpha</strong>.
        </p>

        <BoundaryBanner className="mb-6" />

        <section data-testid="paper-trading-workflow" className="mb-6 rounded-xl border border-gray-100 bg-white p-5">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">Handover workflow</h2>
          <ol className="grid gap-2 text-sm text-gray-600 sm:grid-cols-2">
            {[
              "Build and save a strategy in Builder or AI Builder.",
              "Run Test & Validate and resolve failures or open critical bugs.",
              "Complete risk governance (seven mandatory fields) and approvals.",
              "Queue the canonical definition to Kuber Alpha; import never activates it.",
              "Kuber Alpha runs paper/live validation, activation and execution.",
            ].map((step, index) => (
              <li key={step} className="flex items-start gap-2 rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <Link href="/testing" className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline">Open Test &amp; Validate <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
            <Link href="/readiness" className="text-blue-600 hover:underline">Review readiness</Link>
            <Link href="/strategy-factory/faq" className="text-gray-600 hover:text-gray-900">Approval FAQ</Link>
          </div>
        </section>

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-gray-900"><Users className="h-4 w-4 text-blue-600" aria-hidden="true" /> Operator responsibilities</p>
            <p className="mt-1 text-gray-600">Configure, test, document and queue definitions in Strategy Factory. Review readiness and resolve blockers before handover.</p>
          </div>
          <div className="rounded-xl border border-gray-100 bg-white p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-gray-900"><ShieldCheck className="h-4 w-4 text-green-600" aria-hidden="true" /> Risk approver / admin responsibilities</p>
            <p className="mt-1 text-gray-600">Review maker-checker governance, approve or reject risk records, and sign release stages. Sign-off never activates live trading.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {validationChecks.map((c) => (
            <div key={c.label} className="flex items-start gap-3 rounded-xl border border-gray-100 bg-white p-5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
              <div>
                <p className="text-sm font-medium text-gray-900">{c.label}</p>
                <p className="mt-1 text-sm leading-6 text-gray-600">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-8 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm leading-6 text-gray-600">
          Backtesting in Strategy Factory uses deterministic synthetic paths with an explicit disclaimer and is a design aid,
          not historical performance evidence. Reference backtest methodology and acceptance records remain available in the
          project documentation. <Link href="/strategy-factory/testing/backtest" className="font-medium text-blue-600 hover:underline">View benchmark targets</Link> ·{" "}
          <Link href="/strategy-factory/testing/uat" className="font-medium text-blue-600 hover:underline">Scenario testing</Link>.
        </p>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
