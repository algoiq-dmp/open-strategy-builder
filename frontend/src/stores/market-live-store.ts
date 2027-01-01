"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { resolveApiBase } from "@/api/client";
import { LiveMarketDataService, type LiveMarketSnapshot } from "@/api/market-data";
import { shouldRunBackgroundWork, subscribeActivityChange } from "@/lib/visibility";

export type MarketLiveTransport = "idle" | "connecting" | "sse" | "poll" | "paused";

interface MarketLiveState {
  snapshot: LiveMarketSnapshot | null;
  loading: boolean;
  error: string | null;
  checkedAt: Date | null;
  /** Realtime push is primary; REST polling is the fallback when SSE is down. */
  transport: MarketLiveTransport;
  lastEventAt: Date | null;
  /** Browser receipt time minus server frame `sentAtUtc` (push latency). */
  latencyMs: number | null;
  /** Browser receipt time minus the server-side tick `receivedAt` (tick→UI). */
  tickToUiMs: number | null;
  maxTickToUiMs: number | null;
  framesReceived: number;
  refresh: () => Promise<void>;
}

const POLL_INTERVAL_MS = 1000;
const RECONNECT_BASE_MS = 1500;
const RECONNECT_MAX_MS = 15000;

type StreamSnapshot = LiveMarketSnapshot & { sentAtUtc?: string; streamSeq?: number };

function parseMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function computeTimings(snapshot: StreamSnapshot, receivedMs: number) {
  const sentMs = parseMs(snapshot.sentAtUtc) ?? parseMs(snapshot.capturedAtUtc);
  const latencyMs = sentMs !== null ? Math.max(0, receivedMs - sentMs) : null;
  const tickTimes: number[] = [];
  for (const tick of snapshot.ticks ?? []) {
    const ms = parseMs(tick.receivedAt);
    if (ms !== null) tickTimes.push(ms);
  }
  for (const quote of snapshot.quotes ?? []) {
    const ms = parseMs(quote.receivedAt);
    if (ms !== null) tickTimes.push(ms);
  }
  const latestServerTickMs = tickTimes.length ? Math.max(...tickTimes) : null;
  const tickToUiMs = latestServerTickMs !== null ? Math.max(0, receivedMs - latestServerTickMs) : null;
  return { latencyMs, tickToUiMs };
}

function applySnapshotToStore(
  snapshot: StreamSnapshot,
  receivedMs: number,
  options: { transport?: MarketLiveTransport; countFrame?: boolean } = {},
) {
  const { latencyMs, tickToUiMs } = computeTimings(snapshot, receivedMs);
  useMarketLiveStore.setState((state) => ({
    snapshot,
    loading: false,
    error: null,
    checkedAt: new Date(receivedMs),
    lastEventAt: options.countFrame ? new Date(receivedMs) : state.lastEventAt,
    transport: options.transport ?? state.transport,
    latencyMs,
    tickToUiMs,
    maxTickToUiMs:
      tickToUiMs !== null
        ? Math.max(state.maxTickToUiMs ?? 0, tickToUiMs)
        : state.maxTickToUiMs,
    framesReceived: state.framesReceived + (options.countFrame ? 1 : 0),
  }));
}

/**
 * Shared live market-data state (Lakshmi Algo WebSocket via backend connector).
 * Read-only: used by Engine Connectivity (Lakshmi status/quotes/snapshot).
 *
 * Sprint 4: the browser receives coalesced snapshot frames over Server-Sent
 * Events (`GET /api/market-data/live/stream`) instead of polling every second.
 * REST snapshot polling remains as the fallback path when SSE is unavailable or
 * disconnected. Polling/reconnection pauses while the tab is hidden or offline.
 */
export const useMarketLiveStore = create<MarketLiveState>((set) => ({
  snapshot: null,
  loading: true,
  error: null,
  checkedAt: null,
  transport: "idle",
  lastEventAt: null,
  latencyMs: null,
  tickToUiMs: null,
  maxTickToUiMs: null,
  framesReceived: 0,
  refresh: async () => {
    try {
      const snapshot = await LiveMarketDataService.getSnapshot();
      applySnapshotToStore(snapshot, Date.now(), { countFrame: false });
    } catch (err: any) {
      set((state) => ({
        loading: false,
        error: err?.message || "Live feed unavailable",
        checkedAt: new Date(),
        // Keep the last good snapshot visible (marked stale by the UI) while retrying.
        snapshot: state.snapshot,
      }));
    }
  },
}));

let started = false;
let inFlight = false;
let source: EventSource | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
let activityUnsubscribe: (() => void) | null = null;

export function marketLiveStreamUrl(): string {
  return `${resolveApiBase().replace(/\/+$/, "")}/market-data/live/stream`;
}

function hasEventSource(): boolean {
  return typeof window !== "undefined" && typeof (window as any).EventSource === "function";
}

function stopFallbackPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function closeSource() {
  if (source) {
    try {
      source.onopen = null;
      source.onerror = null;
      source.close();
    } catch {
      // best effort
    }
    source = null;
  }
}

async function pollOnce() {
  if (inFlight || !shouldRunBackgroundWork()) return;
  inFlight = true;
  try {
    const snapshot = await LiveMarketDataService.getSnapshot();
    applySnapshotToStore(snapshot, Date.now(), {
      transport: source ? "sse" : "poll",
    });
  } catch (err: any) {
    useMarketLiveStore.setState((state) => ({
      loading: false,
      error: err?.message || "Live feed unavailable",
      checkedAt: new Date(),
      snapshot: state.snapshot,
    }));
  } finally {
    inFlight = false;
  }
}

function startFallbackPolling() {
  if (pollTimer) return;
  if (!source) useMarketLiveStore.setState({ transport: "poll" });
  void pollOnce();
  pollTimer = setInterval(() => {
    if (!shouldRunBackgroundWork()) return;
    void pollOnce();
  }, POLL_INTERVAL_MS);
}

function scheduleReconnect() {
  if (!started || reconnectTimer || !shouldRunBackgroundWork()) return;
  reconnectAttempts += 1;
  const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** Math.min(reconnectAttempts - 1, 3));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!shouldRunBackgroundWork()) return;
    openStream();
  }, delay);
}

function openStream() {
  if (!started || typeof window === "undefined" || !shouldRunBackgroundWork()) return;
  if (!hasEventSource()) {
    startFallbackPolling();
    return;
  }
  if (source) return;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (useMarketLiveStore.getState().transport !== "sse") {
    useMarketLiveStore.setState({ transport: "connecting" });
  }
  try {
    const EventSourceCtor = (window as any).EventSource;
    const es: EventSource = new EventSourceCtor(marketLiveStreamUrl(), { withCredentials: true });
    source = es;
    es.onopen = () => {
      if (source !== es) return;
      reconnectAttempts = 0;
      stopFallbackPolling();
      useMarketLiveStore.setState({ transport: "sse", error: null });
    };
    es.addEventListener("snapshot", (event: MessageEvent) => {
      if (source !== es) return;
      try {
        const payload = JSON.parse(String(event.data)) as StreamSnapshot;
        applySnapshotToStore(payload, Date.now(), { transport: "sse", countFrame: true });
      } catch {
        // Ignore malformed frames; the next coalesced frame replaces them.
      }
    });
    es.onerror = () => {
      if (source !== es) return;
      closeSource();
      // Keep the UI fresh while the stream reconnects via the REST fallback.
      useMarketLiveStore.setState((state) => ({
        transport: "poll",
        error: state.error ?? "Realtime stream disconnected — using fallback polling.",
      }));
      startFallbackPolling();
      scheduleReconnect();
    };
  } catch {
    useMarketLiveStore.setState({ transport: "poll" });
    startFallbackPolling();
    scheduleReconnect();
  }
}

function pauseBackgroundWork() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  stopFallbackPolling();
  closeSource();
  if (started) useMarketLiveStore.setState({ transport: "paused" });
}

function resumeBackgroundWork() {
  if (!started || typeof window === "undefined" || !shouldRunBackgroundWork()) return;
  reconnectAttempts = 0;
  if (!hasEventSource()) {
    startFallbackPolling();
    return;
  }
  openStream();
}

/** Idempotent: starts the shared live-market subscription exactly once per page load. */
export function startMarketLivePolling() {
  if (started || typeof window === "undefined") return;
  started = true;
  activityUnsubscribe = subscribeActivityChange(() => {
    if (shouldRunBackgroundWork()) resumeBackgroundWork();
    else pauseBackgroundWork();
  });
  if (shouldRunBackgroundWork()) {
    resumeBackgroundWork();
  } else {
    useMarketLiveStore.setState({ transport: "paused" });
  }
}

/** Test helper: stop timers/stream and reset the shared store to its initial state. */
export function resetMarketLiveForTests(): void {
  started = false;
  inFlight = false;
  reconnectAttempts = 0;
  if (activityUnsubscribe) {
    activityUnsubscribe();
    activityUnsubscribe = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  stopFallbackPolling();
  closeSource();
  useMarketLiveStore.setState({
    snapshot: null,
    loading: true,
    error: null,
    checkedAt: null,
    transport: "idle",
    lastEventAt: null,
    latencyMs: null,
    tickToUiMs: null,
    maxTickToUiMs: null,
    framesReceived: 0,
  });
}

/** Subscribe a component to the shared live market feed. */
export function useMarketLive(): MarketLiveState {
  const state = useMarketLiveStore();
  useEffect(() => {
    startMarketLivePolling();
  }, []);
  return state;
}
