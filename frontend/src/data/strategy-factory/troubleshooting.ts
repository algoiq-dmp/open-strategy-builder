export type TroubleshootingSeverity = "critical" | "high" | "medium" | "low";

export type TroubleshootingCategory =
  | "Backtest Accuracy"
  | "Compilation & Build"
  | "Optimization"
  | "Paper Trading"
  | "API & Integration"
  | "Deployment"
  | "Data & Market Data"
  | "Indicators & Calculations"
  | "Portfolio & Risk"
  | "System & Performance"
  | "Authentication & Security"
  | "Reporting & Exports"
  | "Version Control"
  | "Broker Connectivity";

export interface TroubleshootingGuide {
  id: string;
  title: string;
  symptoms: string[];
  rootCause: string;
  diagnosis: string[];
  resolution: string[];
  prevention: string;
  severity: TroubleshootingSeverity;
  category: TroubleshootingCategory;
}

export const troubleshootingGuides: TroubleshootingGuide[] = [
  // ===== BACKTEST ACCURACY =====
  {
    id: "ts-001",
    title: "Backtest Results Do Not Match Live Performance",
    symptoms: [
      "Live P&L is consistently 20-40% lower than backtest projections",
      "Win rate in live trading is significantly below backtest win rate",
      "Average win/loss ratios differ by more than 30% between backtest and live",
      "Maximum drawdown in live trading exceeds backtest maximum by 2x or more",
      "Trade frequency in live is lower than backtest indicated",
    ],
    rootCause:
      "Multiple potential causes: look-ahead bias in indicator calculations, survivorship bias in historical data, unrealistic fill assumptions (ignoring bid-ask spread and market impact), or overfitting to historical noise rather than signal.",
    diagnosis: [
      "Run the Bias Detection report from the backtest results page — this checks for look-ahead violations in each indicator calculation timestamp",
      "Compare the fill price distribution in backtest vs. live: if backtest fills consistently occur at favorable prices (mid or better), the fill model is too optimistic",
      "Check whether the backtest used survivorship-free (point-in-time) index constituents via Data Settings → Historical Data → Index Composition",
      "Run a walk-forward analysis on the same strategy — if out-of-sample periods show significantly degraded performance, the strategy is overfit",
      "Export the trade-by-trade log for both backtest and live, then run the Discrepancy Analyzer (Tools → Analysis → Backtest-Live Diff) to identify specific divergence points",
    ],
    resolution: [
      "Enable strict look-ahead prevention in Backtest Settings → Data Integrity → Prevent Look-Ahead Bias (this delays indicator data availability by one bar)",
      "Switch historical data source to survivorship-free mode: Data Settings → Historical Data → Use Point-in-Time Constituents",
      "Reconfigure the fill model: Backtest Settings → Fill Simulation → Use Bid/Ask Spread Model (set spread percentage based on instrument liquidity tier)",
      "Add slippage modeling: set Slippage Mode to 'Liquidity-Aware' and configure impact cost tiers based on order size vs. average daily volume",
      "Re-optimize the strategy using walk-forward analysis with minimum 30 trades per window and Deflated Sharpe Ratio as the objective function to filter out overfit solutions",
    ],
    prevention:
      "Always run walk-forward validation before approving a strategy for live deployment. Configure the pre-deployment checklist in Admin → Deployment Policies to require minimum 100 backtest trades and Sharpe Ratio stability across walk-forward windows.",
    severity: "critical",
    category: "Backtest Accuracy",
  },
  {
    id: "ts-002",
    title: "Missing Historical Data Causes Backtest Gaps",
    symptoms: [
      "Backtest results show 'NO DATA' periods in equity curve",
      "Strategy skips multiple consecutive trading days with status 'DATA_UNAVAILABLE'",
      "Backtest summary report shows data coverage less than 95%",
      "Warning banner: 'Incomplete historical data for requested date range'",
      "Specific expiry series or strike prices return empty option chains",
    ],
    rootCause:
      "The requested historical data range extends beyond the available data window for the selected data resolution, underlying, or option expiry. Some instruments have limited historical coverage, especially for tick data or far-OTM options.",
    diagnosis: [
      "Check the Data Coverage Matrix: Admin → Data Management → Coverage Report — this shows date ranges available per instrument, resolution, and data type",
      "Review the backtest log for DATA_UNAVAILABLE events — each event includes the timestamp and reason (missing underlying price, missing option chain, missing Greeks)",
      "Verify that the requested tick data range is within the platform's tick data retention window (default 2 years for tick, 10 years for 1-minute)",
      "Check whether the specific expiry series exists in the historical option chain data via Data Browser → Option Chains → select expiry and check date range",
      "Run the Data Gap Analyzer (Tools → Data → Gap Analysis) which identifies contiguous missing periods and provides estimated data acquisition timelines",
    ],
    resolution: [
      "Narrow the backtest date range to match available data coverage — use the Coverage Matrix to identify valid start and end dates",
      "Switch to a coarser data resolution: if tick data is unavailable, use 1-minute resolution which has longer historical coverage",
      "For missing option chain data for specific strikes/expiries, enable Data Fallback → IV Surface Interpolation which estimates missing option prices from the volatility surface",
      "Request historical data backfill via Admin → Data Management → Request Backfill (available for Enterprise tier; processing time 24-72 hours)",
      "Adjust the strategy to avoid the instruments or date ranges with insufficient coverage — use the Data Availability filter in strategy configuration",
    ],
    prevention:
      "Before configuring a backtest, always check the Data Coverage Matrix for the target instruments and date range. Set up automatic data health monitoring alerts in Admin → Data Management → Alert Rules for when coverage drops below 98%.",
    severity: "high",
    category: "Data & Market Data",
  },
  {
    id: "ts-003",
    title: "Look-Ahead Bias Detected in Backtest",
    symptoms: [
      "Automatic bias detection flags 'LOOK_AHEAD_VIOLATION' warnings in backtest report",
      "Strategy appears to trade at prices that were not yet available at entry time",
      "Win rate is unrealistically high (>80%) for the strategy family",
      "Indicator values at entry time do not match when recomputed with only prior-bar data",
      "Equity curve shows profitable trades on events (earnings, news) before the event timestamp",
    ],
    rootCause:
      "One or more indicators or data references in the strategy rules use future information that would not have been available at the time of the trading decision. Common sources: using closing price of the current bar for entry on that same bar, referencing indicator values computed with the current bar's data before the bar completes, or using adjusted/split-corrected data that incorporates later corporate actions.",
    diagnosis: [
      "Review the Bias Detection Report (Backtest Results → Diagnostics → Bias Analysis) — it lists each violation with the rule, indicator, bar timestamp, and look-ahead offset",
      "Check each flagged indicator's computation window: an SMA(20) using the current bar's close for same-bar entry is a look-ahead violation; the SMA should use closes from bars [t-20, t-1] for an entry at bar t",
      "For event-based entries, verify that the event timestamp precedes the entry timestamp — the Bias Analyzer checks event publication time vs. trade time",
      "Run the Replay Validator (Tools → Validation → Replay Backtest) which recomputes all indicator values using only data available at each bar boundary and compares to original backtest values",
      "Inspect the strategy's decision tree visually: any condition node referencing 'current bar close' or 'current bar indicator' for same-bar entry should use 'previous bar close' or offset=1",
    ],
    resolution: [
      "Modify all indicator references in entry/exit rules to use bar offset: set Data Offset to 1 for entry rules (use prior bar's values for current bar decisions)",
      "In the Indicator Configuration panel, enable 'Strict Look-Ahead Prevention' which automatically adjusts computation windows to exclude the current incomplete bar",
      "For event-based strategies, add a minimum delay of 1 bar (or configurable seconds) after event timestamp before entry evaluation",
      "Rebuild the strategy using the 'Bias-Safe Template' which pre-configures all indicators with offset=1 and validates data availability timestamps",
      "Re-run the backtest with Bias Prevention Mode: Backtest Settings → Data Integrity → Prevent Look-Ahead Bias (Strict) — this mode will error on any violation rather than warning",
    ],
    prevention:
      "Enable 'Strict Look-Ahead Prevention' as a default in your workspace settings (Admin → Workspace → Defaults). All new strategies will auto-configure indicators with proper bar offsets. Include look-ahead checks in your pre-deployment validation checklist.",
    severity: "critical",
    category: "Backtest Accuracy",
  },

  // ===== COMPILATION & BUILD =====
  {
    id: "ts-004",
    title: "Strategy Compilation Fails with Validation Errors",
    symptoms: [
      "Compiler returns 'VALIDATION_FAILED' status with error count > 0",
      "Build output shows missing required fields despite fields appearing to be filled",
      "Decision tree compilation error: 'Circular reference detected in rule graph'",
      "Leg configuration treated as incomplete even though all leg fields are populated",
      "State machine generation fails with 'Unreachable state' or 'Missing transition' errors",
    ],
    rootCause:
      "The strategy architecture contains validation errors at the compiler level — these differ from the builder's step-level validations. Common causes: incomplete nested objects (e.g., adjustment config missing target leg IDs), contradictory rules (entry and exit conditions that can never both be satisfied), or type mismatches between builder UI values and compiler-expected enums.",
    diagnosis: [
      "Review the full compiler error log in Execution Portal → click the failed compilation → View Errors. Each error includes the source module, field path (dot-notation), and error code",
      "Run the architecture validator independently: POST /api/compiler/validate with the strategy JSON — this returns field-level validation without attempting full compilation",
      "Check that all dropdown/enum values match canonical types defined in the StopType, PositionUnit, and AdjustmentTarget enums (see Strategy Types Reference)",
      "Verify adjustment rules reference valid leg IDs — use the Leg ID Cross-Reference tool (Builder → Tools → Validate Leg References)",
      "For circular reference errors, export the rule tree as JSON and inspect for rules that reference themselves or form reference loops (e.g., Rule A → triggers Rule B → triggers Rule A)",
    ],
    resolution: [
      "Fix each error in priority order (errors block compilation; warnings do not). Start with FIELD_REQUIRED errors — ensure all nested required fields are populated",
      "For type mismatch errors, convert field values to match the canonical enum using the builder's dropdown (do not manually type enum values)",
      "Resolve circular references by breaking the loop: insert a terminal condition or a counter limit that prevents infinite recursive triggering",
      "For missing target leg IDs in adjustment configs, open each adjustment rule in the Adjustments step, use the TargetSelector to assign targets for strike/hedge/exit configurations",
      "After fixes, run Validate (Builder toolbar → Validate Strategy) before recompiling to catch remaining issues at the step level first",
    ],
    prevention:
      "Enable Auto-Validation in Builder Settings — this runs incremental validation on each field change. Use the pre-compilation checklist: run Validate Strategy, check Leg ID References, and review the decision tree for circular references before clicking Compile.",
    severity: "high",
    category: "Compilation & Build",
  },
  {
    id: "ts-005",
    title: "Compiler Generates Incorrect ExecutionObject Logic",
    symptoms: [
      "Compiled strategy behaves differently than configured in the builder",
      "Entry conditions trigger on wrong indicator thresholds in execution",
      "Position sizing in ExecutionObject uses different method than configured",
      "Adjustment rules execute in wrong priority order",
      "Exit conditions fire prematurely or fail to fire at all in paper trading",
    ],
    rootCause:
      "Discrepancy between the builder's visual representation and the compiled execution logic due to a compiler transformation bug, ambiguous rule configuration that the compiler interprets differently, or stale cached compilation artifacts.",
    diagnosis: [
      "Export both the strategy JSON (Builder → Export → Strategy JSON) and the compiled ExecutionObject (Execution Portal → Download strategyDNA)",
      "Diff the two JSON files focusing on the rule tree, leg configuration, and risk model sections — use the Strategy Diff tool (Tools → Analysis → Architecture Diff)",
      "Check the compiler version — verify it matches the latest deployed version (Admin → System → Compiler Version). Outdated compilers may have fixed bugs in newer versions",
      "Run the Execution Simulator (Tools → Simulation → Dry Run) which takes the ExecutionObject and runs a single-bar simulation to verify logic output",
      "Review the compiler transformation log: in Execution Portal, expand the compilation entry and enable 'Show Transformation Steps' to see how each builder node was transformed",
    ],
    resolution: [
      "Clear the compiler cache: Admin → System → Compiler → Clear Cache, then recompile the strategy",
      "If using an older compiler version, update to latest via Admin → System → Compiler → Update",
      "For ambiguous rule configurations, simplify: extract complex multi-condition rules into separate named rules with explicit operator precedence",
      "If the diff reveals a compiler bug, export the strategy JSON and submit via Support → Report Compiler Bug with the diff output attached",
      "As a temporary workaround, adjust the builder configuration to match the desired execution behavior (even if the builder UI appears redundant) and document the workaround",
    ],
    prevention:
      "Always run the Execution Simulator on compiled strategies before deploying to paper trading. Maintain a regression test suite of known-good strategy configurations that you compile and verify after compiler updates.",
    severity: "critical",
    category: "Compilation & Build",
  },

  // ===== OPTIMIZATION =====
  {
    id: "ts-006",
    title: "Optimization Results Show Significant Overfitting",
    symptoms: [
      "In-sample Sharpe Ratio exceeds 3.0 but out-of-sample Sharpe Ratio is below 0.5",
      "Walk-forward equity curve shows sharp decline in out-of-sample windows",
      "Optimizer selects extreme parameter values (e.g., lookback=2 or lookback=500)",
      "Parameter stability score below 0.3 (parameters vary wildly across walk-forward windows)",
      "Equity curve shows perfect stair-step pattern in-sample but random walk out-of-sample",
    ],
    rootCause:
      "The optimizer has fitted parameters to historical noise rather than genuine market patterns. This is common when: too few trades in the optimization window, too many parameters relative to data points, no complexity penalty in the objective function, or optimization on a single contiguous period without walk-forward validation.",
    diagnosis: [
      "Check the Walk-Forward Analysis report: if out-of-sample performance deviates >30% from in-sample, overfitting is confirmed",
      "Review the Parameter Stability chart — parameters with high standard deviation across windows (>50% of mean) indicate the optimizer is chasing noise",
      "Calculate the degrees-of-freedom ratio: number of trades / number of optimized parameters. If ratio < 10, the optimization is underpowered",
      "Run the Deflated Sharpe Ratio (DSR) test: if DSR < 0.5, the observed Sharpe Ratio is not statistically significant after accounting for multiple testing",
      "Generate the Parameter Surface plot (3D visualization) — a smooth surface indicates a robust optimum; a jagged surface with multiple sharp peaks indicates noise-fitting",
    ],
    resolution: [
      "Switch from single-period optimization to walk-forward analysis with rolling windows (minimum 3 windows for validation)",
      "Reduce the number of optimized parameters: identify parameters with low sensitivity (<5% impact on objective) and fix them at reasonable defaults",
      "Increase the minimum trade count per window to at least 30 trades — merge adjacent windows if individual windows have insufficient trades",
      "Use the Deflated Sharpe Ratio (DSR) as the objective function instead of raw Sharpe Ratio to penalize strategies that are likely the result of data mining",
      "Add a complexity penalty (AIC or BIC) to the objective function to discourage over-parameterized solutions",
    ],
    prevention:
      "Design strategies with a small, well-motivated parameter set (3-7 parameters). Always use walk-forward analysis for optimization. Set minimum trade thresholds (30+ trades per window). Use DSR as the optimization objective by default in workspace settings.",
    severity: "critical",
    category: "Optimization",
  },
  {
    id: "ts-007",
    title: "Genetic Algorithm Optimization Converges Prematurely",
    symptoms: [
      "GA terminates after fewer than 10 generations with 'CONVERGED' status",
      "All individuals in the final population have nearly identical parameter values",
      "Fitness score plateaus early and does not improve despite many remaining generations configured",
      "Population diversity metric drops below 0.05 early in the run",
      "Best solution from GA is significantly worse than known-good manual parameters",
    ],
    rootCause:
      "Premature convergence occurs when the population loses genetic diversity too quickly, causing the algorithm to get trapped in a local optimum. Causes include: population size too small, mutation rate too low, selection pressure too high (elitism keeps too many top individuals), or the parameter space has a deceptive fitness landscape.",
    diagnosis: [
      "Review the GA Diagnostics report (Optimization Results → Diagnostics → GA Analysis) — check population diversity, mutation effectiveness, and selection pressure metrics",
      "Plot the fitness-by-generation curve: if fitness plateaus while diversity is near zero, premature convergence is confirmed",
      "Check initial population distribution: if all individuals were seeded in a narrow parameter range, the search space was artificially constrained",
      "Examine the parameter sensitivity of converged values: run a local grid search around the GA solution to check if nearby parameter values produce better results",
      "Increase tournament size or crossover probability in the GA config and observe if a re-run reaches a different (possibly better) optimum",
    ],
    resolution: [
      "Increase population size to at least 100 individuals for parameter spaces with 5+ dimensions",
      "Increase mutation rate to 0.1–0.2 (from default 0.05) and enable adaptive mutation (rate increases when diversity drops below threshold)",
      "Reduce elitism count to 10% of population (keeping top individuals reduces exploration)",
      "Enable Diversity Injection: GA Settings → Advanced → Inject Random Individuals (adds 10% random individuals every 5 generations to maintain diversity)",
      "Run multiple independent GA restarts (5-10 runs) with different random seeds and select the best result across all runs",
    ],
    prevention:
      "Configure GA defaults for your workspace: population=100, mutation=0.15 adaptive, elitism=5, and enable diversity injection. Always run multiple GA restarts and compare results. Use the Parameter Sensitivity Analyzer to verify the robustness of the GA-found optimum.",
    severity: "medium",
    category: "Optimization",
  },
  {
    id: "ts-008",
    title: "Walk-Forward Validation Fails Consistency Checks",
    symptoms: [
      "Walk-forward report flags 'VALIDATION_FAILED' with stability score < 0.4",
      "Optimal parameters differ by more than 50% between consecutive windows",
      "Out-of-sample period shows negative returns while in-sample is profitable",
      "Parameter drift chart shows monotonic trend (parameters steadily increasing or decreasing over time)",
      "Number of trades per window varies by more than 3x across the walk-forward period",
    ],
    rootCause:
      "The strategy's optimal parameters are not stable across time, indicating that the strategy is regime-dependent — it works in some market conditions but fails in others. This is common when the optimization window captures a specific market regime (e.g., trending) that does not persist in subsequent windows.",
    diagnosis: [
      "Review the Walk-Forward Stability report: check Parameter Stability per parameter, Out-of-Sample Performance per window, and Regime Classification per window",
      "Overlay the walk-forward windows on a market regime chart (trending, ranging, high vol, low vol) — check if strategy profitability correlates with specific regimes",
      "Calculate the Regime Robustness score: (profitable windows in each regime / total windows in that regime). If any regime has <40% profitable windows, the strategy is regime-dependent",
      "Run the Parameter Surface Stability test: generate parameter surface plots for three non-overlapping periods and compare the optimum location",
      "Test the strategy with regime-adaptive parameters: add a market regime filter (VIX level, ADX, etc.) that switches parameter sets based on current regime",
    ],
    resolution: [
      "Add a market regime filter to the strategy: create entry conditions that restrict trading to favorable regimes (e.g., only trade when VIX is between 15-25)",
      "Split the strategy into regime-specific variants: one parameter set for trending markets, another for ranging — with a regime detection rule that switches between them",
      "Use a longer walk-forward window (6 months minimum) to capture multiple regime transitions and reduce sensitivity to any single regime",
      "Add regime-adaptive indicators: instead of fixed lookback periods, use volatility-normalized lookbacks that adjust to changing market conditions",
      "If the strategy cannot be made regime-robust, document its regime dependency clearly and restrict deployment to favorable market conditions only",
    ],
    prevention:
      "Always include a regime analysis step in the walk-forward workflow. Use the Regime Classification tool to label historical periods and verify strategy profitability across all major regime types before approving for deployment.",
    severity: "high",
    category: "Optimization",
  },

  // ===== PAPER TRADING =====
  {
    id: "ts-009",
    title: "Paper Trading Fills Differ Significantly from Live Broker Fills",
    symptoms: [
      "Paper trading shows 100% fill rate while live trading has order rejections and partial fills",
      "Paper fill prices consistently better than live fill prices by more than 0.5%",
      "Slippage in live trading is 2-3x higher than paper trading simulation",
      "Orders that fill instantly in paper trading take 5-30 seconds in live",
      "Paper trading does not reflect broker-specific order validation failures",
    ],
    rootCause:
      "The paper trading fill simulation uses a simplified fill model that does not fully replicate the broker's order-routing behavior, liquidity constraints, or exchange-specific order validation rules. Differences in order type handling (market vs. limit), queue position effects, and broker-side risk checks also contribute.",
    diagnosis: [
      "Compare paper fill logs vs. live fill logs for the same strategy on the same day — export both via Execution Portal → Trade Log → Export",
      "Check the Paper Trading Fill Model configuration: Paper Trading Settings → Fill Simulation. Note whether it uses 'Simple' (mid-price fills) or 'Realistic' (bid-ask with queue simulation)",
      "Review any order rejection reasons in the live broker log that do not appear in paper trading — common causes: margin shortfall, position limit breach, OI limit",
      "Test with a simple strategy (single-leg, market order) to isolate whether the discrepancy is strategy-specific or systemic",
      "Check broker-specific order validation rules: some brokers reject certain order types (e.g., IOC for options) or require specific product types — these are not simulated in paper trading",
    ],
    resolution: [
      "Switch Paper Trading Fill Model to 'Realistic' mode: Paper Trading Settings → Fill Simulation → Realistic (Bid-Ask + Queue). This models spread-crossing, queue position, and partial fills",
      "Configure broker-specific order validation in Paper Trading Settings → Broker Simulation → enable 'Apply Broker Validation Rules' and select your live broker from the dropdown",
      "Add a slippage buffer in the strategy's entry rules: set a limit price slightly worse than the signal price to account for real-world execution quality",
      "Enable the Pre-Trade Risk Check simulator in paper trading (Settings → Risk → Simulate Broker Risk Checks) to catch margin and position limit issues before live deployment",
      "Run parallel paper trading on the live broker's own paper trading API (if available) alongside Strategy Factory paper trading to benchmark fill differences",
    ],
    prevention:
      "Always paper trade for a minimum of 2-4 weeks with the Realistic fill model and broker validation rules enabled. Compare paper results against a manual small-size live test before scaling up.",
    severity: "high",
    category: "Paper Trading",
  },
  {
    id: "ts-010",
    title: "Risk Limit Breach During Paper Trading",
    symptoms: [
      "Paper trading automatically paused with status 'RISK_LIMIT_BREACHED'",
      "Alert notification: 'Strategy XYZ exceeded max drawdown limit'",
      "Position size in paper trading exceeds configured max position limit",
      "Daily loss limit triggered after a series of losing trades",
      "Margin utilization exceeds configured warning threshold",
    ],
    rootCause:
      "The strategy's paper trading performance has triggered one or more configured risk limits. This can be due to a genuine strategy underperformance, a misconfiguration of risk limits (thresholds set too tight), or a data anomaly causing false risk calculations.",
    diagnosis: [
      "Review the specific risk limit that was breached in the Alert Detail (click the alert notification → View Details) — note the limit type, configured threshold, and actual value",
      "Check the paper trading P&L chart: is the loss due to a genuine losing streak or a single anomalous trade (e.g., entry price data spike)?",
      "Verify the risk limit configuration in Strategy Settings → Risk Limits: confirm the threshold value, calculation method (e.g., drawdown from peak vs. absolute), and lookback window",
      "Check the Position Size log: if position size exceeded the limit, review the sizing calculation chain (signal → position sizing method → lot calculation → broker API request) to identify where the override occurred",
      "Review the margin utilization calculation: Admin → Risk → Margin Calculator → input the current positions to verify the system's margin calculation matches manual computation",
    ],
    resolution: [
      "If the breach is due to genuine strategy losses: investigate the losing trades individually — are they consistent with the strategy's expected loss profile? If so, decide whether to continue, adjust parameters, or stop the strategy",
      "If risk limits are too tight: adjust thresholds in Strategy Settings → Risk Limits. Recommended minimum: max drawdown 20%, daily loss 5% for aggressive strategies; 10% / 2% for conservative",
      "If a data anomaly caused false calculation: recalculate the affected period's P&L manually, correct the data if needed (Admin → Data Management → Correct Anomaly), and resume paper trading",
      "Reset the paper trading session: Execution Portal → paper trading instance → Actions → Reset Session (this restarts P&L tracking from zero while preserving trade history)",
      "For recurring risk breaches on strategies that should be profitable: re-run backtest with the exact same parameters and data range to identify if the issue is specific to the current market regime",
    ],
    prevention:
      "Configure graduated risk limits: Warning at 60% of limit, Alert at 80%, Auto-Pause at 100%. Set up a circuit breaker on portfolio-level drawdown as a safety net. Review risk limit thresholds quarterly based on strategy performance characteristics.",
    severity: "high",
    category: "Paper Trading",
  },

  // ===== API & INTEGRATION =====
  {
    id: "ts-011",
    title: "API Rate Limiting Errors (HTTP 429)",
    symptoms: [
      "API responses return HTTP 429 'Too Many Requests' with Retry-After header",
      "Automated scripts and CI/CD pipelines fail intermittently with rate limit errors",
      "Dashboard shows 'Rate limit exceeded' toast notifications during bulk operations",
      "X-RateLimit-Remaining header drops to 0 and stays at 0 for extended periods",
      "Backtest submission API calls are rejected even though general API calls succeed",
    ],
    rootCause:
      "Your API usage has exceeded the configured rate limits: 60 requests per minute globally, 10 compilations per minute, and 5 backtest submissions per minute. Rate limits are applied per IP address and reset on a rolling 60-second window.",
    diagnosis: [
      "Check the response headers on a rate-limited request: X-RateLimit-Limit shows your tier's limit, X-RateLimit-Remaining shows remaining capacity, X-RateLimit-Reset shows seconds until reset",
      "Review your API usage patterns: Admin → API → Usage Dashboard shows a timeline of request volume, endpoint distribution, and rate limit utilization percentage",
      "Identify which endpoint is consuming the most quota — the Usage Dashboard breaks down by endpoint and client IP",
      "Check if a script or integration is in a retry loop: failed requests that are immediately retried without backoff consume quota quickly and trigger sustained rate limiting",
      "Verify your current tier's rate limits: Admin → Subscription → API Limits — compare with your usage pattern to determine if a tier upgrade is needed",
    ],
    resolution: [
      "Implement exponential backoff with jitter in your API client: on receiving 429, wait for the Retry-After duration plus a random jitter of 0-2 seconds before retrying",
      "Batch requests where possible: use batch endpoints (POST /api/backtest/batch, POST /api/strategies/bulk-import) instead of individual calls",
      "Reduce polling frequency: instead of polling every second, poll every 5-10 seconds for status endpoints. Use webhooks for asynchronous completion notifications",
      "Request a rate limit increase: Admin → Subscription → Request Limit Increase (Enterprise tier only; standard increase to 600 req/min available)",
      "Spread requests across multiple API keys (if using multiple client applications) — each key has an independent rate limit counter",
    ],
    prevention:
      "Monitor your X-RateLimit-Remaining header in all API clients and slow request rates when remaining capacity drops below 20%. Implement client-side rate limiting in your integration code. Set up webhook notifications for long-running jobs instead of polling.",
    severity: "medium",
    category: "API & Integration",
  },
  {
    id: "ts-012",
    title: "DXCC Integration Fails to Import Knowledge Base Entries",
    symptoms: [
      "DXCC import job shows status 'FAILED' in Integration Dashboard",
      "Partial import: some knowledge base entries imported but others skipped",
      "Error log: 'Schema validation failed for entry ID: KB-XXX'",
      "Imported entries missing content fields (empty body, missing tags)",
      "Duplicate entry detection incorrectly flags new entries as duplicates",
    ],
    rootCause:
      "The knowledge base entries from DXCC do not conform to Strategy Factory's KnowledgeEntry schema. Possible issues: missing required fields (title, content, category), category values that don't match the canonical category enum, or content format incompatible with the rich text renderer.",
    diagnosis: [
      "Review the import job log: Admin → Integrations → DXCC → Import History → click the failed job → View Log. Each error includes the entry ID and validation error",
      "Check the DXCC export format: ensure the export was generated using the 'Strategy Factory Compatible' export template in DXCC, not a custom format",
      "Validate a sample entry against the schema: copy one DXCC entry JSON, POST to /api/knowledge/validate (no auth required for validation endpoint) to see schema errors",
      "Check category mapping: the integration config (Admin → Integrations → DXCC → Settings) defines a category mapping table — verify all DXCC categories are mapped to Strategy Factory categories",
      "For content format issues, check if DXCC entries use Markdown or HTML — Strategy Factory expects Markdown with specific heading conventions (H1 for title, H2 for sections)",
    ],
    resolution: [
      "Correct schema violations in DXCC: add missing required fields, convert categories to match Strategy Factory enum values (STRATEGY, ARCHITECTURE, PATTERN, RULE, LESSON, TEMPLATE, MISTAKE)",
      "Update the category mapping table in Admin → Integrations → DXCC → Settings to cover all DXCC categories",
      "For content format issues, use the Content Transformer: Admin → Integrations → DXCC → Transform Rules → add rules to convert non-conforming content formats to Markdown",
      "Re-export from DXCC using the 'Strategy Factory Compatible' template to ensure correct schema and format",
      "Manually import the failed entries via Admin → Knowledge → Import → paste corrected JSON for individual entries that still fail",
    ],
    prevention:
      "Maintain a synchronization schedule that validates DXCC content format before each import. Set up a pre-import validation step in your integration pipeline using the /api/knowledge/validate endpoint.",
    severity: "medium",
    category: "API & Integration",
  },
  {
    id: "ts-013",
    title: "Vega OMS Deployment Returns Order Routing Failures",
    symptoms: [
      "Strategy deployed to Vega OMS but orders are not reaching the exchange",
      "Vega integration dashboard shows 'ORDER_ROUTING_FAILED' for all orders",
      "ExecutionObject accepted by Vega but order generation step fails",
      "Webhook callback from Vega reports 'Invalid order parameters' for generated orders",
      "Orders appear in Vega OMS with status 'REJECTED' immediately after creation",
    ],
    rootCause:
      "The ExecutionObject generated by Strategy Factory contains order parameters that Vega OMS rejects. Common causes: missing or invalid exchange segment codes, product type mismatches (NRML vs. MIS), unsupported order types for the instrument segment, or quantity not in permitted lot sizes.",
    diagnosis: [
      "Check the Vega integration error log: Admin → Integrations → Vega OMS → Error Log — each order rejection includes the rejection reason code from the exchange/broker",
      "Inspect the order parameters in the deployed ExecutionObject: Execution Portal → select strategy → Deployments → Vega Deployment → View Generated Orders — compare with Vega's order schema",
      "Verify the exchange segment mapping: Admin → Integrations → Vega OMS → Segment Mapping — ensure NSE FO (futures and options), BSE FO, etc. are correctly mapped",
      "Check product type configuration: Vega OMS may require specific product types (NRML for options, MIS for intraday) — verify your strategy's configured product type matches Vega expectations",
      "Test a manual order through Vega OMS with the same parameters to isolate whether the issue is in the order generation or the Vega-broker connection",
    ],
    resolution: [
      "Configure the Exchange Segment Mapping in Admin → Integrations → Vega OMS → Settings to map Strategy Factory instrument types to Vega exchange segment codes",
      "Set the correct product type in strategy configuration: Builder → Risk Rules → Product Type — select the type required by your broker in Vega (NRML for carry-forward, MIS for intraday)",
      "Enable the Pre-Deployment Order Validator: Admin → Integrations → Vega OMS → Settings → Validate Orders Before Submission — this catches parameter issues before sending to Vega",
      "Update the Vega OMS webhook handler to include detailed error forwarding: Vega Admin → Webhooks → configure the error webhook to POST failures back to Strategy Factory's /api/vega/callback endpoint",
      "If orders involve unusual lot sizes, configure Lot Size Override in the strategy's Output step → Advanced → Lot Size Multiplier",
    ],
    prevention:
      "Always test deployment with a single-leg simple strategy first to validate the Vega OMS integration pipeline. Use the Pre-Deployment Order Validator for all strategies. Maintain a test environment that mirrors production Vega OMS configuration.",
    severity: "high",
    category: "API & Integration",
  },

  // ===== DEPLOYMENT =====
  {
    id: "ts-014",
    title: "Strategy Deployment Times Out During Live Activation",
    symptoms: [
      "Deployment progress hangs at 'ACTIVATING' stage for more than 5 minutes",
      "Deployment log shows repeated reconnection attempts to broker API",
      "Error: 'Deployment timeout: strategy did not reach ACTIVE state within 300 seconds'",
      "Execution node status shows 'CONNECTING' but never transitions to 'RUNNING'",
      "Order placement test fails with 'BROKER_UNAVAILABLE' during deployment health check",
    ],
    rootCause:
      "The deployment pipeline is blocked at the activation stage due to broker API connectivity issues, execution node resource constraints, or a deadlock in the strategy's initialization logic (e.g., waiting for an indicator warmup period that requires more historical data than available).",
    diagnosis: [
      "Check the deployment stage log: Execution Portal → Deployments → click the timed-out deployment → Stage Log. Identify which stage (broker_connect, node_assign, strategy_init, health_check) is stuck",
      "Test broker API connectivity independently: Admin → Integrations → Broker Connections → click 'Test Connection' on the target broker",
      "Check execution node status: Admin → System → Execution Nodes → verify the assigned node is online, has sufficient memory/CPU, and is not at its strategy capacity limit",
      "Review the strategy's initialization requirements: does the strategy require a warmup period? If so, check that sufficient historical data is available on the execution node",
      "Check for deadlocks: if the strategy state machine enters a state that requires an external event (e.g., 'waiting for position sync') and the event never arrives, the initialization will hang",
    ],
    resolution: [
      "If broker connectivity is the issue: verify API credentials haven't expired, check IP whitelisting (execution node IP must be whitelisted with the broker), and test from the execution node's network",
      "Increase deployment timeout: Admin → System → Deployment Settings → Timeout → increase from 300s to 600s for strategies with complex initialization",
      "If execution node is at capacity: add more nodes or redistribute strategies. Admin → System → Execution Nodes → click overloaded node → Balance Load",
      "For warmup-related timeouts: reduce the warmup period in strategy configuration or preload historical data onto the execution node before deployment",
      "Force-stop the stuck deployment: Execution Portal → Deployments → Actions → Force Stop, then resolve the root cause and redeploy",
    ],
    prevention:
      "Run the Pre-Deployment Health Check (Execution Portal → strategy → Pre-Deploy Check) which tests broker connectivity, node capacity, and data availability before attempting live deployment. Configure deployment timeout based on strategy complexity.",
    severity: "critical",
    category: "Deployment",
  },
  {
    id: "ts-015",
    title: "Version Conflict During Strategy Deployment",
    symptoms: [
      "Deployment blocked with error: 'Version conflict: strategy modified since last compilation'",
      "ExecutionObject version hash does not match current strategy version",
      "Deployment log: 'Compiled version (v2.3.1) is outdated. Current strategy version: v2.4.0'",
      "Strategy was edited while a deployment was in progress",
      "Multiple team members made conflicting edits to the same strategy",
    ],
    rootCause:
      "The strategy was modified (by you or another team member) after the ExecutionObject was compiled. The deployment pipeline enforces strict version matching to prevent deploying stale or inconsistent execution logic that doesn't reflect the latest strategy configuration.",
    diagnosis: [
      "Compare the compiled ExecutionObject version hash with the current strategy version: Execution Portal → strategy → Versions tab shows all versions with timestamps",
      "Check the strategy's modification history: Execution Portal → strategy → Audit Log — identify who made changes and what was changed after the last compilation",
      "Verify the deployment target: ensure you are deploying the correct ExecutionObject (from the strategy's current version) and not an older compiled artifact",
      "Review the strategy version tree: if the strategy has branches, confirm which branch is set as the default/deployment branch",
      "Check if any automated process (CI/CD pipeline, scheduled optimization) modified the strategy concurrently",
    ],
    resolution: [
      "Recompile the strategy from the latest version: Builder → open the strategy → Outputs step → Compile Strategy. This generates a new ExecutionObject matching the current version",
      "If changes made by another team member should not be deployed: revert to the previous version (Versions tab → select older version → Restore), then recompile",
      "For conflicting team edits: use the Merge tool (Versions tab → select two versions → Compare & Merge) to resolve conflicts and create a unified version before recompiling",
      "Lock the strategy during deployment: Strategy Settings → Deployment → enable 'Lock strategy during deployment' to prevent edits while deployment is in progress",
      "Update your deployment workflow: always compile immediately before deploying, and use the 'Compile & Deploy' combined action instead of separate compile and deploy steps",
    ],
    prevention:
      "Adopt a deployment workflow: Compile → Lock Strategy → Deploy → Unlock. Use the 'Compile & Deploy' combined action. Configure workspace policies to require explicit confirmation before editing strategies that have active deployments.",
    severity: "high",
    category: "Version Control",
  },

  // ===== DATA & MARKET DATA =====
  {
    id: "ts-016",
    title: "Indicator Calculation Returns Incorrect or NaN Values",
    symptoms: [
      "Indicator output shows 'NaN' or 'Infinity' on the chart and in rule evaluations",
      "Moving average values are flat (unchanging) for extended periods",
      "Oscillator values exceed their theoretical range (e.g., RSI > 100 or RSI < 0)",
      "Indicator values differ by >5% from known reference values (TradingView, broker platform)",
      "Custom indicator formula returns 'EVALUATION_ERROR' in the indicator debug panel",
    ],
    rootCause:
      "Indicator calculations are producing invalid outputs due to: insufficient data for the lookback period (NaN from division by zero), incorrect price source selection (e.g., using close price when indicator expects OHLC4), parameter values outside valid ranges (period=0), or data gaps causing rolling window functions to fail.",
    diagnosis: [
      "Open the Indicator Debugger: Builder → Indicators → select the indicator → click Debug. This shows the calculation steps, input data, and intermediate values",
      "Check the data window size: the indicator's lookback period requires N bars of data. If available bars < N, indicator returns NaN. Verify sufficient preload data in Data Settings",
      "Verify the price source: in Indicator Configuration, check which price field is selected (Open, High, Low, Close, OHLC4, VWAP) — mismatch can cause unexpected values",
      "Check for data gaps: run the Data Gap Analyzer on the date range. Gaps in the underlying price data cause rolling window functions to reset, producing flat or discontinuous indicator values",
      "For custom indicators, test the formula in the Formula Sandbox (Tools → Indicators → Formula Sandbox) with synthetic data to isolate formula errors",
    ],
    resolution: [
      "Increase the data preload window: Data Settings → Preload Bars → increase to at least indicator_period × 3 (e.g., for SMA(200), preload 600 bars)",
      "Correct the price source: in Indicator Configuration, select the appropriate price field. For standard indicators, use 'Close'. For OHLC-based indicators (Bollinger Bands, ATR), use the expected field",
      "Fill data gaps using interpolation: Data Settings → Gap Handling → Linear Interpolation for gaps ≤ 5 bars, or request historical data backfill for larger gaps",
      "For NaN from division by zero: add a guard condition in the formula (e.g., `denominator == 0 ? previous_value : numerator / denominator`)",
      "Validate indicator values against a reference source (TradingView, Yahoo Finance) for the same instrument and parameters — if persistent discrepancy, submit a bug report with the comparison data",
    ],
    prevention:
      "Always configure the data preload window to at least 3x the maximum indicator lookback period. Use the Indicator Validation tool (Tools → Indicators → Validate) to check all strategy indicators against a reference data source before backtesting.",
    severity: "medium",
    category: "Indicators & Calculations",
  },
  {
    id: "ts-017",
    title: "Greeks Computation Returns Anomalous Values",
    symptoms: [
      "Delta values exceed 1.0 or are negative for call options",
      "Theta values are positive for long option positions (should be negative)",
      "Gamma values spike to unrealistic levels near expiry",
      "Vega values are zero or negative for all strikes",
      "IV calculation fails with 'CALCULATION_ERROR' for far-OTM or deep-ITM options",
    ],
    rootCause:
      "Options Greeks computation requires accurate inputs: underlying price, strike price, time to expiry (in years), risk-free rate, implied volatility, and dividend yield. Errors in any of these inputs propagate to all Greeks. Common issues: incorrect day-count convention for time to expiry, stale or zero risk-free rate, negative implied volatility from a failed IV surface fit, or missing dividend adjustment.",
    diagnosis: [
      "Check the Greeks computation inputs: Admin → System → Greeks Engine → Input Diagnostics — this shows the exact parameter values used for each computation",
      "Verify the time-to-expiry calculation: day-count convention should be calendar days / 365. Check Admin → System → Greeks Engine → Day Count Convention — ensure it matches your market (Indian markets use 365, US uses 365 or 252)",
      "Inspect the IV surface: Tools → Analytics → IV Surface — a jagged, discontinuous surface indicates missing or stale option data leading to interpolation failures",
      "Check the risk-free rate configuration: Admin → System → Greeks Engine → Risk-Free Rate — should be updated regularly (current Indian 10-year G-Sec yield ~7%). A zero or stale value produces incorrect Greeks",
      "For near-expiry anomalies: Greeks become numerically unstable when time to expiry < 1 day. Check if the strategy is trading options with < 1 DTE",
    ],
    resolution: [
      "Update the risk-free rate: Admin → System → Greeks Engine → Risk-Free Rate → Update (use current benchmark yield for your market)",
      "Correct the day-count convention: Admin → System → Greeks Engine → Day Count Convention → set to Calendar/365 for Indian markets",
      "Rebuild the IV surface: Admin → Data → Option Chains → Actions → Rebuild IV Surface — this recalculates implied volatilities for all strikes and expiries using the latest market data",
      "Apply a minimum time-to-expiry threshold in strategy configuration: Builder → Risk Rules → Advanced → Min DTE — set to 2 to avoid unstable Greeks near expiry",
      "Enable dividend adjustment: Admin → System → Greeks Engine → Dividends → enable 'Adjust for dividends' and ensure dividend data is up to date for the underlying",
    ],
    prevention:
      "Schedule automatic updates: risk-free rate updated weekly, IV surface rebuilt daily after market close, dividend data synced before earnings seasons. Configure alerts for Greeks anomalies (Admin → Monitoring → Greeks Alerts).",
    severity: "high",
    category: "Indicators & Calculations",
  },
  {
    id: "ts-018",
    title: "Real-Time Market Data Feed Interruption",
    symptoms: [
      "Live strategy enters 'DATA_FEED_DOWN' state",
      "Dashboard shows 'Market data connection lost' warning banner",
      "Option chain data not updating — bid/ask stuck at same values for > 60 seconds",
      "Execution engine pauses all active strategies with 'NO_MARKET_DATA' status",
      "WebSocket connection status indicator shows red/disconnected",
    ],
    rootCause:
      "The market data feed from the exchange or data provider has been interrupted. Causes: exchange-side outage (NSE/BSE downtime), network connectivity issues between Strategy Factory and the data provider, data provider API rate limiting, or the WebSocket connection being silently dropped without automatic reconnection.",
    diagnosis: [
      "Check the Data Feed Status dashboard: Admin → Data Management → Feed Status — shows connection state for each data source (NSE Cash, NSE FO, BSE, MCX) and last data timestamp",
      "Verify if the issue is exchange-wide: check NSE/BSE status pages. During market holidays or exchange circuit breaks, data feeds will be intentionally silent",
      "Check the WebSocket connection log: Admin → System → Logs → Data Feed Logs — filter for DISCONNECT events to identify when and why the connection dropped",
      "Verify network connectivity from the execution node: Admin → System → Execution Nodes → select node → Network Diagnostics → run connectivity test to data provider endpoints",
      "Check data provider API status: if using a third-party provider, verify their status page for ongoing incidents",
    ],
    resolution: [
      "If during market hours and not an exchange outage: restart the data feed service (Admin → Data Management → Feed Status → Actions → Restart Feed)",
      "Switch to a backup data provider: Admin → Data Management → Providers → activate the backup provider (requires pre-configuration of a secondary data source)",
      "If the execution node has network issues: redeploy affected strategies to a different execution node in another availability zone (Admin → System → Execution Nodes → Migrate Strategies)",
      "Enable the offline safety mode: strategies will hold positions and defer new orders until data feed is restored (this should be the default behavior)",
      "After feed restoration: verify data continuity — check for gaps (Admin → Data Management → Gap Analysis → Run for the affected period). Fill gaps if needed",
    ],
    prevention:
      "Configure a secondary data provider for failover (Admin → Data Management → Providers → Add Backup). Set up data feed monitoring alerts (Admin → Monitoring → Alert Rules → Data Feed Down). Test failover monthly.",
    severity: "critical",
    category: "Data & Market Data",
  },

  // ===== PORTFOLIO & RISK =====
  {
    id: "ts-019",
    title: "Portfolio Allocation Fails Due to Margin Constraints",
    symptoms: [
      "Portfolio rebalance fails with 'INSUFFICIENT_MARGIN' error",
      "Not all strategies in the portfolio are allocated their target weight",
      "Allocation report shows some strategies at 0% despite target weight > 0%",
      "Margin utilization spikes above 100% during rebalance",
      "Error log: 'Cannot allocate Strategy X: requires ₹Y margin but only ₹Z available'",
    ],
    rootCause:
      "The total required margin for all target strategy allocations exceeds the available portfolio capital. This can happen when multiple strategies require margin simultaneously (during rebalance), margin requirements increase due to higher volatility, or the portfolio's net liquidation value has decreased due to recent losses.",
    diagnosis: [
      "Check the Portfolio Margin Report: Portfolio → Risk → Margin Analysis — shows per-strategy margin required, available capital, and utilization percentage",
      "Review individual strategy margin requirements: Execution Portal → each strategy → Risk → Margin Required. Note if any strategy's margin has increased significantly from its backtest average",
      "Check the rebalance plan: Portfolio → Actions → View Rebalance Plan — this shows the target vs. current allocation and the margin impact of each delta adjustment",
      "Inspect recent P&L: if portfolio value has decreased, available margin shrinks proportionally, potentially pushing previously-feasible allocations out of reach",
      "Verify margin calculation parameters: Admin → Risk → Margin Settings — check that the correct margin framework (SPAN, portfolio-based, or broker-specific) is active and parameters are current",
    ],
    resolution: [
      "Reduce strategy allocation targets to fit within available margin: Portfolio → Edit → Allocation — lower target weights for high-margin strategies",
      "Enable staggered rebalancing: Portfolio → Settings → Rebalancing → Staggered Mode — this executes allocations sequentially with each step using only the margin freed by the previous step",
      "Increase portfolio capital: either add funds or reduce the number of active strategies to concentrate capital on the highest-performing allocation",
      "Switch margin model: if using SPAN which may overestimate margin, test with broker-reported margin (Admin → Risk → Margin Settings → Use Broker-Reported Margin)",
      "Set margin buffer: Portfolio → Settings → Risk → Margin Buffer — allocate only 80% of available margin, keeping 20% as buffer for volatility-driven margin increases",
    ],
    prevention:
      "Configure a margin buffer of 15-20% in portfolio settings. Set up a margin utilization alert at 75% to provide lead time before allocation failures occur. Run a margin stress test (Portfolio → Risk → Stress Test) before each rebalance.",
    severity: "high",
    category: "Portfolio & Risk",
  },
  {
    id: "ts-020",
    title: "Multi-Leg Strategy Correlation Errors Cause Unexpected P&L",
    symptoms: [
      "P&L shows sudden large moves that are not explained by underlying price movement",
      "Risk metrics (VaR, Expected Shortfall) underestimate realized losses",
      "Portfolio-level Greeks aggregation shows net Delta near zero but P&L changes significantly",
      "Correlation matrix shows unexpected relationships (two supposedly independent legs are highly correlated)",
      "Backtest P&L attribution shows one leg dominating P&L while others contribute near-zero",
    ],
    rootCause:
      "Correlation between legs in a multi-leg strategy is not being properly accounted for. In options strategies, legs on the same underlying are inherently correlated through the underlying price. Across different underlyings, sector or macro correlations can create unexpected dependencies. Incorrect correlation assumptions lead to misestimated risk and P&L attribution errors.",
    diagnosis: [
      "Run the Leg Correlation Analysis: Strategy → Analysis → Leg Correlation — generates a correlation matrix and scatter plots of per-leg P&L contributions",
      "Check P&L attribution by leg: Execution Portal → strategy → Performance → P&L Attribution — identifies which legs are contributing to P&L and whether contributions are consistent with the strategy design",
      "Compare realized correlation vs. assumed correlation: Portfolio → Risk → Correlation Analysis → Realized vs. Expected — flags legs with correlation deviation > 0.3 from design assumptions",
      "Analyze Greeks decomposition: check how each leg contributes to net Delta, Gamma, Theta. A leg with high Gamma that is not offset can cause large unexpected P&L on volatile days",
      "Review the strategy's correlation assumptions in Builder → Risk Rules → Correlation Settings — verify that the assumed correlation values match realized values",
    ],
    resolution: [
      "Update correlation assumptions in strategy configuration to match realized correlations from the Leg Correlation Analysis report",
      "Add a correlation hedge: if two legs show unexpected high correlation, add an offsetting leg or adjust position sizing to account for the correlation amplification",
      "Enable Dynamic Correlation Adjustment: Strategy Settings → Risk → Correlation → Auto-Update (updates correlation matrix weekly based on rolling 90-day data)",
      "Set per-leg position limits: even if the strategy design assumes uncorrelated legs, set max notional per leg as a safety constraint on unintended concentration",
      "Add correlation stress scenarios to the strategy's risk model: Builder → Risk Rules → Stress Tests → Correlation Shock (e.g., all correlations → 1.0)",
    ],
    prevention:
      "Always run Leg Correlation Analysis before deploying multi-leg strategies. Review correlation assumptions quarterly. Use the Correlation Stress Test to model worst-case correlation scenarios. Configure P&L attribution monitoring to alert when leg contributions deviate from expectations.",
    severity: "medium",
    category: "Portfolio & Risk",
  },

  // ===== SYSTEM & PERFORMANCE =====
  {
    id: "ts-021",
    title: "System Memory Exhaustion During Large Backtests",
    symptoms: [
      "Backtest job fails with 'OUT_OF_MEMORY' error",
      "System monitoring shows RAM usage exceeding 90% during backtest",
      "Backtest progress bar stalls and never completes",
      "Browser tab or application becomes unresponsive during backtest",
      "Error log: 'JavaScript heap out of memory' or 'Cannot allocate memory'",
    ],
    rootCause:
      "The backtest job requires more memory than available on the execution node. Common causes: tick-level backtest on a long date range (1 year of tick data can be 50+ GB), multi-leg strategies with complex indicator calculations, or running multiple concurrent backtests on a single node without adequate memory headroom.",
    diagnosis: [
      "Check the backtest job's memory profile: Admin → System → Jobs → click the failed job → Resource Usage — shows peak memory, average memory, and memory consumption over time",
      "Estimate memory requirement: number_of_bars × (number_of_legs × 200 bytes + number_of_indicators × 500 bytes + state_machine_overhead). For 1 year of 1-minute data (~100,000 bars) × 4 legs ~= 80 MB base. Tick data: ~1.5 million ticks/day × 250 trading days = massive",
      "Check concurrent job count: Admin → System → Jobs → Running — if multiple backtests are running on the same node, they compete for memory",
      "Review the data resolution: tick-level backtests consume 100-500x more memory than 1-minute. Verify that tick resolution is necessary for this strategy",
      "Check the node's memory allocation: Admin → System → Execution Nodes → select node → Resources — verify allocated memory vs. physical memory",
    ],
    resolution: [
      "Reduce data resolution: switch from tick to 1-minute or 5-minute for initial testing. Reserve tick-level backtests for final validation only",
      "Shorten the backtest date range: instead of 5 years, test on the most recent 1-2 years with a separate validation on a different contiguous period",
      "Reduce the data preload window: Data Settings → Preload Bars → set to exactly what indicators need (period × 1.5) rather than a generous buffer",
      "Increase execution node memory: Admin → System → Execution Nodes → select node → Resources → increase memory allocation (requires node restart)",
      "Enable chunked backtesting: Backtest Settings → Advanced → Chunked Mode — splits the date range into time-based chunks, processes them sequentially, and stitches results",
    ],
    prevention:
      "Configure Backtest Memory Limits per job (Admin → System → Job Settings → Max Memory Per Backtest). Set up automatic data resolution downgrade if estimated memory exceeds 80% of node capacity. Monitor memory usage during backtests with alerts at 75% and 90%.",
    severity: "high",
    category: "System & Performance",
  },
  {
    id: "ts-022",
    title: "Connection Drops During Extended Backtest Runs",
    symptoms: [
      "Backtest status changes to 'DISCONNECTED' after running for several hours",
      "Backtest progress bar stops updating but job does not fail",
      "Browser shows 'Connection lost' or WebSocket disconnected after extended idle",
      "Backtest completes on the server but results cannot be retrieved",
      "Job status polling returns HTTP 504 Gateway Timeout",
    ],
    rootCause:
      "The connection between the client (browser/API client) and the backtest job has timed out or been terminated. Long-running backtests (4+ hours) may exceed network timeout settings, load balancer idle timeouts, or browser/OS connection limits. The backtest job continues running on the server but loses the client connection for status updates and result retrieval.",
    diagnosis: [
      "Check the backtest job's actual status on the server: Admin → System → Jobs → search for the backtest job ID — this shows server-side status independent of the client connection",
      "If the job completed on the server: Execution Portal → Backtest History → find the job by ID (results should be available even if the live connection was lost)",
      "Check load balancer timeout settings: Admin → System → Network → Timeouts — typical load balancer idle timeout is 60-300 seconds. Long backtests with infrequent status updates may be disconnected",
      "Review WebSocket heartbeat configuration: Admin → System → Network → WebSocket — heartbeat interval should be less than the load balancer timeout (recommended: 30 seconds)",
      "Test with a shorter backtest: if a 30-minute backtest works but a 4-hour run disconnects, timeout is confirmed as the cause",
    ],
    resolution: [
      "Use asynchronous backtest submission with webhook notification instead of maintaining a live connection: POST /api/backtest/run with webhook_url parameter and process results from the webhook payload",
      "Increase WebSocket heartbeat frequency: Admin → System → Network → WebSocket → Heartbeat Interval → reduce to 25 seconds to keep connection alive through 60-second load balancer timeouts",
      "Retrieve completed backtest results directly: GET /api/backtest/results/{jobId} — results are persisted server-side and available even after client disconnection",
      "For browser users: use the Backtest History page (Execution Portal → Backtest History) to access results of disconnected backtests rather than relying on the live progress view",
      "Increase load balancer timeout: if you control the infrastructure, increase the idle timeout to 3600 seconds for the backtest API endpoints",
    ],
    prevention:
      "Use webhook-based backtest workflows for production pipelines. Set WebSocket heartbeat to 25 seconds. Bookmark the Backtest History page for retrieving results of disconnected backtests. Use the desktop application (Electron) instead of browser for very long backtest sessions.",
    severity: "medium",
    category: "System & Performance",
  },
  {
    id: "ts-023",
    title: "Application Becomes Unresponsive with Large Strategy Libraries",
    symptoms: [
      "Strategy list page takes > 10 seconds to load with 100+ strategies",
      "Dashboard widgets time out when computing aggregate metrics",
      "Search/filter on strategies page freezes the UI for several seconds",
      "Memory usage exceeds 1 GB in browser tab with strategy builder open",
      "Auto-save triggers noticeable UI lag (> 500ms freeze) on each save cycle",
    ],
    rootCause:
      "The frontend is processing too much data client-side. Large strategy libraries (100+ strategies with full architectures) are loaded into memory, and reactive computations (filtering, sorting, aggregate metrics) run on the entire dataset synchronously. The browser's JavaScript engine becomes saturated, blocking the UI thread.",
    diagnosis: [
      "Check the strategy count: Admin → System → Usage → Strategy Count. Libraries exceeding 100 strategies may require server-side optimizations",
      "Open browser DevTools → Performance tab → record a strategy list load — identify which function calls are causing long tasks (> 50ms)",
      "Check the API response size: Network tab → strategies API call — response payload > 5 MB will cause parsing and memory pressure",
      "Monitor browser memory: DevTools → Memory → take heap snapshot — identify large objects (strategy arrays, indicator data caches)",
      "Check if virtualization is enabled: the strategy list should only render visible rows (~20) rather than all 100+ strategies",
    ],
    resolution: [
      "Enable server-side pagination: Admin → System → Performance → List Pagination → set page size to 20-50. This reduces API response size and client-side data volume",
      "Request field projection in API calls: use ?fields=id,name,family,status (rather than fetching full architecture) for list views",
      "Enable virtual scrolling: the strategy list component should use react-window or react-virtuoso to only render DOM nodes for visible rows",
      "Move aggregate computations to the server: Dashboard metrics (total strategies, win rate, etc.) should use pre-computed summary endpoints rather than computing from full data client-side",
      "Archive old strategies: move strategies not actively in use to cold storage (Execution Portal → strategy → Archive) — archived strategies do not load in list views",
    ],
    prevention:
      "Enable server-side pagination and field projection as workspace defaults. Archive strategies older than 6 months of inactivity. Monitor API response sizes and set alerts if any endpoint returns > 2 MB payloads. Use the Performance Monitoring dashboard to track page load times.",
    severity: "medium",
    category: "System & Performance",
  },

  // ===== AUTHENTICATION & SECURITY =====
  {
    id: "ts-024",
    title: "SSO Authentication Fails with Redirect Loop",
    symptoms: [
      "User redirected to IdP login page, authenticates successfully, then redirected back to Strategy Factory login page",
      "Browser console shows multiple 302 redirects between Strategy Factory and IdP",
      "Error message: 'Authentication failed: invalid SAML response' or 'State parameter mismatch'",
      "SSO works for some users but fails for others in the same organization",
      "SAML response contains valid assertion but Strategy Factory returns 'User not found'",
    ],
    rootCause:
      "The SSO handshake between the Identity Provider (IdP) and Strategy Factory is failing at one of several points: SAML response validation (invalid signature, expired assertion, wrong audience), user provisioning (JIT not enabled and user not pre-provisioned), role mapping failure (IdP groups don't map to Strategy Factory roles), or a mismatch in the ACS URL or Entity ID configuration.",
    diagnosis: [
      "Check the SSO authentication log: Admin → Authentication → SSO Logs — each login attempt is logged with the SAML response status, validation errors, and user mapping result",
      "Verify the IdP metadata: Admin → Authentication → SSO Configuration → IdP Metadata — ensure the X.509 certificate, Entity ID, and SSO URL match the IdP's current configuration",
      "Check the ACS URL configuration: the IdP must send the SAML response to the correct ACS URL (https://your-instance/api/auth/saml/callback). Mismatch causes redirect loops",
      "Inspect the SAML response with a browser SAML tracer extension — verify the NameID format, NotBefore/NotOnOrAfter timestamps, and AudienceRestriction match Strategy Factory expectations",
      "Check user provisioning: if the user exists in the IdP but not in Strategy Factory, enable JIT provisioning (Admin → Authentication → SSO → Enable JIT Provisioning)",
    ],
    resolution: [
      "Synchronize IdP metadata: re-download the IdP metadata XML and upload to Admin → Authentication → SSO Configuration → Update Metadata",
      "Correct the ACS URL in the IdP: update the IdP's application configuration to point to the correct ACS URL (shown in Admin → Authentication → SSO → Service Provider Info)",
      "Enable JIT provisioning: Admin → Authentication → SSO → Enable JIT Provisioning and configure the default role for new users",
      "Configure role mapping: Admin → Authentication → SSO → Role Mapping — add rules mapping IdP groups (e.g., 'algotraders') to Strategy Factory roles (e.g., 'trader')",
      "Check clock skew: SAML assertions have a narrow time validity window (typically 5 minutes). Ensure the server clock is synchronized via NTP. Admin → System → Server Time",
    ],
    prevention:
      "Configure IdP metadata auto-refresh if the IdP supports it (Admin → Authentication → SSO → Auto-Refresh Metadata). Monitor SSO authentication success rate in the Authentication dashboard. Set up alerts for SSO failure rate exceeding 5%.",
    severity: "critical",
    category: "Authentication & Security",
  },
  {
    id: "ts-025",
    title: "JWT Token Expiration Causes Frequent Re-authentication",
    symptoms: [
      "Users are logged out and redirected to login page mid-session",
      "API calls return HTTP 401 'Token expired' despite recent activity",
      "Token refresh fails with 'Refresh token expired or revoked'",
      "Users must log in multiple times per day",
      "Long-running operations (backtests, deployment) are interrupted by token expiry",
    ],
    rootCause:
      "JWT access tokens have a short expiry (default 15 minutes) and refresh tokens also expire (default 7 days). If the refresh mechanism fails — due to network issues, clock skew between client and server, or the refresh token being revoked — the user is forced to re-authenticate. Long-running operations that exceed the token lifespan without a refresh cycle also fail.",
    diagnosis: [
      "Check the token configuration: Admin → Authentication → Token Settings — note the access token TTL and refresh token TTL values",
      "Review the authentication log: Admin → Authentication → Auth Logs — filter for 'token_expired' events to see frequency and affected users",
      "Test the token refresh endpoint: POST /api/auth/refresh with a valid refresh token. If it returns 401, the refresh token has expired or been revoked",
      "Check client-side token handling: the application should automatically refresh the access token 30-60 seconds before expiry. Verify this logic is functioning",
      "Check server clock synchronization: if the server clock is ahead of the client clock, tokens will appear expired on the server before the client expects expiry. Run Admin → System → Server Time",
    ],
    resolution: [
      "Increase access token TTL: Admin → Authentication → Token Settings → Access Token TTL → increase from 15 min to 30-60 minutes (balance security vs. convenience)",
      "Increase refresh token TTL: Admin → Authentication → Token Settings → Refresh Token TTL → increase from 7 days to 30 days",
      "Enable sliding expiration: Admin → Authentication → Token Settings → Sliding Expiration — each API call extends the token's expiry by the configured TTL (up to an absolute max)",
      "Fix client-side token refresh: ensure the API client's interceptor proactively refreshes tokens 60 seconds before expiry",
      "For long-running operations, use API keys instead of JWT: generate a scoped API key for the operation and use it for the duration of the backtest/deployment",
    ],
    prevention:
      "Configure sliding expiration with a reasonable absolute max. Implement proactive token refresh in all API clients (browser, CI/CD scripts, integrations). Use API keys with appropriate scopes for automated and long-running operations.",
    severity: "medium",
    category: "Authentication & Security",
  },
  {
    id: "ts-026",
    title: "Unauthorized Access to Strategies Despite RBAC Configuration",
    symptoms: [
      "User with Viewer role can edit strategy parameters",
      "User from Team A can see strategies from Team B",
      "Deleted user's API key still has access to strategies",
      "Role permission changes do not take effect immediately",
      "Audit log shows mutations by users who should only have read access",
    ],
    rootCause:
      "RBAC enforcement gap: a mutation endpoint is missing the @Roles() decorator, workspace-level permission scoping is not enabled, API key permissions are cached and not invalidated on role change, or the roles guard is not properly applied to all controller methods.",
    diagnosis: [
      "Review the user's effective permissions: Admin → Users → select user → Effective Permissions — this shows all granted permissions computed from role assignments and workspace scoping",
      "Check which endpoint accepted the unauthorized request: Admin → Audit Log → filter by the user and look for mutation actions (CREATE, UPDATE, DELETE) that should have been blocked",
      "Verify the endpoint's role requirements: check the API documentation (/api/docs) for the endpoint's required roles — if it shows 'No authentication required', the guard is missing",
      "Check workspace scoping: Admin → Workspaces → select workspace → Members — verify the user is in the correct workspace and their workspace-level role matches expectations",
      "Check API key cache: Admin → API Keys → Cache Status. If the cache hasn't been invalidated after a role change, the old permissions may still be in effect",
    ],
    resolution: [
      "Add missing role decorators: if an endpoint is missing @Roles(), add it immediately. For mutation endpoints, minimum @Roles('admin','trader') unless intentionally public",
      "Enable workspace-level scoping: Admin → Workspaces → Settings → Enable Workspace Isolation — this prevents cross-workspace strategy visibility",
      "Invalidate the API key cache: Admin → API Keys → Actions → Invalidate Cache. This forces re-evaluation of permissions on next API call",
      "Revoke and reissue the user's API keys if permissions have changed significantly",
      "Run the RBAC Audit tool: Admin → Security → RBAC Audit — this scans all endpoints and flags any that lack role decorators or have role assignments inconsistent with the endpoint's sensitivity",
    ],
    prevention:
      "Run the RBAC Audit tool monthly. Enable workspace isolation by default for Team and Enterprise tiers. Set API key cache TTL to 5 minutes maximum. Include RBAC enforcement checks in your CI/CD pipeline's test suite.",
    severity: "critical",
    category: "Authentication & Security",
  },

  // ===== REPORTING & EXPORTS =====
  {
    id: "ts-027",
    title: "Report Generation Fails or Produces Corrupted Output",
    symptoms: [
      "PDF export hangs at 'Generating report...' and never completes",
      "Downloaded PDF file is corrupted (0 bytes, won't open, or shows blank pages)",
      "CSV export contains garbled text or misaligned columns",
      "Report includes 'ERROR: Data unavailable' placeholders instead of actual data",
      "Large reports (100+ pages) time out during generation",
    ],
    rootCause:
      "Report generation failures stem from three common sources: data retrieval failures (the underlying analytics API returns errors or timeouts), template rendering errors (the report template has invalid syntax or references missing fields), or resource constraints (server runs out of memory or hits execution time limits during large report generation).",
    diagnosis: [
      "Check the report generation log: Admin → System → Logs → Report Generation — each job includes status, error details, and resource usage",
      "Test the underlying data APIs independently: the report uses specific API endpoints to gather data. Call those endpoints directly to verify they return valid data",
      "Try generating a minimal report first: reduce the date range, number of strategies, or detail level to isolate whether the issue is volume-related",
      "Check the report template: Admin → Reports → Templates — preview the template with sample data to verify it renders correctly",
      "For PDF corruption: check if the problem is on specific browsers (Safari has known issues with certain PDF generation libraries). Test with Chrome",
    ],
    resolution: [
      "For timeout issues: increase the report generation timeout (Admin → System → Job Settings → Report Timeout → increase from 120s to 300s)",
      "Split large reports: generate separate reports for different strategies or date ranges and combine them manually",
      "Reduce report detail level: Report Settings → Detail Level → switch from 'Full' to 'Summary' to reduce data volume and generation time",
      "Repair corrupted report templates: Admin → Reports → Templates → select template → Validate & Repair",
      "For persistent data retrieval errors: ensure the backtest/job the report references has completed successfully and data is available. Regenerate the underlying analytics if needed",
    ],
    prevention:
      "Schedule recurring reports during off-peak hours. Split large report requests into multiple smaller reports. Validate report templates after any schema changes. Set up report generation monitoring with alerts on failure rate > 5%.",
    severity: "medium",
    category: "Reporting & Exports",
  },
  {
    id: "ts-028",
    title: "Strategy Export/Import Produces Invalid Package Files",
    symptoms: [
      "Exported strategy package (.zip) fails to import with 'Invalid package format'",
      "Import validation reports missing files in the package manifest",
      "Imported strategy has missing rules or default parameter values",
      "Package size is unexpectedly large (> 50 MB) or very small (< 1 KB)",
      "Cross-version import: package exported from v2.4 fails to import in v2.6",
    ],
    rootCause:
      "The strategy package export/import pipeline has produced an invalid or incomplete package. Causes include: missing required files in the package ZIP (manifest.json, strategy.json, rules.json), schema version mismatch between export and import versions, or corruption during download/upload (network interruption, file size limits).",
    diagnosis: [
      "Inspect the package contents: extract the ZIP file and check that manifest.json, strategy.json, and rules/ directory exist with valid content",
      "Validate the manifest.json: it should have fields: packageVersion, exportTimestamp, strategyId, sourceVersion, files[]. Verify all listed files are present",
      "Check the source and target Strategy Factory versions: Admin → System → Version. Version compatibility matrix at /docs/compatibility",
      "Validate individual JSON files: use a JSON validator to check for syntax errors. Strategy JSON should validate against the strategy schema",
      "Check file sizes: the package should typically be 100 KB – 5 MB. Very small packages may be truncated; very large packages may include unintended binary attachments",
    ],
    resolution: [
      "Re-export the strategy: ensure the export completes without network interruption. Verify the download completes fully",
      "Update the importing Strategy Factory instance to match the export version, or use the Package Version Converter (Admin → Tools → Package Converter) to transform between versions",
      "For missing files: manually extract, add missing files from a known-good export, re-zip, and re-import (use prescribed file structure from /docs/package-format)",
      "Repair the package using the Package Repair tool: Admin → Tools → Repair Package → upload the corrupted ZIP",
      "If the package uses features not available in the target version (e.g., AI-suggested rules in a version before AI support), remove those features from the export configuration before exporting",
    ],
    prevention:
      "Always export and import between same-version Strategy Factory instances. Validate packages with the Package Validator (Admin → Tools → Validate Package) before sharing. Include package format version in your CI/CD pipeline checks.",
    severity: "medium",
    category: "Reporting & Exports",
  },

  // ===== BROKER CONNECTIVITY =====
  {
    id: "ts-029",
    title: "Broker API Connection Fails or Drops Frequently",
    symptoms: [
      "Broker connection status oscillates between 'CONNECTED' and 'DISCONNECTED'",
      "Order placement fails with 'BROKER_CONNECTION_ERROR' multiple times per day",
      "API health check shows high latency (> 2000ms) to broker endpoints",
      "Session key expires mid-session, forcing re-login to broker",
      "Rate limit errors from broker API even though Strategy Factory rate limits are not exceeded",
    ],
    rootCause:
      "The connection to the broker's API is unstable due to: network path issues between Strategy Factory's execution node and the broker's servers, broker-side rate limiting or throttling (independent of Strategy Factory limits), broker API session management issues (session expiry, token refresh failures), or broker API instability during high market activity periods.",
    diagnosis: [
      "Check the Broker Connection Monitor: Admin → Integrations → Broker Connections → select broker → Connection History — shows uptime, latency, and error distribution over time",
      "Test broker connectivity from the execution node: Admin → System → Execution Nodes → select node → Network Diagnostics → Test Broker Connection",
      "Check broker API status page: most brokers publish an API status page — verify if they are experiencing incidents during your disconnection periods",
      "Review Session Management: Admin → Integrations → Broker Connections → Session Log — check for session expiry events and whether auto-refresh is working",
      "Check for broker-side rate limiting: the broker connection log may show HTTP 429 responses from the broker API. Compare with broker's documented rate limits",
    ],
    resolution: [
      "Relocate strategy execution: if a specific execution node has network issues with the broker, migrate strategies to a node in a different network zone (Admin → System → Execution Nodes → Migrate)",
      "Configure broker-specific rate limiting in Strategy Factory: Admin → Integrations → Broker Connections → select broker → Rate Limiting → set limits 10% below broker's documented limits to avoid triggering broker-side throttling",
      "Enable session auto-refresh: Admin → Integrations → Broker Connections → Session → Auto-Refresh (enable and set refresh interval to 80% of session TTL)",
      "Add connection retry with exponential backoff: Admin → Integrations → Broker Connections → Resilience → Max Retries → 5, Backoff → Exponential (1s, 2s, 4s, 8s, 16s)",
      "Configure a backup broker connection: Admin → Integrations → Broker Connections → Add Backup — if primary broker is unavailable, orders route through the backup",
    ],
    prevention:
      "Set up broker connection monitoring alerts for: disconnection > 60 seconds, latency > 2000ms, error rate > 5%. Test broker failover monthly. Keep broker API sessions refreshed proactively. Monitor during high-volatility events (expiry days, budget announcements) when broker APIs are under maximum load.",
    severity: "critical",
    category: "Broker Connectivity",
  },
  {
    id: "ts-030",
    title: "Invalid Rule Configuration Prevents Strategy Compilation",
    symptoms: [
      "Compiler error: 'Rule validation failed: circular dependency detected'",
      "Builder shows rule as valid but compiler rejects it",
      "Decision tree contains unreachable nodes that pass builder validation",
      "Rule conditions reference indicators that have been deleted or renamed",
      "AND/OR logic nesting exceeds maximum depth and causes compiler error",
    ],
    rootCause:
      "The strategy contains rules that pass the builder's step-level validation but fail the compiler's more rigorous rule graph validation. The builder validates rules in isolation (per step), while the compiler validates the complete rule graph including cross-step dependencies, indicator reference integrity, and logical consistency of the entire decision tree.",
    diagnosis: [
      "Run the standalone Rule Validator: Tools → Validation → Rule Graph Validator — this performs compiler-level validation on the rule tree and reports errors with node IDs and paths",
      "Export the rule tree as JSON (Builder → Export → Rules JSON) and inspect for: orphaned nodes (referenced but not defined), stale indicator references (indicator IDs that don't exist in strategy config), and circular sub-rule calls",
      "Check the rule tree depth: count the maximum nesting of AND/OR nodes. If depth > 10, the compiler may reject it. Flatten deeply nested rules",
      "Verify indicator references: cross-check every IndicatorCondition node's indicatorId against the strategy's configured indicators list",
      "Test each rule branch independently: create a test strategy with only one branch of the decision tree, compile it, then incrementally add branches to isolate the problematic rule",
    ],
    resolution: [
      "Resolve circular dependencies: for sub-rules that call each other, introduce a terminal condition (e.g., max_recursion_count < 3) or restructure as a single rule with explicit state transitions",
      "Fix stale indicator references: in the Rule Builder, re-select indicators from the dropdown (rather than keeping references to deleted indicators) so new valid IDs are assigned",
      "Flatten deeply nested rules: extract subgroups into named sub-rules and reference them with a single RuleReference node instead of deep inline nesting",
      "Remove unreachable nodes: use the Rule Coverage Analyzer (Tools → Analysis → Rule Coverage) to identify nodes that can never be reached given the entry/exit configuration",
      "After fixes, run the Rule Graph Validator again before attempting full strategy compilation",
    ],
    prevention:
      "Use the Rule Graph Validator after every significant rule change. Keep rule tree depth under 5 levels. Use sub-rules for complex logic rather than deep nesting. Re-select indicators from dropdowns after any indicator configuration change to refresh references.",
    severity: "high",
    category: "Compilation & Build",
  },
];
