"use client";

import React, { useEffect, useMemo, useState } from "react";
import { loadKnowledgeSeed, type KnowledgeSeedEntry } from "@/lib/static-data";
import { Lightbulb } from "lucide-react";

interface KbSuggestionProps {
  searchTerm: string;
  maxItems?: number;
}

export function KbSuggestions({ searchTerm, maxItems = 3 }: KbSuggestionProps) {
  // Sprint 4: lazy-load the knowledge dataset on first search instead of
  // bundling the full seed file into the builder.
  const [knowledgeSeedData, setKnowledgeSeedData] = useState<KnowledgeSeedEntry[] | null>(null);

  useEffect(() => {
    if (!searchTerm.trim() || knowledgeSeedData) return;
    let cancelled = false;
    // Small debounce avoids hitting the static dataset on every keystroke.
    const timer = setTimeout(() => {
      loadKnowledgeSeed()
        .then((entries) => {
          if (!cancelled) setKnowledgeSeedData(entries);
        })
        .catch(() => {
          if (!cancelled) setKnowledgeSeedData([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm, knowledgeSeedData]);

  const entries = useMemo(() => {
    if (!searchTerm.trim() || !knowledgeSeedData) return [];
    const q = searchTerm.toLowerCase();
    return knowledgeSeedData
      .filter((e) =>
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        (e.tags ?? []).some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, maxItems);
  }, [searchTerm, maxItems, knowledgeSeedData]);

  if (entries.length === 0) return null;

  return (
    <div className="rounded-lg border border-accent/30 bg-accent/5 p-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium text-accent dark:text-accent">
        <Lightbulb className="h-3.5 w-3.5" />
        Knowledge Base Suggestions
      </div>
      {entries.map((entry, i) => (
        <div key={entry.title + i} className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{entry.title}:</span> {entry.content.slice(0, 120)}{entry.content.length > 120 ? "..." : ""}
        </div>
      ))}
    </div>
  );
}
