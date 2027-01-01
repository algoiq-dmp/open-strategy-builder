import type { StrategyListItem } from "@/services/backend-service";
import type { ReleaseStatus, StrategyOverviewRow } from "@/api/strategy-testing";
import type { StrategyImportLinkRow, StrategySyncOutboxRow } from "@/api/strategy-sync";
import type { BuilderReadinessResult } from "@/lib/strategy-builder-readiness";

/**
 * Pure readiness derivation shared by the Dashboard and Kuber Alpha Readiness.
 *
 * Strategy Factory prepares and imports canonical definitions; Kuber Alpha owns
 * validation, approvals, lifecycle and execution. These helpers only describe
 * observable state — they never assume an import activated a strategy.
 */

export type ReadinessSyncState =
  | "SYNCED"
  | "QUEUED"
  | "RETRYING"
  | "REJECTED"
  | "NOT_QUEUED"
  | "UNKNOWN"
  | "UNAVAILABLE";

export type ReadinessTestState =
  | ReleaseStatus
  | "NOT_TESTED"
  | "UNKNOWN"
  | "UNAVAILABLE";

export type ReadinessStageKey =
  | "synced"
  | "ready_for_kuber_alpha"
  | "syncing"
  | "sync_issue"
  | "blocked"
  | "testing"
  | "ready"
  | "draft";

export type ReadinessScoreBand =
  | "ready"
  | "almost_ready"
  | "in_progress"
  | "needs_work"
  | "not_started";

export interface ReadinessScoreBreakdown {
  tests: number;
  health: number;
  safety: number;
  sync: number;
  link: number;
}

export interface ReadinessScoreResult {
  score: number;
  scoreBand: ReadinessScoreBand;
  scoreLabel: string;
  scoreBreakdown: ReadinessScoreBreakdown;
  scoreCapped: boolean;
  scoreCapReason?: string;
}

export interface StrategyReadinessRow extends ReadinessScoreResult {
  strategy: StrategyListItem;
  test?: StrategyOverviewRow;
  latestOutbox?: StrategySyncOutboxRow;
  link?: StrategyImportLinkRow;
  /** Server-side config-only Builder/Kavach/adjustment readiness from overview. */
  builderReadiness?: BuilderReadinessResult | null;
  syncState: ReadinessSyncState;
  syncLabel: string;
  testState: ReadinessTestState;
  testLabel: string;
  testsApproved: boolean;
  blockers: string[];
  stageKey: ReadinessStageKey;
  stageLabel: string;
  needsAttention: boolean;
  lastSyncError?: string | null;
}

export interface ReadinessSummary {
  total: number;
  synced: number;
  queued: number;
  testsApproved: number;
  notTested: number;
  needsAttention: number;
  actionNeeded: number;
  averageScore: number;
  averageScoreBand: ReadinessScoreBand;
  averageScoreLabel: string;
}

export interface BuildReadinessOptions {
  testingUnavailable?: boolean;
  syncUnavailable?: boolean;
}

const SYNC_LABELS: Record<ReadinessSyncState, string> = {
  SYNCED: "Synced to Kuber Alpha",
  QUEUED: "Queued for Kuber Alpha",
  RETRYING: "Sync retrying",
  REJECTED: "Sync rejected",
  NOT_QUEUED: "Not queued",
  UNKNOWN: "Checking sync…",
  UNAVAILABLE: "Sync status unavailable",
};

const RELEASE_LABELS: Record<string, string> = {
  BLOCKED: "Blocked",
  TESTING: "Testing",
  PAPER_APPROVED: "Paper approved",
  LIVE_APPROVED: "Live approved",
};

export function releaseStatusLabel(status: string | null | undefined): string {
  const normalized = String(status || "").toUpperCase();
  if (!normalized) return "Not tested";
  return RELEASE_LABELS[normalized] || normalized.replace(/_/g, " ").toLowerCase();
}

export function readinessScoreBand(score: number): {
  band: ReadinessScoreBand;
  label: string;
} {
  const normalized = Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
  if (normalized >= 85) return { band: "ready", label: "Ready for handoff" };
  if (normalized >= 65) return { band: "almost_ready", label: "Almost ready" };
  if (normalized >= 40) return { band: "in_progress", label: "In progress" };
  if (normalized > 0) return { band: "needs_work", label: "Needs work" };
  return { band: "not_started", label: "Not started" };
}

/**
 * Advisory 0-100 readiness score using only observed Factory data.
 *
 * Maximum components: tests 35, health 20, safety 15, sync 20, import link 10.
 * Hard caps stop a critical failure or rejected sync from looking healthy.
 * This score never grants approval or authorisation in Kuber Alpha.
 */
export function computeReadinessScore(input: {
  testState: ReadinessTestState;
  test?: StrategyOverviewRow;
  testsApproved: boolean;
  syncState: ReadinessSyncState;
  link?: StrategyImportLinkRow;
}): ReadinessScoreResult {
  const tests = input.testsApproved
    ? 35
    : input.testState === "TESTING"
      ? 10
      : 0;

  const healthScore =
    input.test && Number.isFinite(input.test.healthScore)
      ? Math.max(0, Math.min(100, input.test.healthScore))
      : 0;
  const health = input.test ? Math.round((healthScore / 100) * 20) : 0;

  const safetyEligible =
    Boolean(input.test) &&
    !input.test?.emergencyStopped &&
    (input.test?.openCriticalBugs ?? 0) === 0 &&
    Boolean(input.test?.loopPreventionPassed);
  const calibration = input.test?.safetyCalibration;
  const calibrationScore =
    calibration && Number.isFinite(calibration.score)
      ? Math.max(0, Math.min(100, calibration.score))
      : null;
  const safety = safetyEligible
    ? calibrationScore !== null
      ? Math.round((calibrationScore / 100) * 15 * 10) / 10
      : 15
    : 0;

  const sync =
    input.syncState === "SYNCED" ? 20 : input.syncState === "QUEUED" ? 10 : 0;

  const linkStatus = String(input.link?.lastImportStatus || "").toUpperCase();
  const linkPresent = Boolean(
    input.link &&
      (input.link.kuberAlphaStrategyId ||
        linkStatus === "IMPORTED" ||
        linkStatus === "DUPLICATE"),
  );
  const link = linkPresent ? 10 : 0;

  const breakdown: ReadinessScoreBreakdown = {
    tests,
    health,
    safety,
    sync,
    link,
  };

  let raw = tests + health + safety + sync + link;
  let cap = 100;
  let capReason: string | undefined;

  if (input.test?.emergencyStopped) {
    cap = Math.min(cap, 20);
    capReason = "Emergency stop is active";
  } else if (input.testState === "BLOCKED" || input.test?.criticalSafetyOverride) {
    cap = Math.min(cap, 40);
    capReason =
      input.testState === "BLOCKED"
        ? "Test release is blocked"
        : "Critical safety override is active";
  }
  if ((input.test?.openCriticalBugs ?? 0) > 0) {
    cap = Math.min(cap, 50);
    capReason = capReason ?? "Open critical bugs";
  }
  if (input.syncState === "REJECTED") {
    cap = Math.min(cap, 50);
    capReason = capReason ?? "Last Kuber Alpha sync was rejected";
  } else if (input.syncState === "RETRYING") {
    cap = Math.min(cap, 60);
    capReason = capReason ?? "Kuber Alpha sync is retrying after failure";
  } else if (input.syncState === "UNKNOWN" || input.syncState === "UNAVAILABLE") {
    cap = Math.min(cap, 60);
    capReason = capReason ?? "Kuber Alpha sync status unavailable";
  }
  if (input.testState === "UNKNOWN" || input.testState === "UNAVAILABLE") {
    cap = Math.min(cap, 60);
    capReason = capReason ?? "Test status unavailable";
  }

  const scoreCapped = raw > cap;
  raw = Math.round(Math.max(0, Math.min(cap, raw)) * 10) / 10;
  const band = readinessScoreBand(raw);

  return {
    score: raw,
    scoreBand: band.band,
    scoreLabel: band.label,
    scoreBreakdown: breakdown,
    scoreCapped,
    scoreCapReason: scoreCapped ? capReason : undefined,
  };
}

function toTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function newerOutbox(
  candidate: StrategySyncOutboxRow,
  current: StrategySyncOutboxRow,
): boolean {
  const byCreation =
    toTimestamp(candidate.createdAt) - toTimestamp(current.createdAt);
  if (byCreation !== 0) return byCreation > 0;
  return toTimestamp(candidate.updatedAt) > toTimestamp(current.updatedAt);
}

function indexOutbox(
  outbox: StrategySyncOutboxRow[],
): Map<string, StrategySyncOutboxRow> {
  const map = new Map<string, StrategySyncOutboxRow>();
  for (const row of outbox) {
    const current = map.get(row.strategyId);
    if (!current || newerOutbox(row, current)) {
      map.set(row.strategyId, row);
    }
  }
  return map;
}

function indexLinks(
  links: StrategyImportLinkRow[],
): Map<string, StrategyImportLinkRow> {
  const map = new Map<string, StrategyImportLinkRow>();
  for (const link of links) {
    const current = map.get(link.strategyId);
    if (
      !current ||
      toTimestamp(link.updatedAt) >= toTimestamp(current.updatedAt)
    ) {
      map.set(link.strategyId, link);
    }
  }
  return map;
}

export function syncStateLabel(state: ReadinessSyncState): string {
  return SYNC_LABELS[state];
}

function deriveSyncState(
  latestOutbox: StrategySyncOutboxRow | undefined,
  link: StrategyImportLinkRow | undefined,
  options: BuildReadinessOptions,
  syncKnown: boolean,
): ReadinessSyncState {
  if (options.syncUnavailable) return "UNAVAILABLE";
  if (!syncKnown && !latestOutbox && !link) return "UNKNOWN";

  const outboxStatus = String(latestOutbox?.status || "").toUpperCase();
  const linkStatus = String(link?.lastImportStatus || "").toUpperCase();

  if (
    linkStatus === "IMPORTED" ||
    linkStatus === "DUPLICATE" ||
    outboxStatus === "SENT"
  ) {
    return "SYNCED";
  }
  if (outboxStatus === "DEAD_LETTER" || linkStatus === "REJECTED") {
    return "REJECTED";
  }
  if (outboxStatus === "FAILED" || linkStatus === "FAILED") {
    return "RETRYING";
  }
  if (
    outboxStatus === "PENDING" ||
    outboxStatus === "PROCESSING" ||
    linkStatus === "PENDING"
  ) {
    return "QUEUED";
  }
  return "NOT_QUEUED";
}

function fallbackStage(strategy: StrategyListItem): {
  key: ReadinessStageKey;
  label: string;
} {
  const status = String(strategy.status || "").toUpperCase();
  if (status === "READY") {
    return { key: "ready", label: "Ready to test" };
  }
  if (status === "ACTIVE") {
    return { key: "ready", label: "Active in bank" };
  }
  if (status === "VALIDATING") {
    return { key: "testing", label: "Validating" };
  }
  if (status === "DISABLED") {
    return { key: "blocked", label: "Disabled" };
  }
  return { key: "draft", label: "Draft" };
}

function deriveStage(
  strategy: StrategyListItem,
  test: StrategyOverviewRow | undefined,
  testState: ReadinessTestState,
  testsApproved: boolean,
  syncState: ReadinessSyncState,
): { key: ReadinessStageKey; label: string } {
  if (syncState === "SYNCED") {
    return { key: "synced", label: "In Kuber Alpha" };
  }
  if (testsApproved) {
    if (syncState === "QUEUED") {
      return { key: "syncing", label: "Syncing to Kuber Alpha" };
    }
    if (syncState === "RETRYING" || syncState === "REJECTED") {
      return { key: "sync_issue", label: "Sync needs attention" };
    }
    return { key: "ready_for_kuber_alpha", label: "Ready for Kuber Alpha" };
  }
  if (
    testState === "NOT_TESTED" ||
    testState === "UNKNOWN" ||
    testState === "UNAVAILABLE"
  ) {
    return fallbackStage(strategy);
  }
  if (test?.emergencyStopped || testState === "BLOCKED") {
    return { key: "blocked", label: "Blocked in testing" };
  }
  if (testState === "TESTING") {
    return { key: "testing", label: "Testing" };
  }
  return fallbackStage(strategy);
}

export function buildStrategyReadinessRows(
  strategies: StrategyListItem[],
  tests: StrategyOverviewRow[] | undefined,
  outbox: StrategySyncOutboxRow[] | undefined,
  links: StrategyImportLinkRow[] | undefined,
  options: BuildReadinessOptions = {},
): StrategyReadinessRow[] {
  const testingKnown = tests !== undefined;
  const syncKnown = outbox !== undefined && links !== undefined;

  const testByStrategy = new Map(
    (tests || []).map((test) => [test.strategyId, test]),
  );
  const outboxByStrategy = indexOutbox(outbox || []);
  const linkByStrategy = indexLinks(links || []);

  return strategies.map((strategy) => {
    const test = testByStrategy.get(strategy.id);
    const latestOutbox = outboxByStrategy.get(strategy.id);
    const link = linkByStrategy.get(strategy.id);

    let testState: ReadinessTestState;
    if (options.testingUnavailable) {
      testState = "UNAVAILABLE";
    } else if (!testingKnown) {
      testState = "UNKNOWN";
    } else if (!test) {
      testState = "NOT_TESTED";
    } else {
      testState = test.releaseStatus;
    }

    const testsApproved =
      Boolean(test) &&
      !test?.emergencyStopped &&
      (testState === "PAPER_APPROVED" || testState === "LIVE_APPROVED");

    const testLabel =
      testState === "UNKNOWN"
        ? "Checking tests…"
        : testState === "UNAVAILABLE"
          ? "Test status unavailable"
          : testState === "NOT_TESTED"
            ? "Not tested"
            : releaseStatusLabel(testState);

    const syncState = deriveSyncState(
      latestOutbox,
      link,
      options,
      syncKnown,
    );

    const blockers: string[] = [];
    if (testState === "UNAVAILABLE") {
      blockers.push("Test status unavailable");
    } else if (testState === "NOT_TESTED") {
      blockers.push("Not tested yet");
    } else if (test) {
      if (test.emergencyStopped) {
        blockers.push("Emergency stop is active");
      } else if (test.releaseStatus === "BLOCKED") {
        blockers.push("Tests are blocked");
      } else if (!testsApproved) {
        blockers.push(
          `Test release is ${releaseStatusLabel(test.releaseStatus)} — approval is required`,
        );
      }
      if ((test.openCriticalBugs ?? 0) > 0) {
        blockers.push(
          `${test.openCriticalBugs} open critical bug${test.openCriticalBugs === 1 ? "" : "s"}`,
        );
      }
    }

    if (syncState === "UNAVAILABLE") {
      blockers.push("Sync status unavailable");
    } else if (syncState === "NOT_QUEUED") {
      blockers.push("Not queued for Kuber Alpha yet");
    } else if (syncState === "QUEUED") {
      blockers.push("Waiting for the Kuber Alpha sync worker");
    } else if (syncState === "RETRYING") {
      blockers.push("Sync failed and is scheduled to retry");
    } else if (syncState === "REJECTED") {
      blockers.push(
        "Kuber Alpha rejected the last sync — review the error and retry",
      );
    }

    const testIssue =
      testState === "BLOCKED" ||
      Boolean(test?.emergencyStopped) ||
      (test?.openCriticalBugs ?? 0) > 0;
    const syncIssue = syncState === "RETRYING" || syncState === "REJECTED";
    const needsAttention = testIssue || syncIssue;

    const stage = deriveStage(
      strategy,
      test,
      testState,
      testsApproved,
      syncState,
    );

    const scoreResult = computeReadinessScore({
      testState,
      test,
      testsApproved,
      syncState,
      link,
    });

    return {
      strategy,
      test,
      latestOutbox,
      link,
      builderReadiness: test?.builderReadiness ?? null,
      syncState,
      syncLabel: SYNC_LABELS[syncState],
      testState,
      testLabel,
      testsApproved,
      blockers,
      stageKey: stage.key,
      stageLabel: stage.label,
      needsAttention,
      lastSyncError: latestOutbox?.lastError || link?.lastError || null,
      ...scoreResult,
    };
  });
}

export function summarizeReadiness(
  rows: StrategyReadinessRow[],
): ReadinessSummary {
  let synced = 0;
  let queued = 0;
  let testsApproved = 0;
  let notTested = 0;
  let needsAttention = 0;
  let actionNeeded = 0;
  let scoreTotal = 0;

  for (const row of rows) {
    if (row.syncState === "SYNCED") synced += 1;
    if (row.syncState === "QUEUED") queued += 1;
    if (row.testsApproved) testsApproved += 1;
    if (row.testState === "NOT_TESTED") notTested += 1;
    if (row.needsAttention) needsAttention += 1;
    if (row.needsAttention || row.syncState === "NOT_QUEUED") actionNeeded += 1;
    scoreTotal += row.score;
  }

  const averageScore =
    rows.length > 0
      ? Math.round((scoreTotal / rows.length) * 10) / 10
      : 0;
  const averageBand = readinessScoreBand(averageScore);

  return {
    total: rows.length,
    synced,
    queued,
    testsApproved,
    notTested,
    needsAttention,
    actionNeeded,
    averageScore,
    averageScoreBand: averageBand.band,
    averageScoreLabel: averageBand.label,
  };
}
