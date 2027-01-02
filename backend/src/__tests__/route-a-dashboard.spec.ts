import { describe, it, expect, vi } from 'vitest';
import { RouteADashboardService } from '../modules/route-a/route-a-dashboard.service';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';
import { computeStrategyTestingHash } from '../modules/strategy-testing/testing-engine';

function strategyFixture(overrides: Record<string, any> = {}) {
  const base: any = {
    id: 'strategy-1',
    name: 'Route A Dashboard Strategy',
    description: 'Dashboard test strategy',
    family: 'CUSTOM',
    category: 'INTRADAY',
    version: '1.0.0',
    riskProfile: 'MEDIUM',
    objective: 'INCOME',
    tags: ['NIFTY'],
    status: 'READY',
    marketSelection: { indices: ['NIFTY'], expiry: ['WEEKLY'] },
    eligibility: {},
    entryRules: [],
    strikeConfig: {},
    hedgeConfig: {},
    positionSizing: {},
    stopLossConfig: {},
    portfolioRules: {},
    journalConfig: {},
    adjustments: [],
    exitConfig: {},
    legs: [
      {
        id: 'leg-1', legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0,
        expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
    ],
    updatedAt: new Date('2027-01-01T09:00:00.000Z'),
    createdAt: new Date('2027-01-01T09:00:00.000Z'),
    ...overrides,
  };
  return base;
}

function approvalFor(strategy: any, releaseStatus: string) {
  const safety = deriveDefaultSafetyConfig(strategy, strategy.legs, strategy.id);
  return {
    id: `approval-${strategy.id}`,
    strategyId: strategy.id,
    strategyVersion: strategy.version,
    configHash: computeStrategyTestingHash(strategy, strategy.legs, safety),
    releaseStatus,
    releaseApprovedAt: new Date('2027-01-01T09:00:00.000Z'),
    createdAt: new Date('2027-01-01T09:00:00.000Z'),
    updatedAt: new Date('2027-01-01T09:00:00.000Z'),
  };
}

function clearRouteAEnv() {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('ROUTE_A_') || key.startsWith('KUBER_ALPHA_')) delete process.env[key];
  }
}

describe('Route A operational dashboard', () => {
  it('aggregates lifecycle metrics, source-wise status, connectivity and reasons without external calls', async () => {
    clearRouteAEnv();
    const s1 = strategyFixture({ id: 's1', name: 'Deployed Strategy' });
    const s2 = strategyFixture({ id: 's2', name: 'Pending Strategy' });
    const s3 = strategyFixture({ id: 's3', name: 'Rejected Strategy' });
    const s4 = strategyFixture({ id: 's4', name: 'Unapproved Strategy', status: 'READY' });
    const s5 = strategyFixture({ id: 's5', name: 'Draft Strategy', status: 'DRAFT' });
    const strategies = [s1, s2, s3, s4, s5];
    const approvals = [
      approvalFor(s1, 'LIVE_APPROVED'),
      approvalFor(s2, 'PAPER_APPROVED'),
      approvalFor(s3, 'PAPER_APPROVED'),
    ];
    const mappings = [
      { id: 'm1', strategyId: 's1', externalStrategyId: 'SF-STRAT-s1', ownerSubLogin: 'K01-01', sourceId: 'SRC-1', canonicalStrategyId: 'STR-000001-K01-01', kuberStrategyStatus: 'REGISTERED_INACTIVE', lastPushAt: new Date('2027-01-01T10:00:00.000Z') },
      { id: 'm2', strategyId: 's2', externalStrategyId: 'SF-STRAT-s2', ownerSubLogin: 'K01-01', sourceId: 'SRC-1', canonicalStrategyId: null, lastPushAt: null },
      { id: 'm3', strategyId: 's3', externalStrategyId: 'SF-STRAT-s3', ownerSubLogin: 'K01-01', sourceId: 'SRC-1', canonicalStrategyId: null, lastPushAt: null },
      { id: 'm4', strategyId: 's4', externalStrategyId: 'SF-STRAT-s4', ownerSubLogin: 'K01-01', sourceId: 'SRC-1', canonicalStrategyId: null, lastPushAt: null },
    ];
    const outbox = [
      { id: 'p1', strategyId: 's1', externalStrategyId: 'SF-STRAT-s1', status: 'SENT', sentAt: new Date('2027-01-01T10:00:00.000Z'), createdAt: new Date('2027-01-01T09:59:00.000Z'), updatedAt: new Date('2027-01-01T10:00:00.000Z') },
      { id: 'p2', strategyId: 's2', externalStrategyId: 'SF-STRAT-s2', status: 'PENDING', createdAt: new Date('2027-01-01T10:01:00.000Z'), updatedAt: new Date('2027-01-01T10:01:00.000Z') },
      { id: 'p3', strategyId: 's3', externalStrategyId: 'SF-STRAT-s3', status: 'ACK_REJECTED', reasonCode: 'EXTERNAL_VERSION_CONFLICT', reasonMessage: 'version conflict', createdAt: new Date('2027-01-01T10:02:00.000Z'), updatedAt: new Date('2027-01-01T10:02:00.000Z') },
    ];
    const signals = [
      { id: 'sig1', strategyId: 's1', sourceId: 'SRC-1', sourceType: 'AALAP_CALL', status: 'ACCEPTED', latestReturnAt: null },
      { id: 'sig2', strategyId: 's1', sourceId: 'SRC-1', sourceType: 'AALAP_CALL', status: 'ACCEPTED', latestReturnAt: new Date('2027-01-01T10:05:00.000Z') },
      { id: 'sig3', strategyId: 's2', sourceId: 'SRC-2', sourceType: 'STOCK_OPTIONS', status: 'DEAD_LETTER', latestReturnAt: null },
    ];
    const sourceEvents = [
      { sourceId: 'SRC-1', sourceType: 'AALAP_CALL', provider: 'AALAP', status: 'EMITTED' },
      { sourceId: 'SRC-1', sourceType: 'AALAP_CALL', provider: 'AALAP', status: 'HELD' },
      { sourceId: 'SRC-2', sourceType: 'STOCK_OPTIONS', provider: 'STOCK_OPTIONS', status: 'EMITTED' },
    ];
    const returnEvents = [
      { processingStatus: 'APPLIED' },
      { processingStatus: 'GAP' },
      { processingStatus: 'DEAD_LETTER' },
    ];
    const db: any = {
      strategy: { findMany: vi.fn(async () => strategies) },
      strategyTestingSafetyConfig: { findMany: vi.fn(async () => []) },
      strategyReleaseApproval: { findMany: vi.fn(async () => approvals) },
      routeAStrategyMapping: { findMany: vi.fn(async () => mappings) },
      routeACanonicalPushOutbox: { findMany: vi.fn(async () => outbox) },
      routeASignalOutbox: { findMany: vi.fn(async () => signals) },
      routeASourceEvent: { findMany: vi.fn(async () => sourceEvents) },
      routeAReturnEvent: { findMany: vi.fn(async () => returnEvents) },
    };
    const service = new RouteADashboardService(db as any);
    const dash = await service.getDashboard();

    expect(dash.readOnly).toBe(true);
    expect(dash.strategies).toEqual({ total: 5, draft: 1, validated: 3, pendingValidation: 1 });
    expect(dash.deployment).toMatchObject({
      mapped: 4,
      canonicalAssigned: 1,
      pending: 1,
      deployed: 1,
      rejected: 1,
      blocked: 2,
      ackPending: 0,
      lastSuccessfulKind: 'CANONICAL_PUSH',
    });
    expect(dash.callbacks).toMatchObject({
      pending: 1, totalReturnEvents: 3, applied: 1, duplicate: 0, stale: 0, gap: 1, deadLetter: 1,
    });
    expect(dash.reconciliation).toMatchObject({ enabled: false, pending: 3, signalCandidates: 2, returnGaps: 1 });
    expect(dash.failedDeadLetter).toMatchObject({
      total: 3,
      canonicalPush: { failed: 0, deadLetter: 0 },
      signals: { failed: 0, deadLetter: 1, unknown: 0 },
      returns: { deadLetter: 1, stale: 0, gap: 1 },
      sourceEvents: { held: 1 },
    });
    const src1 = dash.sourceWiseSignalStatus.find((row) => row.sourceId === 'SRC-1')!;
    expect(src1.sourceEvents).toEqual({ total: 2, emitted: 1, held: 1, received: 0 });
    expect(src1.signals).toMatchObject({ total: 2, accepted: 2 });
    const src2 = dash.sourceWiseSignalStatus.find((row) => row.sourceId === 'SRC-2')!;
    expect(src2.signals).toMatchObject({ total: 1, deadLetter: 1 });
    expect(dash.kuberConnectivity).toMatchObject({
      state: 'DISABLED',
      configured: false,
      lastErrorCode: null,
    });
    const byStrategy = new Map(dash.strategyIssues.map((issue) => [issue.strategyId, issue]));
    expect(byStrategy.get('s1')).toBeUndefined();
    expect(byStrategy.get('s2')).toMatchObject({ status: 'PENDING_DEPLOYMENT', reasonCode: 'CANONICAL_PUSH_PENDING' });
    expect(byStrategy.get('s3')).toMatchObject({ status: 'REJECTED', reasonCode: 'EXTERNAL_VERSION_CONFLICT', reasonMessage: 'version conflict' });
    expect(byStrategy.get('s4')).toMatchObject({ status: 'BLOCKED', reasonCode: 'ROUTE_A_APPROVAL_REQUIRED' });
    expect(byStrategy.get('s5')).toMatchObject({ status: 'BLOCKED', reasonCode: 'STRATEGY_DRAFT' });
  });
});
