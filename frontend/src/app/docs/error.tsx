"use client";

import { AlertCircle } from "lucide-react";
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 gap-4">
      <AlertCircle className="h-8 w-8 text-destructive" />
      <p className="text-sm text-muted-foreground">{error.message}</p>
      <button onClick={reset} className="text-sm text-primary underline">Try again</button>
    </div>
  );
}
