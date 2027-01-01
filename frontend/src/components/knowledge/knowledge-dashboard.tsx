"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  LibraryBig, Lightbulb, BookMarked, ClipboardList, BookOpen, AlertTriangle,
  Shield, Zap, Code2, Database, Lock, ArrowRight, Search, TrendingUp
} from "lucide-react";
import type { KnowledgeEntry } from "@/lib/strategy-compiler-engine/types";

interface KnowledgeDashboardProps {
  entries: KnowledgeEntry[];
  onSelect: (entry: KnowledgeEntry) => void;
  onSearchFocus: () => void;
}

interface CategoryInfo {
  key: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  bgColor: string;
  count: number;
}

const categoryMeta: Record<string, { label: string; icon: React.ReactNode; color: string; bgColor: string }> = {
  STRATEGY: { label: "Strategy Reference", icon: <Lightbulb className="h-5 w-5" />, color: "text-primary", bgColor: "bg-primary/5" },
  ARCHITECTURE: { label: "Architecture & System", icon: <LibraryBig className="h-5 w-5" />, color: "text-cyan-400", bgColor: "bg-cyan-500/5" },
  PATTERN: { label: "Patterns & Workflows", icon: <BookMarked className="h-5 w-5" />, color: "text-purple-400", bgColor: "bg-purple-500/5" },
  RULE: { label: "Rules & Conventions", icon: <ClipboardList className="h-5 w-5" />, color: "text-market-bullish", bgColor: "bg-market-bullish/5" },
  LESSON: { label: "Lessons & Best Practices", icon: <BookOpen className="h-5 w-5" />, color: "text-accent", bgColor: "bg-accent/5" },
  TEMPLATE: { label: "Templates & Configs", icon: <BookMarked className="h-5 w-5" />, color: "text-accent", bgColor: "bg-accent/5" },
  MISTAKE: { label: "Mistakes & Pitfalls", icon: <AlertTriangle className="h-5 w-5" />, color: "text-destructive", bgColor: "bg-destructive/5" },
};

const container = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.05 },
  },
};

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 260, damping: 28 },
  },
};

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const duration = 600;
    const steps = 30;
    const increment = (value - display) / steps;
    let current = display;
    let step = 0;
    const timer = setInterval(() => {
      step++;
      current += increment;
      if (step >= steps) {
        setDisplay(value);
        clearInterval(timer);
      } else {
        setDisplay(Math.round(current));
      }
    }, duration / steps);
    return () => clearInterval(timer);
  }, [value]);
  return <span className="tabular-nums">{display}</span>;
}

export function KnowledgeDashboard({ entries, onSelect, onSearchFocus }: KnowledgeDashboardProps) {
  const categoryCounts: Record<string, number> = {};
  entries.forEach((e) => {
    categoryCounts[e.category] = (categoryCounts[e.category] || 0) + 1;
  });

  const categories: CategoryInfo[] = Object.entries(categoryMeta).map(([key, meta]) => ({
    key,
    ...meta,
    count: categoryCounts[key] || 0,
  }));

  const recentEntries = [...entries]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6);

  const getFeatured = (category: string, count: number) =>
    entries.filter((e) => e.category === category).slice(0, count);

  return (
    <motion.div
      variants={container}
      initial="hidden"
      animate="visible"
      className="flex-1 overflow-y-auto"
    >
      <div className="max-w-4xl mx-auto px-6 py-8">
        {/* Hero */}
        <motion.div variants={fadeUp} className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <motion.div
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10"
              whileHover={{ scale: 1.1, rotate: [0, -5, 5, 0] }}
              transition={{ duration: 0.4 }}
            >
              <motion.div
                animate={{ rotate: [0, 0, 0, 360] }}
                transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
              >
                <Shield className="h-5 w-5 text-primary" />
              </motion.div>
            </motion.div>
            <div>
              <motion.h1
                className="text-2xl font-bold text-foreground"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.15, duration: 0.4 }}
              >
                Strategy Factory Knowledge Base
              </motion.h1>
              <motion.p
                className="text-sm text-muted-foreground"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.25 }}
              >
                Institutional knowledge repository for option strategy engineering
              </motion.p>
            </div>
          </div>
          <motion.div
            className="h-px bg-gradient-to-r from-primary/40 via-primary/20 to-transparent mt-4"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.3, duration: 0.6 }}
            style={{ transformOrigin: "left" }}
          />
        </motion.div>

        {/* Stats row */}
        <motion.div variants={fadeUp} className="grid grid-cols-3 gap-3 mb-8">
          {[
            {
              label: "Total Documents",
              value: entries.length,
              icon: <LibraryBig className="h-4 w-4" />,
              color: "text-cyan-400",
              bg: "bg-cyan-500/5",
            },
            {
              label: "Categories",
              value: categories.filter((c) => c.count > 0).length,
              icon: <BookMarked className="h-4 w-4" />,
              color: "text-purple-400",
              bg: "bg-purple-500/5",
            },
            {
              label: "Manual Entries",
              value: entries.filter((e) => e.source === "MANUAL").length,
              icon: <Shield className="h-4 w-4" />,
              color: "text-market-bullish",
              bg: "bg-market-bullish/5",
            },
          ].map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 0.35 + i * 0.1, type: "spring", stiffness: 200, damping: 20 }}
              whileHover={{ y: -3, scale: 1.02, boxShadow: "0 4px 20px rgba(var(--primary), 0.06)" }}
              whileTap={{ scale: 0.98 }}
              className={cn("rounded-lg border border-border/40 p-4 transition-shadow", stat.bg)}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className={cn("text-muted-foreground/80 group-hover:text-current transition-colors", stat.color)}>
                  {stat.icon}
                </span>
                <span className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                  {stat.label}
                </span>
              </div>
              <span className="text-2xl font-bold text-foreground tabular-nums">
                <AnimatedNumber value={stat.value} />
              </span>
            </motion.div>
          ))}
        </motion.div>

        {/* Quick search prompt */}
        <motion.button
          variants={fadeUp}
          onClick={onSearchFocus}
          whileHover={{
            scale: 1.01,
            borderColor: "rgba(var(--primary), 0.3)",
            backgroundColor: "rgba(var(--primary), 0.02)",
          }}
          whileTap={{ scale: 0.98 }}
          className="w-full rounded-lg border border-dashed border-border/50 bg-muted/10 p-4 mb-8 flex items-center justify-center gap-2 text-sm text-muted-foreground transition-all group"
        >
          <motion.span
            animate={{ x: [0, 4, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
          >
            <Search className="h-4 w-4 group-hover:text-primary transition-colors" />
          </motion.span>
          <span>Search all {entries.length} documents...</span>
          <motion.kbd
            whileHover={{ scale: 1.1 }}
            className="hidden sm:inline-flex items-center rounded border border-border/50 px-1.5 py-0.5 text-xs text-muted-foreground font-mono"
          >
            Ctrl+K
          </motion.kbd>
        </motion.button>

        {/* Category cards */}
        <motion.div variants={fadeUp} className="mb-8">
          <h2 className="text-sm font-semibold text-foreground mb-3">Browse by Category</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {categories.map((cat, i) => (
              <motion.button
                key={cat.key}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.5 + i * 0.05, type: "spring", stiffness: 300, damping: 22 }}
                whileHover={cat.count > 0 ? { y: -4, scale: 1.03, borderColor: "rgba(var(--primary), 0.3)" } : {}}
                whileTap={cat.count > 0 ? { scale: 0.96 } : {}}
                onClick={() => {
                  const first = entries.find((e) => e.category === cat.key);
                  if (first) onSelect(first);
                }}
                disabled={cat.count === 0}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-lg border border-border/40 p-4 text-center transition-all",
                  cat.count > 0
                    ? `${cat.bgColor} cursor-pointer`
                    : "opacity-30 cursor-default"
                )}
              >
                <motion.span
                  className={cn(cat.count > 0 ? cat.color : "text-muted-foreground/30")}
                  whileHover={cat.count > 0 ? { rotate: [0, -5, 5, 0] } : {}}
                  transition={{ duration: 0.3 }}
                >
                  {cat.icon}
                </motion.span>
                <div>
                  <div className="text-sm font-medium text-foreground">{cat.label}</div>
                  <div className="text-xs text-muted-foreground">{cat.count} entries</div>
                </div>
              </motion.button>
            ))}
          </div>
        </motion.div>

        {/* Featured: Architecture */}
        <SectionPreview
          title="System Architecture"
          icon={<LibraryBig className="h-4 w-4" />}
          color="text-cyan-400"
          entries={getFeatured("ARCHITECTURE", 4)}
          onSelect={onSelect}
        />

        {/* Featured: Strategies */}
        <SectionPreview
          title="Strategy Reference"
          icon={<Lightbulb className="h-4 w-4" />}
          color="text-primary"
          entries={getFeatured("STRATEGY", 4)}
          onSelect={onSelect}
        />

        {/* Featured: Rules */}
        <SectionPreview
          title="Rules & Conventions"
          icon={<ClipboardList className="h-4 w-4" />}
          color="text-market-bullish"
          entries={getFeatured("RULE", 3)}
          onSelect={onSelect}
        />

        {/* Recent entries */}
        <motion.div variants={fadeUp} className="mb-8">
          <h2 className="text-sm font-semibold text-foreground mb-3">Recently Added</h2>
          <div className="space-y-1">
            {recentEntries.map((entry, i) => (
              <motion.button
                key={entry.id}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.6 + i * 0.05, type: "spring", stiffness: 260, damping: 24 }}
                whileHover={{ x: 4, backgroundColor: "rgba(var(--muted), 0.3)" }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onSelect(entry)}
                className="w-full text-left rounded-lg px-3 py-2.5 transition-all flex items-center gap-3 group"
              >
                <motion.span
                  className="shrink-0 h-1.5 w-1.5 rounded-full bg-primary/50 group-hover:bg-primary transition-colors"
                  whileHover={{ scale: 1.5 }}
                />
                <span className="text-sm text-foreground group-hover:text-primary transition-colors truncate flex-1">
                  {entry.title}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded px-1.5 py-0.5 text-sm font-medium border",
                    entry.category === "STRATEGY" && "bg-primary/10 text-primary border-primary/20",
                    entry.category === "ARCHITECTURE" && "bg-cyan-500/10 text-cyan-500 border-cyan-500/20",
                    entry.category === "PATTERN" && "bg-purple-500/10 text-purple-500 border-purple-500/20",
                    entry.category === "RULE" && "bg-market-bullish/10 text-market-bullish border-market-bullish/20",
                    entry.category === "LESSON" && "bg-accent/10 text-accent border-accent/20",
                    entry.category === "TEMPLATE" && "bg-accent/10 text-accent border-accent/20",
                    entry.category === "MISTAKE" && "bg-destructive/10 text-destructive border-destructive/20"
                  )}
                >
                  {entry.category}
                </span>
              </motion.button>
            ))}
          </div>
        </motion.div>

        {/* Footer stats */}
        <motion.div
          variants={fadeUp}
          className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-border/30"
        >
          {[
            { icon: <Zap className="h-3.5 w-3.5" />, label: "11 Backend Modules", color: "text-accent" },
            { icon: <Code2 className="h-3.5 w-3.5" />, label: "19 Frontend Routes", color: "text-primary" },
            { icon: <Database className="h-3.5 w-3.5" />, label: "10 DB Models", color: "text-cyan-400" },
            { icon: <Lock className="h-3.5 w-3.5" />, label: "4 Role Levels", color: "text-market-bullish" },
          ].map((item, i) => (
            <motion.div
              key={item.label}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 + i * 0.06 }}
              whileHover={{ x: 4 }}
              className="flex items-center gap-2 text-xs text-muted-foreground/80 cursor-default"
            >
              <span className={cn("transition-colors", item.color)}>{item.icon}</span>
              {item.label}
            </motion.div>
          ))}
        </motion.div>
      </div>
    </motion.div>
  );
}

function SectionPreview({
  title,
  icon,
  color,
  entries,
  onSelect,
}: {
  title: string;
  icon: React.ReactNode;
  color: string;
  entries: KnowledgeEntry[];
  onSelect: (entry: KnowledgeEntry) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <motion.div
      variants={fadeUp}
      className="mb-6"
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-50px" }}
    >
      <motion.div
        className="flex items-center gap-2 mb-2"
        initial={{ opacity: 0, x: -10 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.3 }}
      >
        <motion.span
          className={color}
          whileHover={{ rotate: 15, scale: 1.15 }}
          transition={{ type: "spring", stiffness: 400 }}
        >
          {icon}
        </motion.span>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </motion.div>
      <div className="grid gap-2 sm:grid-cols-2">
        {entries.map((entry, i) => (
          <motion.button
            key={entry.id}
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.06, type: "spring", stiffness: 260, damping: 24 }}
            whileHover={{ y: -3, borderColor: "rgba(var(--primary), 0.25)", boxShadow: "0 2px 12px rgba(var(--primary), 0.04)" }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onSelect(entry)}
            className="text-left rounded-lg border border-border/40 bg-card/30 p-3 transition-all group"
          >
            <h3 className="text-sm font-medium text-foreground group-hover:text-primary transition-colors mb-1 truncate">
              {entry.title}
            </h3>
            <p className="text-xs text-muted-foreground line-clamp-2">{entry.content}</p>
            {entry.tags && entry.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {entry.tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-muted/40 px-1.5 py-0.5 text-xs text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))}
                {entry.tags.length > 3 && (
                  <span className="text-xs text-muted-foreground/80">+{entry.tags.length - 3}</span>
                )}
              </div>
            )}
          </motion.button>
        ))}
      </div>
      <motion.button
        whileHover={{ x: 4, color: "rgb(var(--primary))" }}
        whileTap={{ scale: 0.97 }}
        onClick={() => {
          const rest = entries[0];
          if (rest) onSelect(rest);
        }}
        className="mt-2 text-xs text-muted-foreground transition-colors inline-flex items-center gap-1"
      >
        View all in {title}{" "}
        <motion.span
          animate={{ x: [0, 3, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
        >
          <ArrowRight className="h-3 w-3" />
        </motion.span>
      </motion.button>
    </motion.div>
  );
}
