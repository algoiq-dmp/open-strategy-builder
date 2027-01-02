import { describe, it, expect } from 'vitest';
import { StrategyTestingService } from '../modules/strategy-testing/strategy-testing.service';

function strategyFixture() {
  return {
    id: 's-r05-r06',
    name: 'R05 R06 Fixture Strategy',
    family: 'IRON_CONDOR',
    version: '1.0.0',
    description: 'Synthetic strategy for lock/optimistic-concurrency regression tests',
    objective: 'INCOME',
    riskProfile: 'MEDIUM',
    creationMode: 'MANUAL',
    status: 'READY',
    marketSelection: { indices: ['NIFTY'], tradingHours: { start: '09:15', end: '15:30' } },
    entryRules: { groups: [] },
    exitConfig: {},
    stopLossConfig: {},
    riskPolicy: {},
    adjustmentPlan: {},
    positionSizing: {},
    portfolioRules: {},
    legs: [{ legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY', quantity: 1, enabled: true }],
  };
}

function safetyRow() {
  return {
    strategyId: 's-r05-r06',
    maxOpenPositions: 1,
    maxEntries: 1,
    maxOrdersPerDay: 4,
    maxQuantity: 2,
    maxLossAmount: 1000,
    maxRetries: 1,
    cooldownSeconds: 60,
    entryWindowStart: '09:15',
    entryWindowEnd: '15:00',
    exitDeadline: '15:15',
    reentryRule: { enabled: false, maxReentries: 0, requiresCooldown: true },
    duplicateProtection: true,
    maxDataAgeSeconds: 10,
    maxOrderFrequencyPerMinute: 4,
    circuitBreakerThreshold: 3,
    emergencyStopped: false,
    emergencyReason: null,
    emergencyBy: null,
    emergencyAt: null,
    updatedBy: 'test',
    updatedAt: new Date(),
  };
}

describe('quality framework residual regression (R-05 / R-06)', () => {
  it('R-05: rejects a concurrent test run when another replica holds the per-strategy DB lease', async () => {
    const prisma: any = {
      backgroundJobLease: {
        findUnique: async () => ({
          jobName: 'strategy-testing-run:s-r05-r06',
          owner: 'other-replica',
          expiresAt: new Date(Date.now() + 60_000),
        }),
        create: async () => {
          throw new Error('lease create must not be called when held by another owner');
        },
        update: async () => ({}),
        updateMany: async () => ({ count: 0 }),
      },
    };
    const service = new StrategyTestingService(prisma);
    let caught: any;
    try {
      await service.runStrategyTests('s-r05-r06', { scope: 'ALL' });
    } catch (err) {
      caught = err;
    }
    expect(caught?.getStatus?.()).toBe(409);
    expect(caught?.getResponse?.().error).toBe('TEST_RUN_IN_PROGRESS');
  });

  it('R-06: rejects a stale approval mutation with 409 APPROVAL_CONCURRENT_MODIFICATION', async () => {
    const strategy = strategyFixture();
    const approval = {
      id: 'approval-1',
      strategyId: strategy.id,
      strategyVersion: strategy.version,
      configHash: 'hash',
      runId: 'run-1',
      releaseStatus: 'TESTING',
      developerSignoffBy: null,
      developerSignoffAt: null,
      qaApprovedBy: null,
      qaApprovedAt: null,
      paperTradingVerifiedAt: null,
      paperTradingVerifiedBy: null,
      releaseApprovedBy: null,
      releaseApprovedAt: null,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const prisma: any = {
      strategy: { findUnique: async () => strategy },
      strategyTestingSafetyConfig: { findUnique: async () => safetyRow() },
      strategyTestingRun: { findFirst: async () => null },
      strategyReleaseApproval: {
        findFirst: async () => approval,
        // Simulate another reviewer having updated/revoked the row between read and write.
        updateMany: async () => ({ count: 0 }),
      },
    };
    const service = new StrategyTestingService(prisma);
    let caught: any;
    try {
      await service.approvalAction(
        strategy.id,
        'REVOKE',
        { userId: 'admin-1', email: 'admin@test.local', role: 'admin' },
        'stale revoke',
      );
    } catch (err) {
      caught = err;
    }
    expect(caught?.getStatus?.()).toBe(409);
    expect(caught?.getResponse?.().error).toBe('APPROVAL_CONCURRENT_MODIFICATION');
  });
});
