"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type PageContainerWidth = "full" | "prose";

interface PageContainerProps {
  children: React.ReactNode;
  className?: string;
  /**
   * `full` (default) fills the viewport width — operational pages must never
   * cap themselves below the available desktop canvas. `prose` is reserved
   * for long-form reading (documentation articles) where line length matters.
   */
  width?: PageContainerWidth;
}

/**
 * Standard content container inside the application shell.
 *
 * Shell offsets (header height, sidebar width) are owned by AppFrame; pages
 * must never compensate for them. Horizontal/vertical padding is driven by the
 * responsive `--content-px` / `--content-py` tokens (16px → 24px → 32px at
 * 1536px / 1920px) so 1080p workspaces use the full canvas. The minimum height
 * keeps every page anchored to the viewport instead of ending mid-screen.
 *
 * Pass `!p-0` only for edge-to-edge surfaces that manage their own scroll
 * region (builder, knowledge base).
 */
export function PageContainer({
  children,
  className,
  width = "full",
}: PageContainerProps) {
  return (
    <div
      data-page-container={width}
      className={cn(
        "min-h-[calc(100dvh-var(--header-h))] w-full",
        width === "prose" ? "mx-auto max-w-3xl" : "max-w-none",
        "px-[var(--content-px)] py-[var(--content-py)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
