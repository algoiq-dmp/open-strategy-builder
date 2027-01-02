"use client";

import React, { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, ChevronsUpDown, Columns3 } from "lucide-react";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  width?: string;
  sortable?: boolean;
  /** Value used for sorting; defaults to the rendered cell value. */
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  skeletonRows?: number;
  empty?: React.ReactNode;
  onRowClick?: (row: T) => void;
  density?: "comfortable" | "compact";
  stickyHeader?: boolean;
  caption?: string;
  className?: string;
  /** Enables saved sort state, column visibility, density and persistence. */
  tableId?: string;
  /** Enables a scrolling body with lightweight windowing for large sets. */
  maxHeight?: number;
  /**
   * Sizes the scroll body to the desktop viewport (≈18–24 visible rows at
   * 1920×1080) instead of a fixed pixel cap. Use on full-page list screens.
   */
  fillViewport?: boolean;
  /** Pin the first column while horizontally scrolling wide tables. */
  stickyFirstColumn?: boolean;
  /** Optional per-row class hook (e.g. selected-row highlight). */
  rowClassName?: (row: T) => string;
}

interface TablePrefs {
  sortKey: string | null;
  sortDir: "asc" | "desc";
  hidden: string[];
  density?: "compact" | "comfortable";
}

const PREFS_PREFIX = "osf-table:";
const VIRTUALIZE_AFTER = 80;

function readPrefs(tableId?: string): TablePrefs {
  const fallback: TablePrefs = { sortKey: null, sortDir: "asc", hidden: [] };
  if (!tableId || typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(PREFS_PREFIX + tableId);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TablePrefs>;
    return {
      sortKey: parsed.sortKey ?? null,
      sortDir: parsed.sortDir === "desc" ? "desc" : "asc",
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [],
      density:
        parsed.density === "comfortable" || parsed.density === "compact"
          ? parsed.density
          : undefined,
    };
  } catch {
    return fallback;
  }
}

/**
 * The single table primitive for the app.
 *
 * Dense by default, sticky header, right-aligned numerics, keyboard row
 * activation, skeleton rows, first-class empty state — plus saved sort/column
 * preferences and windowed rendering for long result sets.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  skeletonRows = 6,
  empty,
  onRowClick,
  density = "compact",
  stickyHeader = true,
  caption,
  className,
  tableId,
  maxHeight,
  fillViewport = false,
  stickyFirstColumn = false,
  rowClassName,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [hidden, setHidden] = useState<string[]>([]);
  const [rowDensity, setRowDensity] = useState<"compact" | "comfortable">(density);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);

  // Load persisted preferences after hydration (avoids a SSR/client mismatch).
  useEffect(() => {
    const prefs = readPrefs(tableId);
    setSortKey(prefs.sortKey);
    setSortDir(prefs.sortDir);
    setHidden(prefs.hidden);
    if (prefs.density) setRowDensity(prefs.density);
    setPrefsLoaded(true);
  }, [tableId]);

  // Persist preferences whenever they change.
  useEffect(() => {
    if (!tableId || !prefsLoaded) return;
    try {
      localStorage.setItem(
        PREFS_PREFIX + tableId,
        JSON.stringify({ sortKey, sortDir, hidden, density: rowDensity }),
      );
    } catch {
      /* storage unavailable */
    }
  }, [tableId, prefsLoaded, sortKey, sortDir, hidden, rowDensity]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hidden.includes(c.key)),
    [columns, hidden],
  );

  const sorted = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return rows;
    const value = (row: T) =>
      col.sortValue ? col.sortValue(row) : String(col.render(row) ?? "");
    return [...rows].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (typeof av === "number" && typeof bv === "number") {
        return sortDir === "asc" ? av - bv : bv - av;
      }
      return sortDir === "asc"
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [rows, columns, sortKey, sortDir]);

  const cellPad = rowDensity === "compact" ? "px-3 py-2.5" : "px-3 py-3.5";
  const rowHeight = rowDensity === "compact" ? 44 : 52;
  const rowCount = loading ? skeletonRows : sorted.length;
  const virtualize = Boolean(maxHeight) && !loading && rowCount > VIRTUALIZE_AFTER;
  const visibleCount = virtualize ? Math.ceil((maxHeight as number) / rowHeight) + 6 : rowCount;
  const scrollStyle = fillViewport
    ? { maxHeight: "max(420px, calc(100dvh - 330px))" }
    : maxHeight
      ? { maxHeight }
      : undefined;
  const start = virtualize
    ? Math.max(0, Math.floor(scrollTop / rowHeight) - 3)
    : 0;
  const end = virtualize ? Math.min(rowCount, start + visibleCount) : rowCount;
  const windowRows = virtualize ? sorted.slice(start, end) : sorted;

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const toggleColumn = (key: string) => {
    setHidden((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  return (
    <div className={cn("relative rounded-lg border border-border/60 bg-card", className)}>
      {tableId && (
        <div className="relative flex items-center justify-end gap-1 border-b border-border/40 px-2 py-1">
          <button
            type="button"
            data-testid="table-density-toggle"
            aria-label={`${rowDensity === "compact" ? "Compact rows" : "Comfortable rows"} — switch table density`}
            aria-pressed={rowDensity === "comfortable"}
            onClick={() =>
              setRowDensity((d) => (d === "compact" ? "comfortable" : "compact"))
            }
            className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {rowDensity === "compact" ? "Compact rows" : "Comfortable rows"}
          </button>
          <button
            type="button"
            onClick={() => setColumnsOpen((v) => !v)}
            aria-expanded={columnsOpen}
            className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Columns3 className="h-3.5 w-3.5" />
            Columns
          </button>
          {columnsOpen && (
            <>
              <div
                className="fixed inset-0 z-[var(--z-popover)]"
                onClick={() => setColumnsOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                aria-label="Toggle columns"
                className="absolute right-2 top-full z-[var(--z-popover)] mt-1 max-h-72 w-48 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-lg"
              >
                {columns.map((col) => {
                  const checked = !hidden.includes(col.key);
                  return (
                    <label
                      key={col.key}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-foreground hover:bg-muted"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleColumn(col.key)}
                        disabled={checked && visibleColumns.length === 1}
                        className="h-3 w-3 accent-[hsl(var(--primary))]"
                      />
                      {col.header || "Actions"}
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      <div
        className="overflow-auto"
        data-table-scroll={fillViewport ? "viewport" : maxHeight ? "fixed" : "page"}
        style={scrollStyle}
        onScroll={virtualize ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined}
      >
        <table className="ds-table w-full border-collapse text-sm">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr className="border-b border-border/60">
              {visibleColumns.map((col, colIndex) => {
                const active = sortKey === col.key;
                const SortIcon = !active
                  ? ChevronsUpDown
                  : sortDir === "asc"
                    ? ChevronUp
                    : ChevronDown;
                const pinFirst = stickyFirstColumn && colIndex === 0;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    style={col.width ? { width: col.width } : undefined}
                    aria-sort={
                      active ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                    }
                    className={cn(
                      "whitespace-nowrap bg-card px-3 py-2.5 text-meta font-medium uppercase tracking-wide text-muted-foreground",
                      stickyHeader && "sticky top-0 z-[var(--z-sticky)]",
                      pinFirst &&
                        "left-0 z-[calc(var(--z-sticky)+1)] shadow-[inset_-1px_0_0_hsl(var(--border))]",
                      col.align === "right" && "text-right",
                      col.align === "center" && "text-center",
                      col.align !== "right" && col.align !== "center" && "text-left",
                    )}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded transition-colors hover:text-foreground focus-visible:outline-none",
                          col.align === "right" && "flex-row-reverse",
                          active && "text-foreground",
                        )}
                      >
                        {col.header}
                        <SortIcon className="h-3 w-3 opacity-60" aria-hidden="true" />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {virtualize && start > 0 && (
              <tr aria-hidden="true">
                <td colSpan={visibleColumns.length} style={{ height: start * rowHeight }} />
              </tr>
            )}
            {loading
              ? Array.from({ length: skeletonRows }).map((_, i) => (
                  <tr key={`skeleton-${i}`}>
                    {visibleColumns.map((col) => (
                      <td key={col.key} className={cellPad}>
                        <div className="h-3 w-full max-w-[120px] animate-pulse rounded bg-muted/30" />
                      </td>
                    ))}
                  </tr>
                ))
              : windowRows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      "group transition-colors",
                      onRowClick &&
                        "cursor-pointer hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
                      rowClassName?.(row),
                    )}
                  >
                    {visibleColumns.map((col, colIndex) => {
                      const pinFirst = stickyFirstColumn && colIndex === 0;
                      return (
                        <td
                          key={col.key}
                          className={cn(
                            cellPad,
                            "align-middle text-sm text-foreground",
                            pinFirst &&
                              "sticky left-0 z-[1] bg-card group-hover:bg-muted/40 shadow-[inset_-1px_0_0_hsl(var(--border))]",
                            col.align === "right" && "text-right",
                            col.align === "center" && "text-center",
                            col.className,
                          )}
                        >
                          {col.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            {virtualize && end < rowCount && (
              <tr aria-hidden="true">
                <td
                  colSpan={visibleColumns.length}
                  style={{ height: (rowCount - end) * rowHeight }}
                />
              </tr>
            )}
          </tbody>
        </table>

        {!loading && sorted.length === 0 && empty ? (
          <div className="border-t border-border/40">{empty}</div>
        ) : null}
      </div>
    </div>
  );
}
