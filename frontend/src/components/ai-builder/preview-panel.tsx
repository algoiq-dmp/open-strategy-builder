"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card } from "@/components/ui";
import type { AiSessionDetail } from "@/api/ai-strategy";
import {
  AI_STATUS_META,
  FIELD_SOURCE_META,
  aiStrategyTypeLabel,
  buildRequirementChecklist,
  describeConditionList,
  formatRiskLine,
} from "@/lib/ai-strategy";
import { formatInr } from "@/lib/external-sources";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  MessageSquareText,
  PencilLine,
  Save,
  ShieldAlert,
  XCircle,
} from "lucide-react";

interface PreviewPanelProps {
  session: AiSessionDetail;
  canWrite: boolean;
  busyAction: string | null;
  onApproveAndSave: (options?: { acknowledgeWarnings?: boolean }) => void;
  onSave: () => void;
  onReject: () => void;
  onExplain: () => void;
  onModify: () => void;
  onNewSession: () => void;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h3>
  );
}

/**
 * Sprint 24 — Part 6.5 / 6.7 live configuration preview, validation results,
 * explanation and the approval action. Nothing here can save without an
 * explicit click on "Approve & Create Strategy"; saving never activates live
 * trading.
 */
export function AiPreviewPanel({
  session,
  canWrite,
  busyAction,
  onApproveAndSave,
  onSave,
  onReject,
  onExplain,
  onModify,
  onNewSession,
}: PreviewPanelProps) {
  const preview = session.preview;
  const statusMeta = AI_STATUS_META[session.status] ?? {
    label: session.status,
    variant: "neutral" as const,
  };
  const checklist = buildRequirementChecklist(preview.draft, preview.fieldSources);
  const config = preview.config;
  const validation = preview.validation;
  const saved = preview.saved;
  const busy = Boolean(busyAction);
  const ackCodeSet = ["EXIT_RULE_MISSING", "QUANTITY_DEFAULTED", "ASSUMPTION_RULE_NOT_IN_CONFIG"];
  const warningsToAcknowledge = (validation?.warnings ?? []).filter((issue) =>
    ackCodeSet.includes(issue.code),
  );
  const requiresAcknowledgement = warningsToAcknowledge.length > 0;
  const [acknowledgedWarnings, setAcknowledgedWarnings] = useState(false);
  useEffect(() => {
    setAcknowledgedWarnings(false);
  }, [preview.generationId]);
  const canApprove =
    canWrite &&
    preview.ready &&
    Boolean(validation?.ok) &&
    !saved &&
    session.status !== "APPROVED" &&
    session.status !== "SAVED" &&
    session.status !== "CANCELLED" &&
    (!requiresAcknowledgement || acknowledgedWarnings);

  return (
    <div className="space-y-3">
      <Card className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">Requirement &amp; configuration</h2>
          <div className="flex flex-wrap items-center gap-1">
            <Badge variant={statusMeta.variant} size="sm">{statusMeta.label}</Badge>
            <Badge variant={session.interpreter === "llm" ? "info" : "neutral"} size="sm">
              {session.interpreter === "llm" ? "LLM interpreter" : "Local parser (LLM not configured)"}
            </Badge>
          </div>
        </div>
        {session.interpreter === "local" && (
          <p className="mt-1 text-meta text-muted-foreground">
            No LLM key is configured, so a deterministic requirement parser handles the conversation.
            Every value it proposes is labelled as an AI suggestion and must pass the same validation.
          </p>
        )}
      </Card>

      {saved && (
        <Card className="border-market-bullish/40 p-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-market-bullish" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Saved as a draft strategy</p>
              <p className="mt-0.5 text-meta text-muted-foreground">
                Live trading is <span className="font-medium text-foreground">not activated</span>.
                Deploy or activate it through the normal authorisation workflow.
              </p>
              <p className="mt-1 font-mono text-meta text-muted-foreground">
                {saved.templateCode ?? saved.templateId.slice(0, 8)} · strategy {saved.strategyId.slice(0, 8)}…
              </p>
              <p className="mt-1 text-meta text-muted-foreground">
                A derived risk policy and default disabled adjustment plan were saved with the draft.
                Complete Master Risk Governance and review riskPolicy/adjustmentPlan in the manual
                builder before activation or readiness.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link
                  href={`/builder?id=${saved.strategyId}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-sm text-foreground hover:bg-muted"
                >
                  <PencilLine className="h-3 w-3" /> Open in Manual Builder
                </Link>
                <Link
                  href="/rule-templates"
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-sm text-foreground hover:bg-muted"
                >
                  Rule templates <ExternalLink className="h-3 w-3" />
                </Link>
                <Link
                  href="/strategies"
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-sm text-foreground hover:bg-muted"
                >
                  My Strategies <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </div>
        </Card>
      )}

      {validation && !validation.ok && !saved && (
        <Card className="border-destructive/40 p-3">
          <div className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-destructive">Validation issues</p>
              <ul className="mt-1 space-y-1">
                {validation.errors.map((issue) => (
                  <li key={`${issue.code}-${issue.message}`} className="text-sm text-destructive">
                    <span className="font-mono">{issue.code}</span> · {issue.message}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-meta text-muted-foreground">
                Tell the assistant what to change in the chat; approval stays disabled until validation passes.
              </p>
            </div>
          </div>
        </Card>
      )}

      {config && (
        <Card className="p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <SectionTitle>Strategy preview</SectionTitle>
              <p className="mt-1 text-sm font-semibold text-foreground">{config.name}</p>
              <p className="text-meta text-muted-foreground">
                {aiStrategyTypeLabel(config.strategyType)} · {config.underlying} · {config.exchange}/
                {config.segment} · {config.expiry} expiry
              </p>
            </div>
            {preview.generationNumber !== null && (
              <Badge variant="outline" size="sm">v{preview.generationNumber}</Badge>
            )}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Entry logic</p>
              <ul className="mt-1 space-y-0.5">
                {describeConditionList(config.entryConditions).length > 0 ? (
                  describeConditionList(config.entryConditions).map((line) => (
                    <li key={line} className="text-sm text-foreground">• {line}</li>
                  ))
                ) : (
                  <li className="text-meta text-muted-foreground">—</li>
                )}
              </ul>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">Market conditions</p>
              <p className="mt-1 text-sm text-foreground">
                {config.marketConditions.length ? config.marketConditions.join(", ") : "—"}
              </p>
              <p className="mt-2 text-sm font-medium text-muted-foreground">Strike selection</p>
              <p className="mt-0.5 text-sm text-foreground">
                {config.strikeSelection.method}
                {config.strikeSelection.value !== null ? ` · ${config.strikeSelection.value}` : ""}
              </p>
            </div>
          </div>

          <div className="mt-3">
            <p className="text-sm font-medium text-muted-foreground">Legs</p>
            <div className="mt-1 overflow-x-auto rounded-md border border-border/60">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1 font-medium">#</th>
                    <th className="px-2 py-1 font-medium">Action</th>
                    <th className="px-2 py-1 font-medium">Side</th>
                    <th className="px-2 py-1 font-medium">Strike</th>
                    <th className="px-2 py-1 text-right font-medium">Lots</th>
                    <th className="px-2 py-1 text-right font-medium">Qty</th>
                    <th className="px-2 py-1 font-medium">Expiry</th>
                  </tr>
                </thead>
                <tbody>
                  {config.legs.map((leg) => (
                    <tr key={leg.legNumber} className="border-t border-border/40">
                      <td className="px-2 py-1 font-mono">{leg.legNumber}</td>
                      <td className="px-2 py-1">{leg.action}</td>
                      <td className="px-2 py-1">{leg.side}</td>
                      <td className="px-2 py-1 font-mono">
                        {leg.strikeMethod === "STRATEGY_DEFAULT" ? "ATM" : leg.strikeMethod}
                        {leg.delta !== null ? ` ${leg.delta}` : ""}
                        {leg.strikeDistance ? ` ${leg.strikeDistance}` : ""}
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">{leg.lots}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{leg.quantity}</td>
                      <td className="px-2 py-1">{leg.expiry}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-3 space-y-1.5 text-sm">
            <div>
              <span className="font-medium text-muted-foreground">Risk: </span>
              <span className="text-foreground">{formatRiskLine(config.risk)}</span>
            </div>
            <div>
              <span className="font-medium text-muted-foreground">Quantity: </span>
              <span className="text-foreground">
                {config.quantity.lots} lot(s)
                {config.quantity.quantity ? ` · qty ${config.quantity.quantity}` : ""}
                {typeof config.risk.maxLots === "number" && config.quantity.lots > config.risk.maxLots ? (
                  <span className="text-destructive"> (exceeds max lots {config.risk.maxLots})</span>
                ) : null}
              </span>
            </div>
            {config.exitConditions.length > 0 && (
              <div>
                <span className="font-medium text-muted-foreground">Exit rules: </span>
                <span className="text-foreground">
                  {describeConditionList(config.exitConditions).join("; ")}
                </span>
              </div>
            )}
            {typeof config.risk.maxCapital === "number" && (
              <div>
                <span className="font-medium text-muted-foreground">Capital requirement: </span>
                <span className="text-foreground">{formatInr(config.risk.maxCapital)}</span>
              </div>
            )}
          </div>

          {(config.assumptions.length > 0 || config.warnings.length > 0 || config.unresolved.length > 0) && (
            <div className="mt-3 space-y-2">
              {config.assumptions.length > 0 && (
                <div className="rounded-md border border-border/60 p-2">
                  <p className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
                    <Lightbulb className="h-3 w-3" /> Assumptions &amp; AI suggestions
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {config.assumptions.map((item) => (
                      <li key={item} className="text-sm text-foreground">• {item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {config.warnings.length > 0 && (
                <div className="rounded-md border border-accent/40 p-2">
                  <p className="flex items-center gap-1 text-sm font-medium text-accent">
                    <AlertTriangle className="h-3 w-3" /> Warnings
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {config.warnings.map((item) => (
                      <li key={item} className="text-sm text-foreground">• {item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {config.unresolved.length > 0 && (
                <div className="rounded-md border border-border/60 p-2">
                  <p className="text-sm font-medium text-muted-foreground">Unresolved</p>
                  <ul className="mt-1 space-y-0.5">
                    {config.unresolved.map((item) => (
                      <li key={item} className="text-sm text-foreground">• {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {validation && (
            <div className="mt-3 rounded-md border border-border/60 p-2 text-xs">
              <p className="flex items-center gap-1 font-medium">
                {validation.ok ? (
                  <>
                    <CheckCircle2 className="h-3 w-3 text-market-bullish" />
                    <span className="text-market-bullish">Validation passed</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3 w-3 text-destructive" />
                    <span className="text-destructive">Validation failed</span>
                  </>
                )}
              </p>
              {validation.warnings.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {validation.warnings.map((issue) => (
                    <li key={`${issue.code}-${issue.message}`} className="text-muted-foreground">
                      <span className="font-mono">{issue.code}</span> · {issue.message}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-muted-foreground">
                {validation.backtest.reason}
              </p>
            </div>
          )}

          {preview.explanation && (
            <div className="mt-3 rounded-md bg-muted/30 p-2">
              <p className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
                <MessageSquareText className="h-3 w-3" /> Explanation
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-foreground">
                {preview.explanation}
              </p>
            </div>
          )}
        </Card>
      )}

      {!saved && session.status !== "CANCELLED" && (
        <Card className="p-3">
          <SectionTitle>Approval</SectionTitle>
          {preview.missingFields.length > 0 ? (
            <p className="mt-1 text-meta text-muted-foreground">
              Waiting for: {preview.missingFields.join(", ")}. Answer the question in the chat.
            </p>
          ) : (
            <p className="mt-1 text-meta text-muted-foreground">
              Approval records your decision against this exact configuration hash. Saving
              creates a <span className="font-medium text-foreground">DRAFT</span> strategy and an
              APPROVED AI rule template — it never activates live trading.
            </p>
          )}

          {requiresAcknowledgement && (
            <label className="mt-2 flex items-start gap-2 rounded-md border border-accent/40 bg-accent/5 p-2 text-meta text-foreground">
              <input
                type="checkbox"
                className="mt-0.5"
                aria-label="Acknowledge AI validation warnings"
                checked={acknowledgedWarnings}
                onChange={(e) => setAcknowledgedWarnings(e.target.checked)}
              />
              <span>
                I have reviewed the warnings above
                ({warningsToAcknowledge.map((issue) => issue.code).join(", ")}) and confirm this
                configuration before approval.
              </span>
            </label>
          )}

          {!canWrite && (
            <p className="mt-2 text-xs text-accent">
              Approval and saving require the trader or admin role. You can still review and chat.
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {session.status === "APPROVED" ? (
              <Button size="sm" disabled={busy || !canWrite} onClick={onSave}>
                <Save className="h-3.5 w-3.5" />
                {busyAction === "save" ? "Saving…" : "Save approved strategy"}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={!canApprove || busy}
                onClick={() => onApproveAndSave({ acknowledgeWarnings: acknowledgedWarnings })}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {busyAction === "approve" || busyAction === "save"
                  ? "Saving…"
                  : "Approve & Create Strategy"}
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={busy || !preview.generationId} onClick={onExplain}>
              <MessageSquareText className="h-3.5 w-3.5" />
              {busyAction === "explain" ? "Explaining…" : "Ask AI to Explain"}
            </Button>
            <Button size="sm" variant="outline" disabled={busy || session.status === "SAVED"} onClick={onModify}>
              <PencilLine className="h-3.5 w-3.5" /> Modify Strategy
            </Button>
            {preview.ready && preview.generationId && session.status !== "APPROVED" && (
              <Button size="sm" variant="ghost" disabled={busy || !canWrite} onClick={onReject}>
                {busyAction === "reject" ? "Rejecting…" : "Reject"}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={busy} onClick={onNewSession}>
              Cancel / Start over
            </Button>
          </div>
        </Card>
      )}

      <Card className="p-3">
        <SectionTitle>Requirement summary</SectionTitle>
        <p className="mt-0.5 text-meta text-muted-foreground">
          Each value is labelled with where it came from — user, AI suggestion, derived default or still missing.
        </p>
        <div className="mt-2 space-y-1.5">
          {checklist.map((item) => {
            const meta = FIELD_SOURCE_META[item.source] ?? {
              label: item.source,
              variant: "neutral" as const,
            };
            return (
              <div key={item.key} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-meta text-muted-foreground">{item.label}</div>
                  <div className="break-words text-sm text-foreground">{item.value}</div>
                </div>
                <div className="shrink-0 pt-0.5">
                  <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {session.approvals.length > 0 && (
        <Card className="p-3">
          <SectionTitle>Decision history</SectionTitle>
          <ul className="mt-1.5 space-y-1.5">
            {session.approvals.map((approval) => (
              <li key={approval.id} className="flex flex-wrap items-center gap-2 text-xs">
                <Badge
                  variant={approval.decision === "APPROVED" ? "success" : approval.decision === "REJECTED" ? "destructive" : "warning"}
                  size="sm"
                >
                  {approval.decision.replace("_", " ")}
                </Badge>
                <span className="font-mono text-muted-foreground">{approval.configHash.slice(0, 10)}</span>
                <span className="text-muted-foreground">
                  {new Date(approval.createdAt).toLocaleString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                {approval.notes && <span className="text-muted-foreground">· {approval.notes}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
