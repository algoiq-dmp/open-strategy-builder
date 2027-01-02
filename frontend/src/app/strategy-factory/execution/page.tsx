"use client";

import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { ArrowRight, Shield, FileText, Layers, Printer, AlertTriangle } from "lucide-react";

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
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-gradient-to-br from-green-600 to-emerald-600 p-2">
                <Layers className="h-6 w-6 text-white" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-3xl font-bold text-gray-900">Strategy Handover to Kuber Alpha</h1>
                <p className="text-base text-gray-600">
                  Strategy Factory prepares and documents strategies. Kuber Alpha owns all trading, execution and monitoring.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <Printer className="h-4 w-4" aria-hidden="true" /> Print checklist
            </button>
          </div>
          <p className="mt-2 text-sm text-gray-500">
            Handover checklist · updated 02 Jan 2027 · Gate 4 is NOT SIGNED, so live activation remains blocked in Kuber Alpha.
          </p>
        </div>

        <BoundaryBanner className="mb-6" />

        <div data-testid="execution-handover-checklist" className="space-y-4">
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
              risk-governance record. Validation never activates trading. Start with{" "}
              <Link href="/testing" className="font-medium text-blue-600 hover:underline">Test &amp; Validate</Link>, check the{" "}
              <Link href="/readiness" className="font-medium text-blue-600 hover:underline">Kuber Alpha readiness score</Link>, and record approvals in the release workflow.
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
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link href="/readiness" className="font-medium text-blue-600 hover:underline">Open readiness queue</Link>
              <Link href="/docs/kuber-alpha-integration" className="font-medium text-blue-600 hover:underline">Integration reference</Link>
            </div>
          </section>

          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold text-amber-900">
              <AlertTriangle className="h-5 w-5 text-amber-600" /> 4. Gate 4 status — not signed
            </h2>
            <p className="text-base leading-7 text-amber-900">
              Handover prepares and imports definitions only. Live trading remains unauthorised until Gate 4 is signed by the authorised owners and external paper/live validation evidence is recorded in Kuber Alpha.
            </p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <Link href="/strategy-factory/certification" className="font-medium text-amber-900 underline hover:text-amber-700">Certification gates</Link>
              <Link href="/strategy-factory/faq" className="font-medium text-amber-900 underline hover:text-amber-700">Handover FAQ</Link>
            </div>
          </section>
        </div>

        <div className="mt-6 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm leading-6 text-gray-600" data-testid="execution-downloads">
          <span className="font-medium text-gray-900">Checklist export:</span> use Print checklist above to save this page as PDF, or download the{" "}
          <a href="/help/Strategy-Factory-Detailed-Help-Guide.pdf" download className="font-medium text-blue-600 hover:underline">detailed help guide</a>{" "}
          for the full handover procedure. Related: <Link href="/strategy-factory/testing/paper-trading" className="text-blue-600 hover:underline">validation guidance</Link>,{" "}
          <Link href="/strategy-factory/architecture" className="text-blue-600 hover:underline">architecture explorer</Link>.
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
