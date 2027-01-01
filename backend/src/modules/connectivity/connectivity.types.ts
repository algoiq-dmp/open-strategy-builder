/**
 * Algo IQ Universal Engine Connectivity & Security Framework — Strategy Factory
 * shared types, catalog and constants.
 *
 * Protocol parity: signed handshake / heartbeat / screener canonical strings and
 * headers mirror Kuber Alpha Connectivity so one engine key/Screener Master key
 * can be used across Strategy Factory and Kuber Alpha.
 */

export const CONNECTIVITY_PROTOCOL_VERSION = 'v1';
export const CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS = 300;

export const CONNECTIVITY_LIFECYCLE_STATUSES = [
  'DISCONNECTED',
  'CONNECTING',
  'AUTHENTICATING',
  'HANDSHAKE_PENDING',
  'ACTIVE',
  'DEGRADED',
  'RECONNECTING',
  'FAILED',
  'DISABLED',
] as const;
export type ConnectivityLifecycleStatus = (typeof CONNECTIVITY_LIFECYCLE_STATUSES)[number];
export const CONNECTIVITY_LIFECYCLE = CONNECTIVITY_LIFECYCLE_STATUSES;

export const CONNECTIVITY_KEY_STATUSES = ['ACTIVE', 'GRACE', 'EXPIRED', 'REVOKED', 'DISABLED'] as const;
export type ConnectivityKeyStatus = (typeof CONNECTIVITY_KEY_STATUSES)[number];

export const CONNECTIVITY_KEY_PREFIXES = {
  ENGINE: 'ek_',
  SCREENER: 'sk_',
  APPLICATION: 'ak_',
  INTEGRATION: 'ik_',
  AI_AGENT: 'ai_',
} as const;

export const CONNECTIVITY_SCOPES = {
  ENGINE_HANDSHAKE: 'engine.handshake',
  ENGINE_HEARTBEAT: 'engine.heartbeat',
  ENGINE_EVENTS_WRITE: 'engine.events.write',
  ENGINE_STATUS_READ: 'engine.status.read',
  SCREENER_ALERTS_PUBLISH: 'screener.alerts.publish',
  SCREENER_STRATEGY_CREATE: 'screener.strategy.create',
  SCREENER_STATUS_READ: 'screener.status.read',
} as const;

export const SCREENER_SCOPES = [
  CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
  CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE,
  CONNECTIVITY_SCOPES.SCREENER_STATUS_READ,
];

export const ENGINE_SCOPES = [
  CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE,
  CONNECTIVITY_SCOPES.ENGINE_HEARTBEAT,
  CONNECTIVITY_SCOPES.ENGINE_EVENTS_WRITE,
  CONNECTIVITY_SCOPES.ENGINE_STATUS_READ,
];

export const ALL_SCOPES = [
  ...ENGINE_SCOPES,
  ...SCREENER_SCOPES,
];

/** Standard header names. KA aliases are accepted on inbound requests for ecosystem compatibility. */
export const CONNECTIVITY_HEADERS = {
  ENGINE_ID: 'x-ai-engine-id',
  SCREENER_ID: 'x-ai-screener-id',
  KEY_ID: 'x-ai-key-id',
  STRATEGY_ID: 'x-ai-strategy-id',
  TIMESTAMP: 'x-ai-timestamp',
  NONCE: 'x-ai-nonce',
  SIGNATURE: 'x-ai-signature',
  SERVER_TIMESTAMP: 'x-ai-server-timestamp',
  SERVER_SIGNATURE: 'x-ai-server-signature',
  // Kuber Alpha compatibility aliases (same canonical protocol)
  KA_ENGINE_ID: 'x-ka-engine-id',
  KA_SCREENER_ID: 'x-ka-screener-id',
  KA_KEY_ID: 'x-ka-key-id',
  KA_STRATEGY_ID: 'x-ka-strategy-id',
  KA_TIMESTAMP: 'x-ka-timestamp',
  KA_NONCE: 'x-ka-nonce',
  KA_SIGNATURE: 'x-ka-signature',
  KA_SERVER_TIMESTAMP: 'x-ka-server-timestamp',
  KA_SERVER_SIGNATURE: 'x-ka-server-signature',
} as const;

export const CONNECTIVITY_PATHS = {
  HANDSHAKE: '/api/connectivity/inbound/handshake',
  HEARTBEAT: '/api/connectivity/inbound/heartbeat',
  ENGINE_EVENT: '/api/connectivity/inbound/engine/event',
  SCREENER_ALERT: '/api/connectivity/inbound/screener/alert',
  SCREENER_STRATEGY: '/api/connectivity/inbound/screener/strategy',
} as const;

export interface HeartbeatPolicy {
  intervalSeconds: number;
  timeoutSeconds: number;
  missedThreshold: number;
  maxRetryAttempts: number;
  alertRepeatSeconds: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
  jitterRatio: number;
}

export const DEFAULT_HEARTBEAT_POLICY: HeartbeatPolicy = {
  intervalSeconds: 5,
  timeoutSeconds: 3,
  missedThreshold: 3,
  maxRetryAttempts: 10,
  alertRepeatSeconds: 60,
  backoffBaseMs: 1000,
  backoffMaxMs: 60000,
  jitterRatio: 0.2,
};

export type ConnectivityIdentityKind =
  | 'ENGINE'
  | 'SCREENER'
  | 'STRATEGY'
  | 'APPLICATION'
  | 'INTEGRATION'
  | 'AI_AGENT'
  | 'EXTERNAL_PROVIDER'
  | 'CLIENT_APPLICATION';

export interface ConnectivityComponentDescriptor {
  id: string;
  name: string;
  kind: ConnectivityIdentityKind;
  category: string;
  description: string;
  protocol: 'REST' | 'WEBSOCKET' | 'REST+WEBSOCKET';
  direction: 'ONE_WAY' | 'TWO_WAY' | 'MULTI';
  defaultBaseUrl: string | null;
  endpoints: {
    health?: string;
    handshake?: string;
    heartbeat?: string;
    validate?: string;
    event?: string;
    /** DXCC read-only consolidated engine information & live status endpoint. */
    engines?: string;
    connections?: string;
    identities?: string;
    alerts?: string;
  };
  /** Remote engine id used in Kuber Alpha handshake headers, where different from SF id. */
  remoteEngineId?: string;
  adapter?: 'kuber-alpha' | 'dxcc' | 'generic';
  heartbeat: HeartbeatPolicy;
  capabilities: string[];
  dependencies: string[];
  docs: {
    auth: string;
    integrationExamples: string[];
    troubleshooting: string[];
  };
}

const basePolicy = (overrides: Partial<HeartbeatPolicy> = {}): HeartbeatPolicy => ({
  ...DEFAULT_HEARTBEAT_POLICY,
  ...overrides,
});

/**
 * Strategy Factory (Stage 2) safety boundary. This application is the authoring,
 * validation, risk-governance and canonical-publication surface only:
 * - no live trading / order placement (Kuber Alpha owns execution),
 * - no positions (Kuber Alpha/DXCC own operational position views),
 * - no trade imports,
 * - Vega is consumed for informational outputs only (read-only status/outputs).
 * DXCC is consumed read-only for engine information and live status.
 */
export const STRATEGY_FACTORY_CONNECTIVITY_BOUNDARY = {
  application: 'strategy-factory',
  liveTrading: false,
  orderPlacement: false,
  positions: false,
  tradeImports: false,
  executionOwner: 'kuber-alpha',
  dxccMode: 'READ_ONLY_ENGINE_INFORMATION_AND_LIVE_STATUS',
  vegaMode: 'INFORMATIONAL_OUTPUTS_ONLY_READ_ONLY',
} as const;

export const CONNECTIVITY_COMPONENTS: ConnectivityComponentDescriptor[] = [
  {
    id: 'strategy-factory',
    name: 'Strategy Factory (Algo IQ)',
    kind: 'APPLICATION',
    category: 'STRATEGY_AUTHORING',
    description: 'Strategy authoring, validation, risk governance and canonical publication to Kuber Alpha and DXCC.',
    protocol: 'REST',
    direction: 'MULTI',
    defaultBaseUrl: null,
    endpoints: { health: '/api/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT, event: CONNECTIVITY_PATHS.ENGINE_EVENT },
    heartbeat: basePolicy(),
    capabilities: ['strategy-authoring', 'risk-governance', 'canonical-export', 'screener-onboarding', 'provenance'],
    dependencies: ['kuber-alpha', 'dxcc', 'ganesh', 'surya', 'lakshmi'],
    docs: {
      auth: 'Per-component API keys (HMAC-SHA256 signed requests). Screener Master API keys are scoped to one screener and N strategies.',
      integrationExamples: ['POST /api/connectivity/inbound/handshake', 'POST /api/connectivity/inbound/screener/strategy'],
      troubleshooting: ['Verify HMAC canonical string newlines and timestamp tolerance (300s).', 'Replay nonces are single-use.'],
    },
  },
  {
    id: 'kuber-alpha',
    name: 'Kuber Alpha Gateway',
    kind: 'APPLICATION',
    category: 'EXECUTION_ORCHESTRATION',
    description: 'Strategy registry, risk governance, runtime execution gateway, OMS to Vega and audit.',
    protocol: 'REST+WEBSOCKET',
    direction: 'TWO_WAY',
    defaultBaseUrl: 'http://127.0.0.1:5002',
    endpoints: {
      health: '/api/health',
      handshake: '/api/v1/connectivity/inbound/handshake',
      heartbeat: '/api/v1/connectivity/inbound/heartbeat',
      event: '/api/v1/connectivity/inbound/engine/event',
    },
    remoteEngineId: 'strategy_builder',
    adapter: 'kuber-alpha',
    heartbeat: basePolicy(),
    capabilities: ['strategy-import', 'canonical-validation', 'risk-governance', 'runtime-execution', 'audit'],
    dependencies: ['vega', 'kavach', 'ganesh', 'surya', 'lakshmi', 'chitragupta'],
    docs: {
      auth: 'Kuber Alpha engine key pair scoped to engine id strategy_builder; signed handshake/heartbeat (X-KA-* headers).',
      integrationExamples: ['POST /api/v1/connectivity/inbound/handshake', 'POST /api/v1/connectivity/inbound/heartbeat', 'POST /api/v1/strategy-imports'],
      troubleshooting: ['KEY_READY_UNVERIFIED requires a signed handshake from the engine.', 'Check Gateway:PublicBaseUrl and clock skew.'],
    },
  },
  {
    id: 'dxcc',
    name: 'DXCC Operations Portal',
    kind: 'APPLICATION',
    category: 'OPERATIONS_PORTAL',
    description: 'DXCC Operations Portal — authoritative source for engine information, registered engines and live connectivity status. Strategy Factory consumes DXCC read-only engine connectivity data and maintains its own signed connectivity heartbeat.',
    protocol: 'REST',
    direction: 'TWO_WAY',
    defaultBaseUrl: 'http://192.168.190.112:8080',
    endpoints: {
      health: '/api/health',
      validate: '/api/connectivity/validate',
      handshake: '/api/connectivity/handshake',
      heartbeat: '/api/connectivity/heartbeat',
      event: '/api/ingest/v1/events',
      engines: '/api/v1/engines/connectivity',
      connections: '/api/connectivity/connections',
      identities: '/api/connectivity/identities',
      alerts: '/api/alerts',
    },
    adapter: 'dxcc',
    heartbeat: basePolicy(),
    capabilities: ['engine-information', 'engine-live-status', 'connectivity-framework', 'operations-portal', 'strategy-compilation'],
    dependencies: ['strategy-factory', 'kuber-alpha'],
    docs: {
      auth: 'DXCC connectivity/ingest key (x-api-key) for signed heartbeat framework plus DXCC read-only API key (x-api-key, scope connectivity:read) for GET /api/v1/engines/connectivity. Both keys are sealed server-side and never returned.',
      integrationExamples: [
        'GET /api/v1/engines/connectivity with x-api-key: connectivity:read -> engine information, LIVE/DEGRADED/STALE/DISCONNECTED/UNAVAILABLE status, heartbeat age, latency, connections, alerts',
        'POST /api/connectivity/handshake {"connectionId":"conn-strategy-factory-dxcc","action":"initiate"}',
        'POST /api/connectivity/heartbeat',
        'POST /api/connectivity/connections/conn-strategy-factory-dxcc/read-credential {"secret":"<dxcc read-only key>"} (imports/seals read-only key into Strategy Factory)',
        'POST /api/connectivity/dxcc/refresh (admin/trader read-only refresh; never probes engines or changes DXCC)',
      ],
      troubleshooting: [
        'Configure DXCC_BASE_URL and import the DXCC connectivity key plus DXCC read-only API key (scope connectivity:read) in Settings -> API & Connectivity.',
        'If DXCC_READ_CREDENTIAL_NOT_CONFIGURED appears, import the read-only key on conn-strategy-factory-dxcc or set DXCC_READ_ONLY_API_KEY.',
        'HTTP 202 on heartbeat means handshake pending; acknowledge challenge and retry.',
        'DXCC stays the single source of truth; Strategy Factory displays stale/unavailable snapshots honestly and never fabricates engine status.',
      ],
    },
  },
  {
    id: 'lakshmi',
    name: 'Lakshmi Market Data Engine',
    kind: 'ENGINE',
    category: 'MARKET_DATA',
    description: 'TalkOptions/Lakshmi live market-data feed and WebSocket distribution.',
    protocol: 'REST+WEBSOCKET',
    direction: 'ONE_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT, event: CONNECTIVITY_PATHS.ENGINE_EVENT },
    heartbeat: basePolicy(),
    capabilities: ['market-data', 'tick-stream', 'websocket-feed'],
    dependencies: ['talkoptions'],
    docs: { auth: 'Engine API key with engine.handshake / engine.heartbeat / engine.events.write scopes.', integrationExamples: ['Signed engine heartbeat every 5s to Strategy Factory.'], troubleshooting: ['Feed stale if heartbeat is only TCP; application-level heartbeat is mandatory.'] },
  },
  {
    id: 'ganesh',
    name: 'Ganesh OHLC Broadcast API',
    kind: 'ENGINE',
    category: 'MARKET_DATA',
    description: 'Historical and intraday OHLC candles.',
    protocol: 'REST',
    direction: 'ONE_WAY',
    defaultBaseUrl: 'http://192.168.190.120:9091',
    endpoints: { health: '/api/Health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT },
    heartbeat: basePolicy(),
    capabilities: ['historical-ohlc', 'intraday-ohlc'],
    dependencies: [],
    docs: { auth: 'Ganesh login + x-bypass for data; Strategy Factory connectivity key for inbound heartbeats.', integrationExamples: ['GET /api/market-data/ganesh/ohlc'], troubleshooting: ['Fresh intraday data may be empty outside session.'] },
  },
  {
    id: 'surya',
    name: 'Surya Master Data Engine',
    kind: 'ENGINE',
    category: 'REFERENCE_DATA',
    description: 'FO contract master and instrument tokens (NSE/BSE).',
    protocol: 'REST',
    direction: 'ONE_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/v1/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT },
    heartbeat: basePolicy(),
    capabilities: ['instrument-master', 'expiry-list', 'option-chain-metadata'],
    dependencies: [],
    docs: { auth: 'Surya X-API-KEY for data; Strategy Factory connectivity key for inbound heartbeats.', integrationExamples: ['GET /api/market-data/live/options/atm-subscribe'], troubleshooting: ['Verify Surya API key and FO master freshness.'] },
  },
  {
    id: 'kavach',
    name: 'Kavach Risk Monitoring Engine',
    kind: 'ENGINE',
    category: 'RISK',
    description: 'Continuous Greeks/price monitoring and structured adjustment alerts (no order execution).',
    protocol: 'REST',
    direction: 'TWO_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/monitoring/status', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT, event: CONNECTIVITY_PATHS.ENGINE_EVENT },
    heartbeat: basePolicy(),
    capabilities: ['greek-monitoring', 'adjustment-alerts', 'risk-feedback'],
    dependencies: ['talkdelta'],
    docs: { auth: 'Kavach service HMAC + connectivity engine key.', integrationExamples: ['POST /api/v1/kavach/alerts'], troubleshooting: ['Revoked connectivity key must never disable stop-loss monitoring.'] },
  },
  {
    id: 'garuda',
    name: 'Garuda Margin Intelligence Engine',
    kind: 'ENGINE',
    category: 'RISK',
    description: 'Margin and capital efficiency analytics.',
    protocol: 'REST',
    direction: 'ONE_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT },
    heartbeat: basePolicy(),
    capabilities: ['margin-intelligence'],
    dependencies: ['surya'],
    docs: { auth: 'Connectivity engine key + provider margin credentials.', integrationExamples: ['Signed heartbeat and event ingestion.'], troubleshooting: ['Check provider margin credentials independently of connectivity key.'] },
  },
  {
    id: 'vega',
    name: 'Vega Order Management System — Informational Outputs Only',
    kind: 'ENGINE',
    category: 'INFORMATIONAL_OUTPUTS',
    description: 'Vega is shared with Strategy Factory only for getting informed informational outputs (read-only status/output information). Strategy Factory does not trade, place orders, hold positions or import trades; execution and order routing remain strictly Kuber Alpha domain.',
    protocol: 'REST',
    direction: 'ONE_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/messaging/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT },
    heartbeat: basePolicy(),
    capabilities: ['informational-outputs-read', 'engine-status-information-only'],
    dependencies: [],
    docs: {
      auth: 'Read-only informational output/status credential where configured; never an order-execution credential. Strategy Factory never sends orders or trade actions to Vega.',
      integrationExamples: ['Read-only informational outputs/status only when explicitly configured by operator; no order placement, no position import, no trade import, no execution handoff from Strategy Factory.'],
      troubleshooting: ['Strategy Factory boundary: no live trading, no positions, no trade imports. Execution and any order actions belong exclusively to Kuber Alpha; Vega outputs are informational only.'],
    },
  },
  {
    id: 'chitragupta',
    name: 'Chitragupta M2M Audit Engine',
    kind: 'ENGINE',
    category: 'AUDIT',
    description: 'Machine-to-machine analytics and audit trail.',
    protocol: 'REST',
    direction: 'TWO_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT, event: CONNECTIVITY_PATHS.ENGINE_EVENT },
    heartbeat: basePolicy(),
    capabilities: ['m2m-audit', 'portfolio-analytics'],
    dependencies: ['kuber-alpha', 'vega'],
    docs: { auth: 'Connectivity engine key scoped to events/heartbeat.', integrationExamples: ['Signed audit event push.'], troubleshooting: ['Audit ingestion never places orders.'] },
  },
  {
    id: 'suchak',
    name: 'Suchak Screener / Analytics',
    kind: 'ENGINE',
    category: 'SCREENER',
    description: 'External screener / analytics engine.',
    protocol: 'REST',
    direction: 'TWO_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT, event: CONNECTIVITY_PATHS.ENGINE_EVENT },
    heartbeat: basePolicy(),
    capabilities: ['screening', 'signals'],
    dependencies: ['ganesh'],
    docs: { auth: 'Screener Master API key (preferred) or engine key with explicit scopes.', integrationExamples: ['Register screener and strategy, then send signed screener alerts.'], troubleshooting: ['Register strategy under screener before publishing alerts.'] },
  },
  {
    id: 'talkdelta',
    name: 'TalkDelta Prime',
    kind: 'ENGINE',
    category: 'ANALYTICS',
    description: 'Portfolio Greeks / risk feed.',
    protocol: 'REST',
    direction: 'ONE_WAY',
    defaultBaseUrl: null,
    endpoints: { health: '/api/health', handshake: CONNECTIVITY_PATHS.HANDSHAKE, heartbeat: CONNECTIVITY_PATHS.HEARTBEAT },
    heartbeat: basePolicy(),
    capabilities: ['portfolio-greeks'],
    dependencies: [],
    docs: { auth: 'TalkDelta credentials + connectivity key.', integrationExamples: ['Kavach consumes TalkDelta; connectivity heartbeat optional.'], troubleshooting: ['Configure TalkDelta credentials in ignored env/local settings.'] },
  },
];

export function getComponentDescriptor(id: string): ConnectivityComponentDescriptor | undefined {
  const key = id.trim().toLowerCase();
  return CONNECTIVITY_COMPONENTS.find((c) => c.id.toLowerCase() === key ||
    (c.remoteEngineId || '').toLowerCase() === key);
}

export function canonicalEngineId(id: string): string | null {
  const component = getComponentDescriptor(id);
  return component ? component.id : null;
}

export function defaultConnections(): Array<Record<string, any>> {
  const env = process.env;
  const kaBase = (env.KUBER_ALPHA_BASE_URL || 'http://127.0.0.1:5002').trim().replace(/\/+$/, '');
  const dxccBase = (env.DXCC_BASE_URL || 'http://192.168.190.112:8080').trim().replace(/\/+$/, '');
  return [
    {
      connectionId: 'conn-strategy-factory-kuber-alpha',
      name: 'Strategy Factory -> Kuber Alpha',
      sourceEngineId: 'strategy-factory',
      destinationEngineId: 'kuber-alpha',
      direction: 'TWO_WAY',
      protocol: 'REST',
      adapter: 'kuber-alpha',
      baseUrl: kaBase,
      remoteEngineId: 'strategy_builder',
      endpoints: {
        health: '/api/health',
        handshake: '/api/v1/connectivity/inbound/handshake',
        heartbeat: '/api/v1/connectivity/inbound/heartbeat',
        event: '/api/v1/connectivity/inbound/engine/event',
      },
      heartbeat: basePolicy(),
      enabled: true,
      autoReconnect: true,
      notes: 'Preserves existing Strategy Factory <-> Kuber Alpha canonical sync; connectivity handshake adds per-engine signed identity.',
    },
    {
      connectionId: 'conn-strategy-factory-dxcc',
      name: 'Strategy Factory -> DXCC',
      sourceEngineId: 'strategy-factory',
      destinationEngineId: 'dxcc',
      direction: 'TWO_WAY',
      protocol: 'REST',
      adapter: 'dxcc',
      baseUrl: dxccBase,
      remoteEngineId: 'dxcc',
      endpoints: {
        health: '/api/health',
        validate: '/api/connectivity/validate',
        handshake: '/api/connectivity/handshake',
        heartbeat: '/api/connectivity/heartbeat',
        event: '/api/ingest/v1/events',
        engines: '/api/v1/engines/connectivity',
        connections: '/api/connectivity/connections',
        identities: '/api/connectivity/identities',
        alerts: '/api/alerts',
      },
      heartbeat: basePolicy(),
      enabled: true,
      autoReconnect: true,
      notes: 'DXCC is Strategy Factory read-only source for engine information and all live status (GET /api/v1/engines/connectivity, x-api-key scope connectivity:read) plus Connectivity Framework validate/handshake/heartbeat with connectionId conn-strategy-factory-dxcc. Strategy Factory never probes engines or changes DXCC.',
    },
  ];
}

/** Full set of implemented Strategy Factory connectivity APIs, used by live documentation generation. */
export const CONNECTIVITY_API_ENDPOINTS: Array<{ method: string; path: string; purpose: string; auth: string }> = [
  { method: 'GET', path: '/api/connectivity/overview', purpose: 'Central connectivity dashboard snapshot + filters', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/identities', purpose: 'Central identity registry', auth: 'JWT analyst+' },
  { method: 'POST', path: '/api/connectivity/identities', purpose: 'Register/update engine/application/integration identity', auth: 'JWT admin' },
  { method: 'GET', path: '/api/connectivity/keys', purpose: 'List masked API keys + status/expiry/last used', auth: 'JWT analyst+' },
  { method: 'POST', path: '/api/connectivity/keys', purpose: 'Generate API key (secret shown once)', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/keys/:keyId/rotate', purpose: 'Rotate key with grace window', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/keys/:keyId/revoke', purpose: 'Immediate revocation', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/keys/:keyId/disable', purpose: 'Deactivate key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/keys/:keyId/enable', purpose: 'Reactivate key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/keys/:keyId/test', purpose: 'Test stored key decrypt/status/scopes', auth: 'JWT admin' },
  { method: 'GET', path: '/api/connectivity/keys/:keyId/usage', purpose: 'Key usage/audit history', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/connections', purpose: 'Registered connections + lifecycle status', auth: 'JWT analyst+' },
  { method: 'POST', path: '/api/connectivity/connections', purpose: 'Create connection configuration', auth: 'JWT admin' },
  { method: 'PUT', path: '/api/connectivity/connections/:id', purpose: 'Update connection/heartbeat/retry configuration', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/credential', purpose: 'Import outbound provider credential (sealed)', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/read-credential', purpose: 'Import DXCC read-only API key (scope connectivity:read, sealed) for engine information/live status', auth: 'JWT admin' },
  { method: 'GET', path: '/api/connectivity/dxcc/engines', purpose: 'Cached read-only DXCC engine information and live status snapshot (never probes engines)', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/dxcc/engines/:engineId', purpose: 'Single DXCC engine information/live status row', auth: 'JWT analyst+' },
  { method: 'POST', path: '/api/connectivity/dxcc/refresh', purpose: 'Read-only refresh from DXCC consolidated engine connectivity API (no engine probing/changes)', auth: 'JWT admin/trader' },
  { method: 'POST', path: '/api/connectivity/connections/:id/provision-credential', purpose: 'Provision Kuber Alpha engine key for strategy_builder', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/test', purpose: 'Test connection (handshake + heartbeat/heath)', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/validate-key', purpose: 'Validate connection credential', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/handshake', purpose: 'Initiate handshake', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/heartbeat', purpose: 'Send application-level heartbeat now', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/reconnect', purpose: 'Reconnect with credential revalidation + handshake', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/restart-worker', purpose: 'Restart only this connection worker state', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/connections/:id/disconnect', purpose: 'Disconnect/disable connection worker', auth: 'JWT admin' },
  { method: 'GET', path: '/api/connectivity/connections/:id/logs', purpose: 'Connection lifecycle logs and audit', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/alerts', purpose: 'Persistent failure/recovery alerts', auth: 'JWT analyst+' },
  { method: 'POST', path: '/api/connectivity/alerts/:id/ack', purpose: 'Acknowledge alert without resolving/suppressing', auth: 'JWT admin/trader' },
  { method: 'POST', path: '/api/connectivity/alerts/:id/resolve', purpose: 'Authorized incident resolution', auth: 'JWT admin' },
  { method: 'GET', path: '/api/connectivity/screeners', purpose: 'List screeners + Master API keys (masked) + strategies', auth: 'JWT analyst+' },
  { method: 'POST', path: '/api/connectivity/screeners', purpose: 'Register screener and issue first Master API key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/screeners/:id/keys', purpose: 'Create additional Screener Master API key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/screeners/:id/keys/:keyId/rotate', purpose: 'Rotate Screener Master API key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/screeners/:id/keys/:keyId/revoke', purpose: 'Revoke Screener Master API key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/screeners/:id/keys/:keyId/test', purpose: 'Test screener key', auth: 'JWT admin' },
  { method: 'POST', path: '/api/connectivity/screeners/:id/strategies', purpose: 'Register one of N strategies under screener', auth: 'JWT admin/trader' },
  { method: 'GET', path: '/api/connectivity/screeners/:id/strategies', purpose: 'List screener strategies', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/screeners/:id/events', purpose: 'List authenticated screener events', auth: 'JWT analyst+' },
  { method: 'POST', path: CONNECTIVITY_PATHS.HANDSHAKE, purpose: 'Signed engine handshake (HMAC + nonce replay protection)', auth: 'Per-engine API key HMAC' },
  { method: 'POST', path: CONNECTIVITY_PATHS.HEARTBEAT, purpose: 'Signed application-level heartbeat', auth: 'Per-engine API key HMAC' },
  { method: 'POST', path: CONNECTIVITY_PATHS.ENGINE_EVENT, purpose: 'Signed engine event/alert ingestion', auth: 'Per-engine API key HMAC' },
  { method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, purpose: 'Signed Screener alert (N strategies per master key)', auth: 'Screener Master API key HMAC' },
  { method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_STRATEGY, purpose: 'Signed real-time Screener strategy creation with provenance', auth: 'Screener Master API key HMAC' },
  { method: 'GET', path: '/api/connectivity/docs/engine/:engineId?format=md|pdf', purpose: 'Engine integration documentation', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/docs/screener/:screenerId?format=md|pdf', purpose: 'Screener integration documentation', auth: 'JWT analyst+' },
  { method: 'GET', path: '/api/connectivity/docs/overview?format=md|pdf', purpose: 'Strategy Factory connectivity overview documentation', auth: 'JWT analyst+' },
];
