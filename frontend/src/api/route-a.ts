import { apiGet, apiPost, apiPut } from "./client";

/**
 * Route A alignment read-only status client (Sprint 6).
 *
 * GET only: the Route A UI is observability for the canonical push, signal
 * outbox, source intake and return-feedback ledgers. It has no activation,
 * order or execution controls.
 */

export interface RouteAFlags {
  canonicalPush: boolean;
  signalFeed: boolean;
  sourceIntake: boolean;
  returnCallback: boolean;
  reconciliation: boolean;
}

export interface RouteAPublicConfig {
  environment: "DISABLED" | "PAPER";
  paperOnly: boolean;
  contractStatus: string;
  flags: RouteAFlags;
  baseUrl: string;
  serviceId: string;
  hasServiceSecret: boolean;
  hasReturnCallbackSecret: boolean;
  signalPath: string;
  statusPath: string;
  callbackPath: string;
  timeoutMs: number;
  callbackToleranceSeconds: number;
  paperStrategyAllowlistCount: number;
  sourceIdsCount: number;
  defaultOwnerSubLoginConfigured: boolean;
  pushIntervalMs: number;
  signalIntervalMs: number;
  reconcileIntervalMs: number;
  sourcePollIntervalMs: number;
}

export interface RouteAHealthResponse {
  status: "DISABLED" | "READY" | "CONFIG_INVALID";
  generatedAt: string;
  flagsEnabledCount: number;
  configurationErrors: string[];
  blockers: string[];
  config: RouteAPublicConfig;
}

export interface RouteAMappingRow {
  id: string;
  strategyId: string;
  externalStrategyId: string;
  ownerSubLogin: string;
  sourceId?: string | null;
  canonicalStrategyId?: string | null;
  configVersion?: number | null;
  kuberStrategyStatus?: string | null;
  mapStatus?: string | null;
  lastApprovalStatus?: string | null;
  approvalEvidenceRef?: string | null;
  lastPushedVersion?: string | null;
  lastStatusAt?: string | null;
  updatedAt?: string | null;
  strategy?: { id?: string; name?: string | null; version?: number | null; status?: string | null } | null;
}

export interface RouteACanonicalOutboxRow {
  id: string;
  strategyId: string;
  externalStrategyId: string;
  operation: string;
  definitionVersion?: string | null;
  status: string;
  reasonCode?: string | null;
  reasonMessage?: string | null;
  canonicalStrategyId?: string | null;
  configVersion?: number | null;
  attempts?: number | null;
  lastErrorCode?: string | null;
  lastError?: string | null;
  sentAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  strategy?: { name?: string | null } | null;
}

export interface RouteASignalSummary {
  total: number;
  pending: number;
  processing: number;
  accepted: number;
  pendingMain: number;
  rejected: number;
  failed: number;
  deadLetter: number;
  unknown: number;
}

export interface RouteASignalRow {
  id: string;
  signalId: string;
  strategyId: string;
  externalStrategyId: string;
  canonicalStrategyId: string;
  ownerSubLogin: string;
  sourceId: string;
  sourceType: string;
  signalType: string;
  status: string;
  routeARequestId?: string | null;
  mainStatus?: string | null;
  reasonCode?: string | null;
  reasonMessage?: string | null;
  attempts?: number | null;
  latestStatus?: string | null;
  latestStatusAt?: string | null;
  filledQuantity?: number | null;
  averagePrice?: number | null;
  lastReturnSequence?: number | null;
  latestReturnStatus?: string | null;
  latestReturnAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  strategy?: { name?: string | null } | null;
}

export interface RouteAReturnSummary {
  total: number;
  applied: number;
  duplicate: number;
  stale: number;
  gap: number;
  deadLetter: number;
}

export interface RouteAReturnEventRow {
  id: string;
  eventId: string;
  eventType: string;
  sequence: number;
  occurredAtUtc?: string | null;
  receivedAt?: string | null;
  correlationId?: string | null;
  signalId: string;
  routeARequestId?: string | null;
  externalStrategyId?: string | null;
  canonicalStrategyId?: string | null;
  ownerSubLogin?: string | null;
  sourceId?: string | null;
  clientOrderId?: string | null;
  tradeId?: string | null;
  status?: string | null;
  filledQuantity?: number | null;
  averagePrice?: number | null;
  reasonCode?: string | null;
  reasonMessage?: string | null;
  processingStatus: string;
  rejectionReason?: string | null;
}

export interface RouteASourceEventSummary {
  total: number;
  emitted: number;
  held: number;
  received: number;
}

export interface RouteASourceEventRow {
  id: string;
  sourceId: string;
  provider: string;
  sourceType?: string | null;
  eventKey: string;
  externalStrategyId?: string | null;
  direction?: string | null;
  instrument?: string | null;
  status: string;
  reasonCode?: string | null;
  reasonMessage?: string | null;
  strategyId?: string | null;
  signalId?: string | null;
  receivedAt?: string | null;
  processedAt?: string | null;
}

export interface RouteAStatusResponse {
  generatedAt: string;
  healthStatus: "DISABLED" | "READY" | "CONFIG_INVALID";
  config: RouteAPublicConfig;
  configurationErrors: string[];
  summary: {
    total?: number;
    pending: number;
    processing: number;
    sent: number;
    ackPending: number;
    ackRejected: number;
    failed: number;
    deadLetter: number;
  };
  mappings: RouteAMappingRow[];
  outbox: RouteACanonicalOutboxRow[];
  routeA: {
    blockers: string[];
    flagsEnabledCount: number;
    signals: { summary: RouteASignalSummary; recent: RouteASignalRow[] };
    returns: { summary: RouteAReturnSummary; recent: RouteAReturnEventRow[] };
    sourceEvents: { summary: RouteASourceEventSummary; recent: RouteASourceEventRow[] };
    reconciliation: {
      enabled: boolean;
      candidates: number;
      lastReconcileHint?: string;
    };
  };
}

export function getRouteAStatus(limit = 100) {
  return apiGet<RouteAStatusResponse>(`/route-a/status?limit=${encodeURIComponent(String(limit))}`);
}

export function getRouteAHealth() {
  return apiGet<RouteAHealthResponse>("/route-a/health");
}

export interface RouteAStrategyIssue {
  strategyId: string;
  strategyName: string;
  strategyStatus: string;
  strategyVersion: string;
  status: "REJECTED" | "BLOCKED" | "PENDING_DEPLOYMENT";
  phase: string;
  reasonCode: string;
  reasonMessage: string;
  externalStrategyId?: string | null;
  canonicalStrategyId?: string | null;
  outboxId?: string | null;
}

export interface RouteADashboardResponse {
  generatedAt: string;
  readOnly: true;
  definitions: Record<string, string>;
  health: {
    status: string;
    blockers: string[];
    configurationErrors: string[];
    flagsEnabledCount: number;
    canonicalPushEnabled: boolean;
  };
  strategies: { total: number; draft: number; validated: number; pendingValidation: number };
  deployment: {
    mapped: number;
    canonicalAssigned: number;
    pending: number;
    deployed: number;
    rejected: number;
    blocked: number;
    ackPending: number;
    lastSuccessfulAt: string | null;
    lastSuccessfulKind: "CANONICAL_PUSH" | "STATUS_RECONCILE" | null;
  };
  callbacks: {
    pending: number;
    totalReturnEvents: number;
    applied: number;
    duplicate: number;
    stale: number;
    gap: number;
    deadLetter: number;
  };
  reconciliation: {
    enabled: boolean;
    pending: number;
    signalCandidates: number;
    returnGaps: number;
    hint: string;
  };
  failedDeadLetter: {
    total: number;
    canonicalPush: { failed: number; deadLetter: number };
    signals: { failed: number; deadLetter: number; unknown: number };
    returns: { deadLetter: number; stale: number; gap: number };
    sourceEvents: { held: number };
  };
  sourceWiseSignalStatus: Array<{
    sourceId: string;
    sourceType: string | null;
    provider: string | null;
    sourceEvents: { total: number; emitted: number; held: number; received: number };
    signals: {
      total: number;
      pending: number;
      processing: number;
      accepted: number;
      pendingMain: number;
      rejected: number;
      failed: number;
      deadLetter: number;
      unknown: number;
    };
  }>;
  kuberConnectivity: {
    state: "DISABLED" | "CONFIG_INVALID" | "NOT_CONFIGURED" | "READY_NOT_VERIFIED" | "OK" | "DEGRADED";
    configured: boolean;
    environment: string;
    baseUrl: string;
    serviceId: string;
    lastSuccessfulSyncAt: string | null;
    lastSuccessfulSyncKind: "CANONICAL_PUSH" | "STATUS_RECONCILE" | null;
    lastAttemptAt: string | null;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
    message: string;
  };
  strategyIssues: RouteAStrategyIssue[];
}

export function getRouteADashboard() {
  return apiGet<RouteADashboardResponse>("/route-a/dashboard");
}

export function getRouteARemoteHealth() {
  return apiGet<{ ok: boolean; httpStatus: number; body: Record<string, unknown> | null }>(
    "/route-a/canonical-push/remote-health",
  );
}

export interface RouteAMappingInput {
  ownerSubLogin?: string;
  sourceId?: string | null;
  externalStrategyId?: string;
}

export interface RouteACanonicalPushSummary {
  processed: number;
  sent: number;
  pendingAck: number;
  rejected: number;
  failed: number;
  deadLetter: number;
  skipped: number;
}

export interface RouteACanonicalReconcileResult {
  checked: number;
  succeeded: number;
  failed: number;
  results: Array<{ strategyId: string; ok: boolean; error?: string }>;
}

/**
 * Route A mapping/deployment operator actions (admin/trader, audited by the
 * backend). These configure the explicit S6 mapping and trigger canonical
 * strategy push / status reconciliation to Main Kuber Alpha only. They never
 * activate strategies, place orders or call Vega/Middleware/brokers directly.
 * All action endpoints fail closed while their Route A flag is OFF.
 */
export function upsertRouteAMapping(strategyId: string, input: RouteAMappingInput) {
  return apiPut<RouteAMappingRow>(
    `/route-a/strategies/${encodeURIComponent(strategyId)}/mapping`,
    input,
  );
}

export function enqueueRouteACanonicalPush(
  strategyId: string,
  input: { notes?: string; exportedBy?: string } = {},
) {
  return apiPost<RouteACanonicalOutboxRow>(
    `/route-a/canonical-push/strategies/${encodeURIComponent(strategyId)}/enqueue`,
    input,
  );
}

export function processRouteACanonicalPush(limit = 20) {
  return apiPost<RouteACanonicalPushSummary>(
    `/route-a/canonical-push/process?limit=${encodeURIComponent(String(limit))}`,
    {},
  );
}

export function retryRouteACanonicalPush(outboxId: string) {
  return apiPost<RouteACanonicalOutboxRow>(
    `/route-a/canonical-push/${encodeURIComponent(outboxId)}/retry`,
    {},
  );
}

export function refreshRouteACanonicalStatus(strategyId: string) {
  return apiPost<{ mapping: RouteAMappingRow; remoteStatus: Record<string, unknown> }>(
    `/route-a/canonical-push/strategies/${encodeURIComponent(strategyId)}/refresh-status`,
    {},
  );
}

export function reconcileRouteACanonicalStatuses(limit = 50) {
  return apiPost<RouteACanonicalReconcileResult>(
    `/route-a/canonical-push/reconcile?limit=${encodeURIComponent(String(limit))}`,
    {},
  );
}
