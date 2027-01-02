"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
import { CopyTextButton } from "@/components/strategy-factory/copy-button";
import { Printer, ChevronRight } from "lucide-react";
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
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["design-principles"]));
  const [expandedMistakes, setExpandedMistakes] = useState(false);

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const expandAll = () => {
    setExpandedSections(new Set(strategyGuidelines.map((s) => s.id)));
    setExpandedMistakes(true);
  };
  const collapseAll = () => {
    setExpandedSections(new Set());
    setExpandedMistakes(false);
  };
  const checklistText = [
    ...strategyGuidelines.flatMap((section) => [
      `${section.title}`,
      ...section.rules.map((rule) => `- [${rule.type.toUpperCase()}] ${rule.title}: ${rule.description}`),
    ]),
    "Common mistakes to avoid",
    ...commonMistakes.map((cm) => `- ${cm.title}: ${cm.problem} -> ${cm.solution}`),
  ].join("\n");

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="mb-8">
          <div className="mb-3 flex items-center gap-3">
            <div className="rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 p-2">
              <BookOpen className="h-6 w-6 text-white" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Strategy Creation Guidelines</h1>
              <p className="text-sm text-gray-500">Institutional-grade standards for building algorithmic trading strategies · updated 02 Jan 2027</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="guidelines-actions">
            <button type="button" onClick={expandAll} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">Expand all</button>
            <button type="button" onClick={collapseAll} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">Collapse all</button>
            <CopyTextButton text={checklistText} label="Copy checklist" ariaLabel="Copy guidelines checklist" />
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
              <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print / PDF
            </button>
            <Link href="/builder?new=1" className="ml-auto inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
              Apply in Builder <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <BoundaryBanner compact className="mt-4" />
        </div>

        <nav aria-label="Guideline sections" className="sticky top-16 z-20 mb-6 flex gap-1 overflow-x-auto rounded-xl border border-gray-200 bg-white/95 p-2 backdrop-blur">
          {strategyGuidelines.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={() => setExpandedSections((prev) => new Set(prev).add(section.id))}
              className="shrink-0 rounded-md px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-blue-50 hover:text-blue-700"
            >
              {section.title}
            </a>
          ))}
          <a href="#common-mistakes" className="shrink-0 rounded-md px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50">Common mistakes</a>
        </nav>

        <div className="space-y-6">
          {strategyGuidelines.map((section) => {
            const isExpanded = expandedSections.has(section.id);
            return (
              <div key={section.id} id={section.id} className="scroll-mt-32 overflow-hidden rounded-2xl border border-gray-100 bg-white">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between px-6 py-5 text-left transition-colors hover:bg-gray-50"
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
          <div id="common-mistakes" className="scroll-mt-32 overflow-hidden rounded-2xl border border-gray-100 bg-white">
            <button
              type="button"
              onClick={() => setExpandedMistakes(!expandedMistakes)}
              aria-expanded={expandedMistakes}
              className="flex w-full items-center justify-between px-6 py-5 text-left transition-colors hover:bg-gray-50"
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

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-600">
          <span>Apply these guidelines in the 10-step Builder or review them against a saved strategy in the Strategy Bank.</span>
          <div className="flex flex-wrap gap-3">
            <Link href="/builder?new=1" className="font-medium text-blue-600 hover:underline">Open Builder</Link>
            <Link href="/strategies" className="font-medium text-blue-600 hover:underline">Strategy Bank</Link>
            <Link href="/strategy-factory/troubleshooting" className="text-gray-600 hover:text-gray-900">Troubleshooting</Link>
          </div>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}
