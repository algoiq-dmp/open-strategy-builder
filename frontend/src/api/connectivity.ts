import { apiDelete, apiGet, apiPost, apiPut, resolveApiBase } from "./client";

export interface DxccEngineAlert {
  alertId: string;
  source?: string | null;
  engineId?: string | null;
  severity?: string | null;
  rawSeverity?: string | null;
  severitySource?: string | null;
  status?: string | null;
  title?: string | null;
  message?: string | null;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

export interface DxccEngineConnectionLink {
  connectionId: string;
  name: string;
  role: string;
  peerName: string;
  peerIdentityKey: string;
  mode: string;
  protocol: string;
  dxccStatus: string;
  authStatus?: string | null;
  averageLatencyMs?: number | null;
  consecutiveFailures?: number | null;
  retryCount?: number | null;
  lastHeartbeatUtc?: string | null;
}

export interface DxccEngineRow {
  engineId: string;
  engineName: string;
  category?: string | null;
  layer?: string | null;
  networkZone?: string | null;
  dxccIdentityKey: string;
  dxccIdentityType?: string | null;
  ownerUserId?: string | null;
  clientId?: string | null;
  identityStatus?: string | null;
  mappedEngineId?: string | null;
  engineMappingStatus: string;
  status: string;
  dxccStatus?: string | null;
  connectionStatus?: string | null;
  apiStatus?: string | null;
  websocketStatus?: string | null;
  workerStatus?: string | null;
  healthProbeStatus?: string | null;
  lastHeartbeatUtc?: string | null;
  heartbeatAgeSeconds?: number | null;
  lastSnapshotUtc?: string | null;
  connectionLatencyMs?: number | null;
  averageLatencyMs?: number | null;
  connectionsTotal?: number | null;
  worstConnectionStatus?: string | null;
  activeAlerts: number;
  alerts: DxccEngineAlert[];
  connections: DxccEngineConnectionLink[];
  lastSynchronizationUtc: string;
  stale: boolean;
  available: boolean;
  dashboardPath: string;
  dashboardUrl: string;
  dashboardScope: string;
  notes?: string | null;
  [key: string]: any;
}

export interface DxccEngineConnectivitySnapshot {
  success: boolean;
  source: string;
  apiMode: string;
  schemaVersion: string;
  baseUrl: string;
  available: boolean;
  stale: boolean;
  staleReason?: string | null;
  error?: string | null;
  errorCode?: string | null;
  generatedAtUtc: string;
  dxccGeneratedAtUtc?: string | null;
  lastSuccessfulSyncUtc?: string | null;
  lastAttemptUtc?: string | null;
  nextPollUtc?: string | null;
  pollIntervalSeconds: number;
  staleAfterSeconds: number;
  freshnessPolicy: string;
  consecutiveFailures: number;
  credentialConfigured: boolean;
  credentialSource?: string | null;
  alertsAvailable: boolean;
  lastRefreshDurationMs?: number | null;
  warnings: string[];
  summary: {
    totalEngines: number;
    live: number;
    degraded: number;
    stale: number;
    disconnected: number;
    unavailable: number;
    notConfigured: number;
    activeAlerts: number;
    averageLatencyMs: number | null;
    totalConnections: number;
    activeConnections: number;
    degradedConnections: number;
    disconnectedConnections: number;
    failedConnections: number;
  };
  engines: DxccEngineRow[];
  message?: string | null;
}

export interface ConnectivityOverview {
  generatedAtUtc: string;
  overallStatus: string;
  boundary?: Record<string, any>;
  dxccEngineConnectivity?: DxccEngineConnectivitySnapshot;
  totals: Record<string, number | null>;
  connections: ConnectivityConnection[];
  screeners: ConnectivityScreener[];
  strategies: ConnectivityScreenerStrategy[];
  recentEvents: ConnectivityScreenerEvent[];
  alerts: ConnectivityAlert[];
  resolvedAlerts: ConnectivityAlert[];
  expiringApiKeys: ConnectivityApiKey[];
  identities: Array<Record<string, any>>;
  series: {
    uptime: Array<Record<string, any>>;
    failures: Array<Record<string, any>>;
    latency: Array<Record<string, any>>;
    heartbeatHistory: Array<Record<string, any>>;
    authFailures: Array<Record<string, any>>;
    recovery: Array<Record<string, any>>;
  };
  filters: Record<string, string | null>;
}

export interface ConnectivityApiKey {
  keyId: string;
  identityId: string;
  label: string;
  maskedKey: string;
  status: string;
  usable: boolean;
  scopes: string[];
  createdAtUtc: string;
  createdBy: string;
  expiresAtUtc: string | null;
  rotatedAtUtc: string | null;
  graceExpiresAtUtc: string | null;
  revokedAtUtc: string | null;
  disabledAtUtc: string | null;
  lastUsedAtUtc: string | null;
  useCount: number;
  expiryWarning: string | null;
}

export interface ConnectivityApiKeyCreated {
  key: ConnectivityApiKey;
  secret: string;
  warning: string;
  previousKey?: ConnectivityApiKey | null;
  connectionConfig?: Record<string, any>;
  connectionConfigJson?: string;
}

export interface ConnectivityConnection {
  connectionId: string;
  name: string;
  sourceEngineId: string;
  destinationEngineId: string;
  direction: string;
  protocol: string;
  adapter: string;
  baseUrl: string;
  remoteEngineId: string;
  endpoints: Record<string, string>;
  heartbeat: Record<string, number>;
  enabled: boolean;
  autoReconnect: boolean;
  credential: Record<string, any> | null;
  readCredential?: Record<string, any> | null;
  status: string;
  stage: string;
  authStatus: string;
  lastError?: string | null;
  lastErrorCode?: string | null;
  lastHeartbeatAtUtc?: string | null;
  lastSuccessAtUtc?: string | null;
  lastFailureAtUtc?: string | null;
  lastHandshakeAtUtc?: string | null;
  lastLatencyMs?: number | null;
  averageLatencyMs?: number | null;
  consecutiveMisses: number;
  retryCount: number;
  totalRetries: number;
  retryAttemptsExhausted: boolean;
  connectedSinceUtc?: string | null;
  downSinceUtc?: string | null;
  totalDowntimeSeconds: number;
  pendingAlerts: number;
  uptimeSeconds: number;
  subscriptions: string[];
  notes: string;
  lifecycleLog: Array<{ atUtc: string; from: string; to: string; reason: string }>;
  workerRestartCount?: number;
}

export interface ConnectivityScreener {
  screenerId: string;
  name: string;
  ownerUserId: string;
  clientId: string;
  description: string;
  active: boolean;
  createdAtUtc: string;
  createdBy: string;
  keys: ConnectivityApiKey[];
  strategies: ConnectivityScreenerStrategy[];
  totalKeys: number;
  activeKeys: number;
  strategyCount: number;
  eventCount: number;
  lastEventAtUtc?: string | null;
}

export interface ConnectivityScreenerStrategy {
  strategyId: string;
  screenerId: string;
  parentKeyId: string;
  strategyName: string;
  ownerUserId: string;
  clientId: string;
  source: string;
  configHash: string;
  provenanceHash: string;
  lifecycleStatus: string;
  validationStatus: string;
  kuberAlphaRegistrationStatus: string;
  createdAtUtc: string;
  createdBy: string;
  eventCount: number;
  lastEventAtUtc?: string | null;
}

export interface ConnectivityScreenerEvent {
  eventId: string;
  screenerId: string;
  keyId: string;
  strategyId: string;
  strategyName: string;
  ownerUserId: string;
  clientId: string;
  eventType: string;
  protocolVersion: string;
  eventTimestampUtc: string;
  receivedAtUtc: string;
  payloadHash: string;
  signatureVerified: boolean;
  severity?: string | null;
  message?: string | null;
  forwardedToKuberAlpha?: string | null;
}

export interface ConnectivityAlert {
  alertId: string;
  connectionId: string;
  sourceEngineId: string;
  destinationEngineId: string;
  title: string;
  errorDescription: string;
  errorCode: string;
  credentialStatus: string;
  failureTimestampUtc: string;
  lastSuccessfulHeartbeatUtc?: string | null;
  retryCount: number;
  status: string;
  severity: string;
  correctiveAction: string;
  repeatSeconds: number;
  firstNotifiedAtUtc: string;
  lastNotifiedAtUtc: string;
  notificationCount: number;
  acknowledgedAtUtc?: string | null;
  acknowledgedBy?: string | null;
  resolvedAtUtc?: string | null;
  resolvedBy?: string | null;
  resolution?: string | null;
  downtimeSeconds?: number | null;
  recoveryNotificationAtUtc?: string | null;
  totalRetriesAtResolution?: number | null;
}

export const ConnectivityServiceApi = {
  overview: (params?: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => { if (v) q.set(k, v); });
    return apiGet<ConnectivityOverview>(`/connectivity/overview${q.toString() ? `?${q.toString()}` : ""}`);
  },
  catalog: () => apiGet<Record<string, any>>("/connectivity/catalog"),
  identities: () => apiGet<{ identities: Array<Record<string, any>> }>("/connectivity/identities"),
  saveIdentity: (body: Record<string, any>) => apiPost<Record<string, any>>("/connectivity/identities", body),
  keys: (identityId?: string) => apiGet<{ keys: ConnectivityApiKey[] }>(`/connectivity/keys${identityId ? `?identityId=${encodeURIComponent(identityId)}` : ""}`),
  createKey: (body: Record<string, any>) => apiPost<ConnectivityApiKeyCreated>("/connectivity/keys", body),
  rotateKey: (keyId: string, body: Record<string, any> = {}) => apiPost<ConnectivityApiKeyCreated>(`/connectivity/keys/${encodeURIComponent(keyId)}/rotate`, body),
  revokeKey: (keyId: string, reason = "") => apiPost<Record<string, any>>(`/connectivity/keys/${encodeURIComponent(keyId)}/revoke`, { reason }),
  disableKey: (keyId: string) => apiPost<Record<string, any>>(`/connectivity/keys/${encodeURIComponent(keyId)}/disable`, {}),
  enableKey: (keyId: string) => apiPost<Record<string, any>>(`/connectivity/keys/${encodeURIComponent(keyId)}/enable`, {}),
  testKey: (keyId: string) => apiPost<Record<string, any>>(`/connectivity/keys/${encodeURIComponent(keyId)}/test`, {}),
  keyUsage: (keyId: string) => apiGet<Record<string, any>>(`/connectivity/keys/${encodeURIComponent(keyId)}/usage`),
  screeners: () => apiGet<{ screeners: ConnectivityScreener[] }>("/connectivity/screeners"),
  createScreener: (body: Record<string, any>) => apiPost<{ screener: ConnectivityScreener; createdKey: ConnectivityApiKeyCreated; note: string }>("/connectivity/screeners", body),
  createScreenerKey: (screenerId: string, body: Record<string, any> = {}) => apiPost<ConnectivityApiKeyCreated>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/keys`, body),
  rotateScreenerKey: (screenerId: string, keyId: string, body: Record<string, any> = {}) => apiPost<ConnectivityApiKeyCreated>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/keys/${encodeURIComponent(keyId)}/rotate`, body),
  revokeScreenerKey: (screenerId: string, keyId: string, reason = "") => apiPost<Record<string, any>>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/keys/${encodeURIComponent(keyId)}/revoke`, { reason }),
  disableScreenerKey: (screenerId: string, keyId: string) => apiPost<Record<string, any>>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/keys/${encodeURIComponent(keyId)}/disable`, {}),
  enableScreenerKey: (screenerId: string, keyId: string) => apiPost<Record<string, any>>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/keys/${encodeURIComponent(keyId)}/enable`, {}),
  testScreenerKey: (screenerId: string, keyId: string) => apiPost<Record<string, any>>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/keys/${encodeURIComponent(keyId)}/test`, {}),
  registerScreenerStrategy: (screenerId: string, body: Record<string, any>) => apiPost<Record<string, any>>(`/connectivity/screeners/${encodeURIComponent(screenerId)}/strategies`, body),
  screenerEvents: (screenerId?: string) => apiGet<{ events: ConnectivityScreenerEvent[] }>(screenerId ? `/connectivity/screeners/${encodeURIComponent(screenerId)}/events` : "/connectivity/screener-events"),
  connections: () => apiGet<{ connections: ConnectivityConnection[] }>("/connectivity/connections"),
  createConnection: (body: Record<string, any>) => apiPost<{ connection: ConnectivityConnection }>("/connectivity/connections", body),
  updateConnection: (id: string, body: Record<string, any>) => apiPut<{ connection: ConnectivityConnection }>(`/connectivity/connections/${encodeURIComponent(id)}`, body),
  importCredential: (id: string, body: Record<string, any>) => apiPost<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}/credential`, body),
  importReadCredential: (id: string, body: Record<string, any>) => apiPost<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}/read-credential`, body),
  dxccEngines: () => apiGet<DxccEngineConnectivitySnapshot>("/connectivity/dxcc/engines"),
  dxccEngine: (engineId: string) => apiGet<Record<string, any>>(`/connectivity/dxcc/engines/${encodeURIComponent(engineId)}`),
  refreshDxccEngines: () => apiPost<DxccEngineConnectivitySnapshot>("/connectivity/dxcc/refresh", {}),
  provisionCredential: (id: string, body: Record<string, any> = {}) => apiPost<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}/provision-credential`, body),
  connectionAction: (id: string, action: "test" | "validate-key" | "handshake" | "heartbeat" | "reconnect" | "restart-worker" | "disconnect") =>
    apiPost<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}/${action}`, {}),
  connectionLogs: (id: string) => apiGet<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}/logs`),
  connectionClientConfig: (id: string) => apiGet<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}/client-config`),
  alerts: (includeResolved = false) => apiGet<{ alerts: ConnectivityAlert[] }>(`/connectivity/alerts?includeResolved=${includeResolved ? "true" : "false"}`),
  ackAlert: (alertId: string, note = "") => apiPost<Record<string, any>>(`/connectivity/alerts/${encodeURIComponent(alertId)}/ack`, { note }),
  resolveAlert: (alertId: string, resolution = "") => apiPost<Record<string, any>>(`/connectivity/alerts/${encodeURIComponent(alertId)}/resolve`, { resolution }),
  audit: (limit = 300) => apiGet<{ entries: Array<Record<string, any>> }>(`/connectivity/audit?limit=${limit}`),
  deleteConnection: (id: string) => apiDelete<Record<string, any>>(`/connectivity/connections/${encodeURIComponent(id)}`),
};

export async function downloadConnectivityDoc(path: string, filename: string): Promise<void> {
  const base = resolveApiBase().replace(/\/+$/, "");
  const res = await fetch(`${base}${path.startsWith("/") ? path : `/${path}`}`, { credentials: "include" });
  if (!res.ok) throw new Error(`Document download failed (HTTP ${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
