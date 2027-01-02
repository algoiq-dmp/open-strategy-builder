"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CopyPlus,
  FolderOpen,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { apiGet } from "@/api/client";
import { Button, Input } from "@/components/ui";

export interface BuilderStrategyRow {
  id: string;
  name: string;
  family?: string | null;
  status?: string | null;
  owner?: string | null;
  updatedAt?: string | null;
}

function normalizeRows(raw: unknown): BuilderStrategyRow[] {
  const rows: any[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as any)?.data)
      ? (raw as any).data
      : [];
  return rows
    .filter((row) => row && typeof row.id === "string")
    .map((row) => ({
      id: row.id,
      name: typeof row.name === "string" && row.name.trim() ? row.name : "Untitled strategy",
      family: row.family ?? null,
      status: row.status ?? null,
      owner: row.owner ?? null,
      updatedAt: row.updatedAt ?? null,
    }))
    .sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
}

function formatWhen(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Load Existing Strategy dialog — searchable list of server-saved strategies.
 * Read-only fetch; selecting a row navigates to /builder?id=<id>.
 */
export function LoadStrategyDialog({
  open,
  onClose,
  onSelect,
  currentId,
  recent,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  currentId?: string | null;
  recent: Array<{ id: string; name: string }>;
}) {
  const [rows, setRows] = useState<BuilderStrategyRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiGet<unknown>("/strategies")
      .then((raw) => {
        if (cancelled) return;
        setRows(normalizeRows(raw));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load saved strategies.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, attempt]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.name, row.family, row.owner, row.status, row.id]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }, [rows, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Load existing strategy"
    >
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[78vh] w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Load Existing Strategy</h2>
            <span className="text-xs text-muted-foreground">{rows.length} saved</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close load dialog"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-border/60 px-3 py-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, family, owner or status…"
              aria-label="Search saved strategies"
              className="h-8 pl-7 text-xs"
            />
          </div>
          {recent.length > 0 && !query ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Recent:</span>
              {recent.slice(0, 4).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="max-w-[160px] truncate rounded-full border border-border/60 bg-background/60 px-2 py-0.5 text-xs text-foreground hover:border-primary/50 hover:text-primary"
                  title={item.name}
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading saved strategies…
            </div>
          ) : error ? (
            <div className="m-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex-1">
                <p className="font-medium">Could not load strategies</p>
                <p className="mt-0.5">{error}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                Retry
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-10 text-center text-xs text-muted-foreground">
              {rows.length === 0 ? "No saved strategies yet. Save the current draft first." : "No strategies match this search."}
            </div>
          ) : (
            <ul className="space-y-1">
              {filtered.map((row) => {
                const isCurrent = Boolean(currentId && row.id === currentId);
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(row.id)}
                      className="flex w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold uppercase text-primary">
                        {(row.family || row.name || "?").slice(0, 2)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{row.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[row.family, row.owner, formatWhen(row.updatedAt)].filter(Boolean).join(" · ") || row.id}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {row.status ? (
                          <span
                            className={
                              row.status === "DRAFT"
                                ? "rounded-full border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-xs text-accent"
                                : "rounded-full border border-market-bullish/40 bg-market-bullish/10 px-1.5 py-0.5 text-xs text-market-bullish"
                            }
                          >
                            {row.status === "DRAFT" ? "Draft" : "Published"}
                          </span>
                        ) : null}
                        {isCurrent ? (
                          <span className="inline-flex items-center gap-1 text-xs text-primary">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Open
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Save As / Duplicate dialog — records the current configuration under a new
 * name as a brand-new strategy row (never overwrites the original).
 */
export function SaveAsDialog({
  open,
  defaultName,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  defaultName: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (name: string) => void;
}) {
  const [name, setName] = useState(defaultName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(defaultName);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, defaultName, onClose]);

  if (!open) return null;

  const trimmed = name.trim();
  const valid = trimmed.length > 0;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Save strategy as copy"
    >
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <form
        className="relative w-full max-w-[420px] rounded-xl border border-border bg-card p-3 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) onConfirm(trimmed);
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CopyPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Save As / Duplicate</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save as dialog"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Creates a new strategy record from the current configuration. The original saved strategy is not changed.
        </p>
        <label className="mt-3 block space-y-1">
          <span className="text-xs font-medium text-foreground">New strategy name</span>
          <Input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Strategy copy name"
            aria-label="New strategy name"
            className="h-8 text-sm"
          />
        </label>
        <div className="mt-3 flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!valid || busy}>
            {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {busy ? "Saving…" : "Save as new"}
          </Button>
        </div>
      </form>
    </div>
  );
}
