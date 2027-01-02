export interface TestingPhase {
  id: string;
  title: string;
  icon: string;
  description: string;
  purpose: string;
  required: boolean;
  duration: string;
  metrics: { label: string; target: string; }[];
  checklist: string[];
}

export const testingPhases: TestingPhase[] = [
  {
    id: "backtest",
    title: "Historical Backtesting",
    icon: "bar-chart",
    description: "Validate strategy performance against 2+ years of historical data across multiple market regimes.",
    purpose: "Prove the strategy edge exists in historical data before risking capital.",
    required: true,
    duration: "2 years minimum historical data",
    metrics: [
      { label: "Win Rate", target: "> 45%" },
      { label: "Profit Factor", target: "> 1.5" },
      { label: "Sharpe Ratio", target: "> 1.0" },
      { label: "Max Drawdown", target: "< 15%" },
      { label: "Total Trades", target: "> 100" },
      { label: "Avg Trade Duration", target: "Documented" },
    ],
    checklist: [
      "2+ years of 1-minute bar data",
      "Realistic slippage model (0.05% min)",
      "Commission included (₹20/lot)",
      "Multiple market regimes tested (bull/bear/sideways)",
      "Out-of-sample validation (6 months)",
      "No look-ahead bias",
      "No survivorship bias",
    ],
  },
  {
    id: "walk-forward",
    title: "Walk-Forward Analysis",
    icon: "trending-up",
    description: "Rolling out-of-sample validation to ensure strategy robustness and prevent overfitting.",
    purpose: "Confirm strategy performance is stable and not a result of curve-fitting.",
    required: true,
    duration: "3 rolling windows minimum",
    metrics: [
      { label: "In-Sample Period", target: "12 months" },
      { label: "Out-Sample Period", target: "3 months" },
      { label: "Rolling Windows", target: "≥ 3" },
      { label: "Stability Score", target: "> 70%" },
      { label: "OOS vs IS Variance", target: "< 20%" },
    ],
    checklist: [
      "3+ rolling windows completed",
      "Performance consistent across all windows",
      "Parameters stable across windows",
      "OOS within 20% of in-sample",
      "No parameter explosion",
    ],
  },
  {
    id: "monte-carlo",
    title: "Monte Carlo Simulation",
    icon: "shuffle",
    description: "Randomized trade sequence simulation to assess strategy robustness under different orderings.",
    purpose: "Understand worst-case drawdown scenarios and strategy resilience.",
    required: true,
    duration: "1,000 simulation runs",
    metrics: [
      { label: "Simulation Runs", target: "≥ 1,000" },
      { label: "95% VaR", target: "Calculated" },
      { label: "Max Simulated DD", target: "Documented" },
      { label: "Confidence Interval", target: "95%" },
    ],
    checklist: [
      "1,000+ simulation runs completed",
      "Worst-case drawdown documented",
      "95% confidence interval calculated",
      "Strategy survives 95% of simulations",
    ],
  },
  {
    id: "scenario",
    title: "Scenario Testing",
    icon: "globe",
    description: "Test strategy across 15 market scenarios: bullish, bearish, sideways, gap, IV crush, expiry, circuit, etc.",
    purpose: "Ensure strategy behaves correctly in all market conditions, not just favorable ones.",
    required: true,
    duration: "15 market scenarios",
    metrics: [
      { label: "Scenarios Tested", target: "15/15" },
      { label: "Pass Rate", target: "100%" },
      { label: "Worst-Case DD", target: "Within limits" },
    ],
    checklist: [
      "Bullish market tested",
      "Bearish market tested",
      "Sideways/consolidation tested",
      "Gap up / gap down tested",
      "Volatility expansion tested",
      "Volatility crush tested",
      "Expiry day tested",
      "Circuit/limit situation tested",
      "Illiquid option scenario tested",
      "Holiday/half-session tested",
    ],
  },
  {
    id: "paper-trading",
    title: "Trading Validation (Kuber Alpha)",
    icon: "file-text",
    description: "Owned by Kuber Alpha — Strategy Factory does not run paper trading or virtual execution.",
    purpose: "Any paper/simulated market validation is performed in Kuber Alpha; Strategy Factory prepares the canonical definition and validation evidence.",
    required: true,
    duration: "30 trading days minimum",
    metrics: [
      { label: "Trading Days", target: "≥ 30" },
      { label: "Bullish Days", target: "≥ 7" },
      { label: "Bearish Days", target: "≥ 7" },
      { label: "Expiry Days", target: "≥ 2" },
      { label: "Slippage", target: "< 0.5%" },
      { label: "Fill Rate", target: "> 95%" },
    ],
    checklist: [
      "30+ trading days completed",
      "All market conditions covered",
      "Slippage tracked and within acceptable range",
      "All fills confirmed (no phantom fills)",
      "Latency documented",
      "API health monitored throughout",
      "Risk controls verified in real-time",
    ],
  },
  {
    id: "uat",
    title: "UAT Testing",
    icon: "check-square",
    description: "102 structured test cases across 12 categories: functional, negative, boundary, stress, recovery, security, etc.",
    purpose: "Comprehensive end-to-end validation before certification.",
    required: true,
    duration: "102 test cases",
    metrics: [
      { label: "Total Test Cases", target: "102" },
      { label: "Pass Rate", target: "≥ 98%" },
      { label: "Critical Tests", target: "100% pass" },
      { label: "Failed", target: "0" },
    ],
    checklist: [
      "Functional tests: 15/15 pass",
      "Negative tests: 12/12 pass",
      "Boundary tests: 10/10 pass",
      "Stress tests: 8/8 pass",
      "Recovery tests: 8/8 pass",
      "Security tests: 10/10 pass",
      "Network failure: 6/6 pass",
      "Duplicate orders: 6/6 pass",
      "API failure: 6/6 pass",
      "Manual override: 5/5 pass",
      "Data integrity: 8/8 pass",
      "Performance: 8/8 pass",
    ],
  },
];

export const testingFlow = [
  { step: 1, phase: "Backtest", desc: "Historical", icon: "bar-chart", required: true },
  { step: 2, phase: "Walk-Forward", desc: "Validation", icon: "trending-up", required: true },
  { step: 3, phase: "Monte Carlo", desc: "Simulation", icon: "shuffle", required: true },
  { step: 4, phase: "Scenarios", desc: "15 Markets", icon: "globe", required: true },
  { step: 5, phase: "Kuber Alpha", desc: "Validation", icon: "file-text", required: true },
  { step: 6, phase: "UAT", desc: "102 Tests", icon: "check-square", required: true },
  { step: 7, phase: "Certify", desc: "12 Gates", icon: "shield", required: true },
  { step: 8, phase: "DXCC", desc: "Compile", icon: "terminal", required: true },
  { step: 9, phase: "Kuber Alpha", desc: "Execute", icon: "rocket", required: true },
];
