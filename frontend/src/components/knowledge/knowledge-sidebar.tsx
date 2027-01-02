"use client";

import React, { useState } from "react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import { cn } from "@/lib/utils";
import { ChevronDown, Search, BookOpen, Lightbulb, Shield, AlertTriangle, ClipboardList, BookMarked, LibraryBig } from "lucide-react";
import type { KnowledgeEntry } from "@/lib/strategy-compiler-engine/types";

interface KnowledgeSidebarProps {
  entries: KnowledgeEntry[];
  selectedId: string | null;
  onSelect: (entry: KnowledgeEntry) => void;
  onHome: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}

interface CategoryGroup {
  name: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  entries: KnowledgeEntry[];
}

const categoryConfig: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  STRATEGY: { label: "Strategy Reference", icon: <Lightbulb className="h-4 w-4" />, color: "text-primary" },
  ARCHITECTURE: { label: "Architecture & System", icon: <LibraryBig className="h-4 w-4" />, color: "text-cyan-400" },
  PATTERN: { label: "Patterns & Workflows", icon: <BookMarked className="h-4 w-4" />, color: "text-purple-400" },
  RULE: { label: "Rules & Conventions", icon: <ClipboardList className="h-4 w-4" />, color: "text-market-bullish" },
  LESSON: { label: "Lessons & Best Practices", icon: <BookOpen className="h-4 w-4" />, color: "text-accent" },
  TEMPLATE: { label: "Templates & Configs", icon: <BookMarked className="h-4 w-4" />, color: "text-accent" },
  MISTAKE: { label: "Mistakes & Pitfalls", icon: <AlertTriangle className="h-4 w-4" />, color: "text-destructive" },
};

const categoryOrder = ["ARCHITECTURE", "STRATEGY", "PATTERN", "RULE", "TEMPLATE", "LESSON", "MISTAKE"];

const sidebarItem = {
  hidden: { opacity: 0, x: -8 },
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * 0.03, type: "spring", stiffness: 300, damping: 24 },
  }),
};

const entryItem = {
  hidden: { opacity: 0, x: -4 },
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * 0.02, type: "spring", stiffness: 400, damping: 26 },
  }),
};

export function KnowledgeSidebar({
  entries,
  selectedId,
  onSelect,
  onHome,
  searchQuery,
  onSearchChange,
  collapsed,
  onToggle,
}: KnowledgeSidebarProps) {
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(categoryOrder)
  );

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const groups: CategoryGroup[] = categoryOrder
    .map((cat) => {
      const config = categoryConfig[cat];
      if (!config) return null;
      const catEntries = entries.filter((e) => e.category === cat);
      if (catEntries.length === 0) return null;
      return { name: cat, label: config.label, icon: config.icon, color: config.color, entries: catEntries };
    })
    .filter(Boolean) as CategoryGroup[];

  const totalEntries = entries.length;

  return (
    <>
      {!collapsed && (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 280, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="flex-shrink-0 border-r border-border/50 bg-card/50 overflow-hidden flex flex-col h-full"
        >
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05, duration: 0.25 }}
            className="p-3 border-b border-border/30"
          >
            <motion.button
              onClick={onHome}
              whileHover={{ scale: 1.02, x: 2 }}
              whileTap={{ scale: 0.98 }}
              className="flex items-center gap-2 w-full text-left rounded-md px-2 py-1.5 hover:bg-muted/40 transition-colors group"
            >
              <motion.div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 group-hover:bg-primary/20 transition-colors"
                whileHover={{ rotate: [0, -5, 5, 0], transition: { duration: 0.4 } }}
              >
                <Shield className="h-4 w-4 text-primary" />
              </motion.div>
              <motion.div
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.1 }}
                className="flex flex-col min-w-0"
              >
                <span className="text-sm font-semibold text-foreground">Knowledge Base</span>
                <span className="text-xs text-muted-foreground">{totalEntries} documents</span>
              </motion.div>
            </motion.button>
          </motion.div>

          {/* Search */}
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="px-3 pt-3 pb-1"
          >
            <div className="relative">
              <motion.div
                animate={{ opacity: searchQuery ? 1 : 0.5 }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2"
              >
                <Search className="h-3.5 w-3.5 text-muted-foreground/80" />
              </motion.div>
              <input
                id="knowledge-search-input"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") onSearchChange(""); }}
                placeholder="Search documents... (/)"
                aria-label="Search knowledge entries"
                className="w-full rounded-md border border-border/50 bg-background px-2.5 py-1.5 pl-8 text-sm outline-none focus:border-primary/40 transition-all duration-200 focus:ring-1 focus:ring-primary/20"
              />
            </div>
          </motion.div>

          {/* Category tree */}
          <nav className="flex-1 overflow-y-auto px-1.5 py-1 scrollbar-thin">
            <LayoutGroup>
              {groups.map((group, gi) => {
                const isExpanded = expandedCategories.has(group.name);
                return (
                  <motion.div
                    key={group.name}
                    custom={gi}
                    variants={sidebarItem}
                    initial="hidden"
                    animate="visible"
                    className="mb-0.5"
                  >
                    <motion.button
                      onClick={() => toggleCategory(group.name)}
                      whileHover={{ x: 2, backgroundColor: "rgba(var(--muted), 0.3)" }}
                      whileTap={{ scale: 0.98 }}
                      className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors group"
                    >
                      <motion.span
                        animate={{ rotate: isExpanded ? 0 : -90 }}
                        transition={{ duration: 0.2, ease: "easeInOut" }}
                      >
                        <ChevronDown className="h-3 w-3" />
                      </motion.span>
                      <motion.span
                        className={cn("shrink-0", group.color)}
                        whileHover={{ scale: 1.15 }}
                        transition={{ type: "spring", stiffness: 400 }}
                      >
                        {group.icon}
                      </motion.span>
                      <span className="truncate">{group.label}</span>
                      <motion.span
                        className="ml-auto text-xs text-muted-foreground/80 tabular-nums"
                        key={group.entries.length}
                        initial={{ scale: 1.2 }}
                        animate={{ scale: 1 }}
                        transition={{ type: "spring", stiffness: 500 }}
                      >
                        {group.entries.length}
                      </motion.span>
                    </motion.button>
                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="ml-3 border-l border-border/30 pl-2 py-0.5 space-y-0.5">
                            {group.entries.map((entry, ei) => {
                              const isSelected = selectedId === entry.id;
                              return (
                                <motion.button
                                  key={entry.id}
                                  custom={ei}
                                  variants={entryItem}
                                  initial="hidden"
                                  animate="visible"
                                  onClick={() => onSelect(entry)}
                                  whileHover={{ x: 3 }}
                                  whileTap={{ scale: 0.97 }}
                                  className={cn(
                                    "w-full text-left rounded-md px-2 py-1.5 text-xs transition-all truncate block relative",
                                    isSelected
                                      ? "bg-primary/10 text-primary font-medium"
                                      : "text-muted-foreground hover:text-foreground hover:bg-muted/20"
                                  )}
                                >
                                  {isSelected && (
                                    <motion.span
                                      layoutId="kb-active-indicator"
                                      className="absolute left-0 top-0 bottom-0 w-0.5 bg-primary rounded-full"
                                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                                    />
                                  )}
                                  {entry.title}
                                </motion.button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </LayoutGroup>
            {groups.length === 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-xs text-muted-foreground text-center py-8"
              >
                No documents found
              </motion.div>
            )}
          </nav>

          {/* Status bar */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="border-t border-border/30 p-2 flex items-center gap-2"
          >
            <motion.span
              className="h-1.5 w-1.5 rounded-full bg-terminal-green"
              animate={{ opacity: [1, 0.5, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
            />
            <span className="text-xs text-muted-foreground">Indexed · {totalEntries} entries</span>
          </motion.div>
        </motion.aside>
      )}

      {/* Collapse toggle button */}
      <motion.button
        onClick={onToggle}
        whileHover={{ backgroundColor: "rgba(var(--muted), 0.4)" }}
        whileTap={{ scale: 0.95 }}
        className={cn(
          "flex-shrink-0 border-r border-border/50 bg-card/50 flex flex-col items-center py-3 gap-1 transition-colors",
          collapsed ? "w-9" : "hidden"
        )}
        title="Toggle sidebar"
      >
        <motion.span
          animate={{ x: [0, 3, 0] }}
          transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
        >
          <ChevronDown className="h-4 w-4 text-muted-foreground rotate-90" />
        </motion.span>
        <motion.span
          className="text-xs text-muted-foreground"
          key={totalEntries}
          initial={{ scale: 1.3 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 500 }}
        >
          {totalEntries}
        </motion.span>
      </motion.button>
    </>
  );
}
