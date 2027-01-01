export interface GuidelineSection {
  id: string;
  title: string;
  description: string;
  rules: GuidelineRule[];
}

export interface GuidelineRule {
  id: string;
  title: string;
  description: string;
  type: "must" | "should" | "avoid" | "info";
  detail: string;
}

export const strategyGuidelines: GuidelineSection[] = [
  {
    id: "design-principles",
    title: "Strategy Design Principles",
    description: "Core principles every strategy must follow before entering certification.",
    rules: [
      { id: "g1", title: "Define the Edge First", type: "must", description: "Document the market inefficiency this strategy exploits", detail: "Before building any strategy, answer: What is the market inefficiency? Why should this work? What conditions favor/fail this strategy?" },
      { id: "g2", title: "Keep It Simple", type: "should", description: "Start with 3-5 rules maximum", detail: "Add complexity only after backtesting proves the base works. Each additional rule should improve risk-adjusted returns by ≥5%." },
      { id: "g3", title: "Design for All Markets", type: "must", description: "Handle bull, bear, sideways, gap, high/low IV, expiry", detail: "Strategy must survive: Bull markets, Bear markets, Sideways consolidation, Gap openings, High volatility (VIX > 25), Low volatility (VIX < 12), Expiry days, Holiday sessions." },
      { id: "g4", title: "Risk First, Returns Second", type: "must", description: "Max risk per trade ≤ 2%, max drawdown ≤ 15%", detail: "Per trade: ≤2% risk. Portfolio: ≤6% risk. Daily loss: ≤3%. Max drawdown: ≤15%. Reward:Risk ≥ 1.5:1." },
    ],
  },
  {
    id: "entry-rules",
    title: "Entry Rule Standards",
    description: "Valid entry types and anti-patterns to avoid.",
    rules: [
      { id: "g5", title: "Use Specific Triggers", type: "must", description: "Rules must be unambiguous and measurable", detail: "Valid: 'RSI(14) crosses below 30', 'Price breaks above 20-period high'. Invalid: 'RSI is low', 'market looks bullish'." },
      { id: "g6", title: "Multi-Condition Confirmation", type: "should", description: "Use 2-3 confirming signals for entry", detail: "Combine different signal types: indicator + volume + time window. Example: 'RSI < 30 AND Volume > 1.5x avg AND time between 9:20-11:00'." },
      { id: "g7", title: "Avoid Repainting Indicators", type: "avoid", description: "Never use indicators that recalculate historical values", detail: "AVOID: ZigZag, fractals in real-time, any indicator that changes past values. These look perfect in backtest but fail in live trading." },
      { id: "g8", title: "Prevent Look-Ahead Bias", type: "avoid", description: "Don't use future data for entry decisions", detail: "Example of bias: Using closing price to decide entry at market open. Always verify your data pipeline doesn't leak future information." },
      { id: "g9", title: "Define Entry Windows", type: "must", description: "Specify valid trading hours for entries", detail: "Options strategies: 9:20 AM to 3:00 PM. Intraday: 9:20 AM to 3:15 PM. Avoid first 5 minutes and last 15 minutes of trading due to volatility." },
    ],
  },
  {
    id: "exit-rules",
    title: "Exit Rule Standards",
    description: "Three mandatory exit types every strategy requires.",
    rules: [
      { id: "g10", title: "Profit Target (Mandatory)", type: "must", description: "Take profit at a predetermined level", detail: "Use ATR-based targets (e.g., 2x ATR). Scale out: 50% at 1x target, 50% at 2x target. Options: 50% premium decay or specific ROI threshold." },
      { id: "g11", title: "Stop Loss (Mandatory)", type: "must", description: "Protect capital with defined stop", detail: "Use ATR-based stops (minimum 1.5x ATR). Never move stop further from entry. Options: Max loss % of premium or underlying move." },
      { id: "g12", title: "Time Exit (Mandatory)", type: "must", description: "Close position at specific time", detail: "Options: Exit 3 days before expiry to avoid gamma risk. Intraday: Exit by 3:15 PM regardless. Positional: Exit after maximum hold period (e.g., 5 days)." },
      { id: "g13", title: "Trailing Stop", type: "should", description: "Lock in profits as price moves favorably", detail: "Activate after price moves 1x ATR in favor. Trail at 1.5x ATR behind current price. Never tighten trail — only move in profit direction." },
    ],
  },
  {
    id: "risk-management",
    title: "Risk Management Standards",
    description: "Mandatory risk controls for every strategy.",
    rules: [
      { id: "g14", title: "Position Sizing Formula", type: "must", description: "Size = (Capital × Risk%) / (Entry - Stop)", detail: "Example: Capital ₹10L, Risk 2% = ₹20K, Entry ₹100, Stop ₹95, Risk/unit ₹5, Position = 20,000/5 = 4,000 units = 4 lots." },
      { id: "g15", title: "Greeks Limits", type: "must", description: "Cap all major Greeks exposure", detail: "Delta: ±500 per ₹10L capital. Gamma: ±50. Theta: ≥200 (positive). Vega: ±1,000. Check all Greeks before every trade entry." },
      { id: "g16", title: "Kill Switch Configuration", type: "must", description: "Automatic circuit breakers", detail: "Daily loss > 3% → Stop all. Drawdown > 15% → Suspend. 5 consecutive losses → Pause. Margin > 80% → Stop new entries. API disconnect > 60s → Cancel all." },
      { id: "g17", title: "Avoid Martingale", type: "avoid", description: "Never double position after losses", detail: "Doubling down after losses guarantees eventual ruin. Each trade's position size should be independent of previous trade outcomes." },
    ],
  },
  {
    id: "backtesting",
    title: "Backtesting Requirements",
    description: "Minimum standards before certification eligibility.",
    rules: [
      { id: "g18", title: "Historical Period", type: "must", description: "Minimum 2 years of 1-minute data", detail: "Cover at least 2 bull/bear cycles. Include high-VIX and low-VIX regimes. Use out-of-sample period of 6 months." },
      { id: "g19", title: "Cost Modeling", type: "must", description: "Include realistic slippage and commissions", detail: "Slippage: 0.05% for liquid options, 0.2% for illiquid. Commission: ₹20 per lot. STT/STT charges: As per exchange. Impact cost for large orders." },
      { id: "g20", title: "Walk-Forward Validation", type: "must", description: "3 rolling windows minimum", detail: "In-sample: 12 months. Out-sample: 3 months. Roll forward every 1 month. Strategy is robust only if all windows show consistent performance." },
      { id: "g21", title: "Acceptance Criteria", type: "must", description: "Minimum performance thresholds", detail: "Win Rate > 45%. Profit Factor > 1.5. Sharpe Ratio > 1.0. Max Drawdown < 15%. OOS within 20% of in-sample. Stability > 70%." },
    ],
  },
  {
    id: "naming",
    title: "Strategy Naming Conventions",
    description: "Standardized naming for all strategies.",
    rules: [
      { id: "g22", title: "Format", type: "must", description: "{MARKET}_{FAMILY}_{VARIANT}_v{VERSION}", detail: "Example: NIFTY_IRON_CONDOR_WEEKLY_v1.0.0, BANKNIFTY_SHORT_STRADDLE_EXPIRY_v2.1.0" },
      { id: "g23", title: "Semantic Versioning", type: "must", description: "Use major.minor.patch format", detail: "Major: Breaking changes. Minor: New features/optimization. Patch: Bug fixes, parameter adjustments." },
    ],
  },
];

export const executionHandoffSteps = [
  {
    step: 1,
    title: "Complete Certification",
    system: "Strategy Factory",
    description: "Pass all 12 certification phases. Export strategy package (ZIP) with 16 documents including SRD, SDD, test reports, and signed release certificate.",
    apiEndpoint: "N/A (Export ZIP button in Certification page)",
    input: "Certified strategy",
    output: "strategies/{name}-certification.zip",
    icon: "shield",
  },
  {
    step: 2,
    title: "Submit to DXCC Compiler",
    system: "DXCC (Strategy Compiler)",
    description: "DXCC validates strategy DNA integrity, compiles into ExecutionObject[], checks configuration consistency, and generates machine-executable instructions.",
    apiEndpoint: "POST /api/dxcc/compile",
    input: "Strategy package + certificate",
    output: "ExecutionObject[] (validated & signed)",
    icon: "terminal",
  },
  {
    step: 3,
    title: "Capital Allocation",
    system: "Kuber Alpha (Portfolio Engine)",
    description: "Kuber Alpha allocates capital, calculates position sizes, runs risk pre-checks against Kavach limits, and generates order instructions.",
    apiEndpoint: "POST /api/kuber-alpha/deploy",
    input: "ExecutionObject + capital allocation",
    output: "Order instructions + risk confirmation",
    icon: "layers",
  },
  {
    step: 4,
    title: "Order Routing & Execution",
    system: "Vega OMS (Order Management)",
    description: "Vega OMS routes orders to configured broker via FIX protocol or broker API. Manages order lifecycle from pending to filled.",
    apiEndpoint: "POST /api/vega/orders",
    input: "Order instructions",
    output: "Fill confirmations + position updates",
    icon: "rocket",
  },
  {
    step: 5,
    title: "Live Monitoring",
    system: "Strategy Factory + Kuber Alpha",
    description: "Real-time P&L tracking, Greeks exposure monitoring, risk limit alerts, position management, and execution quality reports.",
    apiEndpoint: "GET /api/kuber-alpha/portfolio/{id}",
    input: "Live positions",
    output: "Real-time metrics + alerts",
    icon: "activity",
  },
];

export const commonMistakes = [
  { id: "cm1", title: "Curve Fitting", problem: "Optimizing too many parameters makes strategy look perfect in backtest but fail in live.", solution: "Limit to 3-5 parameters, use walk-forward validation." },
  { id: "cm2", title: "Survivorship Bias", problem: "Backtesting only on instruments that still exist.", solution: "Include delisted/expired instruments in historical data." },
  { id: "cm3", title: "Ignoring Slippage", problem: "Assuming fills at theoretical prices.", solution: "Add 0.05% slippage for liquid options, 0.2% for illiquid." },
  { id: "cm4", title: "Over-Leveraging", problem: "Using maximum margin for maximum returns.", solution: "Never exceed 50% margin utilization, keep 50% buffer." },
  { id: "cm5", title: "No Trading Plan", problem: "Strategy has rules but no operational plan.", solution: "Document everything in SRD + SDD before testing." },
  { id: "cm6", title: "Incomplete Exit Strategy", problem: "Only defining entry, not exits.", solution: "Three exits required: target, stop loss, time exit." },
  { id: "cm7", title: "Chasing Performance", problem: "Modifying strategy based on recent losses.", solution: "Wait for 30-trade statistical sample before changes." },
];
