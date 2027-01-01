import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  getSnapshot: vi.fn(),
}));

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return { ...actual, apiGet: (...args: any[]) => mocks.apiGet(...args) };
});

vi.mock("@/api/market-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/market-data")>();
  return {
    ...actual,
    LiveMarketDataService: {
      ...actual.LiveMarketDataService,
      getSnapshot: (...args: any[]) => mocks.getSnapshot(...args),
    },
  };
});

import {
  isBrowserOnline,
  isDocumentVisible,
  shouldRunBackgroundWork,
} from "@/lib/visibility";
import {
  marketLiveStreamUrl,
  resetMarketLiveForTests,
  startMarketLivePolling,
  useMarketLiveStore,
} from "@/stores/market-live-store";
import { resetHealthPollingForTests, startHealthPolling, useHealthStore } from "@/stores/health-store";

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  options: any;
  onopen: ((event: any) => void) | null = null;
  onerror: ((event: any) => void) | null = null;
  listeners = new Map<string, Array<(event: any) => void>>();
  closed = false;
  constructor(url: string, options?: any) {
    this.url = url;
    this.options = options;
    MockEventSource.instances.push(this);
  }
  addEventListener(type: string, listener: (event: any) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }
  emit(type: string, event: any) {
    if (type === "open") this.onopen?.(event);
    else if (type === "error") this.onerror?.(event);
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  close() {
    this.closed = true;
  }
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

const snapshot = (sentAt: string, receivedAt: string, price = 25600) =>
  ({
    capturedAtUtc: sentAt,
    sentAtUtc: sentAt,
    streamSeq: 1,
    status: { feed: "LAKSHMI_WS", ticksReceived: 1, subscriptions: [] },
    quotes: [
      {
        symbol: "NIFTY",
        name: "NIFTY 50",
        exchange: 1,
        feedSegment: "IX_CM",
        token: "4",
        price,
        change: 1,
        changePercent: 0.1,
        open: 25500,
        high: 25650,
        low: 25450,
        prevClose: 25500,
        volume: 100,
        updatedAt: receivedAt,
        feedTime: receivedAt,
        receivedAt,
        sequence: 1,
        ageSeconds: 0,
        stale: false,
        source: "LAKSHMI_WS",
      },
    ],
    options: [],
    ticks: [],
  }) as any;

describe("Sprint 4 — visibility/online helpers", () => {
  it("pauses background work when hidden or offline", () => {
    expect(isDocumentVisible({ visibilityState: "visible" })).toBe(true);
    expect(isDocumentVisible({ visibilityState: "hidden" })).toBe(false);
    expect(isBrowserOnline({ onLine: true })).toBe(true);
    expect(isBrowserOnline({ onLine: false })).toBe(false);
    expect(shouldRunBackgroundWork({ visibilityState: "hidden" }, { onLine: true })).toBe(false);
    expect(shouldRunBackgroundWork({ visibilityState: "visible" }, { onLine: false })).toBe(false);
    expect(shouldRunBackgroundWork({ visibilityState: "visible" }, { onLine: true })).toBe(true);
    expect(shouldRunBackgroundWork(null, null)).toBe(true);
  });
});

describe("Sprint 4 — realtime market SSE store with polling fallback", () => {
  let visibility: "visible" | "hidden" = "visible";
  let online = true;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = "visible";
    online = true;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => online,
    });
    (window as any).EventSource = MockEventSource;
    (globalThis as any).EventSource = MockEventSource;
    MockEventSource.instances = [];
    mocks.getSnapshot.mockReset();
    mocks.getSnapshot.mockResolvedValue(snapshot("2026-12-31T05:00:00.000Z", "2026-12-31T05:00:00.000Z"));
    mocks.apiGet.mockReset();
    mocks.apiGet.mockResolvedValue({ status: "ok", uptime: 12, environment: "paper" });
    resetMarketLiveForTests();
    resetHealthPollingForTests();
  });

  afterEach(() => {
    resetMarketLiveForTests();
    resetHealthPollingForTests();
    vi.useRealTimers();
    delete (window as any).EventSource;
    delete (globalThis as any).EventSource;
  });

  it("uses SSE as primary transport, computes push/tick latency, and does not poll while connected", () => {
    startMarketLivePolling();
    expect(MockEventSource.instances).toHaveLength(1);
    const es = MockEventSource.instances[0];
    expect(es.url).toBe(marketLiveStreamUrl());
    expect(es.url).toMatch(/\/api\/market-data\/live\/stream$/);
    expect(es.options).toEqual({ withCredentials: true });

    es.emit("open", {});
    expect(useMarketLiveStore.getState().transport).toBe("sse");

    const now = Date.now();
    const sentAt = new Date(now - 40).toISOString();
    const tickAt = new Date(now - 65).toISOString();
    es.emit("snapshot", { data: JSON.stringify(snapshot(sentAt, tickAt, 25610)) });

    const state = useMarketLiveStore.getState();
    expect(state.snapshot?.quotes?.[0].price).toBe(25610);
    expect(state.transport).toBe("sse");
    expect(state.framesReceived).toBe(1);
    expect(state.latencyMs).toBeGreaterThanOrEqual(35);
    expect(state.latencyMs).toBeLessThan(500);
    expect(state.tickToUiMs).toBeGreaterThanOrEqual(60);
    expect(state.maxTickToUiMs).toBe(state.tickToUiMs);

    // While the stream is healthy the REST snapshot fallback must not poll.
    vi.advanceTimersByTime(5000);
    expect(mocks.getSnapshot).not.toHaveBeenCalled();
  });

  it("falls back to REST polling when SSE errors, and reconnects with backoff", async () => {
    startMarketLivePolling();
    const first = MockEventSource.instances[0];
    first.emit("error", {});
    expect(first.closed).toBe(true);
    expect(useMarketLiveStore.getState().transport).toBe("poll");
    // Immediate fallback poll on error, then every 1s.
    await Promise.resolve();
    expect(mocks.getSnapshot).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(mocks.getSnapshot).toHaveBeenCalledTimes(2);

    // Reconnect timer fires after the base backoff (1.5 s total elapsed on timer already 1s, advance 0.5s).
    vi.advanceTimersByTime(600);
    expect(MockEventSource.instances.length).toBe(2);
    const second = MockEventSource.instances[1];
    second.emit("open", {});
    expect(useMarketLiveStore.getState().transport).toBe("sse");
    const pollsAtReconnect = mocks.getSnapshot.mock.calls.length;
    vi.advanceTimersByTime(3000);
    await Promise.resolve();
    expect(mocks.getSnapshot.mock.calls.length).toBe(pollsAtReconnect);
  });

  it("pauses streaming and polling while hidden/offline and resumes on visible/online", async () => {
    startMarketLivePolling();
    const first = MockEventSource.instances[0];
    first.emit("open", {});
    expect(useMarketLiveStore.getState().transport).toBe("sse");

    visibility = "hidden";
    setVisibility("hidden");
    expect(first.closed).toBe(true);
    expect(useMarketLiveStore.getState().transport).toBe("paused");
    vi.advanceTimersByTime(10000);
    await Promise.resolve();
    expect(mocks.getSnapshot).not.toHaveBeenCalled();
    expect(MockEventSource.instances).toHaveLength(1);

    visibility = "visible";
    setVisibility("visible");
    expect(MockEventSource.instances).toHaveLength(2);

    // Offline also pauses, and coming back online opens a fresh stream.
    online = false;
    setOnline(false);
    expect(MockEventSource.instances[1].closed).toBe(true);
    expect(useMarketLiveStore.getState().transport).toBe("paused");
    online = true;
    setOnline(true);
    expect(MockEventSource.instances).toHaveLength(3);
  });

  it("health polling pauses while hidden and refreshes immediately when visible again", async () => {
    startHealthPolling();
    await Promise.resolve();
    expect(mocks.apiGet).toHaveBeenCalledTimes(1);
    expect(useHealthStore.getState().state).toBe("online");

    visibility = "hidden";
    setVisibility("hidden");
    vi.advanceTimersByTime(60_000);
    await Promise.resolve();
    expect(mocks.apiGet).toHaveBeenCalledTimes(1);

    visibility = "visible";
    setVisibility("visible");
    await Promise.resolve();
    expect(mocks.apiGet).toHaveBeenCalledTimes(2);
  });
});
