"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui-store";
import { Input } from "@/components/ui";

export function Topbar() {
  const { sidebarOpen, toggleSidebar, searchQuery, setSearchQuery } = useUIStore();

  return (
    <header
      className={cn(
        "fixed right-0 top-0 z-30 flex h-14 items-center gap-4 border-b border-border bg-background/80 backdrop-blur-sm px-6 transition-all duration-300",
        sidebarOpen ? "left-64" : "left-16"
      )}
    >
      <button
        onClick={toggleSidebar}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      <div className="flex-1 max-w-md">
        <div className="relative">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
          </svg>
          <Input
            placeholder="Search strategies, templates, components..."
            className="pl-9 h-9 text-sm bg-muted/50 border-border"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <kbd className="hidden sm:inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground font-mono">
              ⌘K
            </kbd>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button className="relative rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          <span className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full bg-destructive text-[9px] font-medium text-destructive-foreground flex items-center justify-center">
            3
          </span>
        </button>

        <div className="flex items-center gap-2 border-l border-border pl-3">
          <span className="text-xs text-muted-foreground font-mono terminal-text">
            <span className="text-terminal-green">●</span> LIVE
          </span>
          <span className="text-xs text-muted-foreground font-mono">
            NIFTY 24,850 <span className="market-up">+0.42%</span>
          </span>
        </div>
      </div>
    </header>
  );
}
