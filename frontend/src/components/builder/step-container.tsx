"use client";

import React from "react";
import { motion } from "framer-motion";

export function StepContainer({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 25, mass: 0.5 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StepCard({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 25, delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
