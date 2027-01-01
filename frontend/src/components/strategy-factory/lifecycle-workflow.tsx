"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface LifecycleStep {
  id: string;
  label: string;
  phase: "ideation" | "development" | "validation" | "deployment" | "trading";
}

const lifecycleSteps: LifecycleStep[] = [
  { id: "idea", label: "Idea", phase: "ideation" },
  { id: "ai-builder", label: "AI Strategy Builder", phase: "ideation" },
  { id: "rule-builder", label: "Rule Builder", phase: "development" },
  { id: "indicators", label: "Indicator Selection", phase: "development" },
  { id: "risk-rules", label: "Risk Rules", phase: "development" },
  { id: "backtesting", label: "Backtesting", phase: "validation" },
  { id: "optimisation", label: "Optimisation", phase: "validation" },
  { id: "walk-forward", label: "Walk Forward", phase: "validation" },
  { id: "paper-trading", label: "Kuber Alpha Validation", phase: "validation" },
  { id: "dxcc", label: "DXCC Validation", phase: "deployment" },
  { id: "kuber-alpha", label: "Kuber Alpha Allocation", phase: "deployment" },
  { id: "vega-oms", label: "Vega OMS", phase: "deployment" },
  { id: "broker", label: "Broker", phase: "trading" },
  { id: "live-trading", label: "Live Trading", phase: "trading" },
];

const phaseColors: Record<string, string> = {
  ideation: "bg-violet-400",
  development: "bg-blue-500",
  validation: "bg-amber-500",
  deployment: "bg-emerald-500",
  trading: "bg-rose-500",
};

const phaseBgColors: Record<string, string> = {
  ideation: "bg-violet-50 border-violet-200",
  development: "bg-blue-50 border-blue-200",
  validation: "bg-amber-50 border-amber-200",
  deployment: "bg-emerald-50 border-emerald-200",
  trading: "bg-rose-50 border-rose-200",
};

const phaseTextColors: Record<string, string> = {
  ideation: "text-violet-700",
  development: "text-blue-700",
  validation: "text-amber-700",
  deployment: "text-emerald-700",
  trading: "text-rose-700",
};

const nodeVariants = {
  hidden: { opacity: 0, y: 16, scale: 0.95 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { delay: i * 0.08, type: "spring", stiffness: 200, damping: 25 },
  }),
};

const dotVariants = {
  hidden: { scale: 0 },
  visible: (i: number) => ({
    scale: [0, 1.3, 1],
    transition: { delay: i * 0.08 + 0.1, duration: 0.4, type: "spring", stiffness: 300, damping: 20 },
  }),
};

const lineVariants = {
  hidden: { height: 0 },
  visible: (i: number) => ({
    height: 32,
    transition: { delay: i * 0.08 + 0.15, duration: 0.3, ease: "easeOut" },
  }),
};

function PhaseLabel({ phase }: { phase: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        phaseBgColors[phase],
        phaseTextColors[phase]
      )}
    >
      {phase.charAt(0).toUpperCase() + phase.slice(1)}
    </span>
  );
}

export function LifecycleWorkflow() {
  return (
    <section id="architecture" className="relative bg-white py-16 sm:py-20 lg:py-16 2xl:py-24 overflow-hidden">
      <div className="absolute inset-0 pointer-events-none opacity-[0.02]"
        style={{
          backgroundImage: "radial-gradient(circle, #64748b 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
          className="text-center mb-12 sm:mb-16"
        >
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900">
            Strategy Lifecycle
          </h2>
          <p className="mt-3 text-lg text-gray-500 max-w-2xl mx-auto">
            From ideation to live trading — a structured pipeline for professional
            strategy development and deployment.
          </p>
        </motion.div>

        <div className="relative flex justify-center">
          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-gray-200 -translate-x-1/2"
            style={{ maskImage: "linear-gradient(to bottom, transparent 0%, black 5%, black 95%, transparent 100%)" }}
          />

          <div className="relative space-y-0">
            {lifecycleSteps.map((step, i) => (
              <motion.div
                key={step.id}
                custom={i}
                variants={nodeVariants}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: "-30px" }}
                className={cn(
                  "relative flex items-center gap-4",
                  i % 2 === 0 ? "flex-row" : "flex-row-reverse"
                )}
              >
                <div
                  className={cn(
                    "w-[44%] flex",
                    i % 2 === 0 ? "justify-end pr-8" : "justify-start pl-8"
                  )}
                >
                  <div
                    className={cn(
                      "rounded-xl border bg-white px-4 py-3 shadow-sm hover:shadow-md transition-shadow duration-200 max-w-[220px]",
                      phaseBgColors[step.phase]?.split(" ")[0] || "bg-gray-50"
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <PhaseLabel phase={step.phase} />
                    </div>
                    <span className="text-sm font-semibold text-gray-800">
                      {step.label}
                    </span>
                  </div>
                </div>

                <div className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center">
                  <motion.div
                    custom={i}
                    variants={dotVariants}
                    initial="hidden"
                    whileInView="visible"
                    viewport={{ once: true }}
                    className={cn(
                      "relative z-10 h-5 w-5 rounded-full border-4 border-white shadow-sm",
                      phaseColors[step.phase]
                    )}
                  >
                    <motion.div
                      animate={{ scale: [1, 1.6, 1], opacity: [0.6, 0, 0.6] }}
                      transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                      className={cn(
                        "absolute inset-0 rounded-full",
                        phaseColors[step.phase]
                      )}
                    />
                  </motion.div>

                  {i < lifecycleSteps.length - 1 && (
                    <motion.div
                      custom={i}
                      variants={lineVariants}
                      initial="hidden"
                      whileInView="visible"
                      viewport={{ once: true }}
                      className="w-px bg-gradient-to-b from-gray-300 to-gray-200"
                      style={{ height: 32 }}
                    />
                  )}
                </div>

                <div className="w-[44%]" />
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
