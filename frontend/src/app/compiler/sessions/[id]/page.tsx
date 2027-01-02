"use client";

import React from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import { AnimatedPage } from "@/components/ui/animated-page";
import { ConversationWorkspace } from "@/components/compiler/conversation-workspace";

export default function CompilerSessionPage() {
  const params = useParams();
  const id = params?.id as string;

  return (
    <AppShell>
      <AnimatedPage>
        <div className="w-full space-y-4" data-testid="compiler-session-workspace">
          <PageHeader
            helpTopic="compiler-session"
            title="Compiler Session Workspace"
            subtitle="Use the conversation to describe requirements, refine the draft and inspect generated architecture or outputs. This workspace is a design aid only: generated content is advisory, nothing here approves or activates a strategy, and loading into the Builder creates an unsaved draft you must review and save."
            meta={
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono">Session {id || "—"}</span>
                <Link href="/compiler/sessions" className="text-primary hover:underline">← All sessions</Link>
                <Link href="/builder?new=1" className="text-primary hover:underline">Open Builder</Link>
              </span>
            }
          />
          <div
            data-testid="compiler-session-safety-note"
            className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-meta text-muted-foreground"
          >
            <span className="font-medium text-foreground">Design aid only.</span>{" "}
            Review generated legs, entry rules, risk controls and exits in the Builder before saving. Saving never activates a strategy or sends orders.
          </div>
          {id ? (
            <ConversationWorkspace sessionId={id} />
          ) : (
            <div className="rounded-lg border border-dashed border-border/60 p-8 text-center">
              <p className="text-sm font-medium text-foreground">Session not found</p>
              <p className="mt-1 text-sm text-muted-foreground">No session id was provided. Return to the sessions list to choose a session or create a new one.</p>
              <Link href="/compiler/sessions" className="mt-3 inline-flex text-sm text-primary hover:underline">
                Back to Compiler Sessions
              </Link>
            </div>
          )}
        </div>
      </AnimatedPage>
    </AppShell>
  );
}
