import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIntegrationHarness, type IntegrationHarness } from './helpers/integration-harness';
import { LakshmiLiveService } from '../modules/market-data/lakshmi-live.service';

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

const tick = (sequence: number, ltp: number) =>
  JSON.stringify({
    type: 100,
    exchange: 1,
    sequence,
    feedTime: '2026-12-31T05:00:00Z',
    receivedAt: '2026-12-31T05:00:00Z',
    data: JSON.stringify({ Token: 4, FeedSegment: 'IX_CM', LTP: ltp, Change: 1, ChangePer: 0.1 }),
  });

async function readSnapshotEvent(reader: ReadableStreamDefaultReader<Uint8Array>, state: { buffer: string }) {
  const decoder = new TextDecoder();
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const idx = state.buffer.indexOf('\n\n');
    if (idx !== -1) {
      const block = state.buffer.slice(0, idx);
      state.buffer = state.buffer.slice(idx + 2);
      const lines = block.split('\n');
      const eventLine = lines.find((line) => line.startsWith('event:'));
      const dataLine = lines.find((line) => line.startsWith('data:'));
      if (eventLine?.trim() === 'event: snapshot' && dataLine) {
        return JSON.parse(dataLine.slice(5).trim());
      }
      continue;
    }
    const { value, done } = await reader.read();
    if (done) break;
    state.buffer += decoder.decode(value, { stream: true });
  }
  throw new Error('Timed out waiting for SSE snapshot event');
}

suite('Sprint 4 realtime market SSE stream (real guard stack + scratch PostgreSQL)', () => {
  let harness: IntegrationHarness;
  let adminCookie = '';
  let viewerCookie = '';

  beforeAll(async () => {
    process.env.LAKSHMI_WS_ENABLED = 'false';
    harness = await createIntegrationHarness(TEST_DB!);
    const admin = await harness.loginAs('admin');
    expect(admin.status).toBe(201);
    adminCookie = admin.cookie;
    const viewer = await harness.loginAs('viewer');
    expect(viewer.status).toBe(201);
    viewerCookie = viewer.cookie;
  }, 180000);

  afterAll(async () => {
    if (harness) await harness.close();
  });

  it('requires authentication and analyst+ role for the stream', async () => {
    const anon = await harness.call('/api/market-data/live/stream', {});
    expect(anon.status).toBe(401);
    const viewer = await harness.call('/api/market-data/live/stream', {}, viewerCookie);
    expect(viewer.status).toBe(403);
  }, 30000);

  it('pushes an initial snapshot, pushes coalesced tick frames, and releases listeners on abort', async () => {
    const controller = new AbortController();
    const res = await fetch(`${harness.baseUrl}/api/market-data/live/stream`, {
      headers: { cookie: adminCookie, Origin: 'http://localhost:8030' },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('cache-control')).toContain('no-cache');
    expect(res.headers.get('x-accel-buffering')).toBe('no');

    const reader = res.body!.getReader();
    const state = { buffer: '' };
    const first = await readSnapshotEvent(reader, state);
    expect(first.status.feed).toBe('LAKSHMI_WS');
    expect(Array.isArray(first.quotes)).toBe(true);
    expect(typeof first.capturedAtUtc).toBe('string');

    const live = harness.get<LakshmiLiveService>(LakshmiLiveService);
    const before = (live.getStreamStats() as any).clients as number;
    expect(before).toBeGreaterThanOrEqual(1);

    const pushedAt = Date.now();
    live.handleRawMessage(tick(7, 25650), new Date());
    live.handleRawMessage(tick(8, 25655), new Date());
    const second = await readSnapshotEvent(reader, state);
    const receiptLatencyMs = Date.now() - pushedAt;
    expect(second.streamSeq).toBeGreaterThanOrEqual(1);
    expect(second.quotes.some((q: any) => q.token === '4' && q.price === 25655)).toBe(true);
    expect(second.status.ticksReceived).toBeGreaterThanOrEqual(2);
    expect(typeof second.sentAtUtc).toBe('string');
    // Local loopback SSE push should be comfortably under the 200 ms budget.
    expect(receiptLatencyMs).toBeLessThan(200);

    controller.abort();
    // Give the server a moment to process the aborted request and clean up.
    let clientsAfter = before;
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      clientsAfter = (live.getStreamStats() as any).clients as number;
      if (clientsAfter < before) break;
    }
    expect(clientsAfter).toBeLessThan(before);
  }, 30000);
});
