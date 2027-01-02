"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Info,
  Loader2,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "pending";

const TONE_META: Record<
  StatusTone,
  { icon: LucideIcon; className: string; spin?: boolean }
> = {
  success: {
    icon: CheckCircle2,
    className:
      "border-market-bullish/40 bg-market-bullish/15 text-market-bullish",
  },
  warning: {
    icon: AlertTriangle,
    className: "border-accent/40 bg-accent/15 text-accent",
  },
  danger: {
    icon: XCircle,
    className:
      "border-destructive/40 bg-destructive/15 text-destructive",
  },
  info: {
    icon: Info,
    className: "border-primary/40 bg-primary/15 text-primary",
  },
  neutral: {
    icon: Circle,
    className:
      "border-muted-foreground/40 bg-muted-foreground/10 text-muted-foreground",
  },
  pending: {
    icon: Loader2,
    className: "border-border bg-muted/40 text-muted-foreground",
    spin: true,
  },
};

export interface StatusBadgeProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  tone?: StatusTone;
  /** Short status label. Colour is never the only signal — an icon accompanies it. */
  label: string;
  /** Optional tooltip text explaining what the status means. */
  tooltip?: string;
  size?: "sm" | "md";
  icon?: LucideIcon;
}

/**
 * Shared status indicator: icon + text (+ tooltip).
 * Never relies on colour alone; pairs a semantic icon with a readable label.
 */
export function StatusBadge({
  tone = "neutral",
  label,
  tooltip,
  size = "sm",
  icon,
  className,
  ...props
}: StatusBadgeProps) {
  const meta = TONE_META[tone];
  const Icon = icon ?? meta.icon;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border font-semibold",
        size === "sm"
          ? "px-2 py-0.5 text-xs"
          : "px-2.5 py-1 text-sm",
        meta.className,
        className,
      )}
      title={tooltip}
      {...props}
    >
      <Icon
        className={cn(
          "h-3.5 w-3.5 shrink-0",
          meta.spin && "animate-spin",
        )}
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
      {tooltip ? <span className="sr-only"> — {tooltip}</span> : null}
    </span>
  );
}

export { TONE_META as STATUS_TONE_META };
