"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { listKnowledge, deleteKnowledge, createKnowledge } from "@/api/compiler";
import { AppShell } from "@/components/layout/app-shell";
import { KnowledgeSidebar } from "@/components/knowledge/knowledge-sidebar";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { KnowledgeDocument } from "@/components/knowledge/knowledge-document";
import { KnowledgeDashboard } from "@/components/knowledge/knowledge-dashboard";
import { HelpTrigger } from "@/components/help";
import { PageInfo } from "@/components/layout";
import { useToast } from "@/components/ui/toast";
import type { KnowledgeEntry } from "@/lib/strategy-compiler-engine/types";
import { loadKnowledgeSeed } from "@/lib/static-data";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, RefreshCw, X, PanelLeftClose, PanelLeft, BookOpen } from "lucide-react";

type ViewMode = "dashboard" | "document";

const STORAGE_KEY = "osf-knowledge-entries";

// ── localStorage helpers ──
function loadLocalEntries(): KnowledgeEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as KnowledgeEntry[];
  } catch {
    return [];
  }
}

function saveLocalEntries(entries: KnowledgeEntry[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch { /* quota exceeded */ }
}

function generateId(): string {
  return "kb-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
}

// ── Try backend, never block UI ──
async function tryBackendSeed() {
  const seedEntries = await loadKnowledgeSeed();
  for (const entry of seedEntries) {
    try { await createKnowledge(entry); } catch { /* backend offline */ }
  }
}

async function tryBackendCreate(entry: Omit<KnowledgeEntry, "id" | "createdAt" | "updatedAt">) {
  try { await createKnowledge(entry); } catch { /* backend offline */ }
}

async function tryBackendDelete(id: string) {
  try { await deleteKnowledge(id); } catch { /* backend offline */ }
}

export default function KnowledgePage() {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentState<boolean>("osf-knowledge-sidebar-collapsed", false);

  // Press "/" outside a field to focus knowledge search (Escape clears it in
  // the sidebar input itself).
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      event.preventDefault();
      setSidebarCollapsed(false);
      requestAnimationFrame(() => document.getElementById("knowledge-search-input")?.focus());
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setSidebarCollapsed]);

  const [viewMode, setViewMode] = useState<ViewMode>("dashboard");
  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntry | null>(null);

  const [showNewForm, setShowNewForm] = useState(false);
  const [newEntry, setNewEntry] = useState({
    title: "",
    category: "ARCHITECTURE" as KnowledgeEntry["category"],
    content: "",
    tags: "",
  });

  const [seeding, setSeeding] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const { addToast } = useToast();

  // Sprint 32: backend-first (Postgres KnowledgeEntry is the source of truth);
  // localStorage is only an offline cache/fallback.
  const loadEntries = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const local = loadLocalEntries();
    try {
      const remote = await listKnowledge();
      const remoteEntries = remote ?? [];
      if (remoteEntries.length > 0) {
        setEntries(remoteEntries);
        saveLocalEntries(remoteEntries);
      } else if (local.length > 0) {
        // Migrate legacy localStorage-only entries into the backend once.
        setEntries(local);
        for (const entry of local) {
          void tryBackendCreate(entry);
        }
      } else {
        setEntries([]);
      }
    } catch {
      if (local.length > 0) setEntries(local);
      else setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  // ── Keyboard shortcuts ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSidebarCollapsed(false);
      }
      if (e.key === "Escape") {
        if (viewMode === "document") {
          setViewMode("dashboard");
          setSelectedEntry(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewMode]);

  // ── Sidebar search filter ──
  const filteredEntries = useMemo(() => {
    if (!sidebarSearch.trim()) return entries;
    const q = sidebarSearch.toLowerCase();
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.tags?.some((t) => t.toLowerCase().includes(q))
    );
  }, [entries, sidebarSearch]);

  const handleSelectEntry = useCallback((entry: KnowledgeEntry) => {
    setSelectedEntry(entry);
    setViewMode("document");
  }, []);

  const handleHome = useCallback(() => {
    setViewMode("dashboard");
    setSelectedEntry(null);
  }, []);

  // Sprint 32: delete on the backend first; localStorage cache updated only
  // after the backend confirms (or as offline fallback).
  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await deleteKnowledge(id);
      } catch (error) {
        if (!id.startsWith("kb-")) {
          addToast({
            type: "error",
            title: "Could not delete entry",
            message: error instanceof Error ? error.message : "unknown error",
          });
          return;
        }
      }
      const updated = entries.filter((e) => e.id !== id);
      setEntries(updated);
      saveLocalEntries(updated);
      if (selectedEntry?.id === id) {
        setViewMode("dashboard");
        setSelectedEntry(null);
      }
      addToast({ type: "success", title: "Entry deleted" });
    },
    [entries, selectedEntry, addToast]
  );

  // Sprint 32: create on backend first; local cache fallback only if offline.
  const handleCreate = useCallback(async () => {
    if (!newEntry.title.trim() || !newEntry.content.trim()) return;

    const localEntry: KnowledgeEntry = {
      id: generateId(),
      title: newEntry.title.trim(),
      category: newEntry.category,
      content: newEntry.content.trim(),
      tags: newEntry.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      source: "MANUAL",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let entry = localEntry;
    try {
      const created = await createKnowledge({
        title: localEntry.title,
        category: localEntry.category,
        content: localEntry.content,
        tags: localEntry.tags,
      });
      entry = { ...localEntry, ...(created as Partial<KnowledgeEntry>) };
      addToast({ type: "success", title: "Entry created" });
    } catch {
      addToast({
        type: "warning",
        title: "Backend unavailable",
        message: "Entry kept in the local browser cache only; retry when the API is reachable.",
      });
    }
    const updated = [entry, ...entries];
    setEntries(updated);
    saveLocalEntries(updated);

    setNewEntry({ title: "", category: "ARCHITECTURE", content: "", tags: "" });
    setShowNewForm(false);
  }, [newEntry, entries, addToast]);

  // Sprint 32: seed the backend, then reload from it; local fallback offline.
  // Sprint 4: the seed dataset is fetched on demand from /data (not bundled).
  const handleSeed = useCallback(async () => {
    setSeeding(true);
    let knowledgeSeedData: Awaited<ReturnType<typeof loadKnowledgeSeed>>;
    try {
      knowledgeSeedData = await loadKnowledgeSeed();
    } catch (error) {
      addToast({
        type: "error",
        title: "Seed data unavailable",
        message: error instanceof Error ? error.message : "Could not load the knowledge seed dataset.",
      });
      setSeeding(false);
      return;
    }
    const existingKeys = new Set(entries.map((e) => e.title + "|" + e.category));
    const missing = knowledgeSeedData.filter((s) => !existingKeys.has(s.title + "|" + s.category));
    if (missing.length === 0) {
      addToast({ type: "info", title: "All seed entries already exist" });
      setSeeding(false);
      return;
    }
    let serverSynced = 0;
    for (const entry of missing) {
      try {
        await createKnowledge(entry);
        serverSynced += 1;
      } catch {
        /* counted below */
      }
    }
    if (serverSynced === missing.length) {
      const remote = await listKnowledge().catch(() => null);
      if (remote) {
        setEntries(remote);
        saveLocalEntries(remote);
      }
      addToast({ type: "success", title: `Seeded ${serverSynced} new entries` });
    } else if (serverSynced === 0) {
      const now = new Date().toISOString();
      const localNew = missing.map((s) => ({
        id: generateId(),
        title: s.title,
        category: s.category as KnowledgeEntry["category"],
        content: s.content,
        tags: s.tags || [],
        source: "MANUAL" as const,
        createdAt: now,
        updatedAt: now,
      }));
      const updated = [...localNew, ...entries];
      setEntries(updated);
      saveLocalEntries(updated);
      addToast({
        type: "warning",
        title: `Seeded ${localNew.length} entries locally`,
        message: "Backend unavailable — entries are browser-local until the API is reachable.",
      });
    } else {
      const remote = await listKnowledge().catch(() => null);
      if (remote) {
        setEntries(remote);
        saveLocalEntries(remote);
      }
      addToast({
        type: "warning",
        title: `Seeded ${serverSynced}/${missing.length} entries`,
        message: "Some seed entries could not be saved to the backend.",
      });
    }
    setSeeding(false);
  }, [entries, addToast]);

  const categories = [
    "ARCHITECTURE",
    "STRATEGY",
    "PATTERN",
    "RULE",
    "LESSON",
    "TEMPLATE",
    "MISTAKE",
  ];

  return (
    <>
      <AppShell pageContainerClassName="!p-0">
        <div className="flex h-[calc(100dvh-var(--header-h))] overflow-hidden">
          <KnowledgeSidebar
            entries={filteredEntries}
            selectedId={selectedEntry?.id || null}
            onSelect={handleSelectEntry}
            onHome={handleHome}
            searchQuery={sidebarSearch}
            onSearchChange={setSidebarSearch}
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
          />

          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Top bar */}
            <div className="flex items-center gap-2 px-4 py-2 border-b border-border/30 bg-background/50 shrink-0">
              <button
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-label={sidebarCollapsed ? "Expand knowledge sidebar" : "Collapse knowledge sidebar"}
              >
                {sidebarCollapsed ? (
                  <PanelLeft className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                <span
                  className={viewMode === "dashboard" ? "text-foreground font-medium" : "cursor-pointer hover:text-foreground transition-colors"}
                  onClick={viewMode === "document" ? handleHome : undefined}
                >
                  Knowledge Base
                </span>
                <HelpTrigger topicId="knowledge-base" />
                <PageInfo
                  label="About the knowledge base"
                  description="Search and browse strategy and platform knowledge entries. Use the sidebar to filter by category, press '/' to focus search, and open an entry to copy or print it. Entries are stored server-side when available with a local browser cache fallback."
                />
                {viewMode === "document" && selectedEntry && (
                  <>
                    <span>/</span>
                    <span className="text-foreground font-medium truncate">
                      {selectedEntry.title}
                    </span>
                  </>
                )}
              </div>

              <div className="flex-1" />

              <motion.button
                onClick={() => setShowNewForm(!showNewForm)}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                New Entry
              </motion.button>
              <motion.button
                onClick={handleSeed}
                disabled={seeding}
                whileHover={!seeding ? { scale: 1.03 } : {}}
                whileTap={!seeding ? { scale: 0.97 } : {}}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/50 bg-muted/30 px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={seeding ? "animate-spin h-3.5 w-3.5" : "h-3.5 w-3.5"} />
                Seed
              </motion.button>
            </div>

            {/* New entry form */}
            <AnimatePresence>
              {showNewForm && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                  className="px-4 shrink-0 overflow-hidden"
                >
                  <div className="space-y-3 rounded-lg border border-border/50 bg-muted/30 p-4 mb-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-foreground">Create New Knowledge Entry</span>
                    <button
                      onClick={() => setShowNewForm(false)}
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground transition-colors"
                      aria-label="Close new knowledge entry form"
                      title="Close"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <input
                    value={newEntry.title}
                    onChange={(e) => setNewEntry((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Entry title..."
                    aria-label="New knowledge entry title"
                    aria-invalid={!newEntry.title.trim()}
                    className="w-full rounded-md border border-border/50 bg-background px-3 py-2 text-sm outline-none focus:border-primary/50"
                  />
                  <div className="flex gap-2">
                    <select
                      value={newEntry.category}
                      onChange={(e) => setNewEntry((p) => ({ ...p, category: e.target.value as KnowledgeEntry["category"] }))}
                      className="rounded-md border border-border/50 bg-background px-3 py-2 text-sm outline-none"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                    <input
                      value={newEntry.tags}
                      onChange={(e) => setNewEntry((p) => ({ ...p, tags: e.target.value }))}
                      placeholder="Tags (comma-separated)"
                      className="flex-1 rounded-md border border-border/50 bg-background px-3 py-2 text-sm outline-none focus:border-primary/50"
                    />
                  </div>
                  <textarea
                    value={newEntry.content}
                    onChange={(e) => setNewEntry((p) => ({ ...p, content: e.target.value }))}
                    placeholder="Content (Markdown-like formatting supported)..."
                    aria-label="New knowledge entry content"
                    aria-invalid={!newEntry.content.trim()}
                    rows={5}
                    className="w-full rounded-md border border-border/50 bg-background px-3 py-2 text-sm outline-none focus:border-primary/50 resize-y min-h-[80px]"
                  />
                  <div className="space-y-1 text-meta" role="status">
                    {!newEntry.title.trim() ? <p className="text-accent">Title is required.</p> : null}
                    {!newEntry.content.trim() ? <p className="text-accent">Content is required before saving.</p> : null}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setShowNewForm(false)}
                      className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleCreate}
                      disabled={!newEntry.title.trim() || !newEntry.content.trim()}
                      className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50 hover:bg-primary/90 transition-all"
                    >
                      Save Entry
                    </button>
                  </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Content */}
            <div className="flex-1 overflow-hidden flex">
              {loading && entries.length === 0 ? (
                <div className="flex-1 space-y-3 px-4 py-6" aria-busy="true" aria-label="Loading knowledge base">
                  <div className="h-7 w-64 animate-pulse rounded bg-muted/40" />
                  <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted/20" />
                  <div className="grid grid-cols-1 gap-3 pt-2 lg:grid-cols-3">
                    {[...Array(6)].map((_, i) => (
                      <div key={i} className="h-24 animate-pulse rounded-lg bg-muted/20" />
                    ))}
                  </div>
                </div>
              ) : loadError && entries.length === 0 ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="flex max-w-sm flex-col items-center gap-3 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
                      <span className="text-lg text-destructive" aria-hidden="true">!</span>
                    </div>
                    <div>
                      <h3 className="text-sm font-medium text-foreground">
                        Knowledge base unavailable
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        The backend did not respond. Check your connection and try again.
                      </p>
                    </div>
                    <button
                      onClick={() => void loadEntries()}
                      className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      Retry
                    </button>
                  </div>
                </div>
              ) : entries.length === 0 ? (
                <div className="flex-1 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-3 text-center max-w-sm">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted/30">
                      <svg
                        className="h-6 w-6 text-muted-foreground/80"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                      </svg>
                    </div>
                    <div>
                      <h3 className="text-sm font-medium text-foreground">No knowledge entries yet</h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        Click <strong>Seed</strong> to populate the knowledge base with comprehensive strategy and system documentation.
                      </p>
                    </div>
                    <button
                      onClick={handleSeed}
                      disabled={seeding}
                      className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-all disabled:opacity-50"
                    >
                      {seeding ? "Seeding..." : "Seed Knowledge Base"}
                    </button>
                  </div>
                </div>
              ) : viewMode === "dashboard" ? (
                <KnowledgeDashboard
                  entries={entries}
                  onSelect={handleSelectEntry}
                  onSearchFocus={() => setSidebarCollapsed(false)}
                />
              ) : selectedEntry ? (
                <KnowledgeDocument
                  entry={selectedEntry}
                  onBack={handleHome}
                  onDelete={handleDelete}
                />
              ) : (
                <KnowledgeDashboard
                  entries={entries}
                  onSelect={handleSelectEntry}
                  onSearchFocus={() => setSidebarCollapsed(false)}
                />
              )}
            </div>
          </div>

          {/* Zone 3: knowledge context panel (≥1536px) */}
          <aside
            className="hidden w-[260px] shrink-0 flex-col overflow-y-auto border-l border-border/50 bg-card/40 p-4 2xl:flex"
            data-testid="knowledge-context-panel"
            aria-label="Knowledge context"
          >
            {viewMode === "document" && selectedEntry ? (
              <div className="space-y-4">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Entry details
                  </p>
                  <h2 className="mt-2 break-words text-sm font-semibold text-foreground">
                    {selectedEntry.title}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">{selectedEntry.category}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => { void navigator.clipboard?.writeText(`${selectedEntry.title}\n\n${selectedEntry.content}`).catch(() => undefined); }}
                      className="rounded border border-border px-2 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Copy this entry to the clipboard"
                    >
                      Copy entry
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded border border-border px-2 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
                      title="Print or save this entry as PDF"
                    >
                      Print
                    </button>
                  </div>
                </div>
                {selectedEntry.tags && selectedEntry.tags.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Tags</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(Array.isArray(selectedEntry.tags) ? selectedEntry.tags : String(selectedEntry.tags).split(","))
                        .filter(Boolean)
                        .map((tag) => (
                          <span key={tag} className="rounded-full bg-muted/60 px-1.5 py-0.5 text-xs text-muted-foreground">
                            {tag}
                          </span>
                        ))}
                    </div>
                  </div>
                )}
                {(() => {
                  const related = entries
                    .filter((item) => item.id !== selectedEntry.id && item.category === selectedEntry.category)
                    .slice(0, 6);
                  return related.length > 0 ? (
                    <div>
                      <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                        Related entries
                      </p>
                      <div className="mt-1.5 space-y-1">
                        {related.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectEntry(item)}
                            className="block w-full rounded px-1.5 py-1 text-left text-sm leading-5 text-foreground transition-colors hover:bg-muted/50 hover:text-primary"
                          >
                            {item.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })()}
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Knowledge overview
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {entries.length}
                  </p>
                  <p className="text-xs text-muted-foreground">entries in the knowledge base</p>
                </div>
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    By category
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {categories.map((cat) => {
                      const count = entries.filter((item) => item.category === cat).length;
                      if (!count) return null;
                      return (
                        <div key={cat} className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground">{cat}</span>
                          <span className="font-mono tabular-nums text-foreground">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent entries
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {entries.slice(0, 5).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectEntry(item)}
                        className="block w-full rounded px-1.5 py-1 text-left text-sm leading-5 text-foreground transition-colors hover:bg-muted/50 hover:text-primary"
                      >
                        {item.title}
                      </button>
                    ))}
                    {entries.length === 0 && (
                      <p className="text-xs text-muted-foreground">No entries yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      </AppShell>
    </>
  );
}
