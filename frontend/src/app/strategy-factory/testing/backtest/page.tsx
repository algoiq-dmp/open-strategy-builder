"use client";

import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { motion } from "framer-motion";
import { BarChart3, TrendingUp, Target, Activity } from "lucide-react";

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
      <main className="max-w-4xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Historical Backtesting</h1>
        <p className="text-gray-600 mb-8">Minimum 2 years of historical data across multiple market regimes</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
          {metrics.map((m, i) => (
            <motion.div key={m.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
              className="bg-white border border-gray-100 rounded-xl p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-900">{m.label}</span>
                <span className="text-sm font-bold text-green-700 font-mono">{m.target}</span>
              </div>
              <p className="text-xs text-gray-500">{m.description}</p>
            </motion.div>
          ))}
        </div>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
