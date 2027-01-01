"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  Infinity,
  Bot,
  History,
  FileText,
  Rocket,
  TrendingUp,
  Building2,
  Shield,
} from "lucide-react";

interface KpiData {
  label: string;
  suffix: string;
  icon: React.ElementType;
  color: string;
}

const kpiData: KpiData[] = [
  { label: "Unlimited Strategies", suffix: "∞", icon: Infinity, color: "text-blue-600" },
  { label: "AI Strategy Builder", suffix: "", icon: Bot, color: "text-violet-600" },
  { label: "Historical Backtesting", suffix: "", icon: History, color: "text-amber-600" },
  { label: "Paper Trading", suffix: "", icon: FileText, color: "text-cyan-600" },
  { label: "Live Deployment", suffix: "", icon: Rocket, color: "text-rose-600" },
  { label: "Portfolio Optimisation", suffix: "", icon: TrendingUp, color: "text-emerald-600" },
  { label: "Multi-Broker Support", suffix: "", icon: Building2, color: "text-indigo-600" },
  { label: "Enterprise Ready", suffix: "", icon: Shield, color: "text-teal-600" },
];

function AnimatedCounter({
  target,
  suffix,
}: {
  target: number;
  suffix: string;
}) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !hasAnimated.current) {
          hasAnimated.current = true;
          const step = Math.max(1, Math.floor(target / 40));
          let current = 0;
          const timer = setInterval(() => {
            current += step;
            if (current >= target) {
              current = target;
              clearInterval(timer);
            }
            setCount(current);
          }, 30);
        }
      },
      { threshold: 0.3 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [target]);

  return (
    <span ref={ref} className="text-3xl font-extrabold tracking-tight text-gray-900 tabular-nums">
      {suffix === "∞" ? suffix : count}
      {suffix !== "∞" ? "+" : ""}
    </span>
  );
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 24, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring", stiffness: 200, damping: 25 },
  },
};

const hoverGlowVariants = {
  rest: {
    boxShadow: "0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.02)",
  },
  hover: {
    boxShadow: "0 0 24px rgba(59,130,246,0.12), 0 4px 16px rgba(0,0,0,0.06)",
    y: -3,
  },
};

export function AnimatedKpis() {
  return (
    <section className="relative bg-white py-16 sm:py-20 lg:py-16 2xl:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-80px" }}
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5"
        >
          {kpiData.map((kpi) => (
            <motion.div
              key={kpi.label}
              variants={cardVariants}
              initial="rest"
              whileHover="hover"
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="group relative overflow-hidden rounded-xl border border-gray-100 bg-white p-5 sm:p-6 cursor-default"
            >
              <div className="absolute -right-4 -top-4 h-16 w-16 rounded-full opacity-5 group-hover:opacity-10 transition-opacity duration-300"
                style={{ backgroundColor: kpi.color.replace("text-", "") }}
              />
              <div className={cn("mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gray-50 group-hover:scale-110 transition-transform duration-300")}>
                <kpi.icon className={cn("h-5 w-5", kpi.color)} />
              </div>
              <AnimatedCounter
                target={kpi.suffix === "∞" ? 0 : Math.floor(Math.random() * 500) + 100}
                suffix={kpi.suffix}
              />
              <p className="mt-1.5 text-sm font-medium text-gray-600 leading-tight">
                {kpi.label}
              </p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
