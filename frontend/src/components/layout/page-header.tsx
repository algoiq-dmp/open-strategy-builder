"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { HelpTrigger } from "@/components/help/help-trigger";

export interface PageHeaderProps {
  title: string;
  /**
   * Help article id shown as a `?` trigger beside the title. Every application
   * page passes the topic mapped in `lib/help-topics.ts`; the article opens in
   * the help panel without leaving the page.
   */
  helpTopic?: string;
  subtitle?: React.ReactNode;
  /** Small, low-emphasis line under the subtitle (freshness, counts, owner…). */
  meta?: React.ReactNode;
  /** Right-aligned actions. Wrap buttons in a fragment; spacing is applied. */
  actions?: React.ReactNode;
  className?: string;
  /** Pin under the app header while the page scrolls. */
  sticky?: boolean;
}

/**
 * The single page-title primitive.
 *
 * Replaces the three competing heading scales (`text-sm`, `text-2xl`,
 * `text-3xl`) that were scattered across routes.
 */
export function PageHeader({
  title,
  helpTopic,
  subtitle,
  meta,
  actions,
  className,
  sticky = false,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-4 gap-y-2",
        sticky
          ? "sticky top-[var(--header-h)] z-[var(--z-sticky)] -mx-4 border-b border-border/60 bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80"
          : "pb-1",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <h1 className="truncate text-[22px] font-semibold leading-7 tracking-tight text-foreground 2xl:text-2xl">
            {title}
          </h1>
          {helpTopic ? <HelpTrigger topicId={helpTopic} /> : null}
        </div>
        {subtitle ? (
          <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">
            {subtitle}
          </p>
        ) : null}
        {meta ? (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-meta leading-5 text-muted-foreground">
            {meta}
          </div>
        ) : null}
      </div>

      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
