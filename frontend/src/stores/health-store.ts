"use client";

import { create } from "zustand";
import { apiGet } from "@/api/client";
import { shouldRunBackgroundWork, subscribeActivityChange } from "@/lib/visibility";

export type BackendState = "checking" | "online" | "offline";

interface HealthState {
  state: BackendState;
  latencyMs: number | null;
  uptimeSeconds: number | null;
  environment: string | null;
  checkedAt: Date | null;
  refresh: () => Promise<void>;
}

interface HealthPayload {
  status?: string;
  uptime?: number;
  environment?: string;
}

const POLL_INTERVAL_MS = 30_000;

/**
 * Shared backend health state: one poller for the whole app, not one per
 * component that happens to render a status dot.
 *
 * Sprint 4: polling pauses while the tab is hidden or the browser is offline
 * and refreshes immediately when the page becomes visible/online again.
 */
export const useHealthStore = create<HealthState>((set) => ({
  state: "checking",
  latencyMs: null,
  uptimeSeconds: null,
  environment: null,
  checkedAt: null,
  refresh: async () => {
    const started = performance.now();
    try {
      const data = await apiGet<HealthPayload>("/health", {
        skipAuth: true,
        timeout: 4000,
      });
      set({
        latencyMs: Math.round(performance.now() - started),
        uptimeSeconds: typeof data?.uptime === "number" ? data.uptime : null,
        environment: data?.environment ?? null,
        state: data?.status === "ok" ? "online" : "offline",
        checkedAt: new Date(),
      });
    } catch {
      set({
        latencyMs: null,
        uptimeSeconds: null,
        environment: null,
        state: "offline",
        checkedAt: new Date(),
      });
    }
  },
}));

let started = false;
let inFlight = false;
let timer: ReturnType<typeof setInterval> | null = null;
let unsubscribeActivity: (() => void) | null = null;

async function healthTick() {
  if (inFlight || !shouldRunBackgroundWork()) return;
  inFlight = true;
  try {
    await useHealthStore.getState().refresh();
  } finally {
    inFlight = false;
  }
}

/** Idempotent: starts the shared poller exactly once per page load. */
export function startHealthPolling() {
  if (started || typeof window === "undefined") return;
  started = true;
  unsubscribeActivity = subscribeActivityChange(() => {
    if (shouldRunBackgroundWork()) void healthTick();
  });
  if (shouldRunBackgroundWork()) void healthTick();
  timer = setInterval(() => {
    void healthTick();
  }, POLL_INTERVAL_MS);
}

/** Test helper: stop the shared poller and reset module state. */
export function resetHealthPollingForTests(): void {
  started = false;
  inFlight = false;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (unsubscribeActivity) {
    unsubscribeActivity();
    unsubscribeActivity = null;
  }
}
