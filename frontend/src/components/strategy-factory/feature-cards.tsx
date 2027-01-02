"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { strategyFeatures, type StrategyFeature } from "@/data/strategy-factory/features";
import {
  Bot,
  GitBranch,
  BarChart3,
  LogIn,
  LogOut,
  Scale,
  Layers,
  History,
  TrendingUp,
  FileText,
  Zap,
  Rocket,
  Database,
  FileSpreadsheet,
  ChevronDown,
} from "lucide-react";

const iconMap: Record<string, React.ElementType> = {
  Bot,
  GitBranch,
  BarChart3,
  LogIn,
  LogOut,
  Scale,
  Layers,
  History,
  TrendingUp,
  FileText,
  Zap,
  Rocket,
  Database,
  FileSpreadsheet,
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.07, delayChildren: 0.1 },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 200, damping: 25 },
  },
};

const expandVariants = {
  collapsed: { height: 0, opacity: 0 },
  expanded: {
    height: "auto",
    opacity: 1,
    transition: { duration: 0.3, ease: "easeInOut" },
  },
};

function FeatureCard({ feature }: { feature: StrategyFeature }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = iconMap[feature.icon] || Bot;

  return (
    <motion.div
      variants={cardVariants}
      layout
      className={cn(
        "group rounded-xl border border-gray-100 bg-white transition-all duration-300",
        expanded ? "shadow-lg shadow-gray-200/50 ring-1 ring-blue-100" : "shadow-sm hover:shadow-md hover:border-gray-200"
      )}
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className={cn(
              "flex-shrink-0 inline-flex h-11 w-11 items-center justify-center rounded-xl transition-colors duration-300",
              expanded ? "bg-blue-50" : "bg-gray-50 group-hover:bg-blue-50/50"
            )}>
              <Icon className={cn(
                "h-5 w-5 transition-colors duration-300",
                expanded ? "text-blue-600" : "text-gray-500 group-hover:text-blue-500"
              )} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-gray-900">
                {feature.name}
              </h3>
              <p className="mt-1 text-base text-gray-600 leading-relaxed">
                {feature.description}
              </p>
            </div>
          </div>
          <motion.div
            animate={{ rotate: expanded ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className="flex-shrink-0 mt-1"
          >
            <ChevronDown className="h-5 w-5 text-gray-400" />
          </motion.div>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            variants={expandVariants}
            initial="collapsed"
            animate="expanded"
            exit="collapsed"
            className="overflow-hidden"
          >
            <div className="px-6 pb-6 space-y-5 border-t border-gray-100 pt-5">
              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                    Purpose
                  </h4>
                  <p className="text-base text-gray-600">{feature.purpose}</p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                    Business Value
                  </h4>
                  <p className="text-base text-gray-600">{feature.businessValue}</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                    Inputs
                  </h4>
                  <ul className="space-y-1">
                    {feature.inputs.map((input, i) => (
                      <li key={i} className="text-base text-gray-600 flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-blue-400 flex-shrink-0" />
                        {input}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                    Outputs
                  </h4>
                  <ul className="space-y-1">
                    {feature.outputs.map((output, i) => (
                      <li key={i} className="text-base text-gray-600 flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
                        {output}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                  Workflow
                </h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  {feature.workflow.map((step, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && (
                        <ChevronDown className="h-3 w-3 text-gray-300 rotate-[-90deg]" />
                      )}
                      <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-sm font-medium text-gray-600">
                        {step}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {feature.bestPractices.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                    Best Practices
                  </h4>
                  <ul className="space-y-1">
                    {feature.bestPractices.map((bp, i) => (
                      <li key={i} className="text-base text-gray-600 flex items-start gap-2">
                        <span className="text-amber-500 flex-shrink-0 mt-0.5">&#9733;</span>
                        {bp}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {feature.examples.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                    Examples
                  </h4>
                  <div className="space-y-1.5">
                    {feature.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="rounded-md bg-gray-50 border border-gray-100 px-3 py-2 text-base text-gray-600 font-mono"
                      >
                        {ex}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function FeatureCards() {
  return (
    <section id="features" className="relative bg-gray-50/50 py-16 sm:py-20 lg:py-16 2xl:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
          className="text-center mb-12 sm:mb-16"
        >
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900">
            Enterprise Strategy Platform
          </h2>
          <p className="mt-3 text-lg text-gray-500 max-w-2xl mx-auto">
            End-to-end strategy development with AI-assisted workflows, institutional-grade backtesting,
            and one-click deployment to production.
          </p>
        </motion.div>

        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-60px" }}
          className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
        >
          {strategyFeatures.map((feature) => (
            <FeatureCard key={feature.id} feature={feature} />
          ))}
        </motion.div>
      </div>
    </section>
  );
}
