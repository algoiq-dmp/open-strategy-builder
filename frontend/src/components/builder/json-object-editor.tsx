"use client";

import React, { useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui";

export function JsonObjectEditor({
  label,
  description,
  ariaLabel,
  initialValue,
  onCommit,
  validate,
  minHeightClass = "min-h-[64px]",
}: {
  label: string;
  description?: string;
  ariaLabel: string;
  initialValue: unknown;
  onCommit: (value: Record<string, unknown>) => void;
  validate?: (value: Record<string, any>) => string | null;
  minHeightClass?: string;
}) {
  const initialSerialized = JSON.stringify(initialValue ?? {});
  const lastCommittedRef = useRef(initialSerialized);
  const [text, setText] = useState(() => JSON.stringify(initialValue ?? {}, null, 2));
  const [error, setError] = useState<string | null>(null);

  // Resync when the parent replaces the value externally (e.g. another panel
  // resets the contract) without clobbering in-progress edits echoed back via onCommit.
  useEffect(() => {
    if (initialSerialized !== lastCommittedRef.current) {
      lastCommittedRef.current = initialSerialized;
      setText(JSON.stringify(initialValue ?? {}, null, 2));
      setError(null);
    }
  }, [initialSerialized, initialValue]);

  const handleChange = (next: string) => {
    setText(next);
    try {
      const parsed = JSON.parse(next || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setError("Must be a JSON object");
        return;
      }
      const validationError = validate ? validate(parsed) : null;
      if (validationError) {
        setError(validationError);
        return;
      }
      setError(null);
      lastCommittedRef.current = JSON.stringify(parsed);
      onCommit(parsed);
    } catch {
      setError("Invalid JSON — value not updated");
    }
  };

  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
      <textarea
        aria-label={ariaLabel}
        className={`flex ${minHeightClass} w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        spellCheck={false}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
