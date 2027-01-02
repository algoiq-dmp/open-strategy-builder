"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { loadKnowledgeSeed, type KnowledgeSeedEntry } from "@/lib/static-data";
import { Card, Badge } from "@/components/ui";
import { X, Lightbulb, ChevronDown, ChevronUp, Search } from "lucide-react";

const categoryColors: Record<string, string> = {
  STRATEGY: "bg-primary/10 text-primary",
  PATTERN: "bg-purple-500/10 text-purple-500",
  RULE: "bg-market-bullish/10 text-market-bullish",
  LESSON: "bg-accent/10 text-accent",
  TEMPLATE: "bg-accent/10 text-accent",
  ARCHITECTURE: "bg-cyan-500/10 text-cyan-500",
  MISTAKE: "bg-destructive/10 text-destructive",
};

interface KnowledgePanelProps {
  open: boolean;
  onClose: () => void;
  context?: string;
}

export function KnowledgePanel({ open, onClose, context }: KnowledgePanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState(context || "");
  const [knowledgeSeedData, setKnowledgeSeedData] = useState<KnowledgeSeedEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Follow the current step's context.
  useEffect(() => {
    setSearchTerm(context || "");
  }, [context]);

  // Sprint 4: load the knowledge dataset on first open (not bundled into /builder).
  useEffect(() => {
    if (!open || knowledgeSeedData) return;
    let cancelled = false;
    setLoadError(null);
    loadKnowledgeSeed()
      .then((entries) => {
        if (!cancelled) setKnowledgeSeedData(entries);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Knowledge base unavailable");
          setKnowledgeSeedData([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, knowledgeSeedData]);

  // Dialog behaviour: focus on open, Escape to close, focus trap.
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  const entries = useMemo(() => {
    const source = knowledgeSeedData ?? [];
    if (!searchTerm.trim()) return source.slice(0, 10);
    const q = searchTerm.toLowerCase();
    return source.filter((e) =>
      e.title.toLowerCase().includes(q) ||
      e.content.toLowerCase().includes(q) ||
      (e.tags ?? []).some((t) => t.toLowerCase().includes(q))
    ).slice(0, 15);
  }, [searchTerm, knowledgeSeedData]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-background/60 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Knowledge Base"
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l bg-background shadow-xl sm:w-96 2xl:w-[480px] 2xl:max-w-[480px]"
      >
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-accent" />
            <h2 className="font-semibold">Knowledge Base</h2>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label="Close knowledge base"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-3 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search knowledge base..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {loadError ? (
            <p className="text-sm text-destructive text-center py-8">{loadError}</p>
          ) : knowledgeSeedData === null ? (
            <p className="text-sm text-muted-foreground text-center py-8">Loading knowledge entries…</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No matching entries found.</p>
          ) : (
            entries.map((entry, i) => {
              const id = entry.title + i;
              const expanded = expandedId === id;
              return (
                <Card key={id} className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge className={`text-xs ${categoryColors[entry.category] || ""}`} variant="outline">
                          {entry.category}
                        </Badge>
                      </div>
                      <button
                        type="button"
                        className="text-left text-sm font-medium"
                        aria-expanded={expanded}
                        onClick={() => setExpandedId(expanded ? null : id)}
                      >
                        {entry.title}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : id)}
                      className="shrink-0 text-muted-foreground"
                      aria-expanded={expanded}
                      aria-label={expanded ? `Collapse ${entry.title}` : `Expand ${entry.title}`}
                    >
                      {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                  {expanded && (
                    <p className="text-xs text-muted-foreground mt-2 leading-relaxed whitespace-pre-line">{entry.content}</p>
                  )}
                  {(entry.tags ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(entry.tags ?? []).slice(0, 4).map((tag) => (
                        <span key={tag} className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{tag}</span>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
