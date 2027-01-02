export interface BacktestConfig {
  strategyId: string;
  startDate: string;
  endDate: string;
  initialCapital: number;
  positionSize: number;
  positionUnit: "LOTS" | "PERCENT_CAPITAL";
  commissionPerLeg: number;
  commissionType: "FLAT" | "PERCENT";
  slippage: number;
  slippageType: "POINTS" | "PERCENT";
  dataSource: "mock" | "api";
}

export interface TradeLog {
  id: string;
  entryDate: string;
  exitDate: string;
  direction: "LONG" | "SHORT";
  legs: { side: string; strike: number; entry: number; exit: number; quantity: number }[];
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  pnlPercent: number;
  barsHeld: number;
  exitReason: string;
}

export interface BacktestMetrics {
  totalReturn: number;
  totalReturnPercent: number;
  annualizedReturn: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  sharpeRatio: number;
  sortinoRatio: number;
  winRate: number;
  profitFactor: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  avgWin: number;
  avgLoss: number;
  maxConsecutiveLosses: number;
  maxConsecutiveWins: number;
  returnOverMaxDrawdown: number;
  totalFees: number;
  totalSlippage: number;
}

export interface EquityCurvePoint {
  date: string;
  equity: number;
  drawdown: number;
  drawdownPercent: number;
}

export interface BacktestResult {
  config: BacktestConfig;
  metrics: BacktestMetrics;
  trades: TradeLog[];
  equityCurve: EquityCurvePoint[];
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  error?: string;
  durationMs: number;
}

export interface MarketDataBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  iv?: number;
}

export const DEFAULT_BACKTEST_CONFIG: BacktestConfig = {
  strategyId: "",
  startDate: new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10),
  endDate: new Date().toISOString().slice(0, 10),
  initialCapital: 100000,
  positionSize: 1,
  positionUnit: "LOTS",
  commissionPerLeg: 50,
  commissionType: "FLAT",
  slippage: 0.05,
  slippageType: "POINTS",
  dataSource: "mock",
};

export function formatCurrency(value: number): string {
  const sign = value >= 0 ? "" : "-";
  return `${sign}₹${Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function formatPercent(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}
