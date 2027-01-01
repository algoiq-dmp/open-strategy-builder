"use client";

import React, { useState } from "react";
import { Sparkles, Loader2, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/lib/utils";

interface AiSuggestPanelProps<T> {
  title: string;
  description: string;
  run: () => Promise<T>;
  children: (result: T) => React.ReactNode;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
}

/**
 * Shared AI-assist surface for builder steps.
 *
 * Calls the backend LLM endpoint, shows a loading state, and renders the
 * result through a render prop. Errors are stated plainly (unconfigured key,
 * provider offline) instead of being swallowed.
 */
export function AiSuggestPanel<T>({
  title,
  description,
  run,
  children,
  disabled = false,
  disabledReason,
  className,
}: AiSuggestPanelProps<T>) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<T | null>(null);

  const execute = async () => {
    setLoading(true);
    setError(null);
    try {
      const value = await run();
      setResult(value);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "The AI service did not respond.";
      const status = (err as { status?: number } | null)?.status;
      setError(
        status === 408 || /timed out/i.test(message)
          ? "The AI request timed out before the model replied. Please try again."
          : /503|not configured|api key/i.test(message)
            ? "AI is not configured on this server. Set LLM_API_KEY in the backend environment."
            : message,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={cn(
        "rounded-lg border border-dashed border-primary/30 bg-primary/[0.04] p-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-foreground">{title}</span>
              <Badge variant="info" size="sm">AI</Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {result !== null && (
            <Button
              size="sm"
              variant="ghost"
              aria-label="Clear suggestion"
              onClick={() => setResult(null)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void execute()} disabled={loading || disabled} title={disabled ? disabledReason : undefined}>
            {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1 h-3.5 w-3.5" />}
            {loading ? "Thinking…" : "Suggest"}
          </Button>
        </div>
      </div>

      {disabled && disabledReason ? (
        <p className="mt-2 text-xs text-muted-foreground">{disabledReason}</p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {result !== null ? (
        <div className="mt-3 border-t border-primary/20 pt-3">{children(result)}</div>
      ) : null}
    </div>
  );
}
