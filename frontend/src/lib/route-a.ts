import type {
  RouteAFlags,
  RouteAHealthResponse,
  RouteAPublicConfig,
  RouteASignalRow,
  RouteAStatusResponse,
} from "@/api/route-a";

/**
 * Pure presentation helpers for the read-only Route A alignment panel and the
 * external-source Route A binding/connector matrix labels (Sprint 6).
 */

export type RouteABadgeTone =
  | "default"
  | "secondary"
  | "destructive"
  | "accent"
  | "outline"
  | "success"
  | "warning"
  | "info"
  | "neutral";

export interface RouteAFlagEntry {
  key: keyof RouteAFlags;
  label: string;
  enabled: boolean;
  description: string;
}

export const ROUTE_A_EXTERNAL_BLOCKERS: string[] = [
  "Main Kuber Alpha Route A RC1 endpoints are implemented in Kuber Alpha code but the PAPER deployment/restart, approved flags and PAPER base URL remain pending.",
  "PAPER S6 canonical push enablement (StrategyFactory:PushEnabled) and matching PO-9 service principal/shared secret are required before any live PAPER run.",
  "Real input-source owner contracts, credentials and PAPER handshakes (Aalap, Stock Options, Spread Watch, Delta Screener) remain open.",
  "Formal RC1 contract sign-off and callback secret/allowlist confirmation are pending; all Route A feature flags stay OFF by default.",
];

const FLAG_DESCRIPTIONS: Record<keyof RouteAFlags, string> = {
  canonicalPush: "Sends approved canonical strategy definitions to Main Kuber Alpha S6 only",
  signalFeed: "Produces and dispatches Route A signal outbox rows to Main Kuber Alpha only",
  sourceIntake: "Accepts signed provider source events and PAPER test-source events",
  returnCallback: "Consumes signed return events as read-only feedback",
  reconciliation: "Reconciles emitted signals against signed Main Kuber Alpha status",
};

const FLAG_LABELS: Record<keyof RouteAFlags, string> = {
  canonicalPush: "Canonical push (S6)",
  signalFeed: "Signal feed",
  sourceIntake: "Source intake",
  returnCallback: "Return callback",
  reconciliation: "Reconciliation",
};

export function routeAFlagEntries(config: Pick<RouteAPublicConfig, "flags">): RouteAFlagEntry[] {
  return (Object.keys(FLAG_LABELS) as Array<keyof RouteAFlags>).map((key) => ({
    key,
    label: FLAG_LABELS[key],
    enabled: Boolean(config.flags[key]),
    description: FLAG_DESCRIPTIONS[key],
  }));
}

export function routeAContractLabel(status: string | null | undefined): string {
  switch (String(status ?? "").toUpperCase()) {
    case "SIGNED":
      return "Signed";
    case "PAPER_APPROVED":
      return "Paper approved";
    case "DRAFT":
      return "Draft";
    case "TBD":
      return "TBD";
    default:
      return status ? String(status) : "TBD";
  }
}

export function routeAHealthTone(status: string | null | undefined): RouteABadgeTone {
  switch (String(status ?? "").toUpperCase()) {
    case "READY":
      return "success";
    case "CONFIG_INVALID":
      return "destructive";
    default:
      return "neutral";
  }
}

export function routeAHealthLabel(status: string | null | undefined): string {
  switch (String(status ?? "").toUpperCase()) {
    case "READY":
      return "Enabled (PAPER)";
    case "CONFIG_INVALID":
      return "Configuration invalid";
    default:
      return "Disabled (flags OFF)";
  }
}

export function routeASignalStatusTone(status: string | null | undefined): RouteABadgeTone {
  switch (String(status ?? "").toUpperCase()) {
    case "ACCEPTED":
      return "success";
    case "REJECTED":
    case "FAILED":
    case "DEAD_LETTER":
      return "destructive";
    case "PENDING_MAIN":
    case "UNKNOWN":
      return "warning";
    case "PENDING":
    case "PROCESSING":
      return "info";
    default:
      return "neutral";
  }
}

export function routeAReturnStatusTone(status: string | null | undefined): RouteABadgeTone {
  switch (String(status ?? "").toUpperCase()) {
    case "APPLIED":
      return "success";
    case "DEAD_LETTER":
      return "destructive";
    case "STALE":
    case "GAP":
      return "warning";
    default:
      return "neutral";
  }
}

export function routeASourceEventTone(status: string | null | undefined): RouteABadgeTone {
  switch (String(status ?? "").toUpperCase()) {
    case "EMITTED":
      return "success";
    case "HELD":
      return "warning";
    default:
      return "neutral";
  }
}

export function signalNeedsAttention(row: Pick<RouteASignalRow, "status">): boolean {
  return ["PENDING_MAIN", "UNKNOWN", "FAILED", "DEAD_LETTER", "REJECTED"].includes(
    String(row.status ?? "").toUpperCase(),
  );
}

/**
 * Raw Main Kuber Alpha statuses stored on a Route A signal row that differ from
 * the local mapped status. Local `ACCEPTED` alone hides Kuber's terminal
 * detail (`CANCELLED`, `PARTIALLY_FILLED`, `FILLED`) and the reconciliation
 * outcome, so the read-only UI renders these as separate badges.
 */
export function routeASignalRawStatuses(
  row: Pick<RouteASignalRow, "status" | "mainStatus" | "latestStatus">,
): string[] {
  const local = String(row.status ?? "").trim().toUpperCase();
  const raw = [row.latestStatus, row.mainStatus]
    .map((value) => String(value ?? "").trim().toUpperCase())
    .filter((value) => value.length > 0 && value !== local);
  return Array.from(new Set(raw));
}

export function routeARemoteStatusTone(status: string | null | undefined): RouteABadgeTone {
  switch (String(status ?? "").trim().toUpperCase()) {
    case "ACCEPTED":
    case "FILLED":
      return "success";
    case "PARTIALLY_FILLED":
    case "CANCELLED":
    case "PENDING":
    case "QUEUED":
    case "RECEIVED":
    case "VALIDATED":
      return "warning";
    case "REJECTED":
    case "DENIED":
    case "FAILED":
    case "UNKNOWN_RECONCILIATION_REQUIRED":
      return "destructive";
    default:
      return "neutral";
  }
}

export interface RouteASummaryView {
  healthStatus: "DISABLED" | "READY" | "CONFIG_INVALID";
  healthLabel: string;
  anyFlagEnabled: boolean;
  enabledFlagCount: number;
  mappingCount: number;
  canonicalTotal: number;
  canonicalSent: number;
  canonicalAttention: number;
  signalTotal: number;
  signalAttention: number;
  returnTotal: number;
  returnApplied: number;
  returnAttention: number;
  returnDeadLetter: number;
  sourceTotal: number;
  sourceHeld: number;
  reconciliationCandidates: number;
  blockers: string[];
}

export function summarizeRouteAStatus(
  status: Pick<RouteAStatusResponse, "healthStatus" | "summary" | "mappings" | "outbox" | "routeA">,
): RouteASummaryView {
  const canonicalAttention =
    (status.summary.failed ?? 0) +
    (status.summary.deadLetter ?? 0) +
    (status.summary.ackRejected ?? 0);
  const signalAttention =
    (status.routeA.signals.summary.rejected ?? 0) +
    (status.routeA.signals.summary.failed ?? 0) +
    (status.routeA.signals.summary.deadLetter ?? 0) +
    (status.routeA.signals.summary.unknown ?? 0);
  const returnAttention =
    (status.routeA.returns.summary.stale ?? 0) + (status.routeA.returns.summary.gap ?? 0);
  const enabledFlagCount = status.routeA.flagsEnabledCount ?? 0;
  return {
    healthStatus: status.healthStatus,
    healthLabel: routeAHealthLabel(status.healthStatus),
    anyFlagEnabled: enabledFlagCount > 0,
    enabledFlagCount,
    mappingCount: status.mappings.length,
    canonicalTotal: status.summary.total ?? status.outbox.length,
    canonicalSent: status.summary.sent ?? 0,
    canonicalAttention,
    signalTotal: status.routeA.signals.summary.total ?? 0,
    signalAttention,
    returnTotal: status.routeA.returns.summary.total ?? 0,
    returnApplied: status.routeA.returns.summary.applied ?? 0,
    returnAttention,
    returnDeadLetter: status.routeA.returns.summary.deadLetter ?? 0,
    sourceTotal: status.routeA.sourceEvents.summary.total ?? 0,
    sourceHeld: status.routeA.sourceEvents.summary.held ?? 0,
    reconciliationCandidates: status.routeA.reconciliation.candidates ?? 0,
    blockers: status.routeA.blockers ?? [],
  };
}

export function healthReportToStatusLike(
  health: RouteAHealthResponse,
): Pick<RouteAStatusResponse, "healthStatus"> & { blockers: string[] } {
  return { healthStatus: health.status, blockers: health.blockers };
}

export interface SourceRouteABinding {
  enabled: boolean;
  sourceId: string;
  sourceType: string;
  ownerSubLogin: string;
  strategyAllowlist: string[];
  paperTestSource: boolean;
  pollingEnabled: boolean;
  executionDefaults: {
    exchange?: string;
    segment?: string;
    orderType?: string;
    product?: string;
    validity?: string;
  };
}

export interface SourceRouteABindingResponse {
  sourceConnectionId: string;
  provider: string;
  status: string;
  isEnabled: boolean;
  binding: SourceRouteABinding;
}

export function routeABindingLabel(
  binding: SourceRouteABinding | null | undefined,
): { label: string; tone: RouteABadgeTone; detail: string } {
  if (!binding) {
    return {
      label: "Route A not configured",
      tone: "neutral",
      detail: "No non-secret Route A source binding is configured on this source.",
    };
  }
  const owner = binding.ownerSubLogin
    ? `owner ${binding.ownerSubLogin}`
    : "ownerSubLogin not configured";
  if (!binding.enabled && !binding.paperTestSource) {
    return {
      label: "Route A binding off",
      tone: "neutral",
      detail: `${binding.sourceType} / ${binding.sourceId} (${owner}) — binding disabled.`,
    };
  }
  if (binding.paperTestSource) {
    return {
      label: "Route A paper test source",
      tone: "warning",
      detail: `PAPER test only — not a real provider connector (${binding.sourceType} / ${binding.sourceId}, ${owner}).`,
    };
  }
  return {
    label: "Route A bound",
    tone: "success",
    detail: `${binding.sourceType} / ${binding.sourceId} (${owner}), polling ${
      binding.pollingEnabled ? "enabled" : "disabled"
    }.`,
  };
}

export interface ConnectorMatrixMeta {
  status: "CONFIG_ONLY" | "BLOCKED_OWNER" | "GENERIC_CONFIG_ONLY";
  label: string;
  blocker: string;
  tone: RouteABadgeTone;
}

export function connectorMatrixMeta(
  provider: string | null | undefined,
  profile?: string | null,
): ConnectorMatrixMeta {
  const raw = `${provider ?? ""} ${profile ?? ""}`.toUpperCase();
  if (raw.includes("AALAP")) {
    return {
      status: "CONFIG_ONLY",
      label: "Connector matrix: Aalap — config only",
      blocker:
        "Real Aalap base URL/credentials, PAPER webhook endpoint/secret and source owner sign-off are still required.",
      tone: "warning",
    };
  }
  if (raw.includes("STOCK_OPTIONS") || raw.includes("STOCK OPTIONS")) {
    return {
      status: "BLOCKED_OWNER",
      label: "Connector matrix: Stock Options — blocked on owner",
      blocker:
        "Owner must supply API/webhook contract, sample payloads, credentials and execution field mapping.",
      tone: "destructive",
    };
  }
  if (raw.includes("SPREAD_WATCH") || raw.includes("SPREAD WATCH")) {
    return {
      status: "BLOCKED_OWNER",
      label: "Connector matrix: Spread Watch — blocked on owner",
      blocker:
        "Owner must supply API/webhook contract, sample payloads, credentials and execution field mapping.",
      tone: "destructive",
    };
  }
  if (raw.includes("DELTA_SCREENER") || raw.includes("DELTA SCREENER")) {
    return {
      status: "BLOCKED_OWNER",
      label: "Connector matrix: Delta Screener — blocked on owner",
      blocker:
        "Owner must supply API/webhook contract, sample payloads, credentials and execution field mapping.",
      tone: "destructive",
    };
  }
  return {
    status: "GENERIC_CONFIG_ONLY",
    label: "Connector matrix: declarative HTTP — config only",
    blocker:
      "Provider endpoints, signalMapping, auth/webhook secret and contract samples must be configured; test source is not a real connector.",
    tone: "neutral",
  };
}
