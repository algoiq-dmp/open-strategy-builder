"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { listSessions, createSession, deleteSession, SessionListItem } from "@/api/compiler";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { SlideUp } from "@/components/ui/css-animations";
import { ConfirmDialog, Input, useToast } from "@/components/ui";
import { PageHeader } from "@/components/layout";

const SESSION_EXAMPLES = [
  "Weekly Nifty Iron Condor",
  "BankNifty short strangle with wing hedge",
  "Momentum breakout with ATR stop",
];

export default function CompilerSessionsPage() {
  const { addToast } = useToast();
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "title" | "status">("newest");
  const [deleteTarget, setDeleteTarget] = useState<SessionListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visibleSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = sessions.filter((s) =>
      !q ? true : `${s.title} ${s.status} ${s.inputType}`.toLowerCase().includes(q),
    );
    const copy = [...rows];
    copy.sort((a, b) => {
      if (sortBy === "title") return String(a.title).localeCompare(String(b.title));
      if (sortBy === "status") return String(a.status).localeCompare(String(b.status));
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return copy;
  }, [sessions, search, sortBy]);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listSessions();
      setSessions(data ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load compiler sessions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const handleCreate = async () => {
    if (!title.trim() || creating) return;
    setCreating(true);
    setActionError(null);
    try {
      const session = await createSession({ title: title.trim() });
      if (session) {
        setSessions((prev) => [{ ...session, _count: { messages: 0, requirements: 0 } } as SessionListItem, ...prev]);
        setTitle("");
        setShowNew(false);
      } else {
        setActionError("Could not create session.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not create session";
      setActionError(message);
      addToast({ type: "error", title: "Could not create session", message });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteSession(deleteTarget.id);
      setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      addToast({ type: "success", title: "Session deleted" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not delete session";
      setActionError(message);
      addToast({ type: "error", title: "Could not delete session", message });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = {
      DRAFT: "bg-muted text-muted-foreground",
      COLLECTING: "bg-primary/10 text-primary",
      ANALYZING: "bg-accent/10 text-accent",
      ARCHITECTING: "bg-purple-500/10 text-purple-500",
      GENERATING: "bg-accent/10 text-accent",
      VALIDATING: "bg-cyan-500/10 text-cyan-500",
      COMPLETE: "bg-terminal-green/10 text-terminal-green",
      ERROR: "bg-destructive/10 text-destructive",
    };
    return (
      <span className={`rounded-full px-1.5 py-0.5 text-sm font-medium ${colors[status] || colors.DRAFT}`}>
        {status}
      </span>
    );
  };

  return (
    <>
      <AppShell>
        <AnimatedPage>
        <div className="mb-3">
          <PageHeader
            helpTopic="compiler"
            title="Compiler Sessions"
            subtitle="Design-aid sessions that help turn an idea into a structured strategy draft. A session is never an approval, never activates a strategy and never sends orders — review and save drafts in Builder or AI Builder."
            meta={<span>{sessions.length} session{sessions.length !== 1 ? "s" : ""}</span>}
            className="pb-0"
            actions={
              <button
                onClick={() => setShowNew(!showNew)}
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                {showNew ? "Cancel" : "New Session"}
              </button>
            }
          />
        </div>

        <div
          data-testid="compiler-design-aid-note"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-meta text-muted-foreground"
        >
          <span><span className="font-medium text-foreground">Design aid only.</span> Generated output is advisory and must be reviewed in the Builder; nothing here approves or activates a strategy.</span>
          <Link href="/builder?new=1" className="font-medium text-primary hover:underline">Open Builder</Link>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sessions by title, status or input type…"
            aria-label="Search compiler sessions"
            className="h-8 w-full sm:w-72"
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort compiler sessions"
            className="h-8 rounded-md border border-border/50 bg-background px-2 text-sm outline-none"
          >
            <option value="newest">Sort: Newest first</option>
            <option value="title">Sort: Title A→Z</option>
            <option value="status">Sort: Status</option>
          </select>
          <span className="text-meta text-muted-foreground">
            {visibleSessions.length} of {sessions.length} shown
          </span>
          {search.trim() ? (
            <button type="button" onClick={() => setSearch("")} className="text-meta text-primary hover:underline">
              Clear search
            </button>
          ) : null}
        </div>

        {showNew && (
          <SlideUp className="mb-3 space-y-2 rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3">
            <label htmlFor="compiler-session-title" className="block text-sm font-medium">Session Title</label>
            <div className="flex gap-2">
              <input
                id="compiler-session-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleCreate()}
                placeholder="e.g., Weekly Nifty Iron Condor"
                className="flex-1 rounded-md border border-border/50 bg-background px-3 py-1.5 text-sm outline-none focus:border-primary/50"
                autoFocus
              />
              <button
                onClick={() => void handleCreate()}
                disabled={creating || !title.trim()}
                title={!title.trim() ? "Enter a session title first" : "Create compiler session"}
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-transform hover:scale-[1.02] disabled:opacity-50 active:scale-[0.98]"
              >
                {creating ? "Creating..." : "Create"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
              <span>Examples:</span>
              {SESSION_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setTitle(example)}
                  className="rounded-full border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground"
                >
                  {example}
                </button>
              ))}
            </div>
          </SlideUp>
        )}

        {actionError && (
          <div className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/50" />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-destructive/40 p-4">
            <p className="text-sm text-destructive">Could not load sessions: {loadError}</p>
            <button
              onClick={() => void load()}
              className="mt-2 rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
            >
              Retry
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/50 py-12">
            <div className="mb-3 rounded-full bg-muted p-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground" aria-hidden="true">
                <polyline points="16 3 21 3 21 8" /><line x1="4" y1="20" x2="21" y2="3" /><polyline points="21 16 21 21 16 21" /><line x1="15" y1="15" x2="21" y2="21" /><line x1="4" y1="4" x2="9" y2="9" />
              </svg>
            </div>
            <h3 className="mb-1 text-sm font-medium">No sessions yet</h3>
            <p className="mb-3 max-w-md text-center text-xs text-muted-foreground">Create a new design-aid session to start structuring a strategy idea. Output is advisory only and must be reviewed in Builder.</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => setShowNew(true)}
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                Create First Session
              </button>
              <Link href="/ai-builder" className="text-sm text-primary hover:underline">Or try AI Builder</Link>
              <Link href="/builder?new=1" className="text-sm text-muted-foreground hover:text-foreground">Open Builder</Link>
            </div>
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/50 py-10 text-center">
            <p className="text-sm font-medium text-foreground">No sessions match “{search.trim()}”</p>
            <button type="button" onClick={() => setSearch("")} className="mt-1 text-meta text-primary hover:underline">
              Clear search
            </button>
          </div>
        ) : (
          <StaggerContainer className="space-y-2" data-testid="compiler-sessions-list">
            {visibleSessions.map((session) => (
              <StaggerItem key={session.id}>
                <div className="group relative rounded-lg border border-border/50 bg-[hsl(var(--surface))] transition-all hover:border-primary/30">
                  <Link
                    href={`/compiler/sessions/${session.id}`}
                    className="block p-3 pr-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <h3 className="truncate text-sm font-medium">{session.title}</h3>
                          {statusBadge(session.status)}
                        </div>
                        <p className="text-meta text-muted-foreground">
                          {session._count.messages} message{session._count.messages === 1 ? "" : "s"} · {session._count.requirements} requirement{session._count.requirements === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                      <span>{new Date(session.createdAt).toLocaleDateString()}</span>
                      <span className="h-1 w-1 rounded-full bg-border" />
                      <span>{session.inputType}</span>
                      <span className="ml-auto text-primary">Open session →</span>
                    </div>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Delete ${session.title}`}
                    title="Delete session"
                    onClick={() => setDeleteTarget(session)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                    </svg>
                  </button>
                </div>
              </StaggerItem>
            ))}
          </StaggerContainer>
        )}
      </AnimatedPage>
      </AppShell>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Delete compiler session"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}" and its messages? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete"
        variant="destructive"
      />
    </>
  );
}
