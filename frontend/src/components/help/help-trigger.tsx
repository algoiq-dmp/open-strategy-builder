"use client";

import React from "react";
import { useHelpStore } from "@/stores/help-store";

interface HelpTriggerProps {
  topicId: string;
  side?: "top" | "bottom" | "left" | "right";
}

export function HelpTrigger({ topicId, side = "top" }: HelpTriggerProps) {
  const { openPanel, selectTopic } = useHelpStore();

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openPanel();
    selectTopic(topicId);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center justify-center h-4 w-4 rounded-full text-muted-foreground/80 hover:text-primary hover:bg-primary/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Help: ${topicId}`}
      title={`Learn more about ${topicId.replace(/-/g, " ")}`}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <path d="M12 17h.01" />
      </svg>
    </button>
  );
}
