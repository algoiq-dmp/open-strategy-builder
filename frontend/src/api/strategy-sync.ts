import { apiGet, apiPost } from "./client";

/**
 * Strategy Factory → Kuber Alpha canonical definition sync (R-11).
 *
 * These calls only manage the import outbox. They never activate a strategy or
 * place orders: Kuber Alpha owns validation, lifecycle, approvals and execution.
 */

export type StrategySyncOutboxStatus =
  | "PENDING"
  | "PROCESSING"
  | "SENT"
  | "FAILED"
  | "DEAD_LETTER";

export interface StrategySyncOutboxRow {
  id: string;
  strategyId: string;
  definitionVersion: string;
  snapshotHash: string;
  payloadHash: string;
  eventType: string;
  status: StrategySyncOutboxStatus | string;
  attempts: number;
  lastError?: string | null;
  lastErrorCode?: string | null;
  nextAttemptAt?: string | null;
  sentAt?: string | null;
  createdAt: string;
  updatedAt: string;
  strategy?: { name?: string | null } | null;
}

export interface StrategyImportLinkRow {
  id: string;
  strategyId: string;
  kuberAlphaStrategyId?: string | null;
  kuberAlphaVersion?: string | null;
  kuberAlphaMasterId?: string | null;
  importId?: string | null;
  lastSnapshotHash?: string | null;
  /** IMPORTED | DUPLICATE | REJECTED | FAILED | NOT_SYNCED | PENDING */
  lastImportStatus?: string | null;
  lastImportedVersion?: string | null;
  lastSyncedAt?: string | null;
  lastErrorCode?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
  strategy?: { name?: string | null } | null;
}

export interface StrategySyncSummary {
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  deadLetter: number;
}

export interface StrategySyncStatus {
  generatedAt: string;
  summary: StrategySyncSummary;
  currentSummary?: StrategySyncSummary;
  outbox: StrategySyncOutboxRow[];
  links: StrategyImportLinkRow[];
}

export const StrategySyncService = {
  getStatus: (limit = 200) =>
    apiGet<StrategySyncStatus>(`/strategy-sync/status?limit=${limit}`),
  enqueue: (strategyId: string) =>
    apiPost<StrategySyncOutboxRow>(
      `/strategy-sync/outbox/enqueue/${encodeURIComponent(strategyId)}`,
      { eventType: "STRATEGY_SAVED" },
    ),
  retry: (outboxId: string) =>
    apiPost<StrategySyncOutboxRow>(
      `/strategy-sync/outbox/${encodeURIComponent(outboxId)}/retry`,
      {},
    ),
};
