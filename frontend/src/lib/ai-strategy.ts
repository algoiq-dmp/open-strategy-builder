import type {
  AiApprovalDecision,
  AiCondition,
  AiConversationStatus,
  AiStrategyDraft,
  FieldSource,
} from "@/api/ai-strategy";
import type { RiskConfig } from "@/api/external-sources";
import type { BadgeVariant } from "@/lib/external-sources";
import { formatInr } from "@/lib/external-sources";

/**
 * Sprint 24 — presentation helpers for the AI builder screen.
 *
 * The requirement checklist mirrors Part 6.2's 21 fields and shows where each
 * value came from: user, AI suggestion, derived default, or still missing.
 */

export const FIELD_SOURCE_META: Record<FieldSource, { label: string; variant: BadgeVariant }> = {
  USER: { label: "You", variant: "success" },
  AI_SUGGESTED: { label: "AI suggestion", variant: "accent" },
  DEFAULT: { label: "Default", variant: "neutral" },
  MISSING: { label: "Missing", variant: "warning" },
};

export const AI_STATUS_META: Record<AiConversationStatus, { label: string; variant: BadgeVariant }> = {
  ACTIVE: { label: "Collecting requirements", variant: "info" },
  CONFIGURATION_READY: { label: "Ready for review", variant: "success" },
  PENDING_APPROVAL: { label: "Pending approval", variant: "warning" },
  APPROVED: { label: "Approved — not saved", variant: "info" },
  SAVED: { label: "Saved as draft", variant: "neutral" },
  CANCELLED: { label: "Cancelled", variant: "destructive" },
};

export const APPROVAL_DECISION_META: Record<AiApprovalDecision, { label: string; variant: BadgeVariant }> = {
  APPROVED: { label: "Approved", variant: "success" },
  REJECTED: { label: "Rejected", variant: "destructive" },
  CHANGES_REQUESTED: { label: "Changes requested", variant: "warning" },
};

export const AI_STRATEGY_TYPE_LABELS: Record<string, string> = {
  IRON_CONDOR: "Iron Condor",
  IRON_FLY: "Iron Fly",
  SHORT_STRADDLE: "Short Straddle",
  LONG_STRADDLE: "Long Straddle",
  SHORT_STRANGLE: "Short Strangle",
  LONG_STRANGLE: "Long Strangle",
  BULL_CALL_SPREAD: "Bull Call Spread",
  BEAR_PUT_SPREAD: "Bear Put Spread",
  COVERED_CALL: "Covered Call",
  PROTECTIVE_PUT: "Protective Put",
  BUTTERFLY: "Butterfly",
  CALENDAR: "Calendar Spread",
  DIAGONAL: "Diagonal Spread",
  RATIO_SPREAD: "Ratio Spread",
  CUSTOM_MULTI_LEG: "Custom Multi-Leg",
};

export function aiStrategyTypeLabel(value: string | undefined | null): string {
  if (!value) return "Not set";
  return AI_STRATEGY_TYPE_LABELS[value] ?? value.replace(/_/g, " ");
}

function describeConditions(conditions: AiCondition[] | undefined): string | null {
  if (!conditions || conditions.length === 0) return null;
  return conditions
    .map((condition) => condition.label ?? `${condition.field} ${condition.operator} ${condition.value}`)
    .join("; ");
}

function describeLegs(draft: AiStrategyDraft): string | null {
  if (!draft.legs || draft.legs.length === 0) return null;
  return draft.legs
    .map((leg) => {
      const strike =
        leg.strikeMethod === "DELTA"
          ? `Δ${leg.delta ?? "?"}`
          : leg.strikeMethod === "ATM" || !leg.strikeMethod || leg.strikeMethod === "STRATEGY_DEFAULT"
            ? "ATM"
            : `${leg.strikeMethod}${leg.strikeDistance ? ` ${leg.strikeDistance}` : ""}`;
      return `${leg.action} ${leg.side} ${strike}`;
    })
    .join(", ");
}

function describeDirection(draft: AiStrategyDraft): string | null {
  if (!draft.legs || draft.legs.length === 0) return null;
  const sides = new Set(draft.legs.map((leg) => leg.action));
  if (sides.size === 1) return sides.has("SELL") ? "All sell" : "All buy";
  return "Mixed buy/sell";
}

export interface RequirementCheckItem {
  key: string;
  label: string;
  source: FieldSource;
  value: string;
  /** Optional note shown under the value (e.g. suggested legs). */
  hint?: string;
}

function sourceOf(
  draft: AiStrategyDraft,
  fieldSources: Record<string, FieldSource>,
  sourceKey: string,
  hasValue: boolean,
): FieldSource {
  if (!hasValue) return "MISSING";
  return fieldSources[sourceKey] ?? "AI_SUGGESTED";
}

/**
 * The 21 requirement fields from Part 6.2, each with its value and provenance.
 * `direction` and `maxRisk` derive from legs/risk but still report the source
 * of the field they derive from.
 */
export function buildRequirementChecklist(
  draft: AiStrategyDraft,
  fieldSources: Record<string, FieldSource>,
): RequirementCheckItem[] {
  const risk: RiskConfig = draft.risk ?? {};
  const stopLoss = typeof risk.overallStopLoss === "number" ? risk.overallStopLoss : null;
  const target = typeof risk.overallTarget === "number" ? risk.overallTarget : null;
  const trailing = typeof risk.trailingStopLoss === "number" ? risk.trailingStopLoss : null;
  const capital =
    typeof risk.capitalAllocation === "number"
      ? risk.capitalAllocation
      : typeof risk.maxCapital === "number"
        ? risk.maxCapital
        : null;
  const maxRisk =
    typeof risk.overallStopLoss === "number"
      ? risk.overallStopLoss
      : typeof risk.maxDailyLoss === "number"
        ? risk.maxDailyLoss
        : null;
  const reEntry = risk.reEntryRules;

  const items: Array<{
    key: string;
    label: string;
    sourceKey: string;
    value: string | null;
    amount?: number | null;
  }> = [
    { key: "underlying", label: "Underlying", sourceKey: "underlying", value: draft.underlying ?? null },
    { key: "exchange", label: "Exchange", sourceKey: "exchange", value: draft.exchange ?? null },
    { key: "segment", label: "Segment", sourceKey: "segment", value: draft.segment ?? null },
    {
      key: "strategyType",
      label: "Strategy type",
      sourceKey: "strategyType",
      value: draft.strategyType ? aiStrategyTypeLabel(draft.strategyType) : null,
    },
    {
      key: "marketConditions",
      label: "Market conditions",
      sourceKey: "marketConditions",
      value: draft.marketConditions?.length ? draft.marketConditions.join(", ") : null,
    },
    {
      key: "entryConditions",
      label: "Entry conditions",
      sourceKey: "entryConditions",
      value: describeConditions(draft.entryConditions),
    },
    {
      key: "exitConditions",
      label: "Exit conditions",
      sourceKey: "exitConditions",
      value: describeConditions(draft.exitConditions),
    },
    { key: "expiry", label: "Expiry", sourceKey: "expiry", value: draft.expiry ?? null },
    {
      key: "strikeSelection",
      label: "Strike selection",
      sourceKey: "strikeSelection",
      value: draft.strikeSelection
        ? `${draft.strikeSelection.method ?? "ATM"}${draft.strikeSelection.value !== undefined ? ` ${draft.strikeSelection.value}` : ""}`
        : draft.legs?.[0]?.strikeMethod && draft.legs[0].strikeMethod !== "STRATEGY_DEFAULT"
          ? draft.legs[0].strikeMethod
          : null,
    },
    {
      key: "deltaConditions",
      label: "Delta conditions",
      sourceKey: "deltaConditions",
      value:
        typeof (draft.deltaConditions as Record<string, unknown> | undefined)?.targetDelta === "number"
          ? `target delta ${(draft.deltaConditions as Record<string, unknown>).targetDelta}`
          : null,
    },
    {
      key: "ivConditions",
      label: "IV conditions",
      sourceKey: "ivConditions",
      value: Object.keys(draft.ivConditions ?? {}).length
        ? Object.entries(draft.ivConditions ?? {})
            .map(([key, value]) => `${key.replace(/([A-Z])/g, " $1").toLowerCase()} ${String(value)}`)
            .join(", ")
        : null,
    },
    { key: "legs", label: "Leg structure", sourceKey: "legs", value: describeLegs(draft) },
    { key: "direction", label: "Buy / sell direction", sourceKey: "legs", value: describeDirection(draft) },
    {
      key: "quantity",
      label: "Quantity",
      sourceKey: "quantity",
      value: draft.quantity?.lots
        ? `${draft.quantity.lots} lot(s)${draft.quantity.quantity ? ` · qty ${draft.quantity.quantity}` : ""}`
        : draft.legs?.[0]?.lots
          ? `${draft.legs[0].lots} lot(s)`
          : null,
    },
    { key: "stopLoss", label: "Stop loss", sourceKey: "risk", value: stopLoss !== null ? formatInr(stopLoss) : null, amount: stopLoss },
    { key: "target", label: "Target", sourceKey: "risk", value: target !== null ? formatInr(target) : null, amount: target },
    {
      key: "trailingStopLoss",
      label: "Trailing stop loss",
      sourceKey: "risk",
      value: trailing !== null ? formatInr(trailing) : null,
      amount: trailing,
    },
    {
      key: "capitalAllocation",
      label: "Capital allocation",
      sourceKey: "risk",
      value: capital !== null ? formatInr(capital) : null,
      amount: capital,
    },
    { key: "maxRisk", label: "Maximum risk", sourceKey: "risk", value: maxRisk !== null ? formatInr(maxRisk) : null, amount: maxRisk },
    {
      key: "reEntryRules",
      label: "Re-entry rules",
      sourceKey: "risk",
      value: reEntry && typeof reEntry === "object" && Object.keys(reEntry as object).length ? JSON.stringify(reEntry) : null,
    },
    {
      key: "executionPreferences",
      label: "Execution preferences",
      sourceKey: "executionPreferences",
      value:
        draft.executionPreferences && Object.keys(draft.executionPreferences).length
          ? Object.entries(draft.executionPreferences)
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(", ")
          : null,
    },
  ];

  return items.map((item) => ({
    key: item.key,
    label: item.label,
    value: item.value ?? "—",
    source: sourceOf(draft, fieldSources, item.sourceKey, Boolean(item.value && item.value !== "—")),
  }));
}

export function describeConditionList(conditions: AiCondition[] | undefined): string[] {
  if (!conditions || conditions.length === 0) return [];
  return conditions.map(
    (condition) => condition.label ?? `${condition.field} ${condition.operator} ${condition.value}`,
  );
}

export function formatRiskLine(risk: RiskConfig | undefined): string {
  if (!risk) return "No risk limits configured";
  const parts: string[] = [];
  if (typeof risk.overallStopLoss === "number") parts.push(`Max loss ${formatInr(risk.overallStopLoss)}`);
  if (typeof risk.overallTarget === "number") parts.push(`Target ${formatInr(risk.overallTarget)}`);
  if (typeof risk.trailingStopLoss === "number") parts.push(`Trailing SL ${formatInr(risk.trailingStopLoss)}`);
  if (typeof risk.maxCapital === "number") parts.push(`Max capital ${formatInr(risk.maxCapital)}`);
  if (typeof risk.maxDailyLoss === "number") parts.push(`Max daily loss ${formatInr(risk.maxDailyLoss)}`);
  if (typeof risk.maxLots === "number") parts.push(`Max lots ${risk.maxLots}`);
  if (typeof risk.maxOpenPositions === "number") parts.push(`Max open ${risk.maxOpenPositions}`);
  return parts.length ? parts.join(" · ") : "No risk limits configured";
}
