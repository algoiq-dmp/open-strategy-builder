"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import {
  Select, Badge, Button,
  AnimatedPage, StaggerContainer, StaggerItem,
  EmptyState, ConfirmDialog, useToast, Skeleton,
} from "@/components/ui";
import { StrategyService, StrategyListItem } from "@/services/backend-service";
import { strategiesQueryOptions } from "@/lib/queries";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GripVertical, FileText, History, Pencil, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { ActivityDrawer } from "@/components/strategies/activity-drawer";
import { formatCompactDateTime } from "@/lib/utils";
import { governanceStatusLabel, governanceStatusTone } from "@/lib/risk-governance";
import { StrategyEditDialog } from "@/components/strategies/strategy-edit-dialog";
import { PageHeader } from "@/components/layout";
import { useAuth } from "@/lib/auth-context";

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

function SortableStrategyRow({ strategy, canWrite, onDelete, onDocs, onOpen, onActivity, onEdit }: {
  strategy: StrategyListItem;
  canWrite: boolean;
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
          <button
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="-ml-1 cursor-grab p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
            aria-label="Drag to reorder"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <div className="min-w-0">
            <Link
              href={`/strategies/${strategy.id}/docs`}
              onClick={(e) => e.stopPropagation()}
              title={strategy.description || "View full strategy details"}
              className="block truncate text-xs font-medium text-foreground hover:underline"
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
              className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-muted"
            >
              <Pencil className="h-3 w-3" /> Edit
            </Link>
          ) : null}
          {canWrite ? (
            <button
              onClick={(e) => { e.stopPropagation(); onEdit(strategy); }}
              className="p-1 text-muted-foreground hover:text-foreground"
              aria-label={`Quick edit metadata for ${strategy.name}`}
              title="Quick edit name / status / risk profile"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            onClick={(e) => { e.stopPropagation(); onActivity(strategy); }}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label={`Activity for ${strategy.name}`}
            title="View activity"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          <Link
            href={`/testing/${strategy.id}`}
            onClick={(e) => e.stopPropagation()}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label={`Test and validate ${strategy.name}`}
            title="Test & validate this strategy"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
          </Link>
          <button
            onClick={(e) => { e.stopPropagation(); onDocs(strategy.id); }}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label={`View strategy details for ${strategy.name}`}
            title="View full strategy details (read-only)"
          >
            <FileText className="h-3.5 w-3.5" />
          </button>
          {canWrite ? (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(strategy.id); }}
              className="p-1 text-muted-foreground hover:text-destructive"
              aria-label={`Delete ${strategy.name}`}
              title="Delete strategy"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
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
  const [statusFilter, setStatusFilter] = useState("all");
  const { addToast } = useToast();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const { data: fetched = [], isLoading: loading, isError, refetch } = useQuery(strategiesQueryOptions);

  const items = useMemo(() => applyOrder(fetched, order), [fetched, order]);

  const filtered = statusFilter === "all" ? items : items.filter((s) => s.status === statusFilter.toUpperCase());

  const handleDelete = async (id: string) => {
    try {
      await StrategyService.remove(id);
      queryClient.setQueryData<StrategyListItem[]>(["strategies"], (old = []) =>
        old.filter((s) => s.id !== id),
      );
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

  const exportCSV = () => {
    const headers = ["Name", "Market", "Status", "Version", "Risk", "Owner", "Updated"];
    const rows = filtered.map((s) => [s.name, s.market, s.status, s.version, s.risk, s.owner, s.updatedAt]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "strategies.csv"; a.click();
    URL.revokeObjectURL(url);
    addToast({ type: "success", title: "CSV exported", message: `${filtered.length} strategies exported.` });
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

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="space-y-3">
            <StaggerContainer>
              <StaggerItem>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <PageHeader helpTopic="strategies" title="Strategy Bank" subtitle="Every strategy you build stays here — edit, test and prepare it for Kuber Alpha" className="pb-0" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                          aria-label="Filter by status"
                          className="w-36 h-7 text-xs"
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value)}
                          options={[
                            { value: "all", label: "All Status" },
                            { value: "active", label: "Active" },
                            { value: "draft", label: "Draft" },
                            { value: "ready", label: "Ready" },
                          ]}
                        />
                    <Button size="sm" variant="outline" onClick={exportCSV} disabled={filtered.length === 0} className="h-7 text-xs">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      Export CSV
                    </Button>
                    <Button size="sm" variant="outline" onClick={exportPDF} disabled={filtered.length === 0} className="h-7 text-xs">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>
                      Export PDF
                    </Button>
                    <Link
                      href="/readiness"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      Kuber Alpha Readiness
                    </Link>
                    {canWrite ? (
                      <Link
                        href="/builder?new=1"
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                        New Strategy
                      </Link>
                    ) : null}
                  </div>
                </div>
              </StaggerItem>

              <StaggerItem>
                {loading ? (
                  <div className="space-y-1.5">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-10 rounded" />
                    ))}
                  </div>
                ) : isError ? (
                  <EmptyState
                    title="Strategies unavailable"
                    description="The backend did not respond. Check your connection and retry."
                    action={{ label: "Retry", onClick: () => void refetch() }}
                  />
                ) : filtered.length === 0 ? (
                  <EmptyState
                    title={items.length === 0 ? "Your Strategy Bank is empty" : "No strategies match this filter"}
                    description={items.length === 0 ? "Build your first strategy; it stays here so you can edit it, test it and prepare it for Kuber Alpha." : "Try changing the status filter."}
                    action={items.length === 0 && canWrite ? { label: "Build a Strategy", onClick: () => router.push("/builder?new=1") } : undefined}
                  />
                ) : (
                  <div className="border border-border/50 bg-[hsl(var(--surface))] overflow-hidden rounded-lg">
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                      <SortableContext items={filtered.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                        <div className="divide-y divide-border/50">
                          {filtered.map((s) => (
                            <SortableStrategyRow
                              key={s.id}
                              strategy={s}
                              canWrite={canWrite}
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
        message="Are you sure you want to delete this strategy? This action cannot be undone."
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
