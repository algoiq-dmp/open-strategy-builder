import { apiGet } from "@/api/client";
import type { SystemMetrics, LogEntry } from "@/types";

/** Retained Strategy Factory system-monitoring client (no trading operations). */
export const MonitoringService = {
  getMetrics: () => apiGet<SystemMetrics>("/monitoring/metrics"),
  getLogs: () => apiGet<LogEntry[]>("/monitoring/logs"),
};
