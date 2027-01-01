"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui";
import Link from "next/link";
import { StrategyService, type StrategyListItem } from "@/services/backend-service";
import { X, Pencil } from "lucide-react";

interface StrategyEditDialogProps {
  strategy: StrategyListItem | null;
  onClose: () => void;
  onSaved: (updated: StrategyListItem) => void;
}

const STATUSES = ["DRAFT", "READY", "ACTIVE", "VALIDATING", "DISABLED"] as const;
const RISK_PROFILES = ["LOW", "MEDIUM", "HIGH", "EXTREME", "DEFINED"] as const;

/**
 * Inline metadata edit.
 *
 * Only fields the backend accepts on `PUT /strategies/:id` are editable:
 * market lives in the `marketSelection` JSON blob and is intentionally
 * read-only here.
 */
export function StrategyEditDialog({ strategy, onClose, onSaved }: StrategyEditDialogProps) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState<string>("DRAFT");
  const [risk, setRisk] = useState<string>("MEDIUM");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!strategy) return;
    setName(strategy.name);
    setStatus(strategy.status || "DRAFT");
    setRisk(strategy.risk || "MEDIUM");
    setError(null);
  }, [strategy]);

  useEffect(() => {
    if (!strategy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [strategy, onClose]);

  if (!strategy) return null;

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("A strategy name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await StrategyService.update(strategy.id, {
        name: trimmed,
        status,
        riskProfile: risk,
      });
      onSaved({ ...strategy, name: trimmed, status, risk });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not save: ${err.message}`
          : "Could not save the strategy.",
      );
    } finally {
      setSaving(false);
    }
  };

  const field =
    "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center pt-[12vh]">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-strategy-title"
        className="relative w-full max-w-md rounded-xl border border-border bg-card shadow-2xl 2xl:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id="edit-strategy-title" className="text-sm font-semibold text-foreground">
            Quick edit strategy metadata
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-4">
          <div>
            <label htmlFor="strategy-name" className="text-xs font-medium text-foreground">
              Name
            </label>
            <input
              id="strategy-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void save();
              }}
              className={field}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="strategy-status" className="text-xs font-medium text-foreground">
                Status
              </label>
              <select
                id="strategy-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className={cn(field, "capitalize")}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="strategy-risk" className="text-xs font-medium text-foreground">
                Risk profile
              </label>
              <select
                id="strategy-risk"
                value={risk}
                onChange={(e) => setRisk(e.target.value)}
                className={field}
              >
                {RISK_PROFILES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            This dialog edits only name, status and risk profile. Market selection:{" "}
            <span className="text-foreground">{strategy.market || "not set"}</span>. Use{" "}
            <span className="text-foreground">Edit in Builder</span> for legs, entry rules, risk,
            exits and other configuration.
          </p>

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
          <Link
            href={`/builder?id=${strategy.id}`}
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-muted"
          >
            <Pencil className="h-3 w-3" /> Edit in Builder
          </Link>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
