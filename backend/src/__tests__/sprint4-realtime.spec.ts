import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LakshmiLiveService,
  loadLakshmiLiveConfig,
  type LakshmiStreamFrame,
} from '../modules/market-data/lakshmi-live.service';

const tick = (sequence: number, ltp: number) =>
  JSON.stringify({
    type: 100,
    exchange: 1,
    sequence,
    feedTime: '2026-12-31T05:00:00Z',
    receivedAt: '2026-12-31T05:00:00Z',
    data: JSON.stringify({ Token: 4, FeedSegment: 'IX_CM', LTP: ltp, Change: 1, ChangePer: 0.1 }),
  });

describe('Sprint 4 — realtime market SSE stream (LakshmiLiveService)', () => {
  afterEach(() => {
    delete process.env.LAKSHMI_WS_STREAM_COALESCE_MS;
    vi.useRealTimers();
  });

  it('loads coalescing config with a 50 ms default clamped to a bounded range', () => {
    expect(loadLakshmiLiveConfig({ NODE_ENV: 'test' }).streamCoalesceMs).toBe(50);
    expect(loadLakshmiLiveConfig({ NODE_ENV: 'test', LAKSHMI_WS_STREAM_COALESCE_MS: '25' }).streamCoalesceMs).toBe(25);
    expect(loadLakshmiLiveConfig({ NODE_ENV: 'test', LAKSHMI_WS_STREAM_COALESCE_MS: '1' }).streamCoalesceMs).toBe(10);
    expect(loadLakshmiLiveConfig({ NODE_ENV: 'test', LAKSHMI_WS_STREAM_COALESCE_MS: '99999' }).streamCoalesceMs).toBe(2000);
  });

  it('coalesces a burst of ticks into a single snapshot frame and reports stream stats', async () => {
    process.env.LAKSHMI_WS_STREAM_COALESCE_MS = '20';
    const service = new LakshmiLiveService();
    const frames: LakshmiStreamFrame[] = [];
    const unsubscribe = service.subscribeStream((frame) => frames.push(frame));
    expect(service.getStreamStats()).toMatchObject({ clients: 1, framesSent: 0, coalesceMs: 20 });

    for (let i = 1; i <= 5; i += 1) {
      service.handleRawMessage(tick(i, 25500 + i), new Date('2026-12-31T05:00:00.000Z'));
    }
    // Nothing is emitted synchronously inside tick handling.
    expect(frames).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(frames).toHaveLength(1);
    const frame = frames[0];
    expect(frame.streamSeq).toBe(1);
    expect(typeof frame.sentAtUtc).toBe('string');
    expect((frame.status as any).ticksReceived).toBe(5);
    expect(frame.quotes).toHaveLength(1);
    expect(frame.quotes[0].price).toBe(25505);
    expect(frame.ticks[0].sequence).toBe(5);
    expect(service.getStreamStats()).toMatchObject({ clients: 1, framesSent: 1 });

    unsubscribe();
    expect(service.getStreamStats().clients).toBe(0);
    service.handleRawMessage(tick(6, 25506), new Date('2026-12-31T05:00:00.000Z'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(frames).toHaveLength(1);
    expect(service.getStreamStats().framesSent).toBe(1);
  });

  it('does not schedule work when there are no stream listeners', async () => {
    const service = new LakshmiLiveService();
    service.handleRawMessage(tick(1, 25500), new Date());
    expect((service as any).streamTimer).toBeNull();
    expect(service.getStreamStats()).toMatchObject({ clients: 0, framesSent: 0 });
  });
});
