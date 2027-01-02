import { describe, expect, it, vi } from 'vitest';
import {
  buildLiveObservationFromSnapshot,
  defaultUnderlyingFromStrategy,
  normalizeUnderlying,
} from '../modules/rule-evaluator/live-observation';
import {
  buildTestingAlertPayload,
  sendTestingAlertWebhook,
  testingAlertWebhookUrl,
} from '../common/testing-alerts';
import { RuleEvaluationService } from '../modules/rule-evaluator/rule-evaluation.service';

const NOW = new Date('2026-12-22T04:00:00.000Z');

function snapshot(overrides: Record<string, any> = {}) {
  return {
    capturedAtUtc: '2026-12-22T04:00:00.000Z',
    status: { feed: 'LAKSHMI_WS', connected: true, socketState: 'OPEN' },
    quotes: [
      {
        symbol: 'NIFTY',
        name: 'NIFTY 50',
        exchange: 1,
        price: 25650.5,
        open: 25500,
        high: 25700,
        low: 25450,
        prevClose: 25580,
        volume: 0,
        updatedAt: '2026-12-22T03:59:59.000Z',
        ageSeconds: 1,
        stale: false,
      },
    ],
    options: [
      {
        token: '58626',
        symbol: 'NIFTY26DEC25650CE',
        underlying: 'NIFTY',
        expiry: '2026-12-24',
        strike: 25650,
        side: 'CE',
        price: 170.25,
        updatedAt: '2026-12-22T03:59:58.000Z',
        ageSeconds: 2,
        stale: false,
      },
      {
        token: '58630',
        symbol: 'NIFTY26DEC25650PE',
        underlying: 'NIFTY',
        expiry: '2026-12-24',
        strike: 25650,
        side: 'PE',
        price: 131.4,
        updatedAt: '2026-12-22T03:59:58.000Z',
        ageSeconds: 2,
        stale: false,
      },
    ],
    ...overrides,
  };
}

describe('live observation builder (observe-only)', () => {
  it('builds an observation from the live index + ATM option snapshot', () => {
    const result = buildLiveObservationFromSnapshot(snapshot(), { side: 'CE', entryPremium: 150 }, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.observation.price).toBe(25650.5);
    expect(result.observation.open).toBe(25500);
    expect(result.observation.high).toBe(25700);
    expect(result.observation.low).toBe(25450);
    expect(result.observation.close).toBe(25650.5);
    expect(result.observation.optionPremium).toBe(170.25);
    expect(result.observation.previous).toEqual({ price: 25580, close: 25580 });
    expect(result.observation.daysToExpiry).toBe(2);
    expect(result.observation.entryPremium).toBe(150);
    expect(result.observation.source).toBe('LAKSHMI_WS');
    expect(result.observation.liveObservation).toBe(true);
    expect(result.meta.optionToken).toBe('58626');
    expect(result.meta.optionSide).toBe('CE');
    expect(result.meta.quoteStale).toBe(false);
  });

  it('selects an exact option token when requested and passes position inputs through', () => {
    const result = buildLiveObservationFromSnapshot(
      snapshot(),
      { token: '58630', positionPnl: 420, positionPnlPct: 12.5, highestPnl: 500, elapsedMinutes: 45 },
      NOW,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.observation.optionPremium).toBe(131.4);
    expect(result.meta.optionToken).toBe('58630');
    expect(result.meta.optionSide).toBe('PE');
    expect(result.observation.positionPnl).toBe(420);
    expect(result.observation.positionPnlPct).toBe(12.5);
    expect(result.observation.highestPnl).toBe(500);
    expect(result.observation.elapsedMinutes).toBe(45);
  });

  it('fails closed when the feed is disconnected, the quote is missing or stale', () => {
    const disconnected = buildLiveObservationFromSnapshot(
      snapshot({ status: { connected: false, socketState: 'CLOSED', lastError: 'socket closed' } }),
      {},
      NOW,
    );
    expect(disconnected).toMatchObject({ ok: false, code: 'LIVE_FEED_NOT_CONNECTED' });

    const missing = buildLiveObservationFromSnapshot(snapshot(), { underlying: 'BANKNIFTY' }, NOW);
    expect(missing).toMatchObject({ ok: false, code: 'LIVE_MARKET_DATA_UNAVAILABLE' });

    const staleSnap = snapshot({
      quotes: [{ ...snapshot().quotes[0], stale: true, ageSeconds: 90 }],
    });
    const stale = buildLiveObservationFromSnapshot(staleSnap, {}, NOW);
    expect(stale).toMatchObject({ ok: false, code: 'LIVE_MARKET_DATA_STALE' });

    const staleAllowed = buildLiveObservationFromSnapshot(staleSnap, { allowStale: true }, NOW);
    expect(staleAllowed.ok).toBe(true);
    if (staleAllowed.ok) expect(staleAllowed.meta.quoteStale).toBe(true);
  });

  it('resolves underlying aliases and strategy market selection', () => {
    expect(normalizeUnderlying('NIFTY 50')).toBe('NIFTY');
    expect(normalizeUnderlying('NIFTY BANK')).toBe('BANKNIFTY');
    expect(defaultUnderlyingFromStrategy({ marketSelection: { indices: ['BANKNIFTY'] } })).toBe('BANKNIFTY');
    expect(defaultUnderlyingFromStrategy({ marketSelection: JSON.stringify({ indices: ['SENSEX'] }) })).toBe('SENSEX');
    expect(defaultUnderlyingFromStrategy({})).toBe('NIFTY');
  });

  it('does not invent optionPremium when no live option quote exists', () => {
    const result = buildLiveObservationFromSnapshot(snapshot({ options: [] }), {}, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.observation.optionPremium).toBeUndefined();
    expect(result.observation.daysToExpiry).toBeUndefined();
    expect(result.meta.optionToken).toBeNull();
  });
});

describe('live observe-only rule evaluation service', () => {
  const strategyRow = {
    id: 's1',
    name: 'Live Test Strategy',
    version: '1.0.0',
    status: 'READY',
    marketSelection: { indices: ['NIFTY'] },
    entryRules: {
      groups: [
        {
          id: 'g1',
          operator: 'AND',
          enabled: true,
          rules: [{ id: 'r1', field: 'price', operator: '>', value: 25000, category: 'PRICE' }],
        },
      ],
      maxRules: 10,
    },
    stopLossConfig: { enabled: false },
    exitConfig: { enabled: false },
    portfolioRules: {},
  };

  function fakeDeps(liveSnapshot: any = snapshot()) {
    const prisma = {
      strategy: { findUnique: vi.fn(async () => strategyRow) },
      strategyEvaluationLog: { create: vi.fn(async () => ({ id: 'eval-1' })) },
    };
    const live = { getSnapshot: vi.fn(() => liveSnapshot) };
    return { prisma, live };
  }

  it('evaluates saved rules against the live quote snapshot and executes nothing', async () => {
    const { prisma, live } = fakeDeps();
    const service = new RuleEvaluationService(prisma as any, live as any);
    const result: any = await service.evaluateStrategyLive('s1', { side: 'CE', persist: true } as any, { userId: 'u1' });
    expect(result.mode).toBe('OBSERVE_ONLY');
    expect(result.executed).toBe(false);
    expect(result.entryMatched).toBe(true);
    expect(result.verdict).toBe('ENTRY');
    expect(result.live.feed).toBe('LAKSHMI_WS');
    expect(result.live.quoteSymbol).toBe('NIFTY');
    expect(result.live.optionToken).toBe('58626');
    expect(result.metrics.values.price).toBe(25650.5);
    expect(result.metrics.values.option_premium).toBe(170.25);
    expect(result.metrics.values.days_to_expiry).toBe(2);
    expect(result.metrics.missing).toContain('delta');
    expect(prisma.strategyEvaluationLog.create).toHaveBeenCalledTimes(1);
    const createMock = prisma.strategyEvaluationLog.create as any;
    const data = createMock.mock.calls[0][0].data;
    expect(data.source).toBe('LIVE_OBSERVE_ONLY');
    expect(data.mode).toBe('OBSERVE_ONLY');
  });

  it('fails closed when live data is stale or the connector is unavailable', async () => {
    const staleSnap = snapshot({
      quotes: [{ ...snapshot().quotes[0], stale: true, ageSeconds: 120 }],
    });
    const { prisma, live } = fakeDeps(staleSnap);
    const service = new RuleEvaluationService(prisma as any, live as any);
    await expect(service.evaluateStrategyLive('s1', {})).rejects.toMatchObject({
      status: 503,
      response: expect.objectContaining({ error: 'LIVE_MARKET_DATA_STALE' }),
    });

    const noLive = new RuleEvaluationService(prisma as any);
    await expect(noLive.evaluateStrategyLive('s1', {})).rejects.toMatchObject({
      status: 503,
      response: expect.objectContaining({ error: 'LIVE_MARKET_DATA_UNAVAILABLE' }),
    });
  });
});

describe('strategy testing alert payload + webhook hook', () => {
  it('builds a structured paging payload', () => {
    const payload = buildTestingAlertPayload({
      kind: 'TEST_RUN_FAILED',
      severity: 'CRITICAL',
      strategyId: 's1',
      strategyName: 'MST-04 Iron Condor',
      message: '2 critical failures',
      metric: 2,
      details: { runId: 'r1' },
      emittedAt: '2026-12-22T04:00:00.000Z',
    });
    expect(payload).toMatchObject({
      source: 'algo-strategy-factory',
      type: 'STRATEGY_TESTING_ALERT',
      kind: 'TEST_RUN_FAILED',
      severity: 'CRITICAL',
      strategyId: 's1',
      strategyName: 'MST-04 Iron Condor',
      metric: 2,
    });
    expect(payload.title).toContain('TEST_RUN_FAILED');
    expect(payload.title).toContain('MST-04 Iron Condor');
  });

  it('reads webhook configuration only for http(s) URLs', () => {
    expect(testingAlertWebhookUrl({} as any)).toBeNull();
    expect(testingAlertWebhookUrl({ STRATEGY_TESTING_ALERT_WEBHOOK_URL: 'http://127.0.0.1:9999/hook' } as any)).toBe(
      'http://127.0.0.1:9999/hook',
    );
    expect(testingAlertWebhookUrl({ OPS_ALERT_WEBHOOK_URL: 'https://ops.example/alert' } as any)).toBe(
      'https://ops.example/alert',
    );
    expect(testingAlertWebhookUrl({ ALERT_WEBHOOK_URL: 'file:///etc/passwd' } as any)).toBeNull();
  });

  it('delivers webhook and reports failures without throwing', async () => {
    const payload = buildTestingAlertPayload({
      kind: 'DAILY_CHECK_FAILED',
      severity: 'HIGH',
      strategyId: 's2',
      message: '12/20',
      metric: 12,
    });
    const okFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    const ok = await sendTestingAlertWebhook('http://hook.local/alert', payload, okFetch as any);
    expect(ok).toMatchObject({ attempted: true, delivered: true, status: 200 });
    expect(okFetch).toHaveBeenCalledTimes(1);

    const failFetch = vi.fn(async () => new Response('nope', { status: 503 }));
    const failed = await sendTestingAlertWebhook('http://hook.local/alert', payload, failFetch as any);
    expect(failed).toMatchObject({ attempted: true, delivered: false, status: 503 });
    expect(failed.error).toContain('503');

    const throwFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const thrown = await sendTestingAlertWebhook('http://hook.local/alert', payload, throwFetch as any);
    expect(thrown).toMatchObject({ attempted: true, delivered: false });
    expect(thrown.error).toContain('ECONNREFUSED');

    const none = await sendTestingAlertWebhook(null, payload, okFetch as any);
    expect(none).toEqual({ attempted: false, delivered: false });
  });
});
