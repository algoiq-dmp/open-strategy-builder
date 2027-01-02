"use client";

import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { ShieldCheck, FlaskConical } from "lucide-react";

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
        <p className="mb-8 text-base leading-7 text-gray-600">
          Strategy Factory validates strategy configuration and documentation. It does not run a paper-trading or virtual-execution
          engine — trading validation and execution are handled by <strong>Kuber Alpha</strong>.
        </p>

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
          project documentation.
        </p>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
