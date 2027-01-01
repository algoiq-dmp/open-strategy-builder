"use client";

import React, { useEffect, useState } from "react";
import { listSessions, createSession, deleteSession, SessionListItem } from "@/api/compiler";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { SlideUp } from "@/components/ui/css-animations";
import { ConfirmDialog, useToast } from "@/components/ui";
import { PageHeader } from "@/components/layout";

export default function CompilerSessionsPage() {
  const { addToast } = useToast();
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SessionListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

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
      <span className={`rounded-full px-1.5 py-0.5 text-xs font-medium ${colors[status] || colors.DRAFT}`}>
        {status}
      </span>
    );
  };

  return (
    <>
      <AppShell>
        <AnimatedPage>
        <div className="mb-3">
          <PageHeader helpTopic="compiler" title="Compiler Sessions" subtitle="AI-powered strategy compilation sessions" className="pb-0" />
        </div>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {sessions.length} session{sessions.length !== 1 ? "s" : ""}
          </p>
          <button
            onClick={() => setShowNew(!showNew)}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors hover:scale-[1.02] active:scale-[0.98]"
          >
            {showNew ? "Cancel" : "New Session"}
          </button>
        </div>

        {showNew && (
          <SlideUp className="mb-3 rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3">
            <label className="mb-1.5 block text-xs font-medium">Session Title</label>
            <div className="flex gap-2">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleCreate()}
                placeholder="e.g., Weekly Nifty Iron Condor"
                className="flex-1 rounded-md border border-border/50 bg-background px-3 py-1.5 text-xs outline-none focus:border-primary/50"
                autoFocus
              />
              <button
                onClick={() => void handleCreate()}
                disabled={creating || !title.trim()}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50 hover:scale-[1.02] active:scale-[0.98] transition-transform"
              >
                {creating ? "Creating..." : "Create"}
              </button>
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
              className="mt-2 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Retry
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/50 py-12">
            <div className="mb-3 rounded-full bg-muted p-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground">
                <polyline points="16 3 21 3 21 8" /><line x1="4" y1="20" x2="21" y2="3" /><polyline points="21 16 21 21 16 21" /><line x1="15" y1="15" x2="21" y2="21" /><line x1="4" y1="4" x2="9" y2="9" />
              </svg>
            </div>
            <h3 className="mb-1 text-xs font-medium">No sessions yet</h3>
            <p className="mb-3 text-xs text-muted-foreground">Create a new session to start compiling strategies with AI.</p>
            <button
              onClick={() => setShowNew(true)}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:scale-[1.02] active:scale-[0.98] transition-transform"
            >
              Create First Session
            </button>
          </div>
        ) : (
          <StaggerContainer className="space-y-2">
            {sessions.map((session) => (
              <StaggerItem key={session.id}>
                <a
                  href={`/compiler/sessions/${session.id}`}
                  className="group relative block rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3 hover:border-primary/30 hover:translate-x-[3px] transition-all"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <h3 className="text-xs font-medium truncate">{session.title}</h3>
                        {statusBadge(session.status)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {session._count.messages} messages · {session._count.requirements} requirements
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${session.title}`}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDeleteTarget(session); }}
                      className="ml-3 rounded p-1 text-muted-foreground/80 hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                      </svg>
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{new Date(session.createdAt).toLocaleDateString()}</span>
                    <span className="h-1 w-1 rounded-full bg-border" />
                    <span>{session.inputType}</span>
                  </div>
                </a>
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
