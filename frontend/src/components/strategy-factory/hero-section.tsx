"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Zap,
  Bot,
  BookOpen,
  Code2,
  GraduationCap,
  MessageSquare,
} from "lucide-react";

interface WorkflowStep {
  label: string;
  color: string;
}

const workflowSteps: WorkflowStep[] = [
  { label: "Market Data", color: "bg-emerald-500" },
  { label: "Strategy Factory", color: "bg-blue-600" },
  { label: "AI Builder", color: "bg-violet-500" },
  { label: "Backtesting", color: "bg-amber-500" },
  { label: "Optimisation", color: "bg-orange-500" },
  { label: "Kuber Alpha Validation", color: "bg-cyan-500" },
  { label: "DXCC", color: "bg-rose-500" },
  { label: "Kuber Alpha", color: "bg-indigo-500" },
  { label: "Vega OMS", color: "bg-teal-500" },
  { label: "Broker", color: "bg-green-600" },
];

const particlePositions = [
  { top: "10%", left: "5%", size: 6, delay: 0, duration: 4 },
  { top: "20%", left: "85%", size: 4, delay: 0.8, duration: 5 },
  { top: "65%", left: "10%", size: 5, delay: 1.6, duration: 3.5 },
  { top: "80%", left: "92%", size: 7, delay: 0.4, duration: 4.5 },
  { top: "40%", left: "75%", size: 3, delay: 2, duration: 6 },
  { top: "15%", left: "45%", size: 5, delay: 1.2, duration: 5.5 },
  { top: "70%", left: "30%", size: 4, delay: 0.6, duration: 4 },
  { top: "50%", left: "95%", size: 6, delay: 1.8, duration: 3 },
];

const primaryCtas = [
  { label: "Sign in", href: "/login", icon: ArrowRight, primary: true },
  { label: "Build Strategy", href: "/builder?new=1", icon: Zap, primary: false },
  { label: "Documentation", href: "/strategy-factory/docs", icon: BookOpen, primary: false },
];

const secondaryCtas = [
  { label: "Architecture", href: "/strategy-factory/architecture", icon: Code2 },
  { label: "APIs", href: "/strategy-factory/api", icon: Code2 },
  { label: "Strategy Academy", href: "/strategy-factory/docs", icon: GraduationCap },
  { label: "Ask Strategy Factory AI", href: "/strategy-factory#ask-ai", icon: MessageSquare },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1, delayChildren: 0.2 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 200, damping: 25 },
  },
};

const floatVariants = {
  animate: (i: number) => ({
    y: [0, -10, 0],
    opacity: [0, 0.6, 0],
    transition: {
      y: { duration: 4 + (i % 3), repeat: Infinity, ease: "easeInOut" },
      opacity: { duration: 4 + (i % 3), repeat: Infinity, ease: "easeInOut" },
    },
  }),
};

function WorkflowBox({
  step,
  index,
}: {
  step: WorkflowStep;
  index: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -20, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ delay: 0.5 + index * 0.12, type: "spring", stiffness: 200, damping: 22 }}
      whileHover={{ scale: 1.05, y: -2 }}
      className="flex items-center gap-3"
    >
      <div className="flex items-center gap-2 flex-shrink-0">
        <div className={`h-2.5 w-2.5 rounded-full ${step.color} shadow-md shadow-current/25`} />
        <span className="text-sm font-medium text-gray-700 whitespace-nowrap">{step.label}</span>
      </div>
      {index < workflowSteps.length - 1 && (
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: 32 }}
          transition={{ delay: 0.7 + index * 0.12, duration: 0.4, ease: "easeOut" }}
          className="h-px bg-gray-300 flex-shrink-0"
        />
      )}
    </motion.div>
  );
}

export function HeroSection() {
  return (
    <section
      id="home"
      className="relative min-h-screen flex items-center overflow-hidden bg-white pt-16"
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(59,130,246,0.04) 0%, transparent 60%), radial-gradient(ellipse 40% 50% at 100% 50%, rgba(139,92,246,0.03) 0%, transparent 60%), radial-gradient(ellipse 40% 50% at 0% 50%, rgba(16,185,129,0.03) 0%, transparent 60%)",
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.025]"
        style={{
          backgroundImage:
            "radial-gradient(circle, #94a3b8 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />

      {particlePositions.map((p, i) => (
        <motion.div
          key={i}
          custom={i}
          variants={floatVariants}
          animate="animate"
          className="absolute rounded-full bg-blue-400/15 pointer-events-none"
          style={{
            top: p.top,
            left: p.left,
            width: p.size * 4,
            height: p.size * 4,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}

      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 lg:py-16 2xl:py-24">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-8"
          >
            <motion.div variants={itemVariants} className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-medium text-blue-700">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                Part of the Algo IQ Ecosystem
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-gray-900">
                Strategy{" "}
                <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent">
                  Factory
                </span>
              </h1>
              <p className="text-lg sm:text-xl text-gray-500 font-medium max-w-lg">
                Enterprise AI Strategy Builder, Backtesting &amp; Deployment
                Platform
              </p>
            </motion.div>

            <motion.p
              variants={itemVariants}
              className="text-base text-gray-500 leading-relaxed max-w-lg"
            >
              Design, backtest, optimise, and deploy algorithmic trading
              strategies at institutional scale. Powered by AI, validated by
              DXCC, and executed through Kuber Alpha &amp; Vega OMS.
            </motion.p>

            <motion.div
              variants={itemVariants}
              className="flex flex-wrap gap-3"
            >
              {primaryCtas.map((cta) => (
                <a
                  key={cta.label}
                  href={cta.href}
                  className={
                    cta.primary
                      ? "inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-blue-700 hover:shadow-lg active:scale-[0.98] transition-all duration-200"
                      : "inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50 hover:border-gray-400 active:scale-[0.98] transition-all duration-200"
                  }
                >
                  {cta.label}
                  <cta.icon className="h-4 w-4" />
                </a>
              ))}
            </motion.div>

            <motion.div
              variants={itemVariants}
              className="flex flex-wrap gap-x-6 gap-y-2"
            >
              {secondaryCtas.map((cta) => (
                <a
                  key={cta.label}
                  href={cta.href}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors duration-200"
                >
                  <cta.icon className="h-3.5 w-3.5" />
                  {cta.label}
                </a>
              ))}
            </motion.div>

            <motion.div
              variants={itemVariants}
              className="flex items-center gap-6 pt-2"
            >
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-8 w-8 rounded-full border-2 border-white bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-xs font-bold text-white shadow-sm"
                    >
                      {String.fromCharCode(65 + i)}
                    </div>
                  ))}
                  <div className="h-8 w-8 rounded-full border-2 border-white bg-gray-100 flex items-center justify-center text-sm font-medium text-gray-500 shadow-sm">
                    +2K
                  </div>
                </div>
                <span className="text-xs text-gray-400">
                  Trusted by 2,000+ traders
                </span>
              </div>
            </motion.div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.3, type: "spring", stiffness: 150, damping: 25 }}
            className="relative"
          >
            <div className="relative rounded-2xl border border-gray-200 bg-white/70 backdrop-blur-sm shadow-xl shadow-gray-200/50 p-6 sm:p-8">
              <div className="flex items-center gap-2 mb-6">
                <Bot className="h-5 w-5 text-blue-600" />
                <span className="text-sm font-semibold text-gray-700">
                  Strategy Workflow
                </span>
              </div>
              <div className="space-y-4">
                {workflowSteps.map((step, i) => (
                  <WorkflowBox key={step.label} step={step} index={i} />
                ))}
              </div>
              <div className="absolute -bottom-3 -right-3 h-16 w-16 rounded-full bg-gradient-to-br from-blue-500 to-violet-500 opacity-10 blur-xl" />
              <div className="absolute -top-3 -left-3 h-16 w-16 rounded-full bg-gradient-to-br from-emerald-400 to-cyan-400 opacity-10 blur-xl" />
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
