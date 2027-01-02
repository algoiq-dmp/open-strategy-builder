export { runBacktest } from "./engine";
export type {
  BacktestConfig, BacktestResult, BacktestMetrics,
  TradeLog, EquityCurvePoint, MarketDataBar,
} from "./types";
export { DEFAULT_BACKTEST_CONFIG, formatCurrency, formatPercent } from "./types";
