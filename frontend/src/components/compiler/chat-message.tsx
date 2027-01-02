"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { SlideUp } from "@/components/ui/css-animations";
import type { CompilerMessage } from "@/lib/strategy-compiler-engine/types";

interface ChatMessageProps {
  message: CompilerMessage;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "USER";
  const isSystem = message.role === "SYSTEM";

  const typeLabel = (type: string) => {
    const labels: Record<string, string> = {
      QUESTION: "Question",
      ANSWER: "Answer",
      ANALYSIS: "Analysis",
      SUGGESTION: "Suggestion",
      SYSTEM: "System",
    };
    return labels[type] || type;
  };

  const typeColors: Record<string, string> = {
    QUESTION: "bg-purple-500/10 text-purple-500",
    ANALYSIS: "bg-accent/10 text-accent",
    SUGGESTION: "bg-primary/10 text-primary",
    SYSTEM: "bg-muted text-muted-foreground",
  };

  return (
    <SlideUp
      className={cn(
        "flex gap-3",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary">
            <polyline points="16 3 21 3 21 8" /><line x1="4" y1="20" x2="21" y2="3" /><polyline points="21 16 21 21 16 21" /><line x1="15" y1="15" x2="21" y2="21" /><line x1="4" y1="4" x2="9" y2="9" />
          </svg>
        </div>
      )}
      <div className={cn("max-w-[75%]", isUser && "order-first")}>
        {!isUser && !isSystem && (
          <div className="mb-1 flex items-center gap-2 px-1">
            <span className={cn("rounded px-1.5 py-0.5 text-sm font-medium", typeColors[message.messageType] || "bg-muted")}>
              {typeLabel(message.messageType)}
            </span>
            <span className="text-xs text-muted-foreground">
              {new Date(message.createdAt).toLocaleTimeString()}
            </span>
          </div>
        )}
        <div
          className={cn(
            "rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap",
            isSystem
              ? "bg-muted/50 text-muted-foreground italic text-center mx-auto max-w-md text-xs"
              : isUser
                ? "bg-primary text-primary-foreground rounded-br-md"
                : "bg-muted/30 text-foreground rounded-bl-md border border-border/30"
          )}
        >
          {message.content}
        </div>
      </div>
      {isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary-foreground">
            <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><circle cx="12" cy="7" r="4" />
          </svg>
        </div>
      )}
    </SlideUp>
  );
}
