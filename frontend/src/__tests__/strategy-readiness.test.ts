import { describe, it, expect } from "vitest";
import type { StrategyListItem } from "@/services/backend-service";
import type { BuilderReadinessResult } from "@/lib/strategy-builder-readiness";
import type { StrategyOverviewRow } from "@/api/strategy-testing";
import type {
  StrategyImportLinkRow,
  StrategySyncOutboxRow,
} from "@/api/strategy-sync";
import {
  buildStrategyReadinessRows,
  computeReadinessScore,
  readinessScoreBand,
  summarizeReadiness,
} from "@/lib/strategy-readiness";

function strategy(overrides: Partial<StrategyListItem> = {}): StrategyListItem {
  return {
    id: "s1",
    name: "Alpha Straddle",
    family: "SHORT_STRADDLE",
    market: "NIFTY",
    status: "DRAFT",
    version: "1.0.0",
    updatedAt: "2026-12-20T09:00:00.000Z",
    risk: "MEDIUM",
    owner: "owner",
    ...overrides,
  };
}

function testRow(
  overrides: Partial<StrategyOverviewRow> = {},
): StrategyOverviewRow {
  return {
    strategyId: "s1",
    name: "Alpha Straddle",
    family: "SHORT_STRADDLE",
    version: "1.0.0",
    folder: "STR-1",
    healthScore: 91,
    rawHealthScore: 91,
    criticalSafetyOverride: false,
    releaseStatus: "PAPER_APPROVED",
    latestConfigHashMatches: true,
    counts: { total: 10, passed: 10, failed: 0, pending: 0 },
    modules: [],
    loopPreventionPassed: true,
    openBugs: 0,
    openCriticalBugs: 0,
    emergencyStopped: false,
    latestReports: [],
    blockers: [],
    ...overrides,
  };
}

function outboxRow(
  overrides: Partial<StrategySyncOutboxRow> = {},
): StrategySyncOutboxRow {
  return {
    id: "out-1",
    strategyId: "s1",
    definitionVersion: "1.0.0",
    snapshotHash: "abc",
    payloadHash: "def",
    eventType: "STRATEGY_SAVED",
    status: "PENDING",
    attempts: 0,
    createdAt: "2026-12-20T09:05:00.000Z",
    updatedAt: "2026-12-20T09:05:00.000Z",
    ...overrides,
  };
}

function linkRow(
  overrides: Partial<StrategyImportLinkRow> = {},
): StrategyImportLinkRow {
  return {
    id: "link-1",
    strategyId: "s1",
    lastImportStatus: "PENDING",
    createdAt: "2026-12-20T09:05:00.000Z",
    updatedAt: "2026-12-20T09:05:00.000Z",
    ...overrides,
  };
}

describe("strategy readiness derivation", () => {
  it("reports unknown test/sync state while data is still loading", () => {
    const rows = buildStrategyReadinessRows([strategy()], undefined, undefined, undefined);
    expect(rows[0].testState).toBe("UNKNOWN");
    expect(rows[0].syncState).toBe("UNKNOWN");
    expect(rows[0].stageLabel).toBe("Draft");
    expect(rows[0].testsApproved).toBe(false);
    expect(rows[0].blockers).toEqual([]);
    expect(rows[0].score).toBe(0);
    expect(rows[0].scoreLabel).toBe("Not started");
    expect(summarizeReadiness(rows)).toMatchObject({
      total: 1,
      synced: 0,
      queued: 0,
      testsApproved: 0,
      actionNeeded: 0,
      averageScore: 0,
      averageScoreLabel: "Not started",
    });
  });

  it("marks a loaded-but-untested, unqueued strategy as not tested and needing action", () => {
    const rows = buildStrategyReadinessRows([strategy()], [], [], []);
    expect(rows[0].testState).toBe("NOT_TESTED");
    expect(rows[0].testLabel).toBe("Not tested");
    expect(rows[0].syncState).toBe("NOT_QUEUED");
    expect(rows[0].stageLabel).toBe("Draft");
    expect(rows[0].needsAttention).toBe(false);
    expect(rows[0].blockers).toEqual([
      "Not tested yet",
      "Not queued for Kuber Alpha yet",
    ]);
    expect(summarizeReadiness(rows)).toMatchObject({
      notTested: 1,
      needsAttention: 0,
      actionNeeded: 1,
    });
  });

  it("treats an approved test with no sync as ready for Kuber Alpha (advisory only)", () => {
    const rows = buildStrategyReadinessRows([strategy()], [testRow()], [], []);
    expect(rows[0].testsApproved).toBe(true);
    expect(rows[0].testLabel).toBe("Paper approved");
    expect(rows[0].stageKey).toBe("ready_for_kuber_alpha");
    expect(rows[0].stageLabel).toBe("Ready for Kuber Alpha");
    expect(rows[0].blockers).toEqual(["Not queued for Kuber Alpha yet"]);
    expect(summarizeReadiness(rows)).toMatchObject({
      testsApproved: 1,
      synced: 0,
      actionNeeded: 1,
      averageScore: 68,
      averageScoreLabel: "Almost ready",
    });
    expect(rows[0].scoreBreakdown).toEqual({
      tests: 35,
      health: 18,
      safety: 15,
      sync: 0,
      link: 0,
    });
  });

  it("reports queued and synced states from the outbox", () => {
    const queued = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [outboxRow({ status: "PENDING" })],
      [linkRow({ lastImportStatus: "PENDING" })],
    )[0];
    expect(queued.syncState).toBe("QUEUED");
    expect(queued.stageKey).toBe("syncing");
    expect(queued.stageLabel).toBe("Syncing to Kuber Alpha");
    expect(queued.needsAttention).toBe(false);
    expect(queued.score).toBe(78);
    expect(queued.scoreLabel).toBe("Almost ready");
    expect(queued.scoreBreakdown).toMatchObject({ sync: 10, link: 0 });

    const synced = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [outboxRow({ status: "SENT", sentAt: "2026-12-20T09:06:00.000Z" })],
      [linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "42" })],
    )[0];
    expect(synced.syncState).toBe("SYNCED");
    expect(synced.stageKey).toBe("synced");
    expect(synced.stageLabel).toBe("In Kuber Alpha");
    expect(synced.blockers).toEqual([]);
    expect(synced.link?.kuberAlphaStrategyId).toBe("42");
    expect(synced.score).toBe(98);
    expect(synced.scoreBand).toBe("ready");
    expect(synced.scoreLabel).toBe("Ready for handoff");
    expect(synced.scoreBreakdown).toEqual({
      tests: 35,
      health: 18,
      safety: 15,
      sync: 20,
      link: 10,
    });
    expect(summarizeReadiness([synced])).toMatchObject({
      synced: 1,
      actionNeeded: 0,
      averageScore: 98,
      averageScoreBand: "ready",
    });
  });

  it("flags failed and rejected syncs as needing attention and surfaces the last error", () => {
    const retrying = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [outboxRow({ status: "FAILED", attempts: 2, lastError: "HTTP 503" })],
      [linkRow({ lastImportStatus: "FAILED", lastError: "HTTP 503" })],
    )[0];
    expect(retrying.syncState).toBe("RETRYING");
    expect(retrying.stageKey).toBe("sync_issue");
    expect(retrying.needsAttention).toBe(true);
    expect(retrying.lastSyncError).toBe("HTTP 503");
    expect(retrying.blockers).toContain("Sync failed and is scheduled to retry");

    const rejected = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [outboxRow({ status: "DEAD_LETTER", attempts: 5, lastError: "400 invalid envelope" })],
      [linkRow({ lastImportStatus: "REJECTED" })],
    )[0];
    expect(rejected.syncState).toBe("REJECTED");
    expect(rejected.stageKey).toBe("sync_issue");
    expect(rejected.needsAttention).toBe(true);
    expect(rejected.lastSyncError).toBe("400 invalid envelope");
    expect(rejected.blockers.some((b) => /rejected the last sync/i.test(b))).toBe(true);
  });

  it("treats emergency stop and blocked tests as blocking", () => {
    const emergency = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ emergencyStopped: true })],
      [],
      [],
    )[0];
    expect(emergency.testsApproved).toBe(false);
    expect(emergency.stageKey).toBe("blocked");
    expect(emergency.stageLabel).toBe("Blocked in testing");
    expect(emergency.needsAttention).toBe(true);
    expect(emergency.blockers).toContain("Emergency stop is active");

    const blocked = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ releaseStatus: "BLOCKED", openCriticalBugs: 2 })],
      [],
      [],
    )[0];
    expect(blocked.testsApproved).toBe(false);
    expect(blocked.stageKey).toBe("blocked");
    expect(blocked.blockers).toContain("Tests are blocked");
    expect(blocked.blockers).toContain("2 open critical bugs");
  });

  it("uses the newest outbox row per strategy and picks up a synced link", () => {
    const rows = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [
        outboxRow({
          id: "old",
          status: "DEAD_LETTER",
          createdAt: "2026-12-19T09:00:00.000Z",
        }),
        outboxRow({
          id: "new",
          status: "SENT",
          createdAt: "2026-12-20T09:00:00.000Z",
        }),
      ],
      [],
    );
    expect(rows[0].latestOutbox?.id).toBe("new");
    expect(rows[0].syncState).toBe("SYNCED");
  });

  it("shows explicit unavailable states instead of inventing status", () => {
    const rows = buildStrategyReadinessRows(
      [strategy({ status: "READY" })],
      undefined,
      undefined,
      undefined,
      { testingUnavailable: true, syncUnavailable: true },
    );
    expect(rows[0].testState).toBe("UNAVAILABLE");
    expect(rows[0].syncState).toBe("UNAVAILABLE");
    expect(rows[0].testLabel).toBe("Test status unavailable");
    expect(rows[0].syncLabel).toBe("Sync status unavailable");
    expect(rows[0].stageKey).toBe("ready");
    expect(rows[0].blockers).toEqual([
      "Test status unavailable",
      "Sync status unavailable",
    ]);
    expect(rows[0].needsAttention).toBe(false);
    expect(rows[0].score).toBe(0);
    expect(summarizeReadiness(rows).actionNeeded).toBe(0);
  });

  it("aggregates counts across a mixed bank", () => {
    const rows = buildStrategyReadinessRows(
      [
        strategy({ id: "a", name: "A" }),
        strategy({ id: "b", name: "B" }),
        strategy({ id: "c", name: "C" }),
      ],
      [
        testRow({ strategyId: "a", releaseStatus: "PAPER_APPROVED" }),
        testRow({ strategyId: "b", releaseStatus: "BLOCKED", openCriticalBugs: 1 }),
      ],
      [
        outboxRow({ id: "oa", strategyId: "a", status: "SENT" }),
        outboxRow({ id: "ob", strategyId: "b", status: "PENDING" }),
      ],
      [linkRow({ id: "la", strategyId: "a", lastImportStatus: "IMPORTED" })],
    );
    expect(summarizeReadiness(rows)).toEqual({
      total: 3,
      synced: 1,
      queued: 1,
      testsApproved: 1,
      notTested: 1,
      needsAttention: 1,
      actionNeeded: 2,
      averageScore: 42,
      averageScoreBand: "in_progress",
      averageScoreLabel: "In progress",
    });
  });

  it("uses score bands from 0 to 100", () => {
    expect(readinessScoreBand(100)).toEqual({
      band: "ready",
      label: "Ready for handoff",
    });
    expect(readinessScoreBand(85).band).toBe("ready");
    expect(readinessScoreBand(84)).toEqual({
      band: "almost_ready",
      label: "Almost ready",
    });
    expect(readinessScoreBand(65).band).toBe("almost_ready");
    expect(readinessScoreBand(64)).toEqual({
      band: "in_progress",
      label: "In progress",
    });
    expect(readinessScoreBand(40).band).toBe("in_progress");
    expect(readinessScoreBand(39)).toEqual({
      band: "needs_work",
      label: "Needs work",
    });
    expect(readinessScoreBand(1).band).toBe("needs_work");
    expect(readinessScoreBand(0)).toEqual({
      band: "not_started",
      label: "Not started",
    });
  });

  it("reaches 100 only when every observed readiness gate is complete", () => {
    const row = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ healthScore: 100 })],
      [outboxRow({ status: "SENT" })],
      [linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "7" })],
    )[0];
    expect(row.score).toBe(100);
    expect(row.scoreLabel).toBe("Ready for handoff");
    expect(row.scoreCapped).toBe(false);
  });

  it("caps scores for emergency stop, blocked tests, critical bugs and sync failures", () => {
    const emergency = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ emergencyStopped: true })],
      [outboxRow({ status: "SENT" })],
      [linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "7" })],
    )[0];
    expect(emergency.score).toBe(20);
    expect(emergency.scoreCapped).toBe(true);
    expect(emergency.scoreCapReason).toBe("Emergency stop is active");

    const blocked = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ releaseStatus: "BLOCKED" })],
      [outboxRow({ status: "SENT" })],
      [linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "7" })],
    )[0];
    expect(blocked.score).toBe(40);
    expect(blocked.scoreCapped).toBe(true);
    expect(blocked.scoreCapReason).toBe("Test release is blocked");

    const criticalBugs = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ openCriticalBugs: 1 })],
      [outboxRow({ status: "SENT" })],
      [linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "7" })],
    )[0];
    expect(criticalBugs.score).toBe(50);
    expect(criticalBugs.scoreCapped).toBe(true);
    expect(criticalBugs.scoreCapReason).toBe("Open critical bugs");

    const rejected = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [outboxRow({ status: "DEAD_LETTER" })],
      [linkRow({ lastImportStatus: "REJECTED" })],
    )[0];
    expect(rejected.score).toBe(50);
    expect(rejected.scoreCapped).toBe(true);
    expect(rejected.scoreCapReason).toBe("Last Kuber Alpha sync was rejected");

    const retrying = buildStrategyReadinessRows(
      [strategy()],
      [testRow()],
      [outboxRow({ status: "FAILED" })],
      [linkRow({ lastImportStatus: "FAILED" })],
    )[0];
    expect(retrying.score).toBe(60);
    expect(retrying.scoreCapped).toBe(true);
    expect(retrying.scoreCapReason).toBe("Kuber Alpha sync is retrying after failure");
  });

  it("uses backend safety calibration to differentiate otherwise blocked strategies", () => {
    const calibrated = (score: number) =>
      buildStrategyReadinessRows(
        [strategy()],
        [
          testRow({
            releaseStatus: "BLOCKED",
            healthScore: 69,
            rawHealthScore: 100,
            safetyCalibration: {
              score,
              points: Math.round((score / 100) * 15),
              breakdown: [],
            },
          }),
        ],
        [],
        [],
      )[0];

    const strong = calibrated(95);
    const weak = calibrated(70);
    expect(strong.scoreBreakdown.safety).toBe(14.3);
    expect(weak.scoreBreakdown.safety).toBe(10.5);
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(strong.score).toBe(28.3);
    expect(weak.score).toBe(24.5);

    // A failing protection gate still zeros safety regardless of calibration.
    const gated = buildStrategyReadinessRows(
      [strategy()],
      [
        testRow({
          releaseStatus: "BLOCKED",
          loopPreventionPassed: false,
          safetyCalibration: { score: 95, points: 14, breakdown: [] },
        }),
      ],
      [],
      [],
    )[0];
    expect(gated.scoreBreakdown.safety).toBe(0);
  });

  it("caps scores when test or sync visibility is unavailable", () => {
    const testUnavailable = computeReadinessScore({
      testState: "UNAVAILABLE",
      testsApproved: false,
      syncState: "SYNCED",
      link: linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "7" }),
    });
    expect(testUnavailable.score).toBe(30);
    expect(testUnavailable.scoreLabel).toBe("Needs work");

    const syncUnavailable = computeReadinessScore({
      testState: "PAPER_APPROVED",
      test: testRow(),
      testsApproved: true,
      syncState: "UNAVAILABLE",
    });
    expect(syncUnavailable.score).toBe(60);
    expect(syncUnavailable.scoreCapped).toBe(true);
    expect(syncUnavailable.scoreCapReason).toBe(
      "Kuber Alpha sync status unavailable",
    );
  });

  it("carries server Builder readiness through rows without changing handoff score semantics", () => {
    const builderReadiness: BuilderReadinessResult = {
      score: 80,
      scoreBand: "almost_ready",
      scoreLabel: "Almost ready",
      rawScore: 85,
      scoreBreakdown: { core: 20, risk: 20, kavach: 25, adjustments: 20, runtime: 0 },
      capped: true,
      capReasonCode: "CAP_RUNTIME_EVIDENCE_UNVERIFIED",
      runtimeEvidenceStatus: "UNAVAILABLE",
      blockerCodes: ["RUNTIME_EVIDENCE_UNAVAILABLE"],
    };
    const rows = buildStrategyReadinessRows(
      [strategy()],
      [testRow({ builderReadiness })],
      [outboxRow({ status: "SENT" })],
      [linkRow({ lastImportStatus: "IMPORTED", kuberAlphaStrategyId: "7" })],
    );
    expect(rows[0].builderReadiness).toEqual(builderReadiness);
    // Handoff score remains based on tests/health/safety/sync/link only.
    expect(rows[0].score).toBeGreaterThanOrEqual(80);
    expect(rows[0].syncState).toBe("SYNCED");

    const noBuilder = buildStrategyReadinessRows([strategy()], [testRow()], [], [])[0];
    expect(noBuilder.builderReadiness).toBeNull();
  });
});
