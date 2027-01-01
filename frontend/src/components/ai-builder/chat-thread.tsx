"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Paperclip, SendHorizontal, User, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import type { AiSessionDetail } from "@/api/ai-strategy";
import { cn } from "@/lib/utils";

interface ChatThreadProps {
  session: AiSessionDetail;
  sending: boolean;
  uploading?: boolean;
  /** Returns true when the message was accepted, so the composer can clear. */
  onSend: (message: string) => Promise<boolean>;
  /** Upload a file/image; backend extracts text/OCR and asks pending questions. */
  onUpload?: (file: File) => Promise<void>;
  /** Remove an uploaded attachment reference from the conversation. */
  onDeleteAttachment?: (attachmentId: string) => Promise<void> | void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

const ACCEPTED_UPLOADS =
  ".txt,.md,.markdown,.csv,.tsv,.json,.yaml,.yml,.xml,.log,.rst,.pdf,.docx,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff";

const EXAMPLES = [
  "Create a NIFTY Iron Condor based on IV. Entry when IV percentile is above 70. Max loss ₹25,000.",
  "Sell CE and PE around Delta 20 on BANKNIFTY, weekly expiry, max loss 15000",
  "मुझे NIFTY पर साप्ताहिक आयरन कोंडोर बनाना है, max loss ₹25,000, entry when IV percentile above 70",
  "મારે NIFTY પર સાપ્તાહિક શોર્ટ સ્ટ્રેન્ગલ બનાવવું છે, max loss ₹20,000, entry when IV percentile above 65",
];

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Sprint 24 — Part 6.1 ChatGPT-like conversation thread + composer.
 *
 * It only renders what the backend stored (user messages, assistant replies,
 * clarification questions, configuration-ready notices and the saved notice).
 */
export function AiChatThread({
  session,
  sending,
  uploading = false,
  onSend,
  onUpload,
  onDeleteAttachment,
  inputRef,
}: ChatThreadProps) {
  const [input, setInput] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const readOnly = session.status === "SAVED" || session.status === "CANCELLED";
  const pendingQuestions = session.pendingQuestions;
  const pendingQuestion = pendingQuestions[0]?.text ?? null;
  const attachments = session.attachments ?? [];

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [session.messages.length, sending, uploading]);

  const busy = sending || uploading;

  const submit = async () => {
    const text = input.trim();
    if (!text || busy || readOnly) return;
    const accepted = await onSend(text);
    if (accepted) setInput("");
  };

  const uploadFiles = async (files: FileList | File[] | null) => {
    if (!files || !onUpload || busy || readOnly) return;
    for (const file of Array.from(files)) {
      await onUpload(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div
      className={cn(
        "flex h-full min-h-[520px] flex-col rounded-lg border border-border/60 bg-[hsl(var(--surface))]",
        dragOver && "ring-2 ring-primary/50",
      )}
      onDragOver={(e) => {
        if (readOnly || !onUpload) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (readOnly || !onUpload) return;
        e.preventDefault();
        setDragOver(false);
        void uploadFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">AI Strategy Builder</span>
          <Badge variant="outline" size="sm">{session.language.toUpperCase()}</Badge>
        </div>
        <span className="text-meta text-muted-foreground">
          {readOnly
            ? "This conversation is read-only"
            : uploading
              ? "Reading attachment…"
              : "Conversation remembered · drop files/images anywhere"}
        </span>
      </div>

      {attachments.length > 0 && (
        <div className="space-y-1 border-b border-border/60 px-3 py-2">
          <div className="flex flex-wrap gap-1.5">
            <span className="text-meta text-muted-foreground" data-testid="attachment-usage">
              {attachments.length} attachment{attachments.length === 1 ? "" : "s"} ·{" "}
              {Math.max(1, Math.ceil(attachments.reduce((sum, item) => sum + (item.size || 0), 0) / 1024))} KB stored
            </span>
            {attachments.map((attachment) => (
              <span
                key={attachment.id}
                title={`${attachment.filename} · ${attachment.kind} · ${attachment.charCount} chars extracted`}
                className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-meta text-muted-foreground"
              >
                <Paperclip className="h-3 w-3" />
                <span className="max-w-[240px] truncate text-foreground 2xl:max-w-[360px]">{attachment.filename}</span>
                <span className="uppercase">{attachment.kind}</span>
                {onDeleteAttachment && !readOnly && (
                  <button
                    type="button"
                    aria-label={`Remove attachment ${attachment.filename}`}
                    title="Removes the stored attachment record; extracted text already sent in chat history remains."
                    disabled={busy || deletingAttachmentId === attachment.id}
                    onClick={async () => {
                      setDeletingAttachmentId(attachment.id);
                      try {
                        await onDeleteAttachment(attachment.id);
                      } finally {
                        setDeletingAttachmentId(null);
                      }
                    }}
                    className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  >
                    {deletingAttachmentId === attachment.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <X className="h-3 w-3" />
                    )}
                  </button>
                )}
              </span>
            ))}
          </div>
          <p className="text-meta text-muted-foreground">
            Removing an attachment deletes the stored file record; extracted text already sent in chat history remains.
          </p>
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3" aria-label="Conversation messages" tabIndex={0} role="log" aria-live="polite">
        {session.messages.map((message, index) => {
          const isUser = message.role === "user";
          return (
            <div
              key={`${message.at}-${index}`}
              className={cn("flex gap-2", isUser ? "justify-end" : "justify-start")}
            >
              {!isUser && (
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Bot className="h-3.5 w-3.5" />
                </span>
              )}
              <div
                className={cn(
                  "max-w-[85%] rounded-lg px-3 py-2 text-sm leading-6",
                  isUser
                    ? message.kind === "attachment"
                      ? "border border-primary/40 bg-primary/10 text-foreground"
                      : "bg-primary text-primary-foreground"
                    : message.kind === "question"
                      ? "border border-accent/40 bg-accent/10 text-foreground"
                      : message.kind === "config" || message.kind === "saved"
                        ? "border border-market-bullish/40 bg-market-bullish/10 text-foreground"
                        : "bg-muted/50 text-foreground",
                )}
              >
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
                <p
                  className={cn(
                    "mt-1 text-xs",
                    isUser && message.kind !== "attachment"
                      ? "text-primary-foreground/70"
                      : "text-muted-foreground",
                  )}
                >
                  {timeLabel(message.at)}
                </p>
              </div>
              {isUser && (
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <User className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          );
        })}

        {(sending || uploading) && (
          <div className="flex items-center gap-2 text-meta text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {uploading
              ? "Reading the attached file/image and checking what details are still pending…"
              : "Thinking through your requirement…"}
          </div>
        )}

        {session.messages.length <= 1 && !busy && (
          <div className="mt-2 space-y-1.5">
            <p className="text-sm font-medium text-muted-foreground">Try an example:</p>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setInput(example);
                  inputRef.current?.focus();
                }}
                className="block w-full rounded-md border border-border/60 px-2.5 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-muted"
              >
                {example}
              </button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {pendingQuestions.length > 0 && !readOnly && (
        <div className="border-t border-accent/40 bg-accent/5 px-3 py-2">
          <p className="text-sm font-medium text-foreground">
            Before I build the strategy, the AI needs these pending details:
          </p>
          <ol className="mt-1 list-inside list-decimal space-y-0.5 text-meta text-muted-foreground">
            {pendingQuestions.map((question) => (
              <li key={question.field}>{question.text}</li>
            ))}
          </ol>
        </div>
      )}

      <div className="border-t border-border/60 p-2.5">
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_UPLOADS}
          multiple
          className="hidden"
          onChange={(e) => void uploadFiles(e.target.files)}
        />
        <div className="flex items-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy || readOnly || !onUpload}
            title="Attach strategy details (text, CSV, JSON, PDF, DOCX, or image OCR — max 8 MB)"
            aria-label="Attach file or image"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Paperclip className="h-3.5 w-3.5" />
            )}
          </Button>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            maxLength={4000}
            disabled={busy || readOnly}
            placeholder={
              readOnly
                ? "Start a new conversation to build another strategy"
                : pendingQuestion
                  ? "Type your answer here, or attach a file/image with the details…"
                  : "Describe your trading idea, or attach a file/image with the strategy details…"
            }
            aria-label="Message the AI strategy builder"
            className="min-h-[56px] flex-1 resize-y rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
          <Button
            size="sm"
            onClick={() => void submit()}
            disabled={busy || readOnly || input.trim().length === 0}
            aria-label="Send message"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SendHorizontal className="h-3.5 w-3.5" />}
            Send
          </Button>
        </div>
        <p className="mt-1.5 text-meta text-muted-foreground">
          Enter to send · Shift+Enter for a new line · Attach .txt/.md/.csv/.json/.yaml/PDF/DOCX or
          image (PNG/JPG/WEBP/BMP/TIFF, OCR) up to 8 MB · Drag-and-drop supported. The assistant
          must ask any pending details before building, configures fields only, and cannot place
          orders or activate live trading.
        </p>
      </div>
    </div>
  );
}
