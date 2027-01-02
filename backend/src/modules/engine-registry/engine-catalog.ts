import {
  EngineDescriptor,
  EngineId,
  EngineRegistryOverview,
} from './engine-registry.types';

/**
 * Canonical, evidence-backed Engine Registry.
 *
 * Sources inspected (16 Dec 2026):
 *   - API Docs/Ganesh_API_Integration_Documentation_12082026.md
 *   - API Docs/Surya_ExternalEngine_API_Integration_Documentation_31082026.md
 *   - API Docs/Suchak_API_Integration_Documentation_12082026.md
 *   - API Docs/TalkDelta_API_Integration_Documentation_12082026.md
 *   - API Docs/TalkOptions_API_Documentation_11122026.md
 *   - API Docs/vega_12082026/TalkStrategy-API-Reference.md
 *   - API Docs/GreeksAPI_07092026
 *   - API Docs/Aalap_API_DOCUMENTATION.md
 *   - API Docs/WebSocket-Integration-Guide-v2.2.md
 *   - Kuber Alpha Gateway source under
 *     E:\Kuber Alpha080826_Rohit\KuberAlpha_Deployment_Package\KuberAlpha.Gateway
 *   - AlgoEngines unified backend source under
 *     E:\AlgoEngines\AlgoEngines\backend\engines
 *
 * Nothing in this file asserts live connectivity. Live status is produced by
 * EngineConnectivityService. Capability evidence is recorded separately so a
 * source-only route declaration is never confused with a verified API.
 */

const ENGINE_LIST: EngineDescriptor[] = [
  {
    id: 'ganesh',
    name: 'Ganesh',
    category: 'MARKET_DATA',
    purpose: 'Historical and broadcast OHLC/candlestick data service for NSE and BSE instruments.',
    capabilities: ['ohlc'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Login (POST /api/Auth/Login)',
      'Auth check (GET /api/Broadcast/test-auth)',
      'GetOHLC for NSE token (POST /api/Broadcast/GetOHLC)',
      'Required-token OHLC, combined OHLC, expression OHLC, ByContract OHLC',
      'BSE GetOHLC and ByContract OHLC',
    ],
    apiEndpoints: [
      'POST /api/Auth/Login',
      'GET /api/Broadcast/test-auth',
      'POST /api/Broadcast/GetOHLC',
      'POST /api/Broadcast/GetRequiredTokenOHLC',
      'POST /api/Broadcast/combined-ohlc',
      'POST /api/Broadcast/Expression-ohlc',
      'POST /api/Broadcast/ByContract-ohlc',
      'POST /api/BroadcastBse/GetOHLC',
      'POST /api/BroadcastBse/ByContract-ohlc',
    ],
    documentation: ['API Docs/Ganesh_API_Integration_Documentation_12082026.md'],
    connectivity: {
      method: 'HTTP REST/JSON',
      documentedBaseUrl: 'http://192.168.190.120:9081',
      auth: 'Bearer JWT from /api/Auth/Login + x-bypass header',
      env: ['GANESH_BASE_URL', 'GANESH_USERNAME', 'GANESH_PASSWORD', 'GANESH_XBYPASS'],
      probeEndpoint: 'POST /api/Auth/Login; GET /api/Broadcast/test-auth',
      requestSchema: 'JSON body ({token, from, to, cursor, pageSize, bucketSize, instrument, AlgoIQToken, Strategy})',
      responseSchema: '{Status, StatusCode, Message, Result:{Data:[{Timestamp,Token,Open,High,Low,Close}], NextCursor, HasMore}}',
    },
    inputData: ['Instrument token', 'Epoch-ms from/to', 'bucketSize (e.g. "1 min")', 'instrument segment'],
    outputData: ['OHLC candles with epoch-ms Timestamp, Token, Open, High, Low, Close', 'cursor pagination'],
    instruments: 'NSE/BSE instruments, indices (IXCM), futures/options tokens',
    frequency: 'Historical range query; bucket sizes documented include 1/2/3/5/15 minute and higher',
    errorCodes: ['HTTP 400 with Status=false for unsupported bucket/invalid request', 'HTTP 401/403 on auth failure'],
    timeoutBehavior: 'Client-side timeout required; observed some wide historical ranges take multiple seconds',
    retryMechanism: 'Not documented by Ganesh; Strategy Factory probe does not auto-retry',
    version: 'Documentation version 1.0 (dated 12 Aug 2026)',
    dependencies: ['Network reachability to documented host', 'x-bypass value', 'valid Ganesh credentials'],
    integration: {
      status: 'PARTIAL',
      codePaths: [
        'backend/src/modules/market-data/ganesh.client.ts',
        'backend/src/modules/market-data/ganesh-freshness.gate.ts',
        'backend/src/modules/market-data/market-data.service.ts',
      ],
      notes:
        'Ganesh OHLC client + freshness/integrity gate implemented in market-data module (read-only endpoint /api/market-data/ganesh/ohlc). Used by the engine dependency resolver and historical data checks; live broadcast comes from Lakshmi. Strategy Factory has no market/alerts pages and backtests are deterministic synthetic paths (labelled synthetic).',
    },
  },
  {
    id: 'surya',
    name: 'Surya',
    category: 'REFERENCE_DATA',
    purpose: 'Exchange-file master-data platform (contracts, securities, bhavcopies, SPAN, expiries) and ingestion automation.',
    capabilities: ['instrument-master'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Public health (GET /health)',
      'MasterData datasets (GET /api/v1/MasterData/data?definitionId=...)',
      'Exchange file manager monitoring/run-daily',
      'Auth login and client approval',
      'Ingestion download',
    ],
    apiEndpoints: [
      'GET /health',
      'POST /api/v1/auth/login',
      'GET /api/v1/MasterData/data',
      'GET /api/v1/exchangefilemanager/monitoring',
      'POST /api/v1/exchangefilemanager/run-daily',
      'GET /api/v1/ingestion/download',
    ],
    documentation: ['API Docs/Surya_ExternalEngine_API_Integration_Documentation_31082026.md'],
    connectivity: {
      method: 'HTTP REST/JSON',
      documentedBaseUrl: 'http://192.168.190.120:9191',
      auth: 'X-API-KEY header (+ optional X-CLIENT-CODE); admin login endpoints use JWT',
      env: ['SURYA_BASE_URL', 'SURYA_API_KEY', 'SURYA_CLIENT_CODE', 'SURYA_DEFINITION_ID', 'SURYA_TIMEOUT_MS'],
      probeEndpoint: 'GET /health; GET /api/v1/MasterData/data?definitionId=1&page=1&pageSize=1',
      requestSchema: 'Query params definitionId, page, pageSize and dataset filters',
      responseSchema: '{success, message, isStaleData, fileLastModified, ...data}',
    },
    inputData: ['definitionId and optional filters (TckrSymb, XpryDt, StrkPric, OptnTp, ...)'],
    outputData: ['Contract/master rows incl. token, expiry, strike, option type, lot size'],
    instruments: 'NSE/BSE/MCX equities, derivatives and exchange files (30 definition IDs)',
    frequency: 'Daily exchange-file ingestion; query on demand',
    errorCodes: ['HTTP 401 with {"success":false,"error":"Unauthorized Access.",...} when X-API-KEY is missing/invalid'],
    timeoutBehavior: 'Documented timeout not stated; Strategy Factory uses configurable SURYA_TIMEOUT_MS',
    retryMechanism: 'Strategy Factory instrument-master lookup uses negative cache for 5 minutes; no automatic retry loop',
    version: 'Surya Engine API Reference Version 2',
    dependencies: ['Exchange-file ingestion pipeline', 'API key'],
    integration: {
      status: 'PARTIAL',
      codePaths: [
        'backend/src/modules/reference-data/instrument-master.service.ts',
        'backend/scripts/live-readiness.ts',
      ],
      notes:
        'InstrumentMasterService (reference-data module) implements the documented MasterData lookup and is used by the Lakshmi ATM option subscription and strategy diagnostics. Strategy Factory does not execute orders; configure SURYA_BASE_URL/SURYA_API_KEY for reference-data lookups.',
    },
  },
  {
    id: 'suchak',
    name: 'Suchak',
    category: 'ANALYTICS',
    purpose: 'Technical indicator computation and screener/runtime API (documented as REST API v2).',
    capabilities: ['indicator-calculation'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Auth login (POST /auth/login)',
      'Indicator value (POST /api/v1/indicator/value)',
      'Dashboard/status (GET /status, GET /dashboard/fast)',
      'Candles (GET /candles/:symbol) and LTP stream',
      'Screeners, instruments, symbol search, broadcast endpoints',
    ],
    apiEndpoints: [
      'POST /auth/login',
      'POST /api/v1/indicator/value',
      'GET /status',
      'GET /dashboard/fast',
      'GET /candles/:symbol',
      'GET /api/ltp-stream',
      'GET /screeners',
      'GET /api/debug/plugins',
      'GET /broadcast/status',
    ],
    documentation: ['API Docs/Suchak_API_Integration_Documentation_12082026.md'],
    connectivity: {
      method: 'HTTP REST/JSON',
      documentedBaseUrl: 'http://localhost:8060',
      auth: 'JWT Bearer from POST /auth/login for protected endpoints; indicator value is marked public',
      env: ['SUCHAK_BASE_URL', 'SUCHAK_USERNAME', 'SUCHAK_PASSWORD', 'SUCHAK_TOKEN'],
      probeEndpoint: 'GET /status; POST /auth/login',
      requestSchema: 'Indicator: {token|symbol, indicator, timeframe, parameters, candleState, exchange}',
      responseSchema: '{success, symbol, timeframe, indicator, value, timestamp}',
    },
    inputData: ['Instrument token/symbol', 'indicator name', 'timeframe', 'parameters'],
    outputData: ['Indicator value(s), screener rows, candles, status'],
    instruments: 'NSE/BSE equities, indices, futures and options',
    frequency: 'On-demand plus live stream/screener runtime',
    errorCodes: ['400/404 with {success:false,message} for unsupported indicator/request', '401 on login failure'],
    timeoutBehavior: 'Not documented; gateway config uses 60 s timeout',
    retryMechanism: 'Not documented in API reference',
    version: 'REST API Reference v2.0',
    dependencies: ['OHLC input (Ganesh/Market Data)', 'running Suchak service on documented port'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'No Strategy Factory Suchak client exists. The documented standalone service on localhost:8060 is not listening; Kuber Alpha Gateway /api/suchak/engine/* returns 502 UPSTREAM_UNAVAILABLE. Kuber Alpha has a separate in-process SuchakService (used by ASTRA) that polls a GaneshService; it is not the documented REST v2 API and its Ganesh upstream is misconfigured/unreachable.',
    },
  },
  {
    id: 'talkdelta',
    name: 'TalkDelta Prime',
    category: 'ANALYTICS',
    purpose: 'Portfolio, Greeks, MTM and Value-at-Risk analytics service (TalkDelta Prime API).',
    capabilities: ['portfolio-analytics', 'greeks-calculation'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'GET /portfolio (all portfolios, greeks, P&L, positions)',
      'POST /portfolio (filtered portfolio)',
      'GET /var and POST /var (scenario/VAR analysis)',
      'GET /var/{name}',
      'POST /portfolio/push, POST /var/push, POST /tradetrail',
    ],
    apiEndpoints: [
      'GET /portfolio',
      'POST /portfolio',
      'GET /var',
      'GET /var/{name}',
      'POST /var',
      'POST /var/push',
      'POST /portfolio/push',
      'POST /tradetrail',
    ],
    documentation: ['API Docs/TalkDelta_API_Integration_Documentation_12082026.md'],
    connectivity: {
      method: 'HTTP REST/JSON',
      documentedBaseUrl: 'http://localhost:5000',
      auth: 'No auth documented (internal service)',
      env: ['TALK_DELTA_BASE_URL'],
      probeEndpoint: 'GET /portfolio; GET /var',
      requestSchema: 'Portfolio filter {portfolioName?}; VAR {portfolioName, steps, inc}',
      responseSchema: '{s:"success"|"error", src:"ApiPublisher (LIVE)"|"ApiPublisher", data|portfolios:[...]}',
    },
    inputData: ['Portfolio push data / optional portfolio name, VAR steps and increment'],
    outputData: ['Portfolio Greeks, MTM, positions; VAR scenarios'],
    instruments: 'Derivatives portfolios (underlying/portfolio based)',
    frequency: 'Push or on-demand query',
    errorCodes: ['Response envelope s="error" for application failures'],
    timeoutBehavior: 'Not documented; gateway config uses 30 s',
    retryMechanism: 'Not documented',
    version: 'TalkDelta Prime API (documented 12 Aug 2026)',
    dependencies: ['TalkDelta data publisher/push'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'No Strategy Factory client. Kuber Alpha Gateway proxy /api/talkdelta/prime/* returns 502 because localhost:5000 is refused. A service at 192.168.190.106:5000 answers GET /health but returns 404 for documented /portfolio and /var, so it is not a compatible TalkDelta endpoint.',
    },
  },
  {
    id: 'talkoptions',
    name: 'TalkOptions API',
    category: 'ANALYTICS',
    purpose: 'Options analytics API platform: market, OI, IV, option chain, strategy analytics, contracts and more.',
    capabilities: ['options-analytics', 'portfolio-analytics'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Auth login with x-bypass',
      'Market reports, IV/OI/option-chain analytics (279 documented endpoints)',
      'Strategies builder, payoff, Greeks, margin helpers',
      'Search/contracts/profile endpoints',
    ],
    apiEndpoints: [
      'POST /api/Auth/Login',
      'GET /api/NSEContracts/GetExpiries',
      'POST /api/AnalysisOptions/OptionChain',
      'GET/POST via documented controller/action routes',
    ],
    documentation: ['API Docs/TalkOptions_API_Documentation_11122026.md'],
    connectivity: {
      method: 'HTTPS REST/JSON (Cloudflare fronted)',
      documentedBaseUrl: 'https://webapi.talkoptions.in',
      auth: 'x-bypass header + Bearer JWT from /api/Auth/Login',
      env: ['TALKOPTIONS_BASE_URL', 'TALKOPTIONS_USERNAME', 'TALKOPTIONS_PASSWORD', 'TALKOPTIONS_XBYPASS'],
      probeEndpoint: 'GET /; POST /api/Auth/Login; GET /api/NSEContracts/GetExpiries',
      requestSchema: 'Controller/action specific JSON/query; login {UserName,Password,...} with x-bypass',
      responseSchema: 'Envelope varies by controller ({status,statusCode,message,result} or {Status,StatusCode,Message,Result})',
    },
    inputData: ['Instrument/expiry/strike/option type', 'strategy legs', 'auth credentials'],
    outputData: ['Option chain, IV/OI analytics, greeks, payoff/margin results'],
    instruments: 'NSE/BSE indices, equities and derivatives',
    frequency: 'On-demand queries; separate WebSocket for real-time feed',
    errorCodes: ['401 {"status":false,"statusCode":401,"message":"Token is invalid or not provided."}'],
    timeoutBehavior: 'Not stated; gateway config uses 30 s',
    retryMechanism: 'Not documented; token cached by clients',
    version: 'Documentation dated 11 Dec 2026 (279 endpoints advertised)',
    dependencies: ['TalkOptions backend', 'valid user credentials', 'x-bypass value'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'No Strategy Factory client. Kuber Alpha Gateway TalkOptions proxy has BaseUrl and x-bypass but UserName/Password/Token are empty, so its read probe returns 401 token invalid. Direct HTTPS root answered 200 (Cloudflare), but authenticated API access is not configured or verified.',
    },
  },
  {
    id: 'greeks',
    name: 'Options Greek Engine',
    category: 'ANALYTICS',
    purpose: 'Central option pricing, implied volatility, Greeks and scenario analysis service.',
    capabilities: ['greeks-calculation'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'v1 compatibility Greek calculations (GET /api/greeks/...)',
      'v2 Black-Scholes price/Greeks/all/batch (POST /api/v2/greeks/...)',
      'Portfolio/position Greeks aggregation, scenario/shock, matrix',
    ],
    apiEndpoints: [
      'GET /api/greeks/delta-call',
      'POST /api/v2/greeks/calculate',
      'POST /api/v2/greeks/all',
      'POST /api/v2/greeks/portfolio',
      'POST /api/v2/greeks/scenario',
    ],
    documentation: ['API Docs/GreeksAPI_07092026'],
    connectivity: {
      method: 'HTTP REST/JSON',
      documentedBaseUrl: 'http://localhost:5000',
      auth: 'v1 endpoints no auth; v2 endpoints X-API-KEY (development default documented as dev-key-123)',
      env: ['GREEKS_BASE_URL', 'GREEKS_API_KEY'],
      probeEndpoint: 'GET /api/greeks/delta-call?...',
      requestSchema: 'v1 query params spot, interest, strike, expiryDays, iv, dividend; v2 JSON option fields',
      responseSchema: 'v1 bare number; v2 {success, data, metadata:{model,engineVersion,...}}',
    },
    inputData: ['Spot, strike, expiry, IV, rate, dividend, option type'],
    outputData: ['Theoretical price, IV, first/second/higher-order Greeks, scenario results'],
    instruments: 'European options (generic option mathematics)',
    frequency: 'On-demand calculation',
    errorCodes: ['HTTP 401 for v2 invalid/missing API key', 'Documented error envelope'],
    timeoutBehavior: 'Not documented',
    retryMechanism: 'Not documented',
    version: 'API v2.0.0 (v1 compatibility included)',
    dependencies: ['Running service on documented port'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'No Strategy Factory integration; localhost:5000 is not listening. Documented base URL conflicts with TalkDelta Prime documentation (both use localhost:5000). Kuber Alpha has GreeksEngine config but no verified live use. Host 192.168.190.106:5000 answers /health but documented Greek endpoints return 404.',
    },
  },
  {
    id: 'aalap',
    name: 'Aalap Trade Connector',
    category: 'SIGNAL_SOURCE',
    purpose: 'Aalap trading platform API used as an external strategy-signal source (STRATEGY_ENTRY webhooks and closed-call exits).',
    capabilities: ['trading-signals'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Public health (GET /api/Health)',
      'Login with x-bypass, JWT-authenticated analytics/strategy endpoints',
      'Signal dashboard data used to derive strategy catalog',
      'Inbound STRATEGY_ENTRY webhook (X-Webhook-Secret) handled by Strategy Factory',
    ],
    apiEndpoints: [
      'GET /api/Health',
      'POST /api/Auth/Login',
      'GET /api/AalapReports/GetSignalDashboardData (documented report)',
      'POST webhook -> Strategy Factory /api/external-sources/:id/webhook',
    ],
    documentation: ['API Docs/Aalap_API_DOCUMENTATION.md', 'API Docs/Aalap_Trade_Call_Generation_Complete_Flow.docx'],
    connectivity: {
      method: 'HTTP REST/JSON + inbound webhook',
      documentedBaseUrl: 'http://192.168.190.106:1120',
      auth: 'x-bypass header for auth; JWT Bearer for plan-gated endpoints; webhook X-Webhook-Secret',
      env: ['AALAP base URL/credentials stored encrypted in ExternalSourceConnection (not env)'],
      probeEndpoint: 'GET /api/Health',
      requestSchema: 'Login {UserName,Password,isBrokerLogin:false} + x-bypass; webhook STRATEGY_ENTRY body',
      responseSchema: '{Status,StatusCode,Message,Result} envelope',
    },
    inputData: ['Aalap login credentials and bypass key', 'STRATEGY_ENTRY webhook payloads', 'closed-call poll results'],
    outputData: ['Strategy catalog codes, entry signals, close/exit signals'],
    instruments: 'Aalap strategy universe (underlying/legs supplied in signals)',
    frequency: 'Event-driven webhook + periodic poll',
    errorCodes: ['HTTP 400 for malformed webhook', 'PLAN-DENIED/401 mapped by connector', 'Provider-level StatusCode inspected in addition to HTTP status'],
    timeoutBehavior: 'Strategy Factory connector uses bounded timeout',
    retryMechanism: 'Signal ingestion is idempotent by idempotencyKey; held/unmapped signals can be replayed',
    version: 'API v1 (document dated 11 Dec 2026)',
    dependencies: ['External source registration with encrypted credentials', 'reachable Aalap API'],
    integration: {
      status: 'PARTIAL',
      codePaths: [
        'backend/src/modules/external-source/provider-adapters/aalap-provider-adapter.ts',
        'backend/src/modules/external-source/provider-adapters/provider-adapter.router.ts',
      ],
      notes:
        'Aalap connector exists for external source CONFIGURATION (connection test, catalog discovery, mapping). Runtime signal ingestion, instances and execution were retired from Strategy Factory in Stage 2 — Kuber Alpha owns signal gateway and execution.',
    },
  },
  {
    id: 'kuber-alpha',
    name: 'Kuber Alpha',
    category: 'ORCHESTRATION',
    purpose: 'Strategy OS / orchestration gateway: canonical strategy import, risk governance, signed service handshake and engine health (execution/orders/positions are owned by Kuber Alpha).',
    capabilities: ['strategy-orchestration'],
    capabilityEvidence: 'SOURCE_INSPECTION',
    supportedOperations: [
      'Gateway health and engine status',
      'Login and JWT-protected APIs',
      'Canonical strategy import and sync reconcile',
      'Master risk-governance evaluation and two-way handshake',
      'Runtime, order, position and execution operations owned by Kuber Alpha (not called by Strategy Factory)',
    ],
    apiEndpoints: [
      'GET /api/health',
      'POST /api/auth/login',
      'GET /api/engines/status',
      'POST /api/v1/strategy-imports',
      'POST /api/v1/strategy-sync/reconcile',
      'POST /api/v1/strategy-sync/handshake',
      'POST /api/v1/risk-governance/strategy-factory/{id}/evaluate',
    ],
    documentation: [
      'docs/strategy-factory-architecture-audit/STRATEGY_FACTORY_KUBER_ALPHA_INTEGRATION_CONTRACT.md',
      'docs/master-risk-governance/README.md',
      'docs/master-testing/KUBER_ALPHA_INTEGRATION_REPORT.md',
    ],
    connectivity: {
      method: 'HTTP REST/JSON',
      documentedBaseUrl: 'http://127.0.0.1:5002',
      auth: 'JWT Bearer from POST /api/auth/login; /api/health is public',
      env: ['KUBER_ALPHA_BASE_URL', 'KUBER_ALPHA_USERNAME', 'KUBER_ALPHA_PASSWORD'],
      probeEndpoint: 'GET /api/health; POST /api/auth/login; GET /api/engines/status',
      requestSchema: 'Login {Username,Password}; canonical strategy envelope; risk-governance evaluate; signed handshake',
      responseSchema: 'Gateway JSON; health {status, details:{engines:[...]}}; import/risk validation result',
    },
    inputData: ['Canonical strategy definitions (with riskGovernance)', 'Risk-governance evaluate requests', 'Signed service handshake requests'],
    outputData: ['Gateway/engine health', 'Import/duplicate status and identifiers', 'Risk-governance validation status', 'Handshake verification'],
    instruments: 'N/A — orchestration only (Kuber Alpha owns execution, orders and positions)',
    frequency: 'On-demand (canonical publish, governance refresh, handshake)',
    errorCodes: ['HTTP 401/403', 'Canonical export/sync error codes; governance validation status'],
    timeoutBehavior: 'Strategy Factory client uses KUBER_ALPHA_TIMEOUT_MS; no order retry',
    retryMechanism: 'Strategy-sync outbox exponential backoff, idempotency key, dead-letter on permanent 4xx',
    version: 'Local .NET 8 gateway (debug build observed)',
    dependencies: ['Local gateway process', 'fixed auth (current dev placeholder admin/kuber2026)', 'configured engine upstreams'],
    integration: {
      status: 'PARTIAL',
      codePaths: [
        'backend/src/modules/strategy-sync/strategy-sync.service.ts',
        'backend/src/modules/risk-governance/risk-governance.service.ts',
        'backend/src/modules/integration-settings/integration-settings.service.ts',
        'backend/scripts/live-readiness.ts',
      ],
      notes:
        'Stage 2 boundary: Strategy Factory publishes canonical definitions, risk governance and integration handshake to Kuber Alpha only. Direct order handoff, strategy launch/exit, runtime links and net-position relay were retired from Strategy Factory; Kuber Alpha owns all trading, runtime and execution.',
    },
  },
  {
    id: 'vega',
    name: 'Vega / TalkStrategy',
    category: 'EXECUTION',
    purpose: 'Vega / TalkStrategy execution engine API — technical documentation preserved read-only. Execution belongs to Kuber Alpha; Strategy Factory does not send orders or hold a Vega transport.',
    capabilities: ['order-execution'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Auth login/logout/refresh',
      'Messaging health',
      'Orders place/cancel (modify documented as stub)',
      'Strategy exit/cancel actions',
      'Book/positions/contracts/subscriptions',
    ],
    apiEndpoints: [
      'POST /api/auth/login',
      'GET /api/messaging/health',
      'POST /api/orders/place',
      'POST /api/orders/cancel',
      'POST /api/strategy/{id}/exit',
      'POST /api/strategy/{id}/cancel',
    ],
    documentation: ['API Docs/vega_12082026/TalkStrategy-API-Reference.md'],
    connectivity: {
      method: 'HTTP REST/JSON -> ZeroMQ TradeEngine (documented)',
      documentedBaseUrl: 'http://localhost:50000',
      auth: 'JWT Bearer HS256, 12-hour expiry; /api/messaging/health public',
      env: ['VEGA_BASE_URL', 'VEGA_USERNAME', 'VEGA_PASSWORD', 'VEGA_TIMEOUT_MS'],
      probeEndpoint: 'GET /api/messaging/health; POST /api/auth/login',
      requestSchema: 'Documented Vega/TalkStrategy API reference (preserved read-only)',
      responseSchema: '{success,...} documented API envelopes',
    },
    inputData: ['Documentation reference only — Strategy Factory has no Vega execution integration'],
    outputData: ['Informational outputs / technical documentation (read-only)'],
    instruments: 'N/A — execution engine documentation only',
    frequency: 'Documentation only',
    errorCodes: ['Documented Vega HTTP/auth error reference'],
    timeoutBehavior: 'N/A in Strategy Factory (execution connectivity owned by Kuber Alpha)',
    retryMechanism: 'N/A in Strategy Factory',
    version: 'TalkStrategy API reference (12 Aug 2026), ASP.NET Web API 5.2.9/.NET Framework 4.7.2',
    dependencies: ['Running TalkStrategy API', 'ZeroMQ TradeEngine on 5580/5570/5586 per doc'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'Stage 2 boundary: Vega documentation is preserved read-only in API Docs/vega_12082026 and PROJECT_AUDIT_DOCUMENTATION. Strategy Factory no longer sends orders or holds a Vega execution transport; Kuber Alpha is the sole order origin and Vega is its execution engine.',
    },
  },
  {
    id: 'kavach',
    name: 'Kavach',
    category: 'RISK',
    purpose: 'Risk monitoring, delta/price limits, hedging/adjustment workflows and circuit-breaker rules (source-declared; no standalone API contract in API Docs).',
    capabilities: ['risk-monitoring', 'adjustment-rules'],
    capabilityEvidence: 'SOURCE_INSPECTION',
    supportedOperations: [
      'Observed source routes (AlgoEngines Kavach): portfolios, evaluate, hedge, stop, strategies, alerts, emergency-stop, validate-order, pnl',
      'Kuber Alpha in-process endpoints: strategies, portfolio, alerts, validate, emergency-stop',
    ],
    apiEndpoints: [
      'GET /status (AlgoEngines source)',
      'POST /evaluate (AlgoEngines source)',
      'POST /hedge/:id, POST /stop/:id (AlgoEngines source)',
      'GET /api/kavach/strategies (Kuber Alpha in-process route)',
    ],
    documentation: [
      'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\kavach\\index.js',
      'E:\\Kuber Alpha080826_Rohit\\KuberAlpha_Deployment_Package\\KuberAlpha.Gateway\\Kavach\\KavachController.cs',
    ],
    connectivity: {
      method: 'HTTP REST (source-declared; no authoritative external API documentation located)',
      documentedBaseUrl: null,
      auth: 'Not documented for standalone engine; Kuber Alpha in-process route uses gateway JWT',
      env: ['KAVACH_BASE_URL'],
      probeEndpoint: 'GET /health|/status only if KAVACH_BASE_URL is configured',
      requestSchema: 'Not verified against a documented external contract',
      responseSchema: 'Not verified against a documented external contract',
    },
    inputData: ['Positions/portfolio, limits, adjustment rules (per source, unverified live)'],
    outputData: ['Risk alerts, validation decisions, hedge/stop actions (per source, unverified live)'],
    instruments: 'Not verified live',
    frequency: 'Not verified live',
    errorCodes: ['Not documented externally'],
    timeoutBehavior: 'Not documented',
    retryMechanism: 'Not documented',
    version: 'Not declared in API Docs (source tree only)',
    dependencies: ['Standalone engine process and its market/portfolio inputs; not running here'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'No Strategy Factory Kavach client or rule-delivery path exists. Kuber Alpha /api/kavach/* responds 200 from an in-process placeholder service (zero positions, isEnabled=false, zero-delta default state); it is not the standalone Kavach engine. AlgoEngines Kavach source exists but orchestrator/port 3010 is not running. Do not treat gateway 200s as Kavach connectivity.',
    },
  },
  {
    id: 'lakshmi',
    name: 'Lakshmi Algo WebSocket',
    category: 'REALTIME_FEED',
    purpose:
      'Lakshmi AlgoWSServer market-data WebSocket broadcast feed for NSE/BSE/MCX (Level 1 quotes, Level 2 depth). Single authoritative live broadcast API for the platform.',
    capabilities: ['realtime-market-feed', 'tick-distribution'],
    capabilityEvidence: 'DOCUMENTED_API',
    supportedOperations: [
      'Connect wss://wssreact.talkoptions.in/?token=<deterministic-connection-token> (auto-{appname}...)',
      'Hello/heartbeat policy discovery (get_policy) and ping -> pong',
      'Subscribe/unsubscribe with requestId at exchange/feedSegment/token level 1 or 2 (ACK/NACK)',
      'Resolve CM/FO/CD instrument tokens from Surya master data; IX_CM proprietary index tokens (Appendix A)',
      'Reconnect and resubscribe desired streams; parse type 100/101 envelopes with nested JSON data',
    ],
    apiEndpoints: ['WSS /?token=<connection_token>'],
    documentation: ['API Docs/Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.md'],
    connectivity: {
      method: 'WebSocket over TLS (wss), UTF-8 JSON text frames',
      documentedBaseUrl: 'wss://wssreact.talkoptions.in/',
      auth:
        'No-auth identification mode: deterministic non-guest connection token query (auto-{appname}); any unique token accepted today, not a secret credential',
      env: ['LAKSHMI_WS_URL', 'LAKSHMI_WS_TOKEN', 'LAKSHMI_WS_ENABLED'],
      probeEndpoint:
        'HTTPS reachability of documented host (no subscription performed); live WS handshake status at GET /api/market-data/live/status',
      requestSchema:
        'JSON subscribe frames {requestId, exchange, lvl, feedSegment, token, subscribe:true|false}; {"type":"pong"}; {"type":"get_policy","requestId"}',
      responseSchema:
        'hello/ack/nack/policy/warning/ping control messages; type 100 (Level 1) / 101 (Level 2) envelope with JSON-string data requiring a second parse, sequence/feedTime/receivedAt',
    },
    inputData: ['Deterministic connection token', 'subscription frames (exchange/segment/token)'],
    outputData: ['Real-time Level 1 quote and Level 2 depth messages, snapshots and heartbeats'],
    instruments: 'NSE (IX_CM/CM/FO/CD), BSE (IX_CM/CM/FO), MCX (FO when enabled); tokens from Surya master data',
    frequency: 'Streaming real-time; heartbeat keep-alive (ping interval 30s, idle timeout 60s, max 3 missed pings)',
    errorCodes: [
      'INVALID_REQUEST',
      'INVALID_SUBSCRIPTION',
      'UNKNOWN_SEGMENT',
      'GUEST_NOT_ALLOWED',
      'RATE_LIMITED',
      'SUBSCRIPTION_LIMIT_EXCEEDED',
      'MESSAGE_TOO_LARGE',
      'MAX_CLIENTS_EXCEEDED',
      'INVALID_TYPE',
      'INTERNAL_ERROR',
    ],
    timeoutBehavior:
      'Server ping must be answered with pong; hard idle timeout and missed-ping threshold are independent (first hit disconnects)',
    retryMechanism:
      'Reconnect and resubscribe all desired streams with fresh requestId (3s reference delay; bounded backoff with jitter recommended); subscriptions are not persisted',
    version: 'Lakshmi Algo WebSocket API v1.0 / wire protocol 2.2 (source guide v2.3)',
    dependencies: ['Public internet/DNS/TLS to wss host', 'Surya master data for CM/FO/CD tokens'],
    integration: {
      status: 'INTEGRATED',
      codePaths: [
        'backend/src/modules/market-data/lakshmi-live.service.ts',
        'backend/src/modules/market-data/market-data.controller.ts',
        'backend/src/modules/market-data/index.ts',
        'backend/scripts/live-readiness.ts',
      ],
      notes:
        'Read-only Lakshmi connector is implemented and exposed via /api/market-data/live/{status,ticks,quotes,snapshot,subscribe,connect,disconnect,options/atm-subscribe}; surfaced in Engine Connectivity (/connectivity) as read-only status/quotes/snapshot. It never places orders or triggers strategies.',
    },
  },
  {
    id: 'garuda',
    name: 'Garuda',
    category: 'RISK',
    purpose: 'Margin intelligence / order-support service (API matrix marks Garuda Margin API as required and intelligence endpoint as pending; no standalone API document in API Docs).',
    capabilities: ['margin-intelligence'],
    capabilityEvidence: 'CONTRACT_ONLY',
    supportedOperations: [
      'Kuber Alpha in-process /api/garuda health, ATM strikes, place orders, order status, positions/orderbook/tradebook (source inspection)',
      'AlgoEngines Garuda source exposes analytics/pulse/chain/OI/IV/Greeks/iv-rank routes (not running here)',
    ],
    apiEndpoints: [
      'GET /api/garuda/health (Kuber Alpha in-process)',
      'GET /api/garuda/Kuber_GetATMStrike (Kuber Alpha in-process)',
      'POST /api/garuda/place-order (NOT called by this audit)',
    ],
    documentation: [
      'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\garuda\\index.js',
      'E:\\Kuber Alpha080826_Rohit\\KuberAlpha_Deployment_Package\\KuberAlpha.Gateway\\Garuda\\GarudaController.cs',
    ],
    connectivity: {
      method: 'HTTP REST (source-declared; no authoritative external API documentation located)',
      documentedBaseUrl: null,
      auth: 'Not documented externally; Kuber Alpha in-process route uses gateway JWT',
      env: ['GARUDA_BASE_URL'],
      probeEndpoint: 'GET /health|/status only if GARUDA_BASE_URL is configured',
      requestSchema: 'Not verified against a documented external contract',
      responseSchema: 'Not verified against a documented external contract',
    },
    inputData: ['Order/margin/strike inputs (per source, unverified live)'],
    outputData: ['Margin/ATM/order-support results (per source, unverified live)'],
    instruments: 'Not verified live',
    frequency: 'Not verified live',
    errorCodes: ['Not documented externally'],
    timeoutBehavior: 'Not documented',
    retryMechanism: 'Not documented',
    version: 'Not declared in API Docs (source tree only)',
    dependencies: ['External API base (Kuber Alpha GarudaService points to localhost:5001 fallback); not running here'],
    integration: {
      status: 'NOT_INTEGRATED',
      codePaths: [],
      notes:
        'No Strategy Factory client. Kuber Alpha /api/garuda/health returns 200 in 2 ms from the gateway in-process service and is not proof of Garuda margin-engine connectivity; ATM strikes fall back to defaults when the external API fails. AlgoEngines Garuda port 3011 is not running.',
    },
  },
];

export const ENGINE_REGISTRY: Readonly<Record<EngineId, EngineDescriptor>> =
  ENGINE_LIST.reduce((acc, engine) => {
    acc[engine.id] = engine;
    return acc;
  }, {} as Record<EngineId, EngineDescriptor>);

export const ENGINE_IDS: EngineId[] = ENGINE_LIST.map((engine) => engine.id);

export function listEngines(): EngineDescriptor[] {
  return ENGINE_LIST.map((engine) => ({
    ...engine,
    capabilities: [...engine.capabilities],
    supportedOperations: [...engine.supportedOperations],
    apiEndpoints: [...engine.apiEndpoints],
    documentation: [...engine.documentation],
    connectivity: { ...engine.connectivity, env: [...engine.connectivity.env] },
    inputData: [...engine.inputData],
    outputData: [...engine.outputData],
    errorCodes: [...engine.errorCodes],
    dependencies: [...engine.dependencies],
    integration: {
      ...engine.integration,
      codePaths: [...engine.integration.codePaths],
    },
  }));
}

export function getEngine(id: string): EngineDescriptor | undefined {
  return ENGINE_REGISTRY[id as EngineId];
}

export const DISCOVERED_NOT_REGISTERED: EngineRegistryOverview['discoveredNotRegistered'] = [
  { name: 'Rakshak', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\rakshak\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Chitragupta', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\chitragupta\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Chanakya', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\chanakya\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'ThirdEye', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\thirdeye\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Shield', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\shield\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Manthan', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\manthan\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Paper', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\paper\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Replay', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\replay\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Volga', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\volga\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Drishti', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\drishti\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Checker', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\checker\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Granthalay', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\granthalay\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Strategy', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\strategy\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
  { name: 'Surya (AlgoEngines local module)', source: 'E:\\AlgoEngines\\AlgoEngines\\backend\\engines\\surya\\index.js', status: 'DISCOVERED_SOURCE_ONLY' },
];

export function buildRegistryOverview(now: Date = new Date()): EngineRegistryOverview {
  const engines = listEngines();
  return {
    generatedAt: now.toISOString(),
    summary: {
      totalEngines: engines.length,
      integrated: engines.filter((e) => e.integration.status === 'INTEGRATED').length,
      partial: engines.filter((e) => e.integration.status === 'PARTIAL').length,
      notIntegrated: engines.filter((e) => e.integration.status === 'NOT_INTEGRATED').length,
    },
    engines,
    discoveredNotRegistered: DISCOVERED_NOT_REGISTERED.map((entry) => ({ ...entry })),
  };
}
