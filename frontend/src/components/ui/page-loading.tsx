import React from "react";
import { cn } from "@/lib/utils";

interface PageLoadingProps {
  /** Announced to screen readers; not rendered visually. */
  text?: string;
  className?: string;
}

/**
 * Route-level skeleton.
 *
 * Previously this rendered a centred spinner on every route change, which
 * caused layout shift and made the app feel slower than it is. A content-shaped
 * skeleton preserves the final layout and reads as instant.
 */
export function PageLoading({ text = "Loading…", className }: PageLoadingProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={text}
      className={cn("mx-auto w-full max-w-[1680px] px-4 py-4", className)}
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="h-5 w-40 animate-pulse rounded bg-muted/50" />
            <div className="h-3 w-64 max-w-full animate-pulse rounded bg-muted/25" />
          </div>
          <div className="h-7 w-28 animate-pulse rounded-md bg-muted/40" />
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-[74px] animate-pulse rounded-lg bg-muted/20" />
          ))}
        </div>

        {/* Content rows */}
        <div className="rounded-lg border border-border/40">
          <div className="h-9 border-b border-border/40 bg-muted/10" />
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-4 border-b border-border/20 px-4 py-3 last:border-0"
            >
              <div className="h-3 w-40 animate-pulse rounded bg-muted/30" />
              <div className="h-3 w-20 animate-pulse rounded bg-muted/20" />
              <div className="ml-auto h-3 w-16 animate-pulse rounded bg-muted/25" />
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">{text}</span>
    </div>
  );
}
