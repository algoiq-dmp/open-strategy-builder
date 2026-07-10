"use client";

import { PageError } from "@/components/ui/page-error";

export default function StrategiesError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PageError error={error} reset={reset} title="Strategies error" />;
}
