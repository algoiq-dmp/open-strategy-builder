"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { strategyGuidelines, commonMistakes } from "@/data/strategy-factory/guidelines";
import type { GuidelineSection } from "@/data/strategy-factory/guidelines";
import {
  BookOpen,
  ChevronDown,
  Shield,
  Target,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Zap,
  BarChart3,
  GitBranch,
  Lightbulb,
} from "lucide-react";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
const typeStyles: Record<string, { icon: typeof CheckCircle2; color: string; label: string }> = {
  must: { icon: Shield, color: "text-red-600 bg-red-50 border-red-200", label: "REQUIRED" },
  should: { icon: CheckCircle2, color: "text-green-600 bg-green-50 border-green-200", label: "RECOMMENDED" },
  avoid: { icon: XCircle, color: "text-orange-600 bg-orange-50 border-orange-200", label: "AVOID" },
  info: { icon: Lightbulb, color: "text-blue-600 bg-blue-50 border-blue-200", label: "INFO" },
};

export default function GuidelinesPage() {
  const [expandedSection, setExpandedSection] = useState<string | null>("design-principles");
  const [expandedMistakes, setExpandedMistakes] = useState(false);

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
        <div className="mb-12">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600">
              <BookOpen className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Strategy Creation Guidelines</h1>
              <p className="text-gray-500 text-sm">Institutional-grade standards for building algorithmic trading strategies</p>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {strategyGuidelines.map((section) => {
            const isExpanded = expandedSection === section.id;
            return (
              <div key={section.id} className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
                <button
                  onClick={() => setExpandedSection(isExpanded ? null : section.id)}
                  className="w-full px-6 py-5 text-left flex items-center justify-between hover:bg-gray-50 transition-colors"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">{section.title}</h2>
                    <p className="text-base text-gray-600 mt-1">{section.description}</p>
                  </div>
                  <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </button>
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="px-6 pb-6 space-y-4 border-t border-gray-50 pt-4">
                        {section.rules.map((rule) => {
                          const style = typeStyles[rule.type];
                          const Icon = style.icon;
                          return (
                            <div key={rule.id} className={`p-4 rounded-xl border ${style.color}`}>
                              <div className="flex items-start gap-3">
                                <Icon className="w-5 h-5 mt-0.5 shrink-0" />
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white/50">{style.label}</span>
                                    <h3 className="font-semibold text-gray-900">{rule.title}</h3>
                                  </div>
                                  <p className="text-sm text-gray-700 mb-2">{rule.description}</p>
                                  <p className="text-sm text-gray-500 leading-relaxed">{rule.detail}</p>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}

          {/* Common Mistakes */}
          <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
            <button
              onClick={() => setExpandedMistakes(!expandedMistakes)}
              className="w-full px-6 py-5 text-left flex items-center justify-between hover:bg-gray-50 transition-colors"
            >
              <div>
                <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                  Common Mistakes to Avoid
                </h2>
                <p className="text-base text-gray-600 mt-1">7 critical errors that cause strategies to fail in live trading</p>
              </div>
              <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${expandedMistakes ? "rotate-180" : ""}`} />
            </button>
            <AnimatePresence>
              {expandedMistakes && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="px-6 pb-6 space-y-4 border-t border-gray-50 pt-4">
                    {commonMistakes.map((cm) => (
                      <div key={cm.id} className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                        <h3 className="font-semibold text-gray-900 mb-1 flex items-center gap-2">
                          <XCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                          {cm.title}
                        </h3>
                        <p className="text-sm text-gray-700 mb-2"><strong>Problem:</strong> {cm.problem}</p>
                        <p className="text-sm text-green-700"><strong>Solution:</strong> {cm.solution}</p>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
