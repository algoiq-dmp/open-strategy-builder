import { apiDelete, apiGet, apiPost } from "./client";

/**
 * Compiled strategy package artifacts (authoring output from Builder Step 10).
 * Operational reports/alerts/watchlist/journal were retired in Stage 2 —
 * Kuber Alpha owns trading operations and monitoring.
 */

export interface CompiledExecutionRow {
  id: string;
  configId: string | null;
  name: string;
  family: string | null;
  hash: string | null;
  payload: Record<string, unknown>;
  compiledAt: string;
  createdAt: string;
}

export function listCompiledExecutions() {
  return apiGet<CompiledExecutionRow[]>("/compiler/executions");
}

export function saveCompiledExecution(input: {
  configId?: string;
  name: string;
  family?: string;
  hash?: string;
  payload: Record<string, unknown>;
}) {
  return apiPost<CompiledExecutionRow>("/compiler/executions", input);
}

export function deleteCompiledExecution(id: string) {
  return apiDelete<{ deleted: true; id: string }>(
    `/compiler/executions/${encodeURIComponent(id)}`,
  );
}
