"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";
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
  /**
   * Explanatory description for the page. It is intentionally hidden behind
   * the `i` info control (hover / focus / click) instead of taking permanent
   * space below the title.
   */
  subtitle?: React.ReactNode;
  /** Small, low-emphasis line under the title (freshness, counts, identifiers). */
  meta?: React.ReactNode;
  /** Right-aligned actions. Wrap buttons in a fragment; spacing is applied. */
  actions?: React.ReactNode;
  className?: string;
  /** Pin under the app header while the page scrolls. */
  sticky?: boolean;
}

/**
 * Reusable "i" info control for page descriptions. Shows the description in a
 * tooltip/popover on hover, keyboard focus, or click/tap (touch friendly);
 * Escape or an outside click closes it.
 */
export function PageInfo({
  description,
  className,
  label = "About this page",
}: {
  description: React.ReactNode;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={wrapperRef}
      className={cn("relative inline-flex shrink-0 items-center", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        data-testid="page-header-info"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={(event) => {
          if (!wrapperRef.current?.contains(event.relatedTarget as Node | null)) {
            setOpen(false);
          }
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground/80 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          data-testid="page-header-info-tooltip"
          className="pointer-events-none absolute left-0 top-full z-[var(--z-popover)] mt-1.5 w-max max-w-[min(26rem,calc(100vw-2rem))] rounded-md border border-border bg-popover px-3 py-2 text-sm font-normal leading-5 text-popover-foreground shadow-xl"
        >
          {description}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The single page-title primitive.
 *
 * Replaces the three competing heading scales (`text-sm`, `text-2xl`,
 * `text-3xl`) that were scattered across routes. Page explanations are shown
 * via the info icon instead of permanent text under the title.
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
          {subtitle ? <PageInfo description={subtitle} /> : null}
        </div>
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
