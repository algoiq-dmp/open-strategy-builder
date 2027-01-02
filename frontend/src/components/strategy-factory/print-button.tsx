"use client";

import React from "react";
import { Printer } from "lucide-react";

export function PrintButton({
  label = "Print / PDF",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={
        className ||
        "inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
      }
    >
      <Printer className="h-4 w-4" aria-hidden="true" /> {label}
    </button>
  );
}
