"use client";

import Link from "next/link";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { motion } from "framer-motion";
import { ExternalLink, Info } from "lucide-react";

const metrics = [
  { label: "Win Rate", target: "> 45%", description: "Percentage of winning trades" },
  { label: "Profit Factor", target: "> 1.5", description: "Gross profit / Gross loss" },
  { label: "Sharpe Ratio", target: "> 1.0", description: "Risk-adjusted return" },
  { label: "Sortino Ratio", target: "> 1.5", description: "Downside risk-adjusted return" },
  { label: "Max Drawdown", target: "< 15%", description: "Maximum peak-to-trough decline" },
  { label: "Total Trades", target: "> 100", description: "Statistically significant sample" },
  { label: "Avg Win / Avg Loss", target: "> 1.5", description: "Average win vs loss size ratio" },
  { label: "Expectancy", target: "> ₹500", description: "Average profit per trade" },
];

export default function BacktestPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-4xl px-6 py-12">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-3xl font-bold text-gray-900">Historical Backtesting Benchmarks</h1>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Reference benchmarks</span>
        </div>
        <p className="mb-2 text-gray-600">Reference acceptance benchmarks for strategy validation — minimum 2 years of data across multiple market regimes.</p>
        <p className="mb-6 text-sm text-gray-500">
          These are reference targets, not reported results. The in-app <Link href="/backtest" className="font-medium text-blue-600 hover:underline">Backtesting page</Link> uses deterministic synthetic paths; historical market data requires a configured provider and is not implied here.
        </p>

        <div data-testid="backtest-benchmark-notes" className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900">
          <span className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span><span className="font-semibold">Reading the targets:</span> each benchmark is computed over the configured date range after fees and slippage. Definitions are shown under each metric; validate methodology before relying on any number.</span>
          </span>
          <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium">
            <Link href="/backtest" className="inline-flex items-center gap-1 text-blue-700 hover:underline">Open in-app Backtest <ExternalLink className="h-3 w-3" aria-hidden="true" /></Link>
            <Link href="/docs/backtesting-engine" className="text-blue-700 hover:underline">Backtesting docs</Link>
            <Link href="/strategy-factory/docs" className="text-blue-700 hover:underline">Marketing docs</Link>
          </div>
        </div>

        <BoundaryBanner compact className="mb-8" />

        <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {metrics.map((m, i) => (
            <motion.div key={m.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
              className="bg-white border border-gray-100 rounded-xl p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-900">{m.label}</span>
                <span className="text-sm font-bold text-green-700 font-mono">{m.target}</span>
              </div>
              <p className="text-sm text-gray-500">{m.description}</p>
            </motion.div>
          ))}
        </div>
        <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-600">
          <span className="font-medium text-gray-900">Limitations:</span> benchmark targets are general guidelines and not guarantees. Synthetic results do not predict live profitability; execution realism depends on configured costs and available data.
        </div>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
