"use client";

import { useEffect } from "react";
import {
  useHealthStore,
  startHealthPolling,
  type BackendState,
} from "@/stores/health-store";

export type BackendHealth = {
  state: BackendState;
  latencyMs: number | null;
  uptimeSeconds: number | null;
  environment: string | null;
  checkedAt: Date | null;
  refresh: () => Promise<void>;
};

/**
 * Real backend health, measured client-side and shared across the app.
 *
 * Replaces the hardcoded service list/latencies that were previously rendered
 * as if they were live telemetry.
 */
export function useBackendHealth(): BackendHealth {
  const state = useHealthStore((s) => s.state);
  const latencyMs = useHealthStore((s) => s.latencyMs);
  const uptimeSeconds = useHealthStore((s) => s.uptimeSeconds);
  const environment = useHealthStore((s) => s.environment);
  const checkedAt = useHealthStore((s) => s.checkedAt);
  const refresh = useHealthStore((s) => s.refresh);

  useEffect(() => {
    startHealthPolling();
  }, []);

  return { state, latencyMs, uptimeSeconds, environment, checkedAt, refresh };
}

export type { BackendState };
