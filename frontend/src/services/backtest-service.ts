import type { Strategy } from "@/types";
import type { BacktestConfig, BacktestResult } from "@/lib/backtesting";
import { apiPost } from "@/api/client";

export interface BacktestServiceResult {
  success: boolean;
  data?: BacktestResult & { synthetic?: boolean; disclaimer?: string };
  error?: string;
}

/** Runs the backend deterministic synthetic-path backtest for a strategy id. */
export async function runBacktestApi(
  strategyId: string,
  config: BacktestConfig,
): Promise<BacktestServiceResult> {
  try {
    const result = await apiPost<BacktestResult & { synthetic?: boolean; disclaimer?: string }>(
      `/backtest/${encodeURIComponent(strategyId)}`,
      { ...config, strategyId },
    );
    return {
      success: result.status === "COMPLETED",
      data: result,
      error: result.status === "COMPLETED" ? undefined : result.error || "Backtest failed",
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Backtest failed" };
  }
}

export async function runBacktestOnStrategy(
  strategy: Partial<Strategy>,
  config: BacktestConfig,
): Promise<BacktestServiceResult> {
  const strategyId = config.strategyId || (strategy as any).id;
  if (!strategyId) return { success: false, error: "Select a strategy first" };
  return runBacktestApi(String(strategyId), { ...config, strategyId: String(strategyId) });
}
