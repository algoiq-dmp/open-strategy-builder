"use client";

import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import {
  AnimatedPage,
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  Skeleton,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import {
  deleteAiAttachment,
  explainAiSession,
  getAiSession,
  listAiSessions,
  saveAiStrategy,
  sendAiMessage,
  startAiSession,
  submitAiApproval,
  uploadAiAttachment,
  type AiLanguage,
  type AiSessionDetail,
  type AiSessionSummary,
} from "@/api/ai-strategy";
import { AI_STATUS_META } from "@/lib/ai-strategy";
import { formatWhen } from "@/lib/external-sources";
import { AiChatThread } from "@/components/ai-builder/chat-thread";
import { AiPreviewPanel } from "@/components/ai-builder/preview-panel";
import { MessageSquarePlus, Plus, Sparkles } from "lucide-react";

const LANGUAGE_OPTIONS: Array<{ value: "auto" | AiLanguage; label: string }> = [
  { value: "auto", label: "Language: auto-detect" },
  { value: "en", label: "English" },
  { value: "hi", label: "हिंदी (Hindi)" },
  { value: "gu", label: "ગુજરાતી (Gujarati)" },
];

/**
 * Sprint 24 — Part 9 AI Builder screen: conversational thread, session history,
 * live requirement summary + configuration preview, validation results,
 * explanation and the explicit approval → save workflow.
 */
export default function AiBuilderPage() {
  const { hasAccess } = useAuth();
  // Sprint 6: backend AI routes require analyst+; gate the UI consistently so
  // viewers never see interactive conversation controls that would 403.
  const canInteract = hasAccess("analyst");
  const canWrite = hasAccess("trader");
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [language, setLanguage] = useState<"auto" | AiLanguage>("auto");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const autoSelected = useRef(false);

  const sessionsQuery = useQuery({
    queryKey: ["ai-sessions"],
    queryFn: listAiSessions,
    enabled: canInteract,
  });
  const sessions = canInteract ? sessionsQuery.data ?? [] : [];

  const sessionQuery = useQuery({
    queryKey: ["ai-session", activeId],
    queryFn: () => getAiSession(activeId!),
    enabled: Boolean(activeId) && canInteract,
  });
  const session = sessionQuery.data ?? null;

  // Open the most recent session once, on first load.
  useEffect(() => {
    if (!canInteract || autoSelected.current || activeId) return;
    if (sessions.length > 0) {
      autoSelected.current = true;
      setActiveId(sessions[0].id);
    }
  }, [canInteract, sessions, activeId]);

  const storeSession = (data: AiSessionDetail) => {
    queryClient.setQueryData(["ai-session", data.id], data);
    void queryClient.invalidateQueries({ queryKey: ["ai-sessions"] });
  };

  const startNewSession = async () => {
    setBusyAction("new");
    try {
      const created = await startAiSession({ language });
      storeSession(created);
      setActiveId(created.id);
    } catch (err) {
      addToast({
        type: "error",
        title: "Could not start a session",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSend = async (message: string): Promise<boolean> => {
    if (!session) return false;
    setSending(true);
    try {
      const mode = session.pendingQuestions.length > 0 ? "clarification" : "requirement";
      const updated = await sendAiMessage(session.id, message, mode);
      storeSession(updated);
      return true;
    } catch (err) {
      addToast({
        type: "error",
        title: "Message failed",
        message: err instanceof Error ? err.message : "The AI service could not process the message.",
      });
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleUpload = async (file: File) => {
    if (!session) {
      addToast({
        type: "warning",
        title: "Start a conversation first",
        message: "Create a conversation, then attach the strategy details file or image.",
      });
      return;
    }
    setUploading(true);
    try {
      const updated = await uploadAiAttachment(session.id, file);
      storeSession(updated);
      addToast({
        type: "success",
        title: `Attached ${updated.attachment.filename}`,
        message: `${updated.attachment.kind} · ${updated.attachment.charCount} characters extracted${
          updated.pendingQuestions.length > 0
            ? ` · ${updated.pendingQuestions.length} pending detail(s) the AI still needs`
            : ""
        }`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Attachment failed",
        message: err instanceof Error ? err.message : "The server rejected the file.",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!session) return;
    try {
      const updated = await deleteAiAttachment(session.id, attachmentId);
      storeSession(updated);
      addToast({
        type: "info",
        title: "Attachment removed",
        message: "The stored attachment record was removed. Extracted text already sent in chat history remains.",
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Could not remove attachment",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
    }
  };

  const handleApproveAndSave = async (options?: { acknowledgeWarnings?: boolean }) => {
    if (!session?.preview.generationId) return;
    const generationId = session.preview.generationId;
    setBusyAction("approve");
    try {
      const approval = await submitAiApproval(session.id, {
        generationId,
        decision: "APPROVED",
        acknowledgeWarnings: options?.acknowledgeWarnings === true,
      });
      storeSession(approval.session);
      setBusyAction("save");
      const saved = await saveAiStrategy(session.id, generationId);
      storeSession(saved.session);
      addToast({
        type: "success",
        title: "Strategy saved as draft",
        message: `${saved.templateCode ?? saved.templateId} created. Live trading is not activated.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Could not complete approval & save",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
      void queryClient.invalidateQueries({ queryKey: ["ai-session", session.id] });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveApproved = async () => {
    if (!session) return;
    setBusyAction("save");
    try {
      const saved = await saveAiStrategy(session.id, session.preview.generationId ?? undefined);
      storeSession(saved.session);
      addToast({
        type: "success",
        title: "Strategy saved as draft",
        message: `${saved.templateCode ?? saved.templateId} created. Live trading is not activated.`,
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Save failed",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async () => {
    if (!session?.preview.generationId) return;
    setBusyAction("reject");
    try {
      const result = await submitAiApproval(session.id, {
        generationId: session.preview.generationId,
        decision: "REJECTED",
      });
      storeSession(result.session);
      addToast({
        type: "info",
        title: "Configuration rejected",
        message: "No strategy was created. Start a new conversation to build another one.",
      });
    } catch (err) {
      addToast({
        type: "error",
        title: "Could not reject",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExplain = async () => {
    if (!session) return;
    setBusyAction("explain");
    try {
      const result = await explainAiSession(session.id);
      storeSession(result.session);
    } catch (err) {
      addToast({
        type: "error",
        title: "Could not generate an explanation",
        message: err instanceof Error ? err.message : "The server rejected the request.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleModify = () => {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: "nearest" });
  };

  if (!canInteract) {
    return (
      <AppShell>
        <AnimatedPage>
          <div className="space-y-3">
            <PageHeader
              helpTopic="ai-builder"
              title="AI Strategy Builder"
              subtitle="Conversational strategy configuration is restricted to analyst, trader, risk approver and admin roles."
            />
            <Card className="p-4" data-testid="ai-builder-restricted">
              <p className="text-sm text-muted-foreground">
                AI Strategy Builder requires analyst, trader, risk approver or admin access. Your current role is read-only and
                cannot view conversations or start a session.
              </p>
            </Card>
          </div>
        </AnimatedPage>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <AnimatedPage>
        <div className="flex flex-col gap-3 2xl:h-[calc(100dvh-var(--header-h)-2*var(--content-py))]">
          <PageHeader helpTopic="ai-builder"
            title="AI Strategy Builder"
            subtitle="Describe a trading idea in plain language — the assistant asks what is missing, configures the real strategy fields, validates and explains them, and saves only after you approve"
            meta={
              <span>
                {sessions.length} conversation{sessions.length === 1 ? "" : "s"} · saving creates a DRAFT strategy, never live trading
              </span>
            }
            actions={
              <>
                <Select
                  className="h-8 w-40 text-xs"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as "auto" | AiLanguage)}
                  options={LANGUAGE_OPTIONS}
                  aria-label="Conversation language"
                />
                <Button size="sm" disabled={busyAction === "new"} onClick={() => void startNewSession()}>
                  <Plus className="h-3.5 w-3.5" />
                  {busyAction === "new" ? "Starting…" : "New conversation"}
                </Button>
              </>
            }
          />

          <div
            className="workbench-grid workbench-grid--ai workbench-grid--fill min-h-0 flex-1"
            data-testid="ai-builder-workbench"
          >
            {/* Zone 1: session history rail */}
            <Card
              className="workbench-pane flex h-full min-h-0 flex-col p-2.5"
              data-zone="sessions"
              data-testid="ai-builder-sessions-zone"
            >
              <div className="flex shrink-0 items-center justify-between px-1 pb-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Conversations
                </h2>
                <span className="text-xs text-muted-foreground">{sessions.length}</span>
              </div>
              {sessionsQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : sessions.length === 0 ? (
                <p className="px-1 py-6 text-center text-xs text-muted-foreground">
                  No conversations yet. Start one to describe your strategy idea.
                </p>
              ) : (
                <ul className="min-h-0 max-h-[360px] flex-1 space-y-1 overflow-y-auto pr-1 2xl:max-h-none" tabIndex={0} aria-label="Conversation history">
                  {sessions.map((item: AiSessionSummary) => {
                    const meta = AI_STATUS_META[item.status] ?? {
                      label: item.status,
                      variant: "neutral" as const,
                    };
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            autoSelected.current = true;
                            setActiveId(item.id);
                          }}
                          className={`w-full rounded-md px-2 py-1.5 text-left transition-colors ${
                            activeId === item.id
                              ? "bg-muted/60 text-foreground ring-1 ring-primary/40"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-sm font-medium">{item.title}</span>
                            <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground">
                            <span>{formatWhen(item.updatedAt)}</span>
                            <span>{item.messageCount} msg</span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {/* Zone 2: chat thread */}
            <div
              className="min-w-0 h-[calc(100dvh-260px)] min-h-[520px] 2xl:h-full 2xl:min-h-0"
              data-zone="chat"
              data-testid="ai-builder-chat-zone"
            >
              {sessionQuery.isLoading && activeId ? (
                <Card className="h-full p-4">
                  <Skeleton className="h-8 w-48" />
                  <Skeleton className="mt-4 h-24 w-full" />
                  <Skeleton className="mt-3 h-24 w-2/3" />
                </Card>
              ) : session ? (
                <AiChatThread
                  session={session}
                  sending={sending}
                  uploading={uploading}
                  onSend={handleSend}
                  onUpload={handleUpload}
                  onDeleteAttachment={handleDeleteAttachment}
                  inputRef={inputRef}
                />
              ) : (
                <Card className="flex h-full min-h-[420px] items-center justify-center">
                  <EmptyState
                    icon={<Sparkles className="h-10 w-10 text-muted-foreground/80" />}
                    title="Build a strategy by describing it"
                    description="Tell the assistant the underlying, strategy idea, expiry and maximum acceptable loss. It asks for anything missing, then shows the complete configuration for your approval before saving."
                    action={{ label: "Start a conversation", onClick: () => void startNewSession() }}
                  />
                </Card>
              )}
            </div>

            {/* Zone 3: live preview & approval context pane */}
            <div
              className="workbench-pane min-h-0 min-w-0 overflow-y-auto pr-1"
              tabIndex={0}
              aria-label="Live preview and approval context"
              data-zone="preview"
              data-testid="ai-builder-preview-zone"
            >
              {session ? (
                <AiPreviewPanel
                  session={session}
                  canWrite={canWrite}
                  busyAction={busyAction}
                  onApproveAndSave={(options) => void handleApproveAndSave(options)}
                  onSave={() => void handleSaveApproved()}
                  onReject={() => void handleReject()}
                  onExplain={() => void handleExplain()}
                  onModify={handleModify}
                  onNewSession={() => void startNewSession()}
                />
              ) : (
                <Card className="p-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <MessageSquarePlus className="h-4 w-4" />
                    Requirement summary, validation and the approval step will appear here.
                  </div>
                </Card>
              )}
            </div>
          </div>
        </div>
      </AnimatedPage>
    </AppShell>
  );
}
