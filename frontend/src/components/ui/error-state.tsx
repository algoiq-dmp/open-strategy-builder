"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export interface ErrorStateProps {
  /** What failed (e.g. "Strategy Bank is unavailable"). */
  title?: string;
  /** The error message returned by the API, when available. */
  message?: string;
  /** Optional request/correlation id shown for support. */
  requestId?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  className?: string;
  compact?: boolean;
}

/**
 * Shared error state: says what failed, shows the real error text and a retry
 * action. No invented data or success-looking placeholders.
 */
export function ErrorState({
  title = "Could not load data",
  message,
  requestId,
  onRetry,
  retryLabel = "Retry",
  retrying = false,
  className,
  compact = false,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5",
        compact ? "p-3" : "p-5",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-destructive">
        <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground">{title}</p>
      </div>
      {message ? (
        <p className="break-words text-sm text-muted-foreground">{message}</p>
      ) : null}
      {requestId ? (
        <p className="font-mono text-xs text-muted-foreground">
          Request ID: {requestId}
        </p>
      ) : null}
      {onRetry ? (
        <Button
          size="sm"
          variant="outline"
          onClick={onRetry}
          disabled={retrying}
        >
          <RefreshCw
            className={cn("h-4 w-4", retrying && "animate-spin")}
            aria-hidden="true"
          />
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
