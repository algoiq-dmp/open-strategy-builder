"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Badge, Button,
  AnimatedPage, StaggerContainer, StaggerItem,
  EmptyState, ErrorState, ConfirmDialog, useToast, Skeleton,
} from "@/components/ui";
import { StrategyService, StrategyListItem } from "@/services/backend-service";
import { strategiesQueryOptions } from "@/lib/queries";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  Download,
  FileText,
  GripVertical,
  History,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { ActivityDrawer } from "@/components/strategies/activity-drawer";
import { formatCompactDateTime } from "@/lib/utils";
import { governanceStatusLabel, governanceStatusTone } from "@/lib/risk-governance";
import { StrategyEditDialog } from "@/components/strategies/strategy-edit-dialog";
import { PageHeader } from "@/components/layout";
import { useAuth } from "@/lib/auth-context";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { createStrategy, getStrategy } from "@/api/strategies";
import { toDomainStrategy, toStrategyPayload } from "@/lib/strategy-mapper";
import { StrategySyncService } from "@/api/strategy-sync";

type BankView = "all" | "ready" | "draft" | "active" | "needs_governance";

const BANK_VIEWS: Array<{ value: BankView; label: string }> = [
  { value: "all", label: "All" },
  { value: "ready", label: "Ready" },
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "needs_governance", label: "Needs governance" },
];

function matchesBankView(strategy: StrategyListItem, view: BankView): boolean {
  const status = String(strategy.status || "").toUpperCase();
  if (view === "ready") return status === "READY";
  if (view === "draft") return status === "DRAFT";
  if (view === "active") return status === "ACTIVE";
  if (view === "needs_governance") {
    const gov = String(strategy.governanceStatus || "").toUpperCase();
    return gov !== "APPROVED" && gov !== "READY_FOR_KUBER_ALPHA";
  }
  return true;
}

const statusColors: Record<string, "success" | "warning" | "info" | "neutral" | "destructive"> = {
  ACTIVE: "success", READY: "info", DRAFT: "neutral", VALIDATING: "warning", DISABLED: "destructive",
};

const STORAGE_KEY = "osf-strategy-order";

function loadOrder(): string[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveOrder(ids: string[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch { /* ignore */ }
}

function applyOrder(items: StrategyListItem[], order: string[] | null): StrategyListItem[] {
  if (!order || order.length === 0) return items;
  const map = new Map(items.map((s) => [s.id, s]));
  const ordered: StrategyListItem[] = [];
  for (const id of order) {
    const item = map.get(id);
    if (item) { ordered.push(item); map.delete(id); }
  }
  map.forEach((item) => ordered.push(item));
  return ordered;
}

function SortableStrategyRow({ strategy, canWrite, selected, duplicating, onToggleSelect, onDuplicate, onDelete, onDocs, onOpen, onActivity, onEdit }: {
  strategy: StrategyListItem;
  canWrite: boolean;
  selected: boolean;
  duplicating: boolean;
  onToggleSelect: (id: string) => void;
  onDuplicate: (strategy: StrategyListItem) => void;
  onDelete: (id: string) => void;
  onDocs: (id: string) => void;
  onOpen: (id: string) => void;
  onActivity: (strategy: StrategyListItem) => void;
  onEdit: (strategy: StrategyListItem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: strategy.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.85 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} className={isDragging ? "relative z-50" : ""}>
      <div
        onClick={() => onOpen(strategy.id)}
        data-testid="strategy-row"
        className="group grid cursor-pointer grid-cols-1 gap-x-3 gap-y-2 px-3 py-2.5 transition-colors hover:bg-muted/30 xl:grid-cols-[minmax(0,1fr)_150px_150px_108px_auto] xl:items-center"
      >
        <div className="flex min-w-0 items-center gap-3">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(strategy.id)}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Select ${strategy.name}`}
            className="h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-primary"
          />
          <button
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="-ml-1 cursor-grab p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
            aria-label="Drag to reorder"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <Link
              href={`/strategies/${strategy.id}/docs`}
              onClick={(e) => e.stopPropagation()}
              title={strategy.description || "View full strategy details"}
              className="block truncate text-sm font-medium text-foreground hover:underline"
            >
              {strategy.name}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" size="sm">{strategy.market || "—"}</Badge>
              <Badge variant="outline" size="sm">{strategy.family || "CUSTOM"}</Badge>
              {strategy.creationMode && strategy.creationMode !== "MANUAL" && (
                <Badge variant={strategy.creationMode === "AI_ASSISTED" ? "accent" : "info"} size="sm">
                  {strategy.creationMode === "AI_ASSISTED" ? "AI" : "External"}
                </Badge>
              )}
              <span className="text-xs text-muted-foreground">v{strategy.version}</span>
              <span className="text-xs text-muted-foreground">{strategy.owner}</span>
              {(strategy.legsCount !== undefined || strategy.rulesCount !== undefined || strategy.adjustmentsCount !== undefined) && (
                <span className="text-xs text-muted-foreground">
                  · {strategy.legsCount ?? 0} leg{strategy.legsCount === 1 ? "" : "s"} · {strategy.rulesCount ?? 0} rule{(strategy.rulesCount ?? 0) === 1 ? "" : "s"} · {strategy.adjustmentsCount ?? 0} adjustment{(strategy.adjustmentsCount ?? 0) === 1 ? "" : "s"}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 xl:justify-start">
          <Badge variant={statusColors[strategy.status] || "neutral"} size="sm">{strategy.status}</Badge>
          <Badge variant={strategy.risk === "LOW" ? "success" : strategy.risk === "HIGH" ? "warning" : strategy.risk === "EXTREME" ? "destructive" : "info"} size="sm">{strategy.risk}</Badge>
        </div>

        <div className="flex items-center gap-1.5 xl:justify-start">
          <Badge
            variant={governanceStatusTone(strategy.governanceStatus)}
            size="sm"
            title="Master Risk Governance status (seven mandatory go-live fields)"
          >
            {governanceStatusLabel(strategy.governanceStatus)}
          </Badge>
        </div>

        <span className="hidden text-xs text-muted-foreground xl:inline xl:text-right">
          {formatCompactDateTime(strategy.updatedAt)}
        </span>

        <div className="flex items-center gap-1 xl:justify-end">
          {canWrite ? (
            <Link
              href={`/builder?id=${strategy.id}`}
              onClick={(e) => e.stopPropagation()}
              title="Open in Strategy Builder to view / edit the full strategy"
              className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-sm font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-muted"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
            </Link>
          ) : null}
          {canWrite ? (
            <button
              onClick={(e) => { e.stopPropagation(); onEdit(strategy); }}
              className="p-1 text-muted-foreground hover:text-foreground"
              aria-label={`Quick edit metadata for ${strategy.name}`}
              title="Quick edit name / status / risk profile"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          {canWrite ? (
            <button
              onClick={(e) => { e.stopPropagation(); onDuplicate(strategy); }}
              disabled={duplicating}
              className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-50"
              aria-label={`Duplicate ${strategy.name}`}
              title="Duplicate as a new DRAFT strategy"
            >
              {duplicating ? <Skeleton className="h-4 w-4 rounded" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            </button>
          ) : null}
          <button
            onClick={(e) => { e.stopPropagation(); onActivity(strategy); }}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label={`Activity for ${strategy.name}`}
            title="View activity"
          >
            <History className="h-4 w-4" aria-hidden="true" />
          </button>
          <Link
            href={`/testing/${strategy.id}`}
            onClick={(e) => e.stopPropagation()}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label={`Test and validate ${strategy.name}`}
            title="Test & validate this strategy"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </Link>
          <button
            onClick={(e) => { e.stopPropagation(); onDocs(strategy.id); }}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label={`View strategy details for ${strategy.name}`}
            title="View full strategy details (read-only)"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
          </button>
          {canWrite ? (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(strategy.id); }}
              className="p-1 text-muted-foreground hover:text-destructive"
              aria-label={`Delete ${strategy.name}`}
              title="Delete strategy"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function StrategiesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAccess } = useAuth();
  const canWrite = hasAccess("trader");
  const [order, setOrder] = useState<string[] | null>(null);

  // Read the saved order after hydration to avoid a server/client mismatch.
  useEffect(() => {
    setOrder(loadOrder());
  }, []);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [activityTarget, setActivityTarget] = useState<StrategyListItem | null>(null);
  const [editTarget, setEditTarget] = useState<StrategyListItem | null>(null);
  const [view, setView] = usePersistentState<BankView>("osf-strategy-bank-view", "all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const { addToast } = useToast();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const { data: fetched = [], isLoading: loading, isError, refetch } = useQuery(strategiesQueryOptions);

  const items = useMemo(() => applyOrder(fetched, order), [fetched, order]);

  const viewCounts = useMemo(() => {
    const counts: Record<BankView, number> = { all: items.length, ready: 0, draft: 0, active: 0, needs_governance: 0 };
    for (const item of items) {
      for (const option of BANK_VIEWS) {
        if (option.value !== "all" && matchesBankView(item, option.value)) counts[option.value] += 1;
      }
    }
    return counts;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((s) => {
      if (!matchesBankView(s, view)) return false;
      if (!q) return true;
      return `${s.name} ${s.family ?? ""} ${s.owner ?? ""} ${s.market ?? ""} ${s.status} ${s.version}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, view, search]);

  const selectedStrategies = useMemo(
    () => items.filter((s) => selectedIds.has(s.id)),
    [items, selectedIds],
  );
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((s) => selectedIds.has(s.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) filtered.forEach((s) => next.delete(s.id));
      else filtered.forEach((s) => next.add(s.id));
      return next;
    });
  };

  const handleDelete = async (id: string) => {
    try {
      await StrategyService.remove(id);
      queryClient.setQueryData<StrategyListItem[]>(["strategies"], (old = []) =>
        old.filter((s) => s.id !== id),
      );
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      addToast({ type: "success", title: "Strategy deleted", message: "The strategy has been removed." });
    } catch {
      addToast({
        type: "error",
        title: "Delete failed",
        message: "The backend did not confirm the deletion. Nothing was removed.",
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleDuplicate = async (strategy: StrategyListItem) => {
    setDuplicatingId(strategy.id);
    try {
      const row = await getStrategy(strategy.id);
      const domain = toDomainStrategy(row);
      domain.info = {
        ...domain.info,
        name: `${domain.info.name || strategy.name} (Copy)`.slice(0, 120),
      };
      const payload = toStrategyPayload(domain);
      (payload as any).status = "DRAFT";
      const created = await createStrategy(payload);
      await queryClient.invalidateQueries({ queryKey: ["strategies"] });
      addToast({
        type: "success",
        title: "Strategy duplicated",
        message: `${created?.name || domain.info.name} saved as a new DRAFT. Version history starts fresh.`,
      });
      if (created?.id) router.push(`/builder?id=${created.id}`);
    } catch (err) {
      addToast({
        type: "error",
        title: "Duplicate failed",
        message: err instanceof Error ? err.message : "The backend did not confirm the copy.",
      });
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = items.map((s) => s.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(ids, oldIndex, newIndex);
    setOrder(next);
    saveOrder(next);
  };

  const exportCSV = (rowsToExport: StrategyListItem[] = filtered, filename = "strategies.csv") => {
    const headers = ["Name", "Market", "Status", "Version", "Risk", "Owner", "Updated"];
    const rows = rowsToExport.map((s) => [s.name, s.market, s.status, s.version, s.risk, s.owner, s.updatedAt]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
    addToast({ type: "success", title: "CSV exported", message: `${rowsToExport.length} strategies exported.` });
  };

  const exportPDF = async () => {
    const [{ default: jsPDF }, autoTableModule, { BRAND_PDF_LOGO_DATA_URL, BRAND_PDF_LOGO_ASPECT }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
      import("@/lib/brand-pdf-logo"),
    ]);
    const autoTable = autoTableModule.default ?? autoTableModule;
    const doc = new jsPDF();
    const logoW = 72;
    doc.addImage(BRAND_PDF_LOGO_DATA_URL, "PNG", 14, 10, logoW, logoW / BRAND_PDF_LOGO_ASPECT);
    doc.setFontSize(15);
    doc.setTextColor(15, 43, 92);
    doc.text("Strategies Report", 14, 36);
    doc.setFontSize(10);
    doc.setTextColor(90, 101, 114);
    doc.text(`Generated on ${new Date().toLocaleDateString()}  |  ${filtered.length} strategies`, 14, 42);
    doc.setTextColor(0);
    autoTable(doc, {
      startY: 47,
      head: [["Name", "Market", "Status", "Version", "Risk", "Owner", "Updated"]],
      body: filtered.map((s) => [s.name, s.market, s.status, s.version, s.risk, s.owner, s.updatedAt]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [15, 43, 92], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 246, 236] },
    });
    doc.save("strategies-report.pdf");
    addToast({ type: "success", title: "PDF exported", message: `${filtered.length} strategies exported as PDF.` });
  };

  const queueSelected = async () => {
    if (!canWrite || selectedStrategies.length === 0) return;
    setBulkBusy(true);
    let queued = 0;
    const failures: string[] = [];
    for (const strategy of selectedStrategies) {
      try {
        await StrategySyncService.enqueue(strategy.id);
        queued += 1;
      } catch (err) {
        failures.push(`${strategy.name}: ${err instanceof Error ? err.message : "failed"}`);
      }
    }
    await queryClient.invalidateQueries({ queryKey: ["strategy-sync-status"] });
    addToast({
      type: failures.length > 0 ? "warning" : "success",
      title: "Queue sync complete",
      message: `${queued} queued${failures.length > 0 ? ` · ${failures.length} failed: ${failures.slice(0, 2).join("; ")}` : ""}. Importing never activates a strategy.`,
    });
    if (failures.length === 0) setSelectedIds(new Set());
    setBulkBusy(false);
  };

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="space-y-3">
            <StaggerContainer>
              <StaggerItem>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <PageHeader
                      helpTopic="strategies"
                      title="Strategy Bank"
                      subtitle="Every strategy you build stays here — edit, test and prepare it for Kuber Alpha"
                      meta={
                        <span className="font-mono tabular-nums">
                          {loading ? "Loading strategies…" : `${filtered.length} of ${items.length} shown`}
                          {selectedStrategies.length > 0 ? ` · ${selectedStrategies.length} selected` : ""}
                        </span>
                      }
                      className="pb-0"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => exportCSV()} disabled={filtered.length === 0} className="h-9">
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Export CSV
                    </Button>
                    <Button size="sm" variant="outline" onClick={exportPDF} disabled={filtered.length === 0} className="h-9">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                      Export PDF
                    </Button>
                    <Link
                      href="/readiness"
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      Kuber Alpha Readiness
                    </Link>
                    {canWrite ? (
                      <Link
                        href="/builder?new=1"
                        className="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New Strategy
                      </Link>
                    ) : null}
                  </div>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-2">
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Saved views">
                    {BANK_VIEWS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setView(option.value)}
                        aria-pressed={view === option.value}
                        data-testid={`bank-view-${option.value}`}
                        className={
                          view === option.value
                            ? "inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-2.5 py-1 text-sm font-medium text-primary"
                            : "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                        }
                      >
                        {option.label}
                        <span className="font-mono text-xs tabular-nums opacity-80">{viewCounts[option.value]}</span>
                      </button>
                    ))}
                  </div>
                  <div className="relative ml-auto w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, family, owner, market…"
                      aria-label="Search strategies"
                      className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                </div>
              </StaggerItem>

              {selectedStrategies.length > 0 ? (
                <StaggerItem>
                  <div
                    data-testid="strategy-bulk-bar"
                    className="sticky top-[calc(var(--header-h)+0.25rem)] z-[var(--z-sticky)] flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm shadow-sm backdrop-blur"
                  >
                    <span className="font-medium text-foreground">
                      {selectedStrategies.length} selected
                    </span>
                    <Button size="sm" variant="outline" onClick={() => exportCSV(selectedStrategies, "strategies-selected.csv")}>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Export selected
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => router.push(`/compare?ids=${selectedStrategies.map((s) => s.id).join(",")}`)}
                    >
                      Compare selected
                    </Button>
                    {canWrite ? (
                      <Button size="sm" variant="outline" onClick={() => void queueSelected()} disabled={bulkBusy}>
                        <Send className="h-4 w-4" aria-hidden="true" />
                        {bulkBusy ? "Queueing…" : "Queue sync selected"}
                      </Button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-1 text-meta text-muted-foreground hover:text-foreground"
                      aria-label="Clear selection"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Clear
                    </button>
                  </div>
                </StaggerItem>
              ) : null}

              <StaggerItem>
                {loading ? (
                  <div className="space-y-1.5">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-10 rounded" />
                    ))}
                  </div>
                ) : isError ? (
                  <ErrorState
                    title="Strategy Bank is unavailable"
                    message="The backend did not respond. Check your connection and retry."
                    onRetry={() => void refetch()}
                  />
                ) : filtered.length === 0 ? (
                  <div className="rounded-lg border border-border/50 bg-[hsl(var(--surface))]">
                    <EmptyState
                      title={items.length === 0 ? "Your Strategy Bank is empty" : "No strategies match this view"}
                      description={
                        items.length === 0
                          ? "Build your first strategy, try AI Builder, import a package, or connect an external source. Saved strategies stay here so you can edit, test and prepare them for Kuber Alpha."
                          : "Try changing the saved view or clearing the search."
                      }
                      hint={
                        items.length === 0 && !canWrite
                          ? "Your role is read-only for authoring. Open Testing or Docs to review existing work."
                          : items.length === 0
                            ? "Saving a strategy never activates it or sends orders."
                            : undefined
                      }
                      action={
                        items.length === 0 && canWrite
                          ? { label: "Build a Strategy", onClick: () => router.push("/builder?new=1") }
                          : items.length > 0
                            ? { label: "Clear filters", onClick: () => { setView("all"); setSearch(""); } }
                            : undefined
                      }
                    />
                    {items.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border/40 px-4 py-3 text-sm">
                        <Link href="/ai-builder" className="text-primary hover:underline">AI Builder</Link>
                        <Link href="/import" className="text-primary hover:underline">Import Package</Link>
                        <Link href="/external-sources" className="text-primary hover:underline">External Sources</Link>
                        <Link href="/docs" className="text-muted-foreground hover:text-foreground">Docs</Link>
                        <Link href="/testing" className="text-muted-foreground hover:text-foreground">Test &amp; Validate</Link>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="border border-border/50 bg-[hsl(var(--surface))] overflow-hidden rounded-lg">
                    <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-3 py-2 text-meta text-muted-foreground">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          aria-label="Select all visible strategies"
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                        Select all visible
                      </label>
                      <span className="ml-auto">Drag rows to reorder · order is saved in this browser</span>
                    </div>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                      <SortableContext items={filtered.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                        <div className="divide-y divide-border/50">
                          {filtered.map((s) => (
                            <SortableStrategyRow
                              key={s.id}
                              strategy={s}
                              canWrite={canWrite}
                              selected={selectedIds.has(s.id)}
                              duplicating={duplicatingId === s.id}
                              onToggleSelect={toggleSelect}
                              onDuplicate={handleDuplicate}
                              onDelete={setDeleteTarget}
                              onDocs={(id) => router.push(`/strategies/${id}/docs`)}
                              onOpen={(id) => router.push(`/builder?id=${id}`)}
                              onActivity={setActivityTarget}
                              onEdit={setEditTarget}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  </div>
                )}
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </AppShell>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget)}
        title="Delete Strategy"
        message="Delete this strategy and its version history? The linked rule-template mirror, canonical export link and import reference may stop working. This cannot be undone; consider exporting a package first."
        confirmLabel="Delete"
        variant="destructive"
      />

      <StrategyEditDialog
        strategy={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={(updated) => {
          queryClient.setQueryData<StrategyListItem[]>(["strategies"], (old = []) =>
            old.map((s) => (s.id === updated.id ? updated : s)),
          );
          addToast({ type: "success", title: "Strategy updated", message: `${updated.name} saved.` });
        }}
      />

      <ActivityDrawer
        open={!!activityTarget}
        onClose={() => setActivityTarget(null)}
        strategyId={activityTarget?.id}
        strategyName={activityTarget?.name}
      />
    </>
  );
}
