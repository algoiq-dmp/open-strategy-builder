import { describe, it, expect } from 'vitest';
import { computeReadinessFromFacts, type ReadinessFacts } from '../modules/strategy-testing/readiness-summary';

const base: ReadinessFacts = {
  testState: 'TESTING',
  testsApproved: false,
  healthScore: 100,
  loopPreventionPassed: true,
  openCriticalBugs: 0,
  emergencyStopped: false,
  safetyCalibrationScore: 94.6,
  syncState: 'SYNCED',
  linkScore: 10,
};

describe('Sprint 6 readiness metrics computation', () => {
  it('matches blocked-strategy readiness with cap 40', () => {
    const blocked = computeReadinessFromFacts({
      ...base,
      testState: 'BLOCKED',
      healthScore: 69,
    });
    expect(blocked.score).toBe(40);
    expect(blocked.capped).toBe(true);
    expect(blocked.cap).toBe(40);
  });

  it('matches approved readiness after PAPER/LIVE approval and fresh health', () => {
    const approved = computeReadinessFromFacts({
      ...base,
      testState: 'PAPER_APPROVED',
      testsApproved: true,
      healthScore: 100,
    });
    expect(approved.score).toBe(99.2);
    expect(approved.capped).toBe(false);
  });

  it('mirrors frontend caps for critical override, retrying sync and unknown visibility', () => {
    const override = computeReadinessFromFacts({
      ...base,
      testState: 'TESTING',
      healthScore: 100,
      criticalSafetyOverride: true,
    });
    expect(override.score).toBe(40);
    expect(override.capped).toBe(true);

    const retrying = computeReadinessFromFacts({
      ...base,
      testState: 'PAPER_APPROVED',
      testsApproved: true,
      healthScore: 100,
      syncState: 'RETRYING',
      linkScore: 10,
    });
    expect(retrying.score).toBe(60);
    expect(retrying.capped).toBe(true);

    const unknownTest = computeReadinessFromFacts({
      ...base,
      testState: 'UNAVAILABLE',
      healthScore: 100,
    });
    expect(unknownTest.score).toBe(60);
    expect(unknownTest.capped).toBe(true);
  });

  it('caps emergency-stop readiness at 20 and missing sync/link reduce score', () => {
    const emergency = computeReadinessFromFacts({
      ...base,
      testState: 'PAPER_APPROVED',
      testsApproved: true,
      emergencyStopped: true,
      safetyCalibrationScore: 100,
    });
    expect(emergency.score).toBe(20);
    expect(emergency.capped).toBe(true);
    const unsynced = computeReadinessFromFacts({
      ...base,
      testState: 'TESTING',
      healthScore: 100,
      syncState: 'NOT_QUEUED',
      linkScore: 0,
    });
    expect(unsynced.score).toBe(10 + 20 + 14.2);
  });
});
