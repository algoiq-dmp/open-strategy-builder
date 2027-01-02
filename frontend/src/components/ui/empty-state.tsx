"use client";

import React from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

interface EmptyStateProps {
  /** Lucide icon or custom node; defaults to an inbox icon. */
  icon?: React.ReactNode;
  title: string;
  description?: string;
  /** Honest reason/next step line, shown under the description. */
  hint?: string;
  action?: { label: string; onClick: () => void };
  className?: string;
}

const defaultIcon = (
  <Inbox className="h-10 w-10 text-muted-foreground/80" aria-hidden="true" />
);

/**
 * Shared empty state: icon + title + reason + next step.
 * Never renders sample rows or invented data as a placeholder.
 */
export function EmptyState({
  icon = defaultIcon,
  title,
  description,
  hint,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-3" aria-hidden="true">
        {icon}
      </div>
      <h3 className="mb-1 text-base font-semibold text-foreground">{title}</h3>
      {description && (
        <p className="mb-4 max-w-md text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      )}
      {hint && (
        <p className="mb-4 max-w-md text-xs leading-5 text-muted-foreground">
          {hint}
        </p>
      )}
      {action && (
        <Button onClick={action.onClick} size="sm">
          {action.label}
        </Button>
      )}
    </div>
  );
}
