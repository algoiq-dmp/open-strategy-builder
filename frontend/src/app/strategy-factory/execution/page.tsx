"use client";

import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { ArrowRight, Shield, FileText, Layers } from "lucide-react";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
/**
 * Public documentation page. Strategy Factory prepares and publishes strategy
 * definitions to Kuber Alpha; it is not an execution/trading terminal.
 */
export default function ExecutionDocumentationPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="mb-10">
          <div className="mb-3 flex items-center gap-3">
            <div className="rounded-xl bg-gradient-to-br from-green-600 to-emerald-600 p-2">
              <Layers className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Strategy Handover to Kuber Alpha</h1>
              <p className="text-base text-gray-600">
                Strategy Factory prepares and documents strategies. Kuber Alpha owns all trading, execution and monitoring.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <section className="rounded-2xl border border-gray-100 bg-white p-6">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold text-gray-900">
              <FileText className="h-5 w-5 text-blue-600" /> 1. Author &amp; configure
            </h2>
            <p className="text-base leading-7 text-gray-600">
              Build the strategy in the 10-step builder, the AI builder or from configured external-source templates.
              Define legs, entry/exit rules, strikes, hedging, adjustments, risk policy, journal configuration and
              the seven mandatory risk-governance fields.
            </p>
          </section>
          <section className="rounded-2xl border border-gray-100 bg-white p-6">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold text-gray-900">
              <Shield className="h-5 w-5 text-blue-600" /> 2. Validate &amp; document
            </h2>
            <p className="text-base leading-7 text-gray-600">
              Run the strategy test framework, review release readiness, generate documentation and approve the
              risk-governance record. Validation never activates trading.
            </p>
          </section>
          <section className="rounded-2xl border border-gray-100 bg-white p-6">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold text-gray-900">
              <ArrowRight className="h-5 w-5 text-blue-600" /> 3. Publish to Kuber Alpha
            </h2>
            <p className="text-base leading-7 text-gray-600">
              Strategy Factory synchronises the canonical definition and risk-governance record to Kuber Alpha.
              Import never activates a strategy. All activation, runtime execution, order placement, positions,
              portfolio, RMS and monitoring are performed exclusively inside Kuber Alpha. Vega execution
              connectivity and documentation remain with Vega and Kuber Alpha.
            </p>
          </section>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
