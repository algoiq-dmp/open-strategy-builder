import { apiDelete, apiGet, apiPost, apiPut } from "./client";
import type { StrategyPayload } from "@/lib/strategy-mapper";

export interface StrategyApiRow {
  id: string;
  [key: string]: unknown;
}

export interface KavachMonitoringBindingRow {
  strategyId?: string;
  strategyVersion?: string;
  configId?: string;
  configVersion?: number;
  configHash?: string;
  effectiveStatus?: string;
  syncStatus?: string;
  lastError?: string | null;
  lastSyncedAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

export interface KavachAdjustmentConfigRow {
  configId?: string;
  strategyId?: string;
  strategyVersion?: string;
  configVersion?: number;
  configHash?: string;
  planJson?: string;
  effectiveStatus?: string;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

export interface KavachAlertRow {
  alertId?: string;
  idempotencyKey?: string;
  stageId?: string;
  triggerType?: string;
  triggerDirection?: string;
  currentDelta?: number | null;
  currentPrice?: number | null;
  configuredThreshold?: number | null;
  triggerTimestampUtc?: string | null;
  monitoringStatus?: string;
  receivedAtUtc?: string | null;
  receivedAt?: string | null;
  processingStatus?: string;
  failureCode?: string | null;
  reason?: string | null;
  adjustmentExecutionId?: string | null;
}

export interface KavachAdjustmentExecutionRow {
  executionId?: string;
  alertId?: string | null;
  stageId?: string;
  templateType?: string;
  status?: string;
  requestedJson?: string | Record<string, unknown> | null;
  executedJson?: string | Record<string, unknown> | null;
  orderIdsJson?: string | Record<string, unknown> | null;
  avgPrice?: number | null;
  partialFill?: boolean;
  rejectionReason?: string | null;
  createdAtUtc?: string | null;
  completedAtUtc?: string | null;
  createdAt?: string | null;
  completedAt?: string | null;
}

export interface KavachAdjustmentStatusResponse {
  available?: boolean;
  reason?: string;
  detail?: string;
  strategyId?: string;
  version?: string;
  binding?: KavachMonitoringBindingRow | null;
  bindings?: KavachMonitoringBindingRow[];
  configs?: KavachAdjustmentConfigRow[];
  alerts?: KavachAlertRow[];
  executions?: KavachAdjustmentExecutionRow[];
  [key: string]: unknown;
}

export interface KavachTalkDeltaPortfolioRow {
  portfolioName?: string | null;
  scripName?: string | null;
  totalDelta?: number | null;
  marketRate?: number | null;
  updatedAt?: string | null;
  [key: string]: unknown;
}

export interface KavachTalkDeltaInfo {
  source?: string | null;
  mode?: string | null;
  isSimulated?: boolean | null;
  configured?: boolean | null;
  apiUrl?: string | null;
  portfolios?: KavachTalkDeltaPortfolioRow[] | null;
  lastFetchAt?: string | null;
  lastError?: string | null;
  [key: string]: unknown;
}

export interface KavachMonitoringConfigRow {
  strategyId?: string;
  strategyVersion?: string;
  adjustmentConfigId?: string;
  configVersion?: number;
  configHash?: string;
  effectiveStatus?: string;
  underlying?: string;
  expiry?: string | null;
  monitoring?: {
    intervalMs?: number;
    dataSource?: string;
    portfolioName?: string | null;
    [key: string]: unknown;
  } | null;
  stageCount?: number;
  enabledStageCount?: number;
  activeStageId?: string | null;
  completedStageIds?: string[] | null;
  stoppedByStopLoss?: boolean;
  lastValues?: Record<string, unknown> | null;
  lastError?: string | null;
  lastSampleAt?: string | null;
  lastSampleSource?: string | null;
  lastSampleIsSimulated?: boolean | null;
  matchedPortfolioName?: string | null;
  recovery?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface KavachMonitoringStatusPayload {
  configs?: KavachMonitoringConfigRow[] | null;
  talkDelta?: KavachTalkDeltaInfo | null;
  alertCounts?: Record<string, unknown> | null;
  generatedAt?: string | null;
  [key: string]: unknown;
}

export interface KavachMonitoringHealthResponse {
  available?: boolean;
  kavachConfigured?: boolean;
  reachable?: boolean;
  reason?: string | null;
  detail?: string | null;
  strategyId?: string;
  version?: string;
  binding?: KavachMonitoringBindingRow | null;
  monitoringStatus?: KavachMonitoringStatusPayload | null;
  [key: string]: unknown;
}

export function getStrategy(id: string) {
  return apiGet<StrategyApiRow>(`/strategies/${id}`);
}

/** Live Kavach adjustment binding/audit status (proxied from Kuber Alpha). */
export function getKavachAdjustmentStatus(id: string) {
  return apiGet<KavachAdjustmentStatusResponse>(`/strategies/${id}/kavach-adjustment-status`);
}

/** Kavach monitoring health & TalkDelta portfolio mapping for a saved strategy (proxied from Kuber Alpha). */
export function getKavachMonitoringHealth(id: string) {
  return apiGet<KavachMonitoringHealthResponse>(`/strategies/${id}/kavach-monitoring-health`);
}

export function createStrategy(data: StrategyPayload) {
  return apiPost<StrategyApiRow>("/strategies", data);
}

export function updateStrategy(id: string, data: StrategyPayload) {
  return apiPut<StrategyApiRow>(`/strategies/${id}`, data);
}

export function deleteStrategy(id: string) {
  return apiDelete<void>(`/strategies/${id}`);
}

/** Snapshots the current strategy row as a new version (POST /versions/:strategyId). */
export function createStrategyVersion(strategyId: string, changes?: string) {
  return apiPost<{ id: string; version: number }>(
    `/versions/${strategyId}`,
    changes ? { changes } : {},
  );
}
