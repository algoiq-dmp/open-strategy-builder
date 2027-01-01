"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { ChatMessage } from "./chat-message";
import { ChatInput } from "./chat-input";
import { VoiceInput } from "./voice-input";
import { DocumentUpload } from "./document-upload";
import { getSession, sendMessage } from "@/api/compiler";
import { conversationEngine } from "@/lib/strategy-compiler-engine/conversation-engine";
import type { CompilerSession, CompilerMessage, CompilerRequirement } from "@/lib/strategy-compiler-engine/types";

type InputMode = "text" | "voice" | "document";

interface ConversationWorkspaceProps {
  sessionId: string;
}

export function ConversationWorkspace({ sessionId }: ConversationWorkspaceProps) {
  const [session, setSession] = useState<CompilerSession | null>(null);
  const [messages, setMessages] = useState<CompilerMessage[]>([]);
  const [requirements, setRequirements] = useState<CompilerRequirement[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>("text");
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getSession(sessionId);
      if (data) {
        setSession(data as unknown as CompilerSession);
        setMessages(data.messages || []);
        setRequirements(data.requirements || []);
      } else {
        setSession(null);
        setLoadError("Session not found.");
      }
    } catch (error) {
      setSession(null);
      setLoadError(
        error instanceof Error ? error.message : "Could not load the compiler session.",
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => { void loadSession(); }, [loadSession]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages]);

  const handleSend = useCallback(async (content?: string) => {
    const text = (content || input).trim();
    if (!text || sending) return;
    setSending(true);
    setSendError(null);

    try {
      const result = await sendMessage(sessionId, { content: text, role: "USER", messageType: "ANSWER" });
      if (result) {
        setMessages(result.messages || []);
        setRequirements(result.requirements || []);

        // Quick local parse for instant requirement highlighting
        const parsed = conversationEngine.parseIdea(text);
        if (Object.keys(parsed).length > 0) {
          setRequirements((prev) =>
            prev.map((r) => {
              const val = parsed[r.field];
              if (val && r.status === "PENDING") {
                return { ...r, value: val, status: "COLLECTED" as const };
              }
              return r;
            })
          );
        }
      }
      setInput("");
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : "Could not send the message. Please try again.",
      );
    } finally {
      setSending(false);
    }
  }, [input, sending, sessionId]);

  const handleVoiceTranscript = (text: string) => {
    setInput((prev) => prev + text + " ");
  };

  const handleDocumentContent = (text: string, filename: string) => {
    handleSend(`[Uploaded: ${filename}]\n\n${text.substring(0, 2000)}`);
  };

  const completionPercent = conversationEngine.getCompletionPercent(requirements);
  const pendingCount = conversationEngine.getPendingRequirements(requirements).length;
  const totalCount = conversationEngine.getRequiredSpecs().length;

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-12rem)] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-sm text-muted-foreground">Loading session...</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex h-[calc(100vh-12rem)] flex-col items-center justify-center gap-3">
        <p className="text-sm text-muted-foreground">
          {loadError ?? "Session not found."}
        </p>
        <button
          type="button"
          onClick={() => void loadSession()}
          className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-12rem)] flex-col">
      {/* Header */}
      <div className="flex items-center justify-between rounded-t-lg border border-border/50 bg-card p-4">
        <div className="flex items-center gap-3">
          <a href="/compiler/sessions" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted transition-colors hover:-translate-x-0.5 transition-transform">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          </a>
          <div>
            <h2 className="text-sm font-medium">{session.title}</h2>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary font-medium">{session.status}</span>
              <span>{messages.length} messages</span>
              <span>{completionPercent}% requirements</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${completionPercent}%` }} />
            </div>
            <span className="text-xs text-muted-foreground font-mono">{completionPercent}%</span>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto rounded-none border-x border-border/50 bg-card/50 p-4 scrollbar-thin">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-4 rounded-full bg-primary/10 p-4">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-primary">
                <polyline points="16 3 21 3 21 8" /><line x1="4" y1="20" x2="21" y2="3" /><polyline points="21 16 21 21 16 21" /><line x1="15" y1="15" x2="21" y2="21" /><line x1="4" y1="4" x2="9" y2="9" />
              </svg>
            </div>
            <h3 className="mb-1 text-sm font-medium">Start the conversation</h3>
            <p className="max-w-xs text-xs text-muted-foreground">
              Describe what kind of options strategy you want to build. Use text, voice, or upload a document.
            </p>
          </div>
        ) : (
          messages.map((msg) => <ChatMessage key={msg.id} message={msg} />)
        )}
      </div>

      {/* Requirements status bar */}
      {pendingCount > 0 && (
        <div className="border-x border-border/50 bg-muted/30 px-4 py-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            {pendingCount} of {totalCount} requirements pending ({completionPercent}% complete)
            <span className="ml-auto text-xs">{totalCount - pendingCount} collected · {pendingCount} remaining</span>
          </div>
        </div>
      )}

      {/* Input method tabs */}
      <div className="flex border-x border-border/50 bg-card px-4 pt-3">
        <div className="flex gap-1">
          {(["text", "voice", "document"] as InputMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setInputMode(mode)}
              className={`flex items-center gap-1.5 rounded-t-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                inputMode === mode ? "bg-background text-foreground border border-border/50 border-b-background -mb-px" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {mode === "text" && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>
              )}
              {mode === "voice" && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="22" /></svg>
              )}
              {mode === "document" && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /></svg>
              )}
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Input area */}
      <div className="rounded-b-lg border border-border/50 bg-card p-4">
        {sendError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
            <span>{sendError}</span>
            <button
              type="button"
              onClick={() => setSendError(null)}
              className="text-destructive/80 hover:text-destructive"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}
        {inputMode === "text" && (
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <ChatInput
                value={input}
                onChange={setInput}
                onSend={() => handleSend()}
                disabled={sending}
                placeholder={sending ? "AI is thinking..." : "Describe your strategy requirements..."}
              />
            </div>
            <VoiceInput onTranscript={handleVoiceTranscript} disabled={sending} />
          </div>
        )}
        {inputMode === "voice" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <VoiceInput onTranscript={handleVoiceTranscript} disabled={sending} />
            <p className="text-xs text-muted-foreground">Speak clearly to describe your strategy idea.</p>
          </div>
        )}
        {inputMode === "document" && (
          <DocumentUpload onContent={handleDocumentContent} disabled={sending} />
        )}
      </div>
    </div>
  );
}
