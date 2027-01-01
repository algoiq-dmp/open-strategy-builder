export type FaqCategory =
  | "Strategy Creation"
  | "Indicators & Rules"
  | "Backtesting"
  | "Optimization"
  | "Deployment"
  | "Portfolio"
  | "APIs"
  | "Security"
  | "Performance"
  | "Licensing";

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
  category: FaqCategory;
  relatedLinks: string[];
}

export const categoryLabels: Record<FaqCategory, string> = {
  "Strategy Creation": "Strategy Creation",
  "Indicators & Rules": "Indicators & Rules",
  "Backtesting": "Backtesting",
  "Optimization": "Optimization",
  "Deployment": "Deployment",
  "Portfolio": "Portfolio",
  "APIs": "APIs",
  "Security": "Security",
  "Performance": "Performance",
  "Licensing": "Licensing",
};

export const faqs: FaqEntry[] = [
  // ===== STRATEGY CREATION =====
  {
    id: "faq-001",
    question: "How does the AI Strategy Builder create strategies from natural language descriptions?",
    answer:
      "The AI Strategy Builder processes natural language inputs through a multi-stage NLP pipeline that extracts intent, asset class, strategy family, and risk parameters. The system maps extracted entities to our canonical strategy taxonomy of 12 strategy families (Straddle, Strangle, Iron Condor, Butterfly, etc.) and auto-configures legs, entry rules, and exit conditions. Users can refine the generated architecture in the visual builder before compilation. The AI also scores multiple candidate architectures against historical context to surface the most relevant suggestions.",
    category: "Strategy Creation",
    relatedLinks: ["Visual Rule Builder", "Strategy Families Reference", "AI Parameter Suggestions"],
  },
  {
    id: "faq-002",
    question: "What strategy families does Strategy Factory support?",
    answer:
      "Strategy Factory supports 12 canonical options strategy families: Covered Call, Protective Put, Bull Call Spread, Bear Put Spread, Long Straddle, Short Straddle, Long Strangle, Short Strangle, Iron Condor, Iron Butterfly, Butterfly Spread, and Calendar Spread. Additionally, advanced multi-leg combinations are supported through the Custom Strategy mode, which allows unlimited leg configuration with per-leg Greeks constraints. Each family ships with pre-configured risk models, suggested entry/exit rules, and auto-generated state machines.",
    category: "Strategy Creation",
    relatedLinks: ["Strategy Families Reference", "Custom Multi-Leg Builder", "Leg Configuration Guide"],
  },
  {
    id: "faq-003",
    question: "Can I create custom strategy templates and share them across my team?",
    answer:
      "Yes, Strategy Factory includes a full template system with RBAC-controlled sharing. You can save any strategy configuration as a reusable template via the Save as Template action in the Builder, which stores the JSON architecture in the template library. Templates can be scoped as Private, Team, or Organization-wide, with version control tracking every modification. Team members can instantiate templates with one click, overriding parameters as needed. Template metadata includes tags, descriptions, and compatibility flags for underlying and expiry.",
    category: "Strategy Creation",
    relatedLinks: ["Template Library", "Version Control", "RBAC Configuration"],
  },
  {
    id: "faq-004",
    question: "How does Strategy Factory handle strategy version control?",
    answer:
      "Every strategy save creates an immutable version with a semantic version number (major.minor.patch). The version history view shows a diff of changes (parameter, rules, legs) between any two versions. You can roll back to any previous version, create branches for experimentation, and merge changes. Each version is tagged with the author, timestamp, and an optional commit message. Audit logs track every mutation for compliance. Versions can be exported as JSON for external CI/CD integration.",
    category: "Strategy Creation",
    relatedLinks: ["Version History", "Audit Logs", "Export & CI/CD"],
  },
  {
    id: "faq-005",
    question: "What is the strategy compilation process?",
    answer:
      "Strategy compilation transforms the visual strategy architecture into an ExecutionObject — a machine-readable JSON that includes the complete state machine, decision tree, risk model, leg configuration, entry/exit rules, and adjustment logic. The compiler runs validation checks for completeness (all required fields), consistency (no contradictory rules), and safety (risk limits, margin checks). Compilation outputs are stored in the execution portal and can be downloaded as strategyDNA JSON files for deployment to the execution engine.",
    category: "Strategy Creation",
    relatedLinks: ["Strategy Compiler", "ExecutionObject Reference", "Deployment Guide"],
  },
  {
    id: "faq-006",
    question: "How does the 10-step builder wizard guide strategy creation?",
    answer:
      "The 10-step builder follows a logical progression: Family Selection → Leg Builder → Entry Rules → Strike Configuration → Hedge Setup → Adjustments → Risk Rules → Exit Rules → Journal → Outputs. Each step validates its inputs before allowing progression, and the left sidebar shows a completion indicator per step. Auto-save persists state every 30 seconds, and the system suggests next-best actions based on incomplete fields. Keyboard shortcuts (arrow keys) allow quick navigation between steps.",
    category: "Strategy Creation",
    relatedLinks: ["Builder Walkthrough", "Keyboard Shortcuts", "Step Validation Rules"],
  },

  // ===== INDICATORS & RULES =====
  {
    id: "faq-007",
    question: "How do I configure technical indicators in the Rule Builder?",
    answer:
      "Indicators are configured via the Indicator Library panel where you select from 60+ built-in indicators organized by category (Momentum, Trend, Volatility, Volume, Breadth). Each indicator exposes configurable parameters such as period, source price (OHLCV), and smoothing method. Configured indicators become available as condition nodes in the Visual Rule Builder, where you can use them in comparisons (e.g., RSI(14) < 30), crossovers, and multi-condition logic with AND/OR/XOR operators. Indicator outputs are cached per bar to avoid redundant computation.",
    category: "Indicators & Rules",
    relatedLinks: ["Indicator Library Reference", "Visual Rule Builder", "Custom Indicator Creation"],
  },
  {
    id: "faq-008",
    question: "Can I create custom indicators beyond the built-in library?",
    answer:
      "Yes, the Custom Indicator Editor allows you to define indicators using a formula language that supports arithmetic, Boolean logic, rolling window functions (SMA, EMA, MAX, MIN, STDDEV), and cross-references to other indicators. Custom indicators can be saved with metadata (name, description, parameters, category) and are first-class citizens in the Rule Builder. You can also upload custom indicator implementations via the API using the /api/indicators/custom endpoint, which accepts Python or JSON-based indicator definitions validated against a schema.",
    category: "Indicators & Rules",
    relatedLinks: ["Custom Indicator Editor", "Indicator Formula Language", "API Reference — Indicators"],
  },
  {
    id: "faq-009",
    question: "How does the Visual Rule Builder handle complex nested logic?",
    answer:
      "The Visual Rule Builder uses a decision-tree model with unlimited nesting depth. Parent nodes represent logical operators (AND, OR, NOT, XOR), while leaf nodes represent conditions (indicator thresholds, price levels, time windows, event triggers). You can drag-and-drop nodes to restructure logic, group conditions with parentheses-like containers, and collapse/expand branches for readability. The builder validates logical consistency in real time — flagging contradictions (e.g., RSI > 70 AND RSI < 30) and unreachable branches. Generated rules compile to an executable decision tree.",
    category: "Indicators & Rules",
    relatedLinks: ["Decision Tree Syntax", "Rule Validation", "Compilation Debugging"],
  },
  {
    id: "faq-010",
    question: "What entry rule types are supported?",
    answer:
      "Strategy Factory supports six entry rule categories: Time-Based (scheduled entry at specific times or intervals), Price-Based (limit orders, stop orders, price triggers), Indicator-Based (technical indicator conditions), Event-Based (earnings, dividends, economic calendar events), Volume-Based (volume spikes, VWAP deviations), and AI-Generated (LLM-suggested entry conditions based on market context). Multiple entry rules can be combined in a priority-ordered queue where the first-satisfied rule triggers the entry.",
    category: "Indicators & Rules",
    relatedLinks: ["Entry Rules Configuration", "Exit Rules Reference", "Event Triggers Setup"],
  },
  {
    id: "faq-011",
    question: "How are exit rules different from adjustment rules?",
    answer:
      "Exit rules define conditions that trigger complete position closure (e.g., take-profit at X%, stop-loss at Y%, time-based expiry closure). Adjustment rules modify a live position without closing it — such as rolling strikes, adding/removing legs, or delta-hedging — to manage risk or extend profitability. Exit rules are evaluated first; if no exit condition is met, the adjustment engine evaluates the adjustment rule tree. Both rule sets use the same decision-tree builder but target different outcomes in the strategy state machine.",
    category: "Indicators & Rules",
    relatedLinks: ["Exit Rules Reference", "Adjustment Strategies", "State Machine Overview"],
  },

  // ===== BACKTESTING =====
  {
    id: "faq-012",
    question: "How does Strategy Factory handle slippage and commission modeling in backtests?",
    answer:
      "Strategy Factory models slippage using a configurable multi-factor engine that accounts for order type (market vs. limit), liquidity tier, spread width at entry, and impact cost based on order size relative to average volume. Commissions are modeled per-leg with support for flat-fee, per-lot, percentage-of-premium, and exchange-specific fee structures (NSE, BSE, MCX). You can configure separate commission profiles for equity, index, and commodity legs. Both slippage and commission parameters can be randomized within a tolerance band for Monte Carlo robustness testing.",
    category: "Backtesting",
    relatedLinks: ["Backtest Configuration", "Slippage Model Reference", "Commission Profiles"],
  },
  {
    id: "faq-013",
    question: "What data resolutions are available for backtesting?",
    answer:
      "Strategy Factory supports five data resolutions: Tick (every trade), 1-Second (aggregated), 1-Minute, 5-Minute, and Daily OHLC. Tick-level backtests provide the highest fidelity, capturing intra-bar price action for accurate fill simulation, but require more compute time. For initial strategy validation, 1-Minute resolution is recommended as a balance between accuracy and speed. Bar resolution can be mixed within a single strategy — entry/exit rules can reference higher-resolution data while risk checks run on lower-resolution bars.",
    category: "Backtesting",
    relatedLinks: ["Data Resolution Guide", "Historical Data Management", "Performance Benchmarks"],
  },
  {
    id: "faq-014",
    question: "How does walk-forward analysis work in Strategy Factory?",
    answer:
      "Walk-forward analysis splits historical data into overlapping in-sample (optimization) and out-of-sample (validation) windows. For each window, the optimizer tunes strategy parameters on in-sample data, then the tuned parameters are tested on the subsequent out-of-sample period. This process repeats across the entire historical range, producing a walk-forward equity curve that is less prone to overfitting than a single-period backtest. You can configure window size, step size, and whether to use anchored (expanding) or rolling windows.",
    category: "Backtesting",
    relatedLinks: ["Walk-Forward Setup", "Optimization Guide", "Overfitting Detection"],
  },
  {
    id: "faq-015",
    question: "What backtest metrics and reports are generated?",
    answer:
      "Strategy Factory generates a comprehensive 40+ metric report including: Sharpe Ratio, Sortino Ratio, Calmar Ratio, Maximum Drawdown, Win Rate, Profit Factor, Expectancy, Average Win/Loss, Consecutive Wins/Losses, Ulcer Index, MAR Ratio, CAGR, and volatility-adjusted metrics. Reports include equity curve visualization, drawdown heatmap, monthly returns table, and trade-by-trade log with entry/exit timestamps and P&L. All reports are exportable as PDF, CSV, and JSON. Monte Carlo simulation overlays confidence bands on equity curves.",
    category: "Backtesting",
    relatedLinks: ["Metrics Reference", "Report Export Guide", "Monte Carlo Simulation"],
  },
  {
    id: "faq-016",
    question: "Why might my backtest results not match live performance?",
    answer:
      "Common causes include: look-ahead bias (using information not available at the time of the trade), survivorship bias (backtesting on current index constituents rather than historical composition), unrealistic fill assumptions (ignoring liquidity constraints), and overfitting (parameters tuned too precisely to historical noise). Strategy Factory includes bias-detection checks — look-ahead validation verifies indicator data availability timestamps, survivorship-free data uses point-in-time index constituents, and the fill simulator validates against historical bid-ask spreads. See the Troubleshooting guide for a full diagnosis workflow.",
    category: "Backtesting",
    relatedLinks: ["Backtest-Live Discrepancy Guide", "Bias Detection", "Fill Simulation Reference"],
  },
  {
    id: "faq-017",
    question: "How do I backtest multi-leg options strategies across different expiries?",
    answer:
      "Each leg in a multi-leg strategy can target a different expiry series (weekly, monthly, quarterly). The backtest engine handles expiry-aware position management: it tracks each leg's time decay independently, correctly prices options using the appropriate implied volatility surface for each expiry, and handles leg-specific expiration events (auto-close or roll). Calendar spreads and diagonal spreads are fully supported. You must ensure historical option chain data is available for all referenced expiries — the data coverage checker warns you at backtest configuration time.",
    category: "Backtesting",
    relatedLinks: ["Multi-Expiry Configuration", "IV Surface Model", "Data Coverage Checker"],
  },

  // ===== OPTIMIZATION =====
  {
    id: "faq-018",
    question: "What optimization methods does Strategy Factory offer?",
    answer:
      "Strategy Factory provides three optimization engines: Grid Search (exhaustive parameter sweep, best for small parameter spaces <10 combinations), Genetic Algorithm (population-based evolutionary optimization, best for medium-large spaces with 10–1000 combinations), and AI-Driven Optimization (uses Bayesian optimization with Gaussian processes, best for very large spaces and non-convex objective surfaces). The AI optimizer learns from each evaluation to intelligently sample the parameter space, typically converging 5-10x faster than genetic algorithms.",
    category: "Optimization",
    relatedLinks: ["Optimization Methods Comparison", "Genetic Algorithm Tuning", "AI Optimizer Guide"],
  },
  {
    id: "faq-019",
    question: "How do I avoid overfitting during optimization?",
    answer:
      "Strategy Factory implements multiple anti-overfitting safeguards. Use walk-forward optimization instead of single-period optimization — this validates parameter stability across multiple time windows. Set minimum trade count thresholds (e.g., at least 30 trades per optimization window). Use the Deflated Sharpe Ratio (DSR) instead of raw Sharpe Ratio as the objective function to account for multiple testing. The platform automatically flags strategies where out-of-sample performance degrades significantly (>30%) compared to in-sample, indicating likely overfitting.",
    category: "Optimization",
    relatedLinks: ["Overfitting Prevention", "Walk-Forward Configuration", "Deflated Sharpe Ratio"],
  },
  {
    id: "faq-020",
    question: "How do I configure objective functions for optimization?",
    answer:
      "Objective functions are configured as weighted multi-criteria scores. Available criteria include: Sharpe Ratio, Sortino Ratio, Profit Factor, Win Rate, Maximum Drawdown, Calmar Ratio, CAGR, and custom metrics. You assign weights (summing to 1.0) to each criterion — for example, 40% Sharpe + 30% Profit Factor + 20% Max DD + 10% Win Rate. The optimizer maximizes the composite score. Constraints can be applied as hard filters (e.g., Max DD must be < 20%) that eliminate candidates regardless of score. Custom objective functions can be defined via the API.",
    category: "Optimization",
    relatedLinks: ["Objective Function Reference", "Multi-Criteria Optimization", "Constraint Configuration"],
  },
  {
    id: "faq-021",
    question: "What is the genetic algorithm optimization workflow?",
    answer:
      "The genetic optimizer initializes a population of random parameter sets (individuals). Each individual is backtested and assigned a fitness score based on the configured objective function. The algorithm then iterates through generations: selection (top performers are retained), crossover (pairs of parents exchange parameter segments to create offspring), and mutation (random parameter perturbations maintain diversity). This continues until convergence (fitness improvement < threshold for N generations) or a configured max generation limit. Pareto frontier analysis identifies non-dominated solutions when optimizing multiple objectives.",
    category: "Optimization",
    relatedLinks: ["GA Configuration", "Pareto Frontier Analysis", "Convergence Diagnostics"],
  },
  {
    id: "faq-022",
    question: "Can I run parallel or distributed optimizations?",
    answer:
      "Yes, the optimization engine supports parallel execution across multiple CPU cores on a single machine, distributing backtest runs across a configurable worker pool. For enterprise deployments, the distributed mode connects to a Redis-backed Celery cluster where optimization jobs are split into independent backtest tasks, executed across worker nodes, and results are aggregated. Distributed mode reduces optimization time linearly with node count — a 1000-combination grid search that takes 10 hours on one core completes in ~30 minutes on a 20-node cluster.",
    category: "Optimization",
    relatedLinks: ["Distributed Optimization Setup", "Worker Pool Configuration", "Performance Tuning"],
  },

  // ===== DEPLOYMENT =====
  {
    id: "faq-023",
    question: "How do I set up paper trading for a compiled strategy?",
    answer:
      "From the Execution Portal, select a compiled strategy and click Deploy → Paper Trading. Configure the paper trading environment: select a simulated broker (or connect to a broker's paper trading API), set initial capital, and define the data feed source (live market data or delayed). The paper trading engine runs the strategy's state machine in real time, simulating fills using the same fill model as backtesting but with live bid-ask spreads. Paper trading P&L, positions, and trade logs are viewable on the Live Monitoring dashboard alongside live strategies.",
    category: "Deployment",
    relatedLinks: ["Paper Trading Setup", "Execution Portal", "Live Monitoring Dashboard"],
  },
  {
    id: "faq-024",
    question: "What is the live deployment process from strategy compilation to production?",
    answer:
      "The deployment pipeline has five stages: (1) Compile — strategy is validated and transformed into an ExecutionObject; (2) Paper Trade — validate execution logic in simulated environment for a minimum recommended period (typically 2–4 weeks); (3) Staging — deploy to a staging execution node with real market data but simulated orders to verify connectivity and latency; (4) Approval — a designated approver reviews paper trading results and staging metrics before granting production access; (5) Live — deploy to production execution nodes with real orders routed to the configured broker.",
    category: "Deployment",
    relatedLinks: ["Deployment Pipeline", "Approval Workflow", "Production Checklist"],
  },
  {
    id: "faq-025",
    question: "How does multi-broker deployment work?",
    answer:
      "Strategy Factory supports simultaneous deployment to multiple brokers through a broker abstraction layer. Each broker connection is configured with API credentials, order routing preferences, and per-broker position limits. A single strategy can be deployed across brokers with allocation rules (e.g., 50% via Zerodha, 50% via Angel One) or with broker failover logic. The execution engine normalizes order responses, position updates, and margin calculations across brokers into a unified view. Supported brokers include Zerodha, Angel One, Upstox, ICICI Direct, and Interactive Brokers.",
    category: "Deployment",
    relatedLinks: ["Broker Configuration", "Multi-Broker Allocation", "Broker Abstraction Layer"],
  },
  {
    id: "faq-026",
    question: "How do I configure alerts and notifications for deployed strategies?",
    answer:
      "Alert rules are configured per strategy and can trigger based on: trade execution (entry filled, exit filled, partial fill), risk breaches (drawdown exceeds threshold, margin utilisation warning), technical events (indicator crossovers, price levels), and system events (broker disconnection, data feed interruption). Notifications are delivered via WebSocket (real-time dashboard), email, SMS, and webhook (Slack, Discord, custom endpoints). Alert severity levels (Info, Warning, Critical) control notification routing — Critical alerts can trigger automatic strategy suspension.",
    category: "Deployment",
    relatedLinks: ["Alert Configuration", "Notification Channels", "Risk Breach Handling"],
  },
  {
    id: "faq-027",
    question: "What happens if a broker API disconnects during live trading?",
    answer:
      "Strategy Factory maintains heartbeat monitoring on all broker connections at 1-second intervals. On disconnection, the strategy enters a SAFE state: all pending orders are canceled, existing positions are held (no new orders), and a Critical alert is triggered. The reconnection handler attempts to re-establish the connection with exponential backoff (1s, 2s, 4s, up to 60s). Once reconnected, the execution engine synchronizes positions with the broker to reconcile any discrepant state. Strategies can be configured with a maximum disconnection tolerance period after which an emergency close-all-positions order is submitted.",
    category: "Deployment",
    relatedLinks: ["Connection Resilience", "SAFE State Reference", "Emergency Procedures"],
  },

  // ===== PORTFOLIO =====
  {
    id: "faq-028",
    question: "How does Strategy Factory handle portfolio construction and diversification?",
    answer:
      "Portfolio construction uses a risk-parity framework with correlation-aware allocation. You define a portfolio of strategies, each with a target allocation weight. The correlation matrix of strategy returns is computed from historical backtest data, and weights are optimized to minimize portfolio-level drawdown while maximizing risk-adjusted return. Diversification is measured through the Effective N metric (number of uncorrelated bets). The platform flags strategies with correlation > 0.7 and suggests replacing or down-weighting. Constraints include per-strategy min/max allocation and sector/underlying exposure caps.",
    category: "Portfolio",
    relatedLinks: ["Portfolio Builder", "Correlation Analysis", "Risk Parity Allocation"],
  },
  {
    id: "faq-029",
    question: "What position sizing methods are available?",
    answer:
      "Strategy Factory offers six position sizing methods: Fixed Lots (constant number of lots per trade), Fixed Capital (fixed INR amount per trade), Fixed Risk (position size such that stop-loss distance × quantity = fixed risk amount), Kelly Criterion (optimal fraction based on win rate and win/loss ratio), Volatility-Adjusted (inverse relationship to ATR or standard deviation), and Confidence-Weighted (position size scaled by strategy's historical confidence score). Position size limits can be capped per strategy and per portfolio with configurable ceiling values.",
    category: "Portfolio",
    relatedLinks: ["Position Sizing Guide", "Kelly Criterion Calculator", "Risk Limits Configuration"],
  },
  {
    id: "faq-030",
    question: "How is portfolio-level risk managed?",
    answer:
      "Portfolio risk is managed through a multi-layered framework. At the strategy level, individual strategies have drawdown limits, daily loss limits, and max position caps. At the correlation level, the system monitors pairwise strategy correlations and flags concentration risk when multiple strategies have correlated exposure to the same underlying. At the portfolio level, aggregate metrics (VaR, CVaR, max drawdown, margin utilization) are monitored in real time. A circuit breaker can pause all strategies if portfolio drawdown exceeds a configured threshold. Greeks aggregation shows net Delta, Gamma, Theta, and Vega across all open positions.",
    category: "Portfolio",
    relatedLinks: ["Risk Management Dashboard", "Greeks Aggregation", "Circuit Breaker Configuration"],
  },
  {
    id: "faq-031",
    question: "Can I run strategies on multiple underlyings from a single portfolio?",
    answer:
      "Yes, portfolio-level configuration allows you to specify a universe of underlyings (e.g., NIFTY, BANKNIFTY, individual stocks) with per-underlying exposure limits. A single strategy can be templated across multiple underlyings — for example, a Short Strangle strategy can be configured to run on NIFTY, BANKNIFTY, and FINNIFTY simultaneously, each with underlyings-specific parameter overrides (strike width, expiry selection). The portfolio view aggregates performance across all underlyings while allowing drill-down to per-underlying metrics.",
    category: "Portfolio",
    relatedLinks: ["Underlying Universe Setup", "Strategy Templating", "Cross-Asset Analytics"],
  },
  {
    id: "faq-032",
    question: "How are margin and leverage requirements calculated for multi-leg portfolios?",
    answer:
      "Margin calculation follows exchange frameworks (NSE SPAN for Indian markets, SPAN/PM for international). The system calculates initial margin, exposure margin, and premium margin for each leg, then applies netting benefits for hedged positions (e.g., Iron Condor gets margin benefit for the spread structure). Portfolio-level margin considers cross-margining across correlated positions. Leverage utilization is monitored as (Total Margin Used / Net Liquidation Value); configurable thresholds trigger warnings at 80%, alerts at 90%, and forced position reduction at 95%.",
    category: "Portfolio",
    relatedLinks: ["Margin Model Reference", "Leverage Monitoring", "NSE SPAN Integration"],
  },

  // ===== APIs =====
  {
    id: "faq-033",
    question: "How do I authenticate with the Strategy Factory REST API?",
    answer:
      "API authentication uses JWT Bearer tokens. Obtain a token by calling POST /api/auth/login with your credentials, receiving an access_token (valid 15 minutes) and refresh_token (valid 7 days). Include the access token in the Authorization header: Authorization: Bearer <token>. For programmatic access, generate a long-lived API key from the Admin → API Keys page — these keys have configurable expiry, IP whitelisting, and scope restrictions. All API endpoints require authentication; unauthenticated requests return HTTP 401.",
    category: "APIs",
    relatedLinks: ["API Authentication Guide", "API Key Management", "Rate Limits Reference"],
  },
  {
    id: "faq-034",
    question: "What API endpoints are available for strategy management?",
    answer:
      "The Strategy Management API includes: GET /api/strategies (list all with filtering, sorting, pagination), POST /api/strategies (create), GET /api/strategies/:id (retrieve with full architecture), PUT /api/strategies/:id (update), DELETE /api/strategies/:id (soft-delete), POST /api/strategies/:id/compile (compile to ExecutionObject), GET /api/strategies/:id/versions (version history), POST /api/strategies/:id/clone (deep-copy). Each endpoint supports query parameters for field projection and nested resource expansion. Full Swagger documentation is available at /api/docs.",
    category: "APIs",
    relatedLinks: ["API Reference — Strategies", "Swagger Documentation", "SDK Examples"],
  },
  {
    id: "faq-035",
    question: "How do I use the Backtesting API for automated testing pipelines?",
    answer:
      "The Backtesting API enables programmatic backtest execution: POST /api/backtest/run submits a backtest job with strategy ID, date range, data resolution, and configuration overrides. The endpoint returns a job ID that you poll via GET /api/backtest/status/:jobId. Completed jobs provide a results URL from which you can fetch metrics, trade logs, and equity curves via GET /api/backtest/results/:jobId. Batch backtesting (POST /api/backtest/batch) accepts an array of strategy IDs and configuration variations, running them in parallel and returning aggregated results. Webhooks can be registered for asynchronous completion notifications.",
    category: "APIs",
    relatedLinks: ["Backtesting API Reference", "CI/CD Integration", "Webhook Configuration"],
  },
  {
    id: "faq-036",
    question: "What rate limits apply to the API?",
    answer:
      "The default rate limit is 60 requests per minute per IP address across all endpoints. Rate-limited responses return HTTP 429 with a Retry-After header and a JSON body detailing the limit. Enterprise tier customers can request increased limits (up to 600 req/min). Specific endpoints have additional limits: strategy compilation is limited to 10 per minute, backtest submission to 5 per minute. Rate limit headers (X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset) are included on all responses. Burst allowances permit short spikes above the base rate.",
    category: "APIs",
    relatedLinks: ["Rate Limit Policy", "Enterprise Tier Upgrades", "API Best Practices"],
  },
  {
    id: "faq-037",
    question: "Can I integrate Strategy Factory with external systems like DXCC, Kuber Alpha, or Vega OMS?",
    answer:
      "Strategy Factory provides native webhook and REST integration points for the Algo IQ ecosystem. DXCC integration enables direct import of strategy documentation and knowledge base entries via /api/dxcc/import. Kuber Alpha integration syncs portfolio positions and P&L via /api/kuber/sync for unified reporting. Vega OMS integration routes compiled ExecutionObjects to order management via POST /api/vega/deploy with bi-directional order status synchronization. Each integration is configured in Admin → Integrations with authentication token exchange and health monitoring dashboards.",
    category: "APIs",
    relatedLinks: ["DXCC Integration Guide", "Kuber Alpha Integration", "Vega OMS Integration"],
  },

  // ===== SECURITY =====
  {
    id: "faq-038",
    question: "How does Role-Based Access Control (RBAC) work?",
    answer:
      "RBAC is built on four system roles: Admin (full system access), Trader (strategy creation, backtesting, paper trading), Analyst (read-only access to strategies, reports, and portfolio), and Viewer (dashboard and reports only). Each role maps to 21 granular permission flags covering CRUD operations on strategies, templates, adjustments, executions, users, and system configuration. Custom roles can be created by selecting specific permission flag combinations. Role assignments are per-user and can be scoped to specific workspaces in multi-team deployments.",
    category: "Security",
    relatedLinks: ["RBAC Configuration", "Permission Flags Reference", "Workspace Management"],
  },
  {
    id: "faq-039",
    question: "How does SSO (Single Sign-On) integration work?",
    answer:
      "Strategy Factory supports SAML 2.0 and OpenID Connect (OIDC) for SSO. Configure your identity provider (Azure AD, Okta, Google Workspace) in Admin → Authentication → SSO Configuration by providing the IdP metadata URL or XML. User provisioning can be automatic (JIT — Just-In-Time) on first login or pre-provisioned via CSV import. Role mapping rules translate IdP group memberships to Strategy Factory roles. SSO sessions share the same JWT token lifecycle; both SSO-initiated and SP-initiated flows are supported. Troubleshooting SSO failures is documented in the Troubleshooting guide.",
    category: "Security",
    relatedLinks: ["SSO Configuration Guide", "Identity Provider Setup", "SSO Troubleshooting"],
  },
  {
    id: "faq-040",
    question: "How are API keys secured?",
    answer:
      "API keys are generated using cryptographically secure random number generators (256-bit entropy) and are stored as SHA-256 hashes in the database — the plaintext key is only shown once at creation time. Keys support IP whitelisting (CIDR ranges), scope restrictions (read-only, strategy-only, etc.), and expiry dates. All key usage is logged in the audit trail with timestamp, endpoint, and source IP. Keys can be revoked instantly from the Admin panel. The system enforces TLS 1.3 for all API communication.",
    category: "Security",
    relatedLinks: ["API Key Management", "Audit Trail", "Security Best Practices"],
  },
  {
    id: "faq-041",
    question: "What data security measures are in place for broker credentials and strategy IP?",
    answer:
      "Broker API credentials are encrypted at rest using AES-256-GCM with per-tenant encryption keys stored in a hardware security module (HSM) or key management service. Strategy configurations (intellectual property) are stored in an encrypted database column, with decryption occurring only within the execution engine's secure enclave. Network security includes TLS 1.3 for all data-in-transit, VPC isolation for cloud deployments, and WAF rules against common attack vectors. All database access is audited. Penetration testing is conducted quarterly; SOC 2 Type II compliance is maintained.",
    category: "Security",
    relatedLinks: ["Encryption Architecture", "Compliance Certifications", "Security Whitepaper"],
  },
  {
    id: "faq-042",
    question: "How is the audit trail maintained for compliance?",
    answer:
      "Every mutation operation (create, update, delete, compile, deploy) is logged with: actor (user ID), timestamp, action type, entity type and ID, old value, new value (diff), source IP, and user agent. Audit entries are immutable — they cannot be modified or deleted even by admins. The audit log is queryable by entity (e.g., all changes to strategy #42), by user, by date range, and by action type. Compliance exports generate CSV/JSON reports of audit trails for specified periods. Audit retention period is configurable (default: 7 years).",
    category: "Security",
    relatedLinks: ["Audit Log API", "Compliance Reports", "Data Retention Policy"],
  },

  // ===== PERFORMANCE =====
  {
    id: "faq-043",
    question: "How can I optimize backtest performance for large historical datasets?",
    answer:
      "Optimize backtest performance by: (1) Using 1-Minute or 5-Minute resolution instead of tick data for initial testing — tick data can be 100-1000x larger; (2) Configuring the data preload window to load only the required lookback period for indicators rather than the full history; (3) Enabling vectorized computation mode which uses NumPy/C-level operations for indicator calculations instead of Python loops; (4) Restricting the date range to relevant periods; (5) Using distributed backtesting to parallelize across cores or worker nodes. Typical improvement: 5-50x speedup.",
    category: "Performance",
    relatedLinks: ["Performance Tuning Guide", "Distributed Backtesting", "Vectorized Computation"],
  },
  {
    id: "faq-044",
    question: "What are the system requirements for running Strategy Factory?",
    answer:
      "For self-hosted deployments: Minimum — 4 CPU cores, 8 GB RAM, 50 GB SSD (for OS + application + 1 year of 1-minute data). Recommended — 8+ CPU cores, 16 GB RAM, 200 GB NVMe SSD (for tick data storage). Database: PostgreSQL 14+ with 4 GB shared buffers and SSD-backed storage. For cloud deployments, Strategy Factory auto-scales horizontally; each execution node handles approximately 50 concurrent strategies. The frontend is a Next.js application (300 MB RAM idle). For tick-level backtesting of multi-leg strategies, 16 GB+ RAM is recommended.",
    category: "Performance",
    relatedLinks: ["Deployment Guide", "Scaling Architecture", "Hardware Sizing"],
  },
  {
    id: "faq-045",
    question: "How does the system handle memory-intensive operations like portfolio optimization?",
    answer:
      "Large portfolio optimizations (100+ strategies with correlation matrices) are automatically routed to background workers with configurable memory limits. The correlation matrix is computed using sparse matrix representations when the strategy count exceeds 50, reducing memory from O(n^2) to O(n × k) where k is the number of non-zero correlations. Optimization jobs that exceed memory thresholds are automatically chunked — the portfolio is split into sub-portfolios that are optimized independently and then combined using hierarchical risk parity. Job memory usage is monitored and soft-limited; jobs exceeding limits are gracefully paused and resumed.",
    category: "Performance",
    relatedLinks: ["Memory Management", "Portfolio Optimization Scaling", "Background Jobs"],
  },
  {
    id: "faq-046",
    question: "How do I troubleshoot slow strategy compilation?",
    answer:
      "Slow compilation is typically caused by: (1) Extremely complex rule trees (>100 decision nodes) — simplify by extracting repeated conditions into named sub-rules; (2) Large numbers of legs (>8) with per-leg configuration complexity — verify that all legs are necessary; (3) Custom indicators with inefficient formulas — check for nested rolling-window operations that cause O(n^2) computation. The compiler provides timing diagnostics per phase (parsing, validation, code generation). Enable verbose logging to identify the bottleneck phase. The compiler cache also stores previously-compiled strategy signatures for instant recompilation of unchanged strategies.",
    category: "Performance",
    relatedLinks: ["Compiler Diagnostics", "Rule Optimization", "Performance Profiling"],
  },

  // ===== LICENSING =====
  {
    id: "faq-047",
    question: "What licensing tiers are available for Strategy Factory?",
    answer:
      "Strategy Factory offers four tiers: Community (free, 3 active strategies, 1 year historical data, community support), Professional (individual traders, 15 strategies, 5 years data, email support, single broker), Team (up to 10 users, 50 strategies, 10 years data, priority support, 3 brokers, SSO), and Enterprise (unlimited users, unlimited strategies, full historical data, dedicated support, unlimited brokers, custom integrations, on-premise deployment option, SLA). All tiers include the full strategy builder, compiler, and backtesting engine. Pricing details at /pricing.",
    category: "Licensing",
    relatedLinks: ["Pricing Page", "Feature Comparison", "Enterprise Agreement"],
  },
  {
    id: "faq-048",
    question: "How does strategy and template IP ownership work?",
    answer:
      "All strategies, templates, and configurations you create in Strategy Factory are your intellectual property. The platform license grants you the right to use the software; it does not transfer ownership of your strategies. You can export your strategies at any time as JSON (strategyDNA format) for use outside the platform. Team and Enterprise tiers include additional IP controls — administrators can configure whether strategies created by team members are owned by the individual or the organization. The data export API enables bulk extraction of all your strategy IP.",
    category: "Licensing",
    relatedLinks: ["Terms of Service", "IP Policy", "Data Export Guide"],
  },
  {
    id: "faq-049",
    question: "Can I upgrade or downgrade my licensing tier?",
    answer:
      "Upgrades take effect immediately with prorated billing for the remainder of the current billing cycle. On upgrade, all tier-specific limits are increased instantly — additional historical data becomes available within minutes. Downgrades are scheduled for the end of the current billing cycle; you will receive a notification 7 days before the downgrade takes effect. If the downgrade would exceed new tier limits (e.g., you have 20 active strategies but are downgrading to Professional which allows 15), you must archive or delete strategies to comply before the downgrade completes.",
    category: "Licensing",
    relatedLinks: ["Billing Management", "Plan Comparison", "Upgrade Guide"],
  },
  {
    id: "faq-050",
    question: "What SLAs and support options are available?",
    answer:
      "Community tier: Community forum and documentation only, best-effort response. Professional tier: Email support with 24-hour response time (business hours), 99.5% platform uptime SLA. Team tier: Priority email + chat support with 4-hour response time (business hours), 99.9% uptime SLA, and a dedicated success manager. Enterprise tier: 24/7 phone + chat + email support with 1-hour critical response, 99.95% uptime SLA with financial credits, dedicated solutions architect, quarterly business reviews, and on-premise deployment support. All tiers include access to documentation, API reference, and video tutorials.",
    category: "Licensing",
    relatedLinks: ["Support Portal", "SLA Details", "Contact Sales"],
  },
];
