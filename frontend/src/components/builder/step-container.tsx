"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui";

export interface StepContainerProps {
  children: React.ReactNode;
  className?: string;
  /**
   * "grid" lays wide step cards into two columns on xl+ screens to cut vertical
   * scrolling; "stack" keeps full-width rows (leg builder, adjustment studio).
   */
  layout?: "grid" | "stack";
}

export function StepContainer({ children, className = "", layout = "grid" }: StepContainerProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 25, mass: 0.5 }}
      data-builder-step-layout={layout}
      className={cn(
        "builder-step-container w-full",
        layout === "grid"
          ? "grid grid-cols-1 items-start gap-3 xl:grid-cols-2"
          : "flex flex-col gap-3",
        className,
      )}
    >
      {children}
    </motion.div>
  );
}

/**
 * Keeps collapsed content mounted (so validation, store bindings and
 * assistive queries never lose state) while animating its height to zero.
 */
function CollapseGrid({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      data-state={open ? "open" : "collapsed"}
      style={{
        display: "grid",
        gridTemplateRows: open ? "1fr" : "0fr",
        transition: "grid-template-rows 180ms ease",
      }}
    >
      <div style={{ minHeight: 0, overflow: "hidden" }} inert={open ? undefined : true}>
        {children}
      </div>
    </div>
  );
}

function textOf(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (React.isValidElement(node)) {
    return textOf((node.props as { children?: React.ReactNode }).children);
  }
  return "";
}

function findElement(
  node: React.ReactNode,
  type: React.ElementType,
): React.ReactElement | null {
  let found: React.ReactElement | null = null;
  React.Children.forEach(node, (child) => {
    if (found || !React.isValidElement(child)) return;
    if (child.type === type) {
      found = child;
      return;
    }
    found = findElement((child.props as { children?: React.ReactNode }).children, type);
  });
  return found;
}

function SectionToggle({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-expanded={open}
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      title={`${open ? "Collapse" : "Expand"} ${label}`}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border/50 bg-background/60 text-muted-foreground transition-colors hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronDown
        className={cn("h-3.5 w-3.5 transition-transform duration-200", !open && "-rotate-90")}
        aria-hidden="true"
      />
    </button>
  );
}

function CollapsibleCardContent({
  open,
  onToggle,
  headerIcon,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  headerIcon?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (React.isValidElement(children) && children.type === Card) {
    const cardProps = children.props as { className?: string; children?: React.ReactNode };
    const kids = React.Children.toArray(cardProps.children);
    const headerIndex = kids.findIndex(
      (kid) => React.isValidElement(kid) && kid.type === CardHeader,
    );

    if (headerIndex !== -1) {
      const header = kids[headerIndex] as React.ReactElement<{
        children?: React.ReactNode;
        className?: string;
      }>;
      const rest = kids.filter((_, index) => index !== headerIndex);
      const headerChildren = header.props.children;
      const titleNode = findElement(headerChildren, CardTitle);
      const descNode = findElement(headerChildren, CardDescription);
      const sectionTitle = textOf(titleNode ?? headerChildren).replace(/\s+/g, " ").trim() || "section";
      const sectionDesc = textOf(descNode).replace(/\s+/g, " ").trim();
      const rowLayout = String(header.props.className ?? "").includes("flex-row");

      return React.cloneElement(
        children as React.ReactElement<{ className?: string; children?: React.ReactNode }>,
        {
          className: cn(
            cardProps.className,
            "builder-collapsible-card",
            !open && "builder-card-collapsed",
          ),
        },
        <>
          <div
            className={cn(
              "builder-section-header flex cursor-pointer items-start justify-between gap-2 border-b border-border/50 px-3 py-2",
              !open && "border-b-0",
            )}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("button, a, input, select, textarea, label")) return;
              onToggle();
            }}
            title={sectionDesc ? `${sectionTitle} — ${sectionDesc}` : sectionTitle}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              {headerIcon ? (
                <span className="mt-0.5 shrink-0 text-primary" aria-hidden="true">
                  {headerIcon}
                </span>
              ) : null}
              <div
                className={cn(
                  "min-w-0 flex-1",
                  rowLayout ? "flex flex-wrap items-center justify-between gap-2" : "space-y-0.5",
                )}
              >
                {headerChildren}
              </div>
            </div>
            <SectionToggle open={open} onToggle={onToggle} label={sectionTitle} />
          </div>
          {rest.length > 0 ? (
            <CollapseGrid open={open}>
              {rest}
            </CollapseGrid>
          ) : null}
        </>,
      );
    }
  }

  // Component-rendered cards (e.g. MarketEligibilitySection) or headerless
  // cards: keep the inner markup untouched and float a compact toggle.
  return (
    <div className="builder-float-collapsible relative">
      <div className="absolute right-2 top-2 z-10">
        <SectionToggle open={open} onToggle={onToggle} label="section" />
      </div>
      <CollapseGrid open={open}>{children}</CollapseGrid>
    </div>
  );
}

export interface StepCardProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  /** Only the active/primary section is expanded by default. */
  defaultOpen?: boolean;
  collapsible?: boolean;
  headerIcon?: React.ReactNode;
}

export function StepCard({
  children,
  className = "",
  delay = 0,
  defaultOpen = false,
  collapsible = true,
  headerIcon,
}: StepCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 25, delay }}
      data-section-open={open}
      className={cn("builder-step-card min-w-0", "builder-section", className)}
    >
      {collapsible ? (
        <CollapsibleCardContent
          open={open}
          onToggle={() => setOpen((value) => !value)}
          headerIcon={headerIcon}
        >
          {children}
        </CollapsibleCardContent>
      ) : (
        children
      )}
    </motion.div>
  );
}
