"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/lib/auth-context";
import { ToastProvider } from "@/components/ui/toast";
import { HelpButton } from "@/components/help/help-button";
import { makeQueryClient } from "@/lib/query-client";
import { useHelpStore } from "@/stores/help-store";

// Sprint 4: the help panel carries all help articles (tens of kB of text), so
// it is split out and loaded only when the user opens help.
const HelpPanel = dynamic(
  () => import("@/components/help/help-panel").then((m) => ({ default: m.HelpPanel })),
  { ssr: false },
);

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  const helpOpen = useHelpStore((state) => state.open);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
        <AuthProvider>
          <ToastProvider>
            {children}
            <HelpButton />
            {helpOpen ? <HelpPanel /> : null}
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
