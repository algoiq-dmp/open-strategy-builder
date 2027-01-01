"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  Building2,
  Bot,
  FileText,
  History,
  Rocket,
  Shield,
  TrendingUp,
} from "lucide-react";

/**
 * Capability strip for the public Strategy Factory page.
 *
 * Previously this animated invented counts (`Math.random()` +100…600) as if
 * they were platform metrics. It now lists real capabilities only — no fake
 * numbers, no synthetic telemetry.
 */
interface Capability {
  label: string;
  detail: string;
  icon: React.ElementType;
  color: string;
}

const capabilities: Capability[] = [
  {
    label: "Strategy Bank",
    detail: "Every saved strategy definition stays versioned and editable",
    icon: FileText,
    color: "text-blue-600",
  },
  {
    label: "AI Strategy Builder",
    detail: "Conversational drafting with approval; requires a configured LLM provider",
    icon: Bot,
    color: "text-violet-600",
  },
  {
    label: "Validation & Testing",
    detail: "Health, safety and release gates recorded against the saved configuration",
    icon: History,
    color: "text-amber-600",
  },
  {
    label: "Kuber Alpha Handoff",
    detail: "Canonical definitions are prepared and imported — import never activates",
    icon: Rocket,
    color: "text-rose-600",
  },
  {
    label: "Risk Governance",
    detail: "Seven mandatory go-live fields validated with maker-checker approval",
    icon: Shield,
    color: "text-teal-600",
  },
  {
    label: "Backtesting",
    detail: "Deterministic synthetic-path design aid, clearly labelled as not historical data",
    icon: TrendingUp,
    color: "text-emerald-600",
  },
  {
    label: "External Sources",
    detail: "Configuration-only provider registry; runtime signals are handled by Kuber Alpha",
    icon: Building2,
    color: "text-indigo-600",
  },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.08 },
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

export function AnimatedKpis() {
  return (
    <section
      className="relative bg-white py-16 sm:py-20 lg:py-16 2xl:py-24"
      aria-label="Platform capabilities"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-80px" }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {capabilities.map((cap) => {
            const Icon = cap.icon;
            return (
              <motion.div
                key={cap.label}
                variants={cardVariants}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gray-50">
                  <Icon className={cn("h-5 w-5", cap.color)} aria-hidden="true" />
                </div>
                <p className="text-base font-semibold text-gray-900">
                  {cap.label}
                </p>
                <p className="mt-1 text-sm leading-6 text-gray-600">
                  {cap.detail}
                </p>
              </motion.div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}
