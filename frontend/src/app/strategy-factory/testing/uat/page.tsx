"use client";

import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { motion } from "framer-motion";
import { Target } from "lucide-react";

const scenarios = [
  "Bullish market (uptrend)", "Bearish market (downtrend)", "Sideways consolidation",
  "Gap up opening", "Gap down opening", "Volatility expansion (VIX spike)",
  "Volatility crush (post-event)", "Expiry day", "Monthly expiry",
  "Holiday session", "Half session (e.g., Saturday)", "Circuit / trading halt",
  "Illiquid option strike", "Wide bid-ask spread", "High slippage environment",
];

export default function ScenarioPage() {
  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-4xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Scenario Testing</h1>
        <p className="text-gray-600 mb-8">15 market scenarios — strategy must survive all conditions</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {scenarios.map((s, i) => (
            <motion.div key={s} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
              className="flex items-center gap-3 bg-white border border-gray-100 rounded-xl p-4">
              <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-xs font-bold shrink-0">{i + 1}</span>
              <span className="text-sm text-gray-700">{s}</span>
            </motion.div>
          ))}
        </div>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
