"use client";

import React from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { ConversationWorkspace } from "@/components/compiler/conversation-workspace";
import { HelpTrigger } from "@/components/help";

export default function CompilerSessionPage() {
  const params = useParams();
  const id = params?.id as string;

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="w-full space-y-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              Compiler session guide
              <HelpTrigger topicId="compiler-session" />
            </div>
            {id && <ConversationWorkspace sessionId={id} />}
          </div>
        </AnimatedPage>
      </AppShell>
    </>
  );
}
