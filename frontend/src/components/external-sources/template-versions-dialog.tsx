"use client";

import React, { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import {
  listRuleTemplateVersions,
  type RuleTemplate,
} from "@/api/external-sources";
import { Badge, Skeleton } from "@/components/ui";
import { describeRiskConfig, formatWhen } from "@/lib/external-sources";

interface TemplateVersionsDialogProps {
  open: boolean;
  template: RuleTemplate | null;
  onClose: () => void;
}

/**
 * Append-only configuration history for a rule template (Part 6.8 / Part 10).
 * Every risk-rule save is a version; open instances keep the snapshot they were
 * entered under.
 */
export function TemplateVersionsDialog({ open, template, onClose }: TemplateVersionsDialogProps) {
  const versionsQuery = useQuery({
    queryKey: ["rule-template-versions", template?.id],
    queryFn: () => listRuleTemplateVersions(template!.id),
    enabled: open && Boolean(template?.id),
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !template) return null;

  const versions = versionsQuery.data ?? [];

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center overflow-y-auto py-[8vh]">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-versions-title"
        className="relative w-full max-w-2xl rounded-xl border border-border bg-card shadow-2xl 2xl:max-w-3xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 id="template-versions-title" className="text-sm font-semibold text-foreground">
              Configuration history
            </h2>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
              {template.templateCode} · current v{template.configVersion}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[68vh] space-y-2 overflow-y-auto px-4 py-4">
          {versionsQuery.isLoading ? (
            <>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </>
          ) : versions.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No versions recorded for this template.
            </p>
          ) : (
            versions.map((version) => (
              <details
                key={version.id}
                className="rounded-lg border border-border/60 p-3"
                open={version.version === template.configVersion}
              >
                <summary className="cursor-pointer">
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <Badge variant={version.version === template.configVersion ? "info" : "neutral"} size="sm">
                      v{version.version}
                    </Badge>
                    <span className="text-sm font-medium text-foreground">
                      {version.name ?? template.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatWhen(version.createdAt)}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {version.changeNote ?? "—"} · {describeRiskConfig(version.riskConfig)}
                  </span>
                </summary>
                <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-muted/40 p-2 font-mono text-xs text-foreground">
                  {JSON.stringify(version.riskConfig, null, 2)}
                </pre>
              </details>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
