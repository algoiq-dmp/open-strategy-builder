"use client";

import React, { useEffect, useState } from "react";
import { cn, formatCompactDateTime } from "@/lib/utils";
import { StrategyService } from "@/services/backend-service";
import type { AuditLogEntry } from "@/services/backend-service";
import { X, RefreshCw } from "lucide-react";

interface ActivityDrawerProps {
  open: boolean;
  onClose: () => void;
  /** When provided, only entries for this strategy id are requested from the API. */
  strategyId?: string;
  /** Display label (and legacy fallback filter when no id is supplied). */
  strategyName?: string;
}

const typeStyles: Record<AuditLogEntry["type"], string> = {
  create: "bg-market-bullish/15 text-market-bullish",
  update: "bg-primary/15 text-primary",
  rollback: "bg-accent/15 text-accent",
  delete: "bg-market-bearish/15 text-market-bearish",
  validate: "bg-muted text-muted-foreground",
  template: "bg-muted text-muted-foreground",
};

/**
 * Immutable audit trail, surfaced in the UI.
 *
 * The backend already records every mutation; until now the operator had no way
 * to see who changed what. This drawer is the missing link between the audit
 * table and the strategy list.
 */
export function ActivityDrawer({ open, onClose, strategyId, strategyName }: ActivityDrawerProps) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const data = await StrategyService.getAuditLog(strategyId ? { strategyId, limit: 200 } : undefined);
      setEntries(data);
    } catch {
      setFailed(true);
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [strategyId]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filtered = !strategyId && strategyName
    ? entries.filter((e) =>
        e.strategyName.toLowerCase().includes(strategyName.toLowerCase()),
      )
    : entries;

  return (
    <div className="fixed inset-0 z-[var(--z-drawer)]">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={strategyName ? `Activity for ${strategyName}` : "Activity log"}
        className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col border-l border-border bg-card shadow-2xl 2xl:max-w-[560px]"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">
              Activity
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {strategyName ? `Changes for ${strategyName}` : "All recorded changes"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void load()}
              aria-label="Refresh activity"
              className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity"
              className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && filtered.length === 0 ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="h-3 w-48 animate-pulse rounded bg-muted/40" />
                  <div className="h-2.5 w-32 animate-pulse rounded bg-muted/25" />
                </div>
              ))}
            </div>
          ) : failed ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-xs text-muted-foreground">
                Audit log unavailable — the backend did not respond.
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="rounded-md border border-border px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-muted"
              >
                Retry
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm font-medium text-foreground">No activity recorded</p>
              <p className="max-w-[260px] text-xs text-muted-foreground">
                Changes to strategies appear here once the API records them.
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-border/60">
              {filtered.map((entry) => (
                <li key={entry.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">
                      {entry.action}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded px-1.5 py-0.5 font-mono text-xs uppercase",
                        typeStyles[entry.type],
                      )}
                    >
                      {entry.type}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {entry.strategyName}
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {entry.user} · {formatCompactDateTime(entry.timestamp)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
