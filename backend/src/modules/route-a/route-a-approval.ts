import { computeStrategyTestingHash } from '../strategy-testing/testing-engine';
import { deriveDefaultSafetyConfig } from '../strategy-testing/safety-config';
import type { SafetyConfigData } from '../strategy-testing/strategy-testing.types';

export type RouteAApprovalStatus = 'APPROVED' | 'PENDING' | 'REJECTED';

export interface RouteAApprovalContext {
  strategy: any;
  legs: any[];
  safety: SafetyConfigData;
  configHash: string;
  approval: any | null;
  approvalStatus: RouteAApprovalStatus;
  releaseStatus: string | null;
  approvalEvidenceRef: string | null;
  effectiveFromUtc: string;
}

export function toSafetyConfigData(row: any, strategyId: string): SafetyConfigData {
  return {
    strategyId,
    maxOpenPositions: Number(row.maxOpenPositions),
    maxEntries: Number(row.maxEntries),
    maxOrdersPerDay: Number(row.maxOrdersPerDay),
    maxQuantity: Number(row.maxQuantity),
    maxLossAmount: Number(row.maxLossAmount),
    maxRetries: Number(row.maxRetries),
    cooldownSeconds: Number(row.cooldownSeconds),
    entryWindowStart: row.entryWindowStart,
    entryWindowEnd: row.entryWindowEnd,
    exitDeadline: row.exitDeadline,
    reentryRule: (row.reentryRule ?? null) as Record<string, unknown> | null,
    duplicateProtection: Boolean(row.duplicateProtection),
    maxDataAgeSeconds: Number(row.maxDataAgeSeconds),
    maxOrderFrequencyPerMinute: Number(row.maxOrderFrequencyPerMinute),
    circuitBreakerThreshold: Number(row.circuitBreakerThreshold),
    emergencyStopped: Boolean(row.emergencyStopped),
    emergencyReason: row.emergencyReason ?? null,
    emergencyBy: row.emergencyBy ?? null,
    emergencyAt: row.emergencyAt ?? null,
    updatedBy: row.updatedBy ?? null,
    updatedAt: row.updatedAt ?? null,
  };
}

/**
 * Maps the Strategy Factory current-hash release approval to the S6 approvalStatus.
 * PAPER_APPROVED and LIVE_APPROVED both register REGISTERED_INACTIVE only on Kuber
 * Alpha; BLOCKED/revoked maps to REJECTED; anything else is PENDING.
 */
export function mapReleaseStatusToRouteAApprovalStatus(releaseStatus: unknown): RouteAApprovalStatus {
  const status = String(releaseStatus ?? '').trim().toUpperCase();
  if (status === 'LIVE_APPROVED' || status === 'PAPER_APPROVED') return 'APPROVED';
  if (status === 'BLOCKED' || status === 'REJECTED' || status === 'REVOKED') return 'REJECTED';
  return 'PENDING';
}

export function buildApprovalEvidenceRef(approval: any, configHash: string): string | null {
  if (!approval?.id) return null;
  return `sf-release-approval:${approval.id}:${String(configHash).slice(0, 12)}`.slice(0, 512);
}

export function resolveEffectiveFromUtc(...dates: unknown[]): string {
  for (const value of dates) {
    if (!value) continue;
    const d = value instanceof Date ? value : new Date(String(value));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

/**
 * Recomputes the exact strategy-testing current config hash (uses the stored
 * safety config or the derived default) and selects the latest approval row for
 * that hash. This matches StrategyTestingService.latestRunContext without
 * creating any approval row as a side effect.
 */
export async function resolveRouteAApprovalContext(
  db: any,
  strategyId: string,
): Promise<RouteAApprovalContext | null> {
  if (!db?.strategy?.findUnique) return null;
  const strategy = await db.strategy.findUnique({
    where: { id: strategyId },
    include: { legs: { orderBy: { legNumber: 'asc' } } },
  });
  if (!strategy) return null;

  const legs = Array.isArray(strategy.legs) ? strategy.legs : [];
  let safety: SafetyConfigData;
  const safetyRow = db.strategyTestingSafetyConfig?.findUnique
    ? await db.strategyTestingSafetyConfig.findUnique({ where: { strategyId } })
    : null;
  if (safetyRow) {
    safety = toSafetyConfigData(safetyRow, strategyId);
  } else {
    safety = deriveDefaultSafetyConfig(strategy as any, legs as any[], strategyId);
  }

  const configHash = computeStrategyTestingHash(strategy as any, legs as any[], safety);
  const approval = db.strategyReleaseApproval?.findFirst
    ? await db.strategyReleaseApproval.findFirst({
        where: { strategyId, configHash },
        orderBy: { createdAt: 'desc' },
      })
    : null;
  const approvalStatus = mapReleaseStatusToRouteAApprovalStatus(approval?.releaseStatus);
  const releaseStatus = approval?.releaseStatus ? String(approval.releaseStatus).toUpperCase() : null;

  return {
    strategy,
    legs,
    safety,
    configHash,
    approval: approval ?? null,
    approvalStatus,
    releaseStatus,
    approvalEvidenceRef: buildApprovalEvidenceRef(approval, configHash),
    effectiveFromUtc: resolveEffectiveFromUtc(
      approval?.releaseApprovedAt,
      approval?.paperTradingVerifiedAt,
      approval?.updatedAt,
      approval?.createdAt,
      strategy.updatedAt,
    ),
  };
}
