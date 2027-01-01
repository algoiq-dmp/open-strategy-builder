"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { ArrowLeft, Calendar, Tag, Hash, Trash2 } from "lucide-react";
import type { KnowledgeEntry } from "@/lib/strategy-compiler-engine/types";

interface KnowledgeDocumentProps {
  entry: KnowledgeEntry;
  onBack: () => void;
  onDelete?: (id: string) => void;
}

const categoryColors: Record<string, string> = {
  STRATEGY: "bg-primary/10 text-primary border-primary/20",
  PATTERN: "bg-purple-500/10 text-purple-500 border-purple-500/20",
  RULE: "bg-market-bullish/10 text-market-bullish border-market-bullish/20",
  LESSON: "bg-accent/10 text-accent border-accent/20",
  TEMPLATE: "bg-accent/10 text-accent border-accent/20",
  ARCHITECTURE: "bg-cyan-500/10 text-cyan-500 border-cyan-500/20",
  MISTAKE: "bg-destructive/10 text-destructive border-destructive/20",
};

const contentVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.03 + i * 0.02, duration: 0.35, ease: [0.25, 0.46, 0.45, 0.94] },
  }),
};

function renderContent(content: string) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith("### ")) {
      elements.push(
        <h3 key={i} className="text-base font-semibold text-foreground mt-6 mb-2 first:mt-0">
          {line.slice(4)}
        </h3>
      );
      i++;
    } else if (line.startsWith("## ")) {
      elements.push(
        <h2 key={i} className="text-lg font-bold text-foreground mt-8 mb-3 first:mt-0 pb-1 border-b border-border/30">
          {line.slice(3)}
        </h2>
      );
      i++;
    } else if (line.startsWith("# ")) {
      elements.push(
        <h1 key={i} className="text-xl font-bold text-foreground mb-4 first:mt-0">
          {line.slice(2)}
        </h1>
      );
      i++;
    } else if (line.match(/^\d+\.\s/)) {
      const items: string[] = [];
      while (i < lines.length && lines[i].match(/^\d+\.\s/)) {
        items.push(lines[i].replace(/^\d+\.\s/, ""));
        i++;
      }
      elements.push(
        <ol key={i} className="list-decimal list-inside space-y-1 my-2 text-sm text-muted-foreground">
          {items.map((item, idx) => (
            <li key={idx}>{highlightKeywords(item)}</li>
          ))}
        </ol>
      );
    } else if (line.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith("- ")) {
        items.push(lines[i].slice(2));
        i++;
      }
      elements.push(
        <ul key={i} className="list-disc list-inside space-y-1 my-2 text-sm text-muted-foreground">
          {items.map((item, idx) => (
            <li key={idx}>{highlightKeywords(item)}</li>
          ))}
        </ul>
      );
    } else if (line.trim() === "") {
      elements.push(<div key={i} className="h-2" />);
      i++;
    } else if (line.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      elements.push(
        <pre key={i} className="bg-muted/30 border border-border/50 rounded-lg p-3 my-3 overflow-x-auto">
          <code className="text-xs text-muted-foreground font-mono whitespace-pre">{codeLines.join("\n")}</code>
        </pre>
      );
    } else {
      elements.push(
        <p key={i} className="text-sm text-muted-foreground leading-relaxed my-1.5">
          {highlightKeywords(line)}
        </p>
      );
      i++;
    }
  }

  return elements;
}

function highlightKeywords(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="text-xs bg-primary/10 text-primary px-1 py-0.5 rounded font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function KnowledgeDocument({ entry, onBack, onDelete }: KnowledgeDocumentProps) {
  const contentElements = renderContent(entry.content);

  return (
    <motion.div
      key={entry.id}
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      className="flex-1 overflow-y-auto"
    >
      <div className="max-w-3xl mx-auto px-6 py-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, duration: 0.3 }}
          className="mb-6"
        >
          <motion.button
            onClick={onBack}
            whileHover={{ x: -3, color: "rgb(var(--foreground))" }}
            whileTap={{ scale: 0.97 }}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors mb-4"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Knowledge Base
          </motion.button>
          <div className="flex items-start justify-between gap-4">
            <div>
              <motion.h1
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="text-xl font-bold text-foreground mb-1"
              >
                {entry.title}
              </motion.h1>
              <div className="flex items-center gap-2 flex-wrap">
                <motion.span
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.15 }}
                  className={cn("inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium", categoryColors[entry.category] || "bg-muted")}
                >
                  {entry.category}
                </motion.span>
                {entry.source === "COMPILER" && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.2 }}
                    className="text-xs text-muted-foreground bg-muted/50 rounded px-1.5 py-0.5"
                  >
                    Auto-generated
                  </motion.span>
                )}
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.25 }}
                  className="text-xs text-muted-foreground/80 flex items-center gap-1"
                >
                  <Calendar className="h-3 w-3" />
                  {new Date(entry.createdAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </motion.span>
              </div>
            </div>
            {onDelete && (
              <motion.button
                onClick={() => onDelete(entry.id)}
                whileHover={{ scale: 1.1, backgroundColor: "rgba(var(--destructive), 0.1)", color: "rgb(var(--destructive))" }}
                whileTap={{ scale: 0.9 }}
                className="shrink-0 rounded-md p-2 text-muted-foreground/80 transition-all"
                title="Delete entry"
              >
                <Trash2 className="h-4 w-4" />
              </motion.button>
            )}
          </div>
        </motion.div>

        {/* Content */}
        <motion.div
          initial="hidden"
          animate="visible"
          className="prose-custom"
        >
          {React.Children.map(contentElements, (child, i) => (
            <motion.div key={i} variants={contentVariants} custom={i}>
              {child}
            </motion.div>
          ))}
        </motion.div>

        {/* Tags */}
        {entry.tags && entry.tags.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="mt-8 pt-4 border-t border-border/30"
          >
            <div className="flex items-center gap-1.5 mb-2">
              <Tag className="h-3.5 w-3.5 text-muted-foreground/80" />
              <span className="text-xs font-medium text-muted-foreground">Tags</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {entry.tags.map((tag, i) => (
                <motion.span
                  key={tag}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.4 + i * 0.03 }}
                  whileHover={{ scale: 1.05, borderColor: "rgba(var(--border), 0.6)" }}
                  className="inline-flex items-center gap-1 rounded-full bg-muted/50 border border-border/30 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Hash className="h-3 w-3" />
                  {tag}
                </motion.span>
              ))}
            </div>
          </motion.div>
        )}

        {/* Footer */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mt-6 pt-3 border-t border-border/30 flex items-center justify-between text-xs text-muted-foreground/80"
        >
          <span>ID: {entry.id.slice(0, 8)}...</span>
          <span>Source: {entry.source}</span>
        </motion.div>
      </div>
    </motion.div>
  );
}
