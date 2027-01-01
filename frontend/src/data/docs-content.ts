export interface DocSection {
  heading: string;
  body: string;
  code?: string;
}

export interface DocArticle {
  slug: string;
  title: string;
  category: string;
  description: string;
  order: number;
  keywords: string[];
  sections: DocSection[];
}

export const docCategories: { id: string; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "book" },
  { id: "builder", label: "Builder", icon: "zap" },
  { id: "strategies", label: "Strategies", icon: "pen" },
  { id: "compiler", label: "Compiler", icon: "code" },
  { id: "templates", label: "Templates", icon: "layout" },
  { id: "backtesting", label: "Backtesting", icon: "chart" },
  { id: "knowledge", label: "Knowledge Base", icon: "library" },
  { id: "concepts", label: "Concepts", icon: "brain" },
  { id: "integration", label: "Integration & Operations", icon: "plug" },
];

export const docsArticles: DocArticle[] = [
  {
    slug: "architecture",
    title: "OSF Architecture",
    category: "overview",
    description: "How the Options Strategy Factory is structured end-to-end",
    order: 1,
    keywords: ["architecture", "overview", "backend", "frontend", "api"],
    sections: [
      { heading: "Monorepo Structure", body: "The project is split into frontend (Next.js 15, port 8030) and backend (NestJS, port 8031). The frontend handles the builder UI, strategy compilation, and package generation. The backend provides CRUD APIs for strategies, users, roles, audit logs, LLM calls, and compiler sessions." },
      { heading: "Data Flow", body: "User interacts with the 10-step builder → Zustand store persists state → On save, strategy is sent to backend (if online) or stored locally → Compilation reads the strategy package and produces an ExecutionObject → Execution portal displays the compiled output. The SCE (Strategy Compiler Engine) bridges requirements → architecture → rules → package → compilation." },
      { heading: "Frontend Stack", body: "Next.js 15 with App Router, Zustand for state, Tailwind CSS for styling, Framer Motion for animations, JSZip for package creation, jspdf for PDF export, @dnd-kit for drag-and-drop." },
      { heading: "Backend Stack", body: "NestJS with Prisma ORM, PostgreSQL database, JWT authentication, Helmet security headers, Throttler rate limiting, class-validator DTOs." },
    ],
  },
  {
    slug: "builder-overview",
    title: "10-Step Strategy Builder",
    category: "builder",
    description: "Complete guide to the strategy builder wizard",
    order: 1,
    keywords: ["builder", "wizard", "steps", "legs", "entry", "exit", "risk"],
    sections: [
      { heading: "Step 1 – Family Selection", body: "Choose from 12 strategy families (Short Straddle, Long Straddle, Short Strangle, Long Strangle, Iron Condor, Iron Fly, Butterfly, Calendar, Ratio Spread, Diagonal, Custom, Custom Multi-Leg). Each family has default leg configurations. Name your strategy and set risk profile (LOW/MEDIUM/HIGH/EXTREME/DEFINED)." },
      { heading: "Step 2 – Leg Builder", body: "Configure individual option legs: side (CE/PE), action (BUY/SELL), strike method (ATM/OTM/ITM/DELTA/PREMIUM), quantity, expiry, strike distance, and per-leg exit/stop parameters. Add unlimited legs." },
      { heading: "Step 3 — Entry Rules", body: "Build visual rule groups with AND/OR/NOT operators. Rules can check: price, time, premium, Greeks, indicator signals, or volatility conditions (six deterministic categories; probability and AI are strike/leg parameters, not entry-rule conditions). Each rule group has priority ordering." },
      { heading: "Step 4 – Strike Selection", body: "Configure how strikes are selected: offset from ATM, delta target, premium target, probability target, expected move, or AI-assisted. Supports per-leg targeting." },
      { heading: "Step 5 – Hedge Configuration", body: "Set hedge type (NONE/LEG_WISE/PORTFOLIO/DYNAMIC/DELTA/GAMMA). Configure distance, premium, lots, replacement rules, and re-hedge triggers. Supports per-leg targeting." },
      { heading: "Step 6 – Adjustment Studio", body: "Create adjustment templates with triggers and conditions. Types: PRICE, DELTA_NEUTRAL, GAMMA_NEUTRAL, PREMIUM, TIME, LEG, ROLL, REHEDGE, EXPIRY, AI. Each adjustment has priority, max executions, and cooling period." },
      { heading: "Step 7 – Risk Rules", body: "Configure stop loss (COMBINED_PREMIUM, LEG_PREMIUM, ATR, VWAP, DELTA, etc.), position sizing (LOTS/CAPITAL/MARGIN/RISK/PORTFOLIO), and portfolio-level rules (max margin, max delta/gamma/vega/theta, circuit breaker)." },
      { heading: "Step 8 – Exit Rules", body: "Define exit strategy: TARGET_POINTS, TARGET_PERCENT, PREMIUM, THETA_CAPTURE, IV_CRUSH, TIME, TRAILING, PARTIAL, AI. Configure partial exits, trailing activation, and time-based exits." },
      { heading: "Step 9 – Journal Config", body: "Configure trade journal capture: leg details, market snapshot, Greeks, premium, strikes, entry/exit, PnL, execution cost, slippage, margin. Enable AI notes and lessons learned." },
      { heading: "Step 10 – Outputs", body: "Generate the strategy package: download ZIP with markdown docs + JSON configs, compile to execution object, view DNA signature, export to CSV/PDF. The Compile Strategy button runs the full compiler pipeline." },
    ],
  },
  {
    slug: "compiler-pipeline",
    title: "Compiler Pipeline",
    category: "compiler",
    description: "How strategies are compiled from packages to execution objects",
    order: 1,
    keywords: ["compile", "pipeline", "execution object", "validation", "DNA"],
    sections: [
      { heading: "Package Generation", body: "The strategy package contains 17 files: 13 markdown documents (strategy doc, config summary, risk rules, journal template, knowledge base, leg builder, entry rules, strike selection, hedge config, adjustments, exit logic, state machine, developer logic), 1 README, and 3 JSON files (strategy config, metadata, DNA)." },
      { heading: "Compilation Steps", body: "1. Parse strategy markdown and JSON files. 2. Validate DNA hash and leg count consistency. 3. Validate configuration fields and types. 4. Check consistency across all components. 5. Generate ExecutionObject with metadata, config, legs, rules, DNA, and validation results." },
      { heading: "Execution Object", body: "The final compiled output contains: metadata (name, family, version, compiler timestamp), config (id, status, risk profile, market, position, strike, hedge), legs (option specifications with greeks), rules (entry, exit, risk, adjustments), DNA (hash, signature, leg count), and validation status." },
      { heading: "DNA Verification", body: "Each strategy has a DNA signature that can verify: leg count matches between metadata and actual legs, hash matches between strategy JSON and DNA file, and no tampering has occurred. This ensures reproducibility." },
    ],
  },
  {
    slug: "strategy-families",
    title: "Strategy Families",
    category: "concepts",
    description: "Detailed explanation of all 12 supported strategy families",
    order: 1,
    keywords: ["straddle", "strangle", "iron condor", "butterfly", "calendar", "ratio", "diagonal"],
    sections: [
      { heading: "Short Straddle", body: "Sell ATM Call + Sell ATM Put. Profit from low volatility/range-bound markets. Defined profit zone between breakevens, undefined risk on both sides. Best for HIGH/EXTREME risk profiles with tight stops." },
      { heading: "Long Straddle", body: "Buy ATM Call + Buy ATM Put. Profit from high volatility/big moves in either direction. Defined max loss (premium paid), unlimited profit potential. Best when expecting earnings/events." },
      { heading: "Short Strangle", body: "Sell OTM Call + Sell OTM Put. Wider profit zone than straddle, lower premium. Best for range-bound markets with defined support/resistance." },
      { heading: "Long Strangle", body: "Buy OTM Call + Buy OTM Put. Cheaper than straddle, needs bigger move to profit. Best for asymmetric volatility expectations." },
      { heading: "Iron Condor", body: "Sell OTM Put + Buy further OTM Put + Sell OTM Call + Buy further OTM Call. Defined risk, defined profit. Best for low volatility, range-bound markets. 4-leg structure." },
      { heading: "Butterfly", body: "Combination of 4 legs creating a defined-risk, defined-reward structure with a narrow profit zone. Best for pin-point price targets around earnings." },
      { heading: "Calendar Spread", body: "Buy a longer-term option + Sell a shorter-term option at same strike. Profit from time decay acceleration and volatility differences between expiries." },
      { heading: "Ratio Spread", body: "Unequal number of bought and sold options (e.g., 1:2 or 2:3 ratio). Creates directional bias with defined or undefined risk depending on structure." },
      { heading: "Diagonal Spread", body: "Combine different strikes and different expiries. Versatile structure that can be bullish, bearish, or neutral depending on configuration." },
    ],
  },
  {
    slug: "backtesting-engine",
    title: "Backtesting Engine",
    category: "backtesting",
    description: "How the backtesting system works for strategy validation",
    order: 1,
    keywords: ["backtest", "simulation", "PnL", "metrics", "drawdown", "sharpe"],
    sections: [
      { heading: "Overview", body: "The backtesting engine runs a deterministic synthetic option-path simulation (`POST /api/backtest/:strategyId`), not historical market data - every result is labelled `SYNTHETIC PATHS`. It supports initial capital, position sizing, commission models, and slippage, and applies configured currency stop-losses (COMBINED_PREMIUM/LEG_PREMIUM/PORTFOLIO, emergencyStop) and exit targets (TARGET_POINTS/TARGET_PERCENT/PREMIUM) plus strike-step assumptions. Unsupported configured rule types are reported in `appliedRules.unsupportedConfiguredRules` rather than silently ignored. Results include equity curves, drawdown analysis, and key performance metrics; this is not evidence of real historical performance." },
      { heading: "Backtest Config", body: "Configure: start/end dates, initial capital, position size (fixed lots or percent of capital), commission per leg (flat or percent), slippage (fixed points or percent), and market data source (mock or external API)." },
      { heading: "Metrics Calculated", body: "Total Return, Annualized Return, Max Drawdown, Sharpe Ratio, Sortino Ratio, Win Rate, Profit Factor, Number of Trades, Average Win/Loss, Maximum Consecutive Losses, Return on Max Drawdown (RoMaD)." },
      { heading: "Trade Simulation", body: "For each bar in the backtest period, the engine checks entry conditions → simulates order fills at candle close + slippage → tracks position PnL → evaluates exit conditions → records completed trades. Partial fills and limit order behavior are approximated." },
    ],
  },
  {
    slug: "knowledge-base",
    title: "Knowledge Base",
    category: "knowledge",
    description: "Using and extending the strategy knowledge base",
    order: 1,
    keywords: ["knowledge", "kb", "seed", "categories", "strategies", "patterns"],
    sections: [
      { heading: "Overview", body: "The knowledge base stores reusable strategy knowledge across 7 categories: STRATEGY (family-specific descriptions), PATTERN (market patterns), RULE (trading rules), LESSON (learned lessons), TEMPLATE (reusable templates), ARCHITECTURE (system architecture), MISTAKE (common mistakes)." },
      { heading: "Seeding", body: "The expanded 58-entry seed set is bundled in the frontend at src/data/knowledge-seed.ts (and backend/scripts/knowledge-seed-data.json). Click 'Seed Knowledge Base' on the Knowledge page to populate the backend or run node scripts/seed-knowledge.js from the backend directory for API-based seeding." },
      { heading: "Search", body: "Search across title, content, and tags. Filter by category. The knowledge engine (knowledge-engine.ts) provides multi-term search, similarity matching, and context building for the compiler workspace." },
    ],
  },
  {
    slug: "templates-library",
    title: "Templates & Library",
    category: "templates",
    description: "Using strategy templates and the shared library",
    order: 1,
    keywords: ["templates", "library", "reuse", "import", "export"],
    sections: [
      { heading: "Templates", body: "Templates are pre-built strategy configurations that can be used as starting points. Access via the Templates page. Each template includes family selection, default legs, and recommended risk settings. Create templates from existing strategies." },
      { heading: "Library", body: "The Strategy Library provides a categorized collection of reusable components: strategy patterns, entry/exit rule templates, adjustment templates, and risk rule configurations. Browse by category and import into your builder." },
      { heading: "Import/Export", body: "Export strategies as ZIP packages containing all documentation and JSON configs. Import ZIP packages from the Builder page or the dedicated Import page. The import validates DNA integrity and shows a preview before applying." },
    ],
  },

  {
    slug: "kuber-alpha-integration",
    title: "Kuber Alpha Integration & Sync",
    category: "integration",
    description: "How Strategy Factory authoring connects to Kuber Alpha registry, lifecycle, runtime and execution boundary",
    order: 1,
    keywords: ["kuber alpha", "integration", "sync", "outbox", "import", "lifecycle", "reconciliation", "readiness"],
    sections: [
      { heading: "Boundary", body: "Strategy Factory authors strategies (manual Builder, AI Builder, External Sources) and exports canonical definitions. Kuber Alpha owns the canonical registry, approval-bound lifecycle, runtime configs, account locking, RMS, runtime host, kill switches, audit and Vega/paper execution boundary. There is no Strategy Factory order path; legacy ASTRA start routes refuse Strategy Factory-imported configs with LEGACY_ASTRA_EXECUTION_BLOCKED." },
      { heading: "Sync and import", body: "Strategy saves enqueue StrategySyncOutbox rows. The worker signs the canonical envelope with HMAC service identity, POSTs to Kuber Alpha /api/v1/strategy-imports with Idempotency-Key, and retries transient failures with backoff (2s-300s, max attempts) until SENT or DEAD_LETTER. Kuber Alpha persists import requests/history, stores independent immutable definition copies and starts lifecycle at IMPORTED. Duplicates are idempotent; same version with different content conflicts (409). Reconciliation reports hash/version/lifecycle/deployment drift without overwriting ACTIVE versions; legacy definitions missing lifecycle rows can be backfilled as IMPORTED with audit." },
      { heading: "Lifecycle and runtime", body: "Explicit lifecycle: IMPORTED -> VALIDATED -> APPROVED (four-eyes, hash-bound) -> READY_FOR_DEPLOYMENT -> ACTIVE -> PAUSED/STOPPED/COMPLETED/FAILED. Deploy/activate requires an account lock (one live strategy per account by default), runtime config version, and registers a runner on the low-latency Runtime Host. Orders flow only through MasterOrderProcessor/RMS to the Vega boundary; ambiguous timeouts are never blindly retried." },
      { heading: "Readiness and remaining blockers", body: "Paper/simulated/local functional matrix T-01...T-31 passed; live read-only probes confirm service auth, sync IN_SYNC, calendar, runtime ops and safety (0 active deployments/orders). This is NOT production/live complete: Gate 4 is unsigned because external credentials for Vega live/paper/TalkStrategy, Aalap and KA Surya are missing (readiness:live 4/6), a real broker paper account is not provisioned, D-U11 thresholds need owner tuning, production secret vault/TLS/mTLS and paging notification test remain, a separate-host migration drill is recommended, live-signal certification is not granted and management sign-off is pending." },
    ],
  },
  {
    slug: "runtime-operations-safety",
    title: "Runtime Operations, Calendar, Auto-Suspend & Kill Switches",
    category: "integration",
    description: "Operator runbook summary for runtime health, RMS, trading calendar, auto-suspension and emergency controls",
    order: 2,
    keywords: ["runtime ops", "observability", "kill switch", "auto suspend", "calendar", "holiday", "rms", "audit"],
    sections: [
      { heading: "Runtime Operations screen", body: "Kuber Alpha Web /strategies/runtime-ops polls /api/v1/runtime/ops every 3 seconds and shows host status, latency tiles (evaluation, tick-to-evaluation, order path, Vega submit), live feed status/age, outbox lag, alerts, active deployments/accounts and L1-L4 kill switches. Read-only polling never runs on the feed hot path." },
      { heading: "Trading calendar and session", body: "TradingCalendarService holds NSE 2026 F&O holidays and special-session overrides. Entries outside a covered trading day/session fail closed (MARKET_CLOSED or MARKET_CALENDAR_UNAVAILABLE); risk-reducing exits are allowed outside session. Ops can view /api/v1/risk/market-calendar and update a date with an audited PUT. Special sessions with timings pending (e.g. 2026-11-08 Muhurat) fail closed until timings are configured." },
      { heading: "Auto-suspension", body: "AutoSuspendPolicyService suspends a strategy to PAUSED (or FAILED when configured) after consecutive critical execution/risk failures, an immediate daily realised-loss breach, or a Vega outage beyond the configured threshold. It writes STRATEGY_AUTO_SUSPENDED audit, blocks entries in the fast path and pauses the runtime runner; ops snapshot adds a critical alert and Prometheus gauge. Recovery requires an authorized lifecycle resume, which resets policy state." },
      { heading: "Kill switches", body: "L1/L2 block new entries and activation; L3 also cancels pending orders and squares off live instances; L4 additionally sets TRADING_AUTHORIZED=false. If the live registry cannot be proven, the endpoint returns 503 and touches nothing. Every action is audited." },
    ],
  },
  {
    slug: "security-service-auth",
    title: "Security, Service HMAC Auth & Secrets",
    category: "integration",
    description: "Authentication, RBAC, service-to-service signing, rate limits and local/production secret handling",
    order: 3,
    keywords: ["security", "hmac", "service auth", "jwt", "rbac", "secrets", "rate limit", "nonce"],
    sections: [
      { heading: "Human authentication", body: "Strategy Factory uses JWT + roles (admin/trader/analyst/viewer) with global guards and CSRF protection; Kuber Alpha uses JWT with a global /api authentication gate, explicit role policies on legacy and control-plane endpoints and rate-limited login. Public endpoints are limited to health/readiness, login and the Prometheus metrics endpoint." },
      { heading: "Service-to-service HMAC", body: "Strategy Factory signs import/reconcile requests with headers X-Service-Id, X-Service-Timestamp, X-Service-Nonce and X-Service-Signature = HMAC-SHA256(METHOD\\nPATH\\nsha256_hex(rawBody)\\ntimestamp\\nnonce). Kuber Alpha validates timestamp within the replay window, constant-time signature, and records the nonce in PostgreSQL ka_service_auth_nonces (migration 016) to reject replay. Missing secret returns 503 fail-closed; invalid/tampered/expired/missing returns 401; replayed nonce returns 409." },
      { heading: "Secrets", body: "Tracked appsettings.json contains empty secret fields and .gitignore excludes local config, App_Data and runtime data. Local development secrets live in ignored appsettings.Local.json/backend .env.local and are never printed or committed. Production must provision secrets via environment/secret manager, rotate local-dev credentials, use TLS/reverse proxy and optionally mTLS." },
      { heading: "Safety rules", body: "No live trades are enabled from Strategy Factory. Kuber Alpha starts with zero active deployments and ASTRA 100-104 inactive; legacy imported starts are guarded. Production live authorization requires Gate 4 sign-off." },
    ],
  },
  {
    slug: "ui-screen-map",
    title: "UI Screen Map: Strategy Factory & Kuber Alpha Web",
    category: "integration",
    description: "How screens are grouped and where help lives in both applications",
    order: 4,
    keywords: ["ui", "screens", "navigation", "help", "documentation", "sidebar", "kuber alpha web"],
    sections: [
      { heading: "Strategy Factory", body: "Five sidebar groups focused on the strategy lifecycle: Factory (/dashboard, /strategies Strategy Bank, /builder, /testing Test & Validate, /readiness Kuber Alpha Readiness); Build (/ai-builder, /external-sources, /rule-templates, /templates, /library, /knowledge, /compare); Validate (/compiler/sessions, /backtest, /import); Connectivity (/connectivity Engine Connectivity with Lakshmi read-only status, DXCC engine live status, API & Connectivity and preserved Vega documentation; /docs Documentation); Manage (/versions, /adjustments, /settings, /admin with /admin/users and /admin/roles). Trading operations (positions, portfolio, executions, signals, strategy instances, alerts, reports, market, watchlist, journal, monitoring) were retired from Strategy Factory in Stage 2 and are owned by Kuber Alpha; their old URLs redirect to /dashboard. Legacy helper redirects (/compiler, /library/*, /journal-templates) land on their canonical screen." },
      { heading: "Strategy Factory help and docs", body: "Every retained application page (26 static + 5 dynamic detail routes, plus the Engine Connectivity hub) maps to a detailed help article via help-topics.ts; page titles and custom headers include a ? trigger and the floating ? opens the current page's help. The merged help library is limited to retained Strategy Factory surfaces across 11 categories, and /docs contains long-form documentation including Integration & Operations. Tests scan src/app for pages and guard route coverage, inline triggers, article detail, sidebar coverage and related-topic integrity." },
      { heading: "Kuber Alpha Web", body: "Sidebar groups: Strategies (Astra, Strategy Builder, Options Chain, Import Center, Strategy Management, Runtime Operations, Strategy Bot, planned Narmada/Pragnya/Yamuna marked Planned); Engines (Suchak, Manthan, Kavach, Rakshak, Chitragupta, Chanakya, Algo, Spikewatch, Garuda); Tracking (Terminal, Positions, Order Book, Tradebook, Portfolio, Paper Trading, Risk Cockpit, Trade Logs); System (War Room, AI Hub, Momentum Radar, Third Eye Radar, Alerts, Reports, Settings, Project Summary, Architecture). Dashboard aliases /strategies and /engines are documented breadcrumb roots." },
      { heading: "Kuber Alpha Web help", body: "The TopBar Help & Glossary modal (also ? key / command palette) shows page-specific help and tips from routeMeta.ts, keyboard shortcuts, a glossary including new integration/runtime terms and a screen directory grouped by module. Planned modules show an honest Coming Soon screen and are labelled Planned rather than Live." },
    ],
  },
];

export function getDocBySlug(slug: string): DocArticle | undefined {
  return docsArticles.find((a) => a.slug === slug);
}

export function getDocsByCategory(category: string): DocArticle[] {
  return docsArticles.filter((a) => a.category === category).sort((a, b) => a.order - b.order);
}

export function searchDocs(query: string): DocArticle[] {
  const q = query.toLowerCase();
  return docsArticles.filter((a) =>
    a.title.toLowerCase().includes(q) ||
    a.description.toLowerCase().includes(q) ||
    a.keywords.some((k) => k.toLowerCase().includes(q)) ||
    a.sections.some((s) => s.body.toLowerCase().includes(q))
  );
}

export function getCategoryLabel(id: string): string {
  return docCategories.find((c) => c.id === id)?.label || id;
}