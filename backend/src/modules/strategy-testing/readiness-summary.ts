import { computeSafetyCalibration, deriveDefaultSafetyConfig } from './safety-config';
import { computeStrategyTestingHash } from './testing-engine';
import { evaluateBuilderReadiness } from './builder-readiness';
import type { ReleaseStatus, SafetyConfigData } from './strategy-testing.types';

export type ReadinessSyncState = 'SYNCED' | 'QUEUED' | 'RETRYING' | 'REJECTED' | 'NOT_QUEUED' | 'UNKNOWN' | 'UNAVAILABLE';

export interface ReadinessFacts {
  testState: ReleaseStatus | 'NOT_TESTED' | 'UNKNOWN' | 'UNAVAILABLE';
  testsApproved: boolean;
  healthScore: number;
  loopPreventionPassed: boolean;
  openCriticalBugs: number;
  emergencyStopped: boolean;
  criticalSafetyOverride?: boolean;
  safetyCalibrationScore?: number | null;
  syncState: ReadinessSyncState;
  linkScore: number;
}

export interface ReadinessComputation {
  score: number;
  capped: boolean;
  cap: number;
}

/** Mirrors frontend/src/lib/strategy-readiness.ts computeReadinessScore. */
export function computeReadinessFromFacts(input: ReadinessFacts): ReadinessComputation {
  const tests = input.testsApproved ? 35 : input.testState === 'TESTING' ? 10 : 0;
  const rawHealth = Number(input.healthScore);
  const healthScore = Number.isFinite(rawHealth) ? Math.max(0, Math.min(100, rawHealth)) : 0;
  const health = Math.round((healthScore / 100) * 20);
  const safetyEligible = !input.emergencyStopped && input.openCriticalBugs === 0 && input.loopPreventionPassed;
  const safety = safetyEligible
    ? input.safetyCalibrationScore != null && Number.isFinite(input.safetyCalibrationScore)
      ? Math.round((Math.max(0, Math.min(100, input.safetyCalibrationScore)) / 100) * 15 * 10) / 10
      : 15
    : 0;
  const sync = input.syncState === 'SYNCED' ? 20 : input.syncState === 'QUEUED' ? 10 : 0;
  const raw = tests + health + safety + sync + input.linkScore;
  let cap = 100;
  if (input.emergencyStopped) cap = Math.min(cap, 20);
  else if (input.testState === 'BLOCKED' || input.criticalSafetyOverride) cap = Math.min(cap, 40);
  if (input.openCriticalBugs > 0) cap = Math.min(cap, 50);
  if (input.syncState === 'REJECTED') cap = Math.min(cap, 50);
  else if (input.syncState === 'RETRYING') cap = Math.min(cap, 60);
  else if (input.syncState === 'UNKNOWN' || input.syncState === 'UNAVAILABLE') cap = Math.min(cap, 60);
  if (input.testState === 'UNKNOWN' || input.testState === 'UNAVAILABLE') cap = Math.min(cap, 60);
  const score = Math.round(Math.max(0, Math.min(cap, raw)) * 10) / 10;
  return { score, capped: raw > cap, cap };
}

export interface ReadinessMetricsSummary {
  total: number;
  average: number;
  min: number;
  max: number;
  capped: number;
  blocked: number;
  synced: number;
  approved: number;
  /** Strategy Builder readiness (config + Kavach + adjustments; runtime evidence NOT fetched). */
  builderAverage: number;
  builderMin: number;
  builderMax: number;
  builderCapped: number;
  kavachAverage: number;
  adjustmentAverage: number;
  runtimeEvidenceUnavailable: number;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function latestByStrategy(rows: any[]): Map<string, any> {
  const map = new Map<string, any>();
  for (const row of rows) if (!map.has(row.strategyId)) map.set(row.strategyId, row);
  return map;
}

/**
 * Computes the same read-only readiness score as the frontend from persisted
 * Strategy Testing / sync state, for Prometheus metrics.
 *
 * P2-05: DB failures are NOT swallowed as valid zero metrics. Errors propagate
 * so the controller can emit kuber_readiness_metrics_available 0 (and NaN
 * readiness gauge values) instead of misleading zeros.
 */
export async function computeReadinessMetrics(prisma: any): Promise<ReadinessMetricsSummary> {
  const [strategies, safetyRows, runs, approvals, dailyChecks, bugs, outbox, links] = await Promise.all([
    prisma.strategy.findMany({ include: { legs: { orderBy: { legNumber: 'asc' } } } }),
    prisma.strategyTestingSafetyConfig.findMany(),
    prisma.strategyTestingRun.findMany({ orderBy: { startedAt: 'desc' }, take: 2000 }),
    prisma.strategyReleaseApproval.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 }),
    prisma.strategyDailyHealthCheck.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 }),
    prisma.strategyTestingBug.findMany({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'IN_REVIEW'] }, severity: 'CRITICAL' } }),
    prisma.strategySyncOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 }),
    prisma.strategyImportLink.findMany({ orderBy: { updatedAt: 'desc' }, take: 2000 }),
  ]);
  if (!Array.isArray(strategies) || strategies.length === 0) {
    return {
      total: 0,
      average: 0,
      min: 0,
      max: 0,
      capped: 0,
      blocked: 0,
      synced: 0,
      approved: 0,
      builderAverage: 0,
      builderMin: 0,
      builderMax: 0,
      builderCapped: 0,
      kavachAverage: 0,
      adjustmentAverage: 0,
      runtimeEvidenceUnavailable: 0,
    };
  }
  const safetyBy = new Map<string, any>(safetyRows.map((row: any) => [row.strategyId, row]));
  const runBy = latestByStrategy(runs);
  const dailyBy = latestByStrategy(dailyChecks);
  const outboxBy = latestByStrategy(outbox);
  const linkBy = new Map<string, any>();
  for (const link of links) {
    if (!linkBy.has(link.strategyId)) linkBy.set(link.strategyId, link);
  }
  const approvalByHash = new Map<string, any>();
  for (const approval of approvals) {
    // Keep the newest approval row even if duplicate configHash; list sorted desc.
    const key = `${approval.strategyId}|${approval.configHash}`;
    if (!approvalByHash.has(key)) approvalByHash.set(key, approval);
  }
  const bugsByStrategy = new Map<string, number>();
  for (const bug of bugs) bugsByStrategy.set(bug.strategyId, (bugsByStrategy.get(bug.strategyId) || 0) + 1);

  const values: number[] = [];
  let capped = 0;
  let blocked = 0;
  let synced = 0;
  let approved = 0;
  const builderValues: number[] = [];
  const kavachValues: number[] = [];
  const adjustmentValues: number[] = [];
  let builderCapped = 0;
  let runtimeEvidenceUnavailable = 0;
  for (const strategy of strategies) {
    const legs = strategy.legs ?? [];
    const safetyRow = safetyBy.get(strategy.id);
    const safety: SafetyConfigData = safetyRow
      ? {
          strategyId: strategy.id,
          maxOpenPositions: Number(safetyRow.maxOpenPositions),
          maxEntries: Number(safetyRow.maxEntries),
          maxOrdersPerDay: Number(safetyRow.maxOrdersPerDay),
          maxQuantity: Number(safetyRow.maxQuantity),
          maxLossAmount: Number(safetyRow.maxLossAmount),
          maxRetries: Number(safetyRow.maxRetries),
          cooldownSeconds: Number(safetyRow.cooldownSeconds),
          entryWindowStart: safetyRow.entryWindowStart,
          entryWindowEnd: safetyRow.entryWindowEnd,
          exitDeadline: safetyRow.exitDeadline,
          reentryRule: safetyRow.reentryRule ?? null,
          duplicateProtection: Boolean(safetyRow.duplicateProtection),
          maxDataAgeSeconds: Number(safetyRow.maxDataAgeSeconds),
          maxOrderFrequencyPerMinute: Number(safetyRow.maxOrderFrequencyPerMinute),
          circuitBreakerThreshold: Number(safetyRow.circuitBreakerThreshold),
          emergencyStopped: Boolean(safetyRow.emergencyStopped),
        }
      : deriveDefaultSafetyConfig(strategy, legs, strategy.id);
    const hash = computeStrategyTestingHash(strategy, legs, safety);
    const run = runBy.get(strategy.id);
    const daily = dailyBy.get(strategy.id);
    const approval = approvalByHash.get(`${strategy.id}|${hash}`);
    const releaseStatus = (approval?.releaseStatus ?? run?.releaseStatus ?? 'TESTING') as ReleaseStatus;
    const testState = releaseStatus;
    const testsApproved = Boolean(run) && !safety.emergencyStopped && (releaseStatus === 'PAPER_APPROVED' || releaseStatus === 'LIVE_APPROVED');
    const override = Boolean(run && (run.criticalSafetyOverride || daily?.status === 'FAILED' || releaseStatus === 'BLOCKED'));
    const healthScore = run ? override ? Math.min(Number(run.healthScore), 69) : Number(run.healthScore) : 0;
    const loopPreventionPassed = Boolean((run?.safetyResult as any)?.loopPreventionPassed);
    const openCriticalBugs = bugsByStrategy.get(strategy.id) ?? 0;
    const calibration = computeSafetyCalibration(strategy, legs, safety, {
      loopPreventionPassed,
      openCriticalBugs,
      emergencyStopped: Boolean(safety.emergencyStopped),
    });
    const out = outboxBy.get(strategy.id);
    const link = linkBy.get(strategy.id);
    const outStatus = String(out?.status || '').toUpperCase();
    const linkStatus = String(link?.lastImportStatus || '').toUpperCase();
    const syncState = linkStatus === 'IMPORTED' || linkStatus === 'DUPLICATE' || outStatus === 'SENT'
      ? 'SYNCED'
      : outStatus === 'DEAD_LETTER' || linkStatus === 'REJECTED'
        ? 'REJECTED'
        : outStatus === 'FAILED' || linkStatus === 'FAILED'
          ? 'RETRYING'
          : outStatus === 'PENDING' || outStatus === 'PROCESSING' || linkStatus === 'PENDING'
            ? 'QUEUED'
            : 'NOT_QUEUED';
    const linkPresent = Boolean(link && (link.kuberAlphaStrategyId || linkStatus === 'IMPORTED' || linkStatus === 'DUPLICATE'));
    // Note: frontend readiness uses the test row's emergencyStopped/critical bugs,
    // which mirror these persisted values.
    const result = computeReadinessFromFacts({
      testState,
      testsApproved,
      healthScore,
      loopPreventionPassed,
      openCriticalBugs,
      emergencyStopped: Boolean(safety.emergencyStopped),
      criticalSafetyOverride: override,
      safetyCalibrationScore: calibration.score,
      syncState,
      linkScore: linkPresent ? 10 : 0,
    });
    values.push(result.score);
    if (result.capped) capped += 1;
    if (releaseStatus === 'BLOCKED') blocked += 1;
    if (syncState === 'SYNCED') synced += 1;
    if (releaseStatus === 'PAPER_APPROVED' || releaseStatus === 'LIVE_APPROVED') approved += 1;

    // Phase 3: config-only Builder/Kavach/adjustment readiness mirror. Runtime
    // adjustment-trade evidence is read-only on demand (Kuber Alpha) and is NOT
    // fetched inside the metrics loop.
    const builder = evaluateBuilderReadiness(strategy).result;
    builderValues.push(builder.score);
    kavachValues.push(builder.scoreBreakdown.kavach);
    adjustmentValues.push(builder.scoreBreakdown.adjustments);
    if (builder.capped) builderCapped += 1;
    if (builder.runtimeEvidenceStatus === 'UNAVAILABLE' || builder.runtimeEvidenceStatus === 'NOT_EXERCISED') {
      runtimeEvidenceUnavailable += 1;
    }
  }
  const avg = (list: number[]) => (list.length ? round1(list.reduce((a, b) => a + b, 0) / list.length) : 0);
  return {
    total: values.length,
    average: round1(values.reduce((a, b) => a + b, 0) / values.length),
    min: Math.min(...values),
    max: Math.max(...values),
    capped,
    blocked,
    synced,
    approved,
    builderAverage: avg(builderValues),
    builderMin: builderValues.length ? Math.min(...builderValues) : 0,
    builderMax: builderValues.length ? Math.max(...builderValues) : 0,
    builderCapped,
    kavachAverage: avg(kavachValues),
    adjustmentAverage: avg(adjustmentValues),
    runtimeEvidenceUnavailable,
  };
}
