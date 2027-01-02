import { getComponentDescriptor } from './connectivity.types';

/**
 * Read-only DXCC engine information & live status snapshot shared by the
 * Strategy Factory API/UI. DXCC is the single source of truth for registered
 * engines, live health, heartbeat/latency and connectivity alerts.
 *
 * Strategy Factory consumes the DXCC consolidated read-only API
 * (GET {DXCC_BASE_URL}/api/v1/engines/connectivity with x-api-key scope
 * connectivity:read) and never probes engines, sends orders, imports
 * positions/trades or turns connectivity data into live trading actions.
 */

export const DXCC_ENGINE_STATUSES = [
  'LIVE',
  'DEGRADED',
  'STALE',
  'DISCONNECTED',
  'UNAVAILABLE',
  'NOT_CONFIGURED',
] as const;

export type DxccEngineStatus = (typeof DXCC_ENGINE_STATUSES)[number];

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
  registryEcosystemObject?: boolean | null;
  registryConnectivityIdentity?: boolean | null;
  registryEcosystemEnabled?: boolean | null;
  /** Mapped Strategy Factory catalog engine id when an alias is known. */
  mappedEngineId?: string | null;
  engineMappingStatus: string;
  status: DxccEngineStatus;
  dxccStatus?: string | null;
  connectionId?: string | null;
  connectionName?: string | null;
  protocol?: string | null;
  mode?: string | null;
  authStatus?: string | null;
  connectionStatus?: string | null;
  apiStatus?: string | null;
  websocketStatus?: string | null;
  workerStatus?: string | null;
  healthProbeStatus?: string | null;
  monitoringConfigured?: boolean | null;
  apiMonitored?: boolean | null;
  websocketMonitored?: boolean | null;
  workerMonitored?: boolean | null;
  healthProbeMonitored?: boolean | null;
  apiConnectionCount?: number | null;
  websocketConnectionCount?: number | null;
  workerNote?: string | null;
  healthProbeLastCheckedAtUtc?: string | null;
  healthProbeLatencyMs?: number | null;
  healthProbeHttpStatus?: number | null;
  lastHeartbeatUtc?: string | null;
  heartbeatAgeSeconds?: number | null;
  lastSnapshotUtc?: string | null;
  heartbeatSource?: string | null;
  connectionLatencyMs?: number | null;
  averageLatencyMs?: number | null;
  latencySource?: string | null;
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
}

export interface DxccEngineConnectivitySummary {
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
}

export interface DxccFreshnessThresholds {
  liveSeconds: number;
  delayedSeconds: number;
  staleSeconds: number;
}

export interface DxccEngineConnectivitySnapshot {
  success: boolean;
  source: 'dxcc';
  apiMode: 'v1' | 'legacy' | 'legacy-fallback' | 'not-fetched';
  schemaVersion: string;
  legacyFallback?: boolean;
  v1EndpointStatus?: string | null;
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
  thresholds: DxccFreshnessThresholds;
  freshnessPolicy: string;
  consecutiveFailures: number;
  credentialConfigured: boolean;
  credentialSource?: string | null;
  alertsAvailable: boolean;
  lastRefreshDurationMs?: number | null;
  etag?: string | null;
  warnings: string[];
  summary: DxccEngineConnectivitySummary;
  engines: DxccEngineRow[];
  message?: string | null;
}

export interface ParseDxccV1Options {
  baseUrl: string;
  now: Date;
  requestStarted: Date;
  pollIntervalSeconds: number;
  staleAfterSeconds: number;
  credentialConfigured: boolean;
  credentialSource?: string | null;
  etag?: string | null;
  timeoutMs?: number;
}

function pick(obj: any, ...names: string[]): any {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const name of names) {
    if (obj[name] !== undefined && obj[name] !== null) return obj[name];
  }
  const lower = new Map<string, any>();
  for (const key of Object.keys(obj)) lower.set(key.toLowerCase(), obj[key]);
  for (const name of names) {
    const value = lower.get(name.toLowerCase());
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function asString(value: any): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function asNumber(value: any): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asBool(value: any): boolean | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  return null;
}

function asDateIso(value: any): string | null {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? asString(value) : d.toISOString();
}

function asArray(value: any): any[] {
  return Array.isArray(value) ? value : [];
}

export function normalizeDxccEngineStatus(rawStatus: any): DxccEngineStatus {
  const raw = String(rawStatus || '').trim().toUpperCase();
  switch (raw) {
    case 'LIVE': return 'LIVE';
    case 'DEGRADED':
    case 'DELAYED': return 'DEGRADED';
    case 'STALE': return 'STALE';
    case 'DISCONNECTED': return 'DISCONNECTED';
    case 'NOT_CONFIGURED': return 'NOT_CONFIGURED';
    case 'UNAVAILABLE': return 'UNAVAILABLE';
    default: return 'UNAVAILABLE';
  }
}

const ENGINE_ALIASES: Record<string, string> = {
  strategy_builder: 'strategy-factory',
  'strategy-builder': 'strategy-factory',
  strategy_factory: 'strategy-factory',
  strategyfactory: 'strategy-factory',
  kuber_alpha: 'kuber-alpha',
  kuberalpha: 'kuber-alpha',
  algoiq: 'strategy-factory',
  'strategy-factory-algoiq': 'strategy-factory',
};

export function mapDxccEngineToComponent(engineId: string, dxccIdentityKey?: string | null): { mappedEngineId: string | null; engineMappingStatus: string; shortKey: string } {
  const candidates: string[] = [];
  for (const raw of [engineId, dxccIdentityKey]) {
    const value = String(raw || '').trim().toLowerCase();
    if (!value) continue;
    candidates.push(value);
    const idx = value.lastIndexOf(':');
    if (idx >= 0 && idx < value.length - 1) candidates.push(value.slice(idx + 1));
    const slash = value.lastIndexOf('/');
    if (slash >= 0 && slash < value.length - 1) candidates.push(value.slice(slash + 1));
  }
  const shortKey = (() => {
    const raw = String(engineId || dxccIdentityKey || '').trim();
    const idx = raw.lastIndexOf(':');
    return (idx >= 0 && idx < raw.length - 1 ? raw.slice(idx + 1) : raw).toLowerCase();
  })();
  for (const candidate of candidates) {
    const normalized = ENGINE_ALIASES[candidate] || candidate;
    const descriptor = getComponentDescriptor(normalized);
    if (descriptor) {
      return {
        mappedEngineId: descriptor.id,
        engineMappingStatus: descriptor.id === 'dxcc' ? 'portal-self' : 'mapped',
        shortKey,
      };
    }
  }
  return { mappedEngineId: null, engineMappingStatus: 'unmapped', shortKey };
}

function validateRelativeDashboardPath(candidate: any, fallback = '/departments/engines'): string {
  const path = String(candidate || '').trim();
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\') || /[\r\n]/.test(path)) return fallback;
  if (path.includes('://')) return fallback;
  return path;
}

function resolveDashboardUrl(baseUrl: string, path: string): string {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  try {
    const baseUri = new URL(base.endsWith('/') ? base : `${base}/`);
    const target = new URL(path, baseUri);
    if (target.origin !== baseUri.origin) return base + path;
    return target.toString().replace(/\/$/, path === '/' ? '/' : '');
  } catch {
    return base + path;
  }
}

function parseAlert(raw: any): DxccEngineAlert {
  return {
    alertId: asString(pick(raw, 'alertId', 'AlertId', 'id', 'Id')) || '',
    source: asString(pick(raw, 'source', 'Source')),
    engineId: asString(pick(raw, 'engineId', 'EngineId')),
    severity: asString(pick(raw, 'severity', 'Severity')),
    rawSeverity: asString(pick(raw, 'rawSeverity', 'RawSeverity')),
    severitySource: asString(pick(raw, 'severitySource', 'SeveritySource')),
    status: asString(pick(raw, 'status', 'Status')),
    title: asString(pick(raw, 'title', 'Title')),
    message: asString(pick(raw, 'message', 'Message')),
    createdAtUtc: asDateIso(pick(raw, 'createdAt', 'CreatedAt', 'createdAtUtc', 'CreatedAtUtc')),
    updatedAtUtc: asDateIso(pick(raw, 'updatedAt', 'UpdatedAt', 'updatedAtUtc', 'UpdatedAtUtc')),
  };
}

function parseConnection(raw: any): DxccEngineConnectionLink {
  return {
    connectionId: asString(pick(raw, 'connectionId', 'ConnectionId')) || '',
    name: asString(pick(raw, 'name', 'Name')) || '',
    role: (asString(pick(raw, 'connectionRole', 'ConnectionRole', 'role', 'Role')) || '').toUpperCase(),
    peerName: asString(pick(raw, 'peerName', 'PeerName')) || '',
    peerIdentityKey: asString(pick(raw, 'peerIdentityKey', 'PeerIdentityKey')) || '',
    mode: asString(pick(raw, 'mode', 'Mode')) || '',
    protocol: asString(pick(raw, 'protocol', 'Protocol')) || '',
    dxccStatus: (asString(pick(raw, 'status', 'Status')) || '').toUpperCase(),
    authStatus: asString(pick(raw, 'authStatus', 'AuthStatus')),
    averageLatencyMs: asNumber(pick(raw, 'averageLatencyMs', 'AverageLatencyMs')),
    consecutiveFailures: asNumber(pick(raw, 'consecutiveFailures', 'ConsecutiveFailures')),
    retryCount: asNumber(pick(raw, 'retryCount', 'RetryCount')),
    lastHeartbeatUtc: asDateIso(pick(raw, 'lastHeartbeatAt', 'LastHeartbeatAt', 'lastHeartbeatUtc', 'LastHeartbeatUtc')),
  };
}

function emptySummary(): DxccEngineConnectivitySummary {
  return {
    totalEngines: 0, live: 0, degraded: 0, stale: 0, disconnected: 0, unavailable: 0, notConfigured: 0,
    activeAlerts: 0, averageLatencyMs: null, totalConnections: 0, activeConnections: 0,
    degradedConnections: 0, disconnectedConnections: 0, failedConnections: 0,
  };
}

export function summarizeDxccRows(rows: DxccEngineRow[]): DxccEngineConnectivitySummary {
  const summary = emptySummary();
  summary.totalEngines = rows.length;
  const latencies: number[] = [];
  const connectionStatuses = new Map<string, string>();
  for (const row of rows) {
    if (row.status === 'LIVE') summary.live += 1;
    else if (row.status === 'DEGRADED') summary.degraded += 1;
    else if (row.status === 'STALE') summary.stale += 1;
    else if (row.status === 'DISCONNECTED') summary.disconnected += 1;
    else if (row.status === 'NOT_CONFIGURED') summary.notConfigured += 1;
    else summary.unavailable += 1;
    summary.activeAlerts += Number(row.activeAlerts || 0);
    const lat = row.averageLatencyMs ?? row.connectionLatencyMs;
    if (lat !== null && lat !== undefined && Number.isFinite(Number(lat))) latencies.push(Number(lat));
    for (const conn of row.connections || []) {
      if (!conn.connectionId) continue;
      const status = String(conn.dxccStatus || '').trim().toUpperCase();
      if (!connectionStatuses.has(conn.connectionId)) connectionStatuses.set(conn.connectionId, status);
    }
  }
  summary.averageLatencyMs = latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : null;
  summary.totalConnections = connectionStatuses.size;
  summary.activeConnections = [...connectionStatuses.values()].filter((s) => s === 'ACTIVE').length;
  summary.degradedConnections = [...connectionStatuses.values()].filter((s) => ['DEGRADED', 'RECONNECTING', 'HANDSHAKE_PENDING', 'DELAYED'].includes(s)).length;
  summary.disconnectedConnections = [...connectionStatuses.values()].filter((s) => ['DISCONNECTED', 'FAILED'].includes(s)).length;
  summary.failedConnections = [...connectionStatuses.values()].filter((s) => s === 'FAILED').length;
  return summary;
}

function cloneSnapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createEmptyDxccSnapshot(opts: {
  baseUrl?: string | null;
  now?: Date;
  error?: string | null;
  errorCode?: string | null;
  credentialConfigured?: boolean;
  credentialSource?: string | null;
  pollIntervalSeconds?: number;
  staleAfterSeconds?: number;
  attempt?: boolean;
  credentialNote?: string | null;
} = {}): DxccEngineConnectivitySnapshot {
  const now = opts.now || new Date();
  const pollIntervalSeconds = Math.max(5, Math.min(300, Math.trunc(opts.pollIntervalSeconds || 15)));
  const staleAfterSeconds = Math.max(10, Math.min(900, Math.trunc(opts.staleAfterSeconds || 45)));
  const credentialConfigured = opts.credentialConfigured === true;
  const error = opts.error || null;
  const errorCode = opts.errorCode || null;
  return {
    success: false,
    source: 'dxcc',
    apiMode: 'not-fetched',
    schemaVersion: 'not-fetched',
    baseUrl: String(opts.baseUrl || '').trim().replace(/\/+$/, ''),
    available: false,
    stale: false,
    staleReason: null,
    error,
    errorCode,
    generatedAtUtc: now.toISOString(),
    dxccGeneratedAtUtc: null,
    lastSuccessfulSyncUtc: null,
    lastAttemptUtc: opts.attempt ? now.toISOString() : null,
    nextPollUtc: null,
    pollIntervalSeconds,
    staleAfterSeconds,
    thresholds: { liveSeconds: 15, delayedSeconds: 45, staleSeconds: staleAfterSeconds },
    freshnessPolicy: 'heartbeat-age',
    consecutiveFailures: opts.attempt && error ? 1 : 0,
    credentialConfigured,
    credentialSource: opts.credentialSource || (credentialConfigured ? null : 'not-configured'),
    alertsAvailable: false,
    lastRefreshDurationMs: null,
    etag: null,
    warnings: [],
    summary: emptySummary(),
    engines: [],
    message: error || (credentialConfigured
      ? 'DXCC engine connectivity snapshot has not been fetched yet. Use Refresh DXCC Engines to read engine information and live status.'
      : (opts.credentialNote || 'DXCC read-only API key is not configured. Import the DXCC x-api-key (scope connectivity:read) on connection conn-strategy-factory-dxcc or set DXCC_READ_ONLY_API_KEY.')),
  };
}

export function markDxccSnapshotStale(
  previous: DxccEngineConnectivitySnapshot | null,
  opts: {
    now: Date;
    error: string;
    errorCode: string;
    pollIntervalSeconds: number;
    staleAfterSeconds: number;
    credentialConfigured: boolean;
    credentialSource?: string | null;
  },
): DxccEngineConnectivitySnapshot {
  if (!previous || !previous.engines || previous.engines.length === 0 && !previous.lastSuccessfulSyncUtc) {
    return createEmptyDxccSnapshot({
      baseUrl: previous?.baseUrl || null,
      now: opts.now,
      error: opts.error,
      errorCode: opts.errorCode,
      credentialConfigured: opts.credentialConfigured,
      credentialSource: opts.credentialSource,
      pollIntervalSeconds: opts.pollIntervalSeconds,
      staleAfterSeconds: opts.staleAfterSeconds,
      attempt: true,
    });
  }
  const snapshot = cloneSnapshot(previous);
  const nowIso = opts.now.toISOString();
  snapshot.success = false;
  snapshot.available = false;
  snapshot.stale = true;
  snapshot.generatedAtUtc = nowIso;
  snapshot.lastAttemptUtc = nowIso;
  snapshot.nextPollUtc = new Date(opts.now.getTime() + opts.pollIntervalSeconds * 1000).toISOString();
  snapshot.consecutiveFailures = (previous.consecutiveFailures || 0) + 1;
  snapshot.error = opts.error;
  snapshot.errorCode = opts.errorCode;
  snapshot.staleReason = opts.error;
  snapshot.credentialConfigured = opts.credentialConfigured;
  snapshot.credentialSource = opts.credentialSource ?? previous.credentialSource ?? null;
  snapshot.pollIntervalSeconds = opts.pollIntervalSeconds;
  snapshot.staleAfterSeconds = opts.staleAfterSeconds;
  snapshot.warnings = Array.isArray(previous.warnings) ? [...previous.warnings] : [];
  snapshot.engines = (previous.engines || []).map((row) => ({
    ...row,
    status: 'STALE',
    stale: true,
    available: false,
    notes: row.notes ? `${row.notes} DXCC unavailable; showing last known status marked STALE.` : 'DXCC unavailable; showing last known status marked STALE.',
  }));
  const summary = summarizeDxccRows(snapshot.engines);
  // Keep known connection and alert counts from the last successful snapshot; statuses become STALE.
  summary.activeAlerts = previous.summary?.activeAlerts ?? summary.activeAlerts;
  summary.totalConnections = previous.summary?.totalConnections ?? summary.totalConnections;
  summary.activeConnections = previous.summary?.activeConnections ?? summary.activeConnections;
  summary.degradedConnections = previous.summary?.degradedConnections ?? summary.degradedConnections;
  summary.disconnectedConnections = previous.summary?.disconnectedConnections ?? summary.disconnectedConnections;
  summary.failedConnections = previous.summary?.failedConnections ?? summary.failedConnections;
  summary.averageLatencyMs = previous.summary?.averageLatencyMs ?? summary.averageLatencyMs;
  snapshot.summary = summary;
  snapshot.message = previous.lastSuccessfulSyncUtc
    ? `DXCC CONNECTION UNAVAILABLE - showing last successful synchronization from ${previous.lastSuccessfulSyncUtc} marked STALE.`
    : 'DXCC CONNECTION UNAVAILABLE.';
  return snapshot;
}

export function markDxccSnapshotNotModified(
  previous: DxccEngineConnectivitySnapshot,
  now: Date,
  requestStarted: Date,
  opts: { pollIntervalSeconds: number; staleAfterSeconds: number; credentialConfigured: boolean; credentialSource?: string | null },
): DxccEngineConnectivitySnapshot {
  const snapshot = cloneSnapshot(previous);
  const nowIso = now.toISOString();
  snapshot.success = true;
  snapshot.available = true;
  snapshot.stale = false;
  snapshot.staleReason = null;
  snapshot.error = null;
  snapshot.errorCode = null;
  snapshot.generatedAtUtc = nowIso;
  snapshot.lastSuccessfulSyncUtc = requestStarted.toISOString();
  snapshot.lastAttemptUtc = requestStarted.toISOString();
  snapshot.nextPollUtc = new Date(now.getTime() + opts.pollIntervalSeconds * 1000).toISOString();
  snapshot.consecutiveFailures = 0;
  snapshot.credentialConfigured = opts.credentialConfigured;
  snapshot.credentialSource = opts.credentialSource ?? null;
  snapshot.pollIntervalSeconds = opts.pollIntervalSeconds;
  snapshot.staleAfterSeconds = opts.staleAfterSeconds;
  snapshot.warnings = [];
  snapshot.engines = (snapshot.engines || []).map((row) => ({
    ...row,
    available: true,
    lastSynchronizationUtc: requestStarted.toISOString(),
  }));
  snapshot.summary = summarizeDxccRows(snapshot.engines);
  snapshot.message = null;
  return snapshot;
}

export function buildV1DxccSnapshot(json: any, opts: ParseDxccV1Options): DxccEngineConnectivitySnapshot {
  const nowIso = opts.now.toISOString();
  const startedIso = opts.requestStarted.toISOString();
  const rawThresholds = pick(json, 'thresholds', 'Thresholds') || {};
  const thresholds: DxccFreshnessThresholds = {
    liveSeconds: Math.max(0, asNumber(pick(rawThresholds, 'liveSeconds', 'LiveSeconds')) ?? 15),
    delayedSeconds: Math.max(0, asNumber(pick(rawThresholds, 'delayedSeconds', 'DelayedSeconds')) ?? 45),
    staleSeconds: Math.max(0, asNumber(pick(rawThresholds, 'staleSeconds', 'StaleSeconds')) ?? opts.staleAfterSeconds),
  };
  if (thresholds.delayedSeconds < thresholds.liveSeconds) thresholds.delayedSeconds = 45;
  if (thresholds.staleSeconds < thresholds.delayedSeconds) thresholds.staleSeconds = opts.staleAfterSeconds;

  const warnings: string[] = [];
  const engines = asArray(pick(json, 'engines', 'Engines'));
  const rows: DxccEngineRow[] = [];
  const baseUrl = String(opts.baseUrl || '').trim().replace(/\/+$/, '');

  for (const raw of engines) {
    const engineId = asString(pick(raw, 'engineId', 'EngineId'));
    if (!engineId) continue;
    const rawStatus = asString(pick(raw, 'status', 'Status')) || 'UNAVAILABLE';
    const status = normalizeDxccEngineStatus(rawStatus);
    const registry = pick(raw, 'registry', 'Registry') || {};
    const monitoring = pick(raw, 'monitoring', 'Monitoring') || {};
    const api = pick(monitoring, 'api', 'Api') || {};
    const websocket = pick(monitoring, 'websocket', 'Websocket', 'WebSocket') || {};
    const worker = pick(monitoring, 'worker', 'Worker') || {};
    const healthProbe = pick(monitoring, 'healthProbe', 'HealthProbe') || {};
    const summary = pick(raw, 'connectionSummary', 'ConnectionSummary') || {};
    const dxccIdentityKey = asString(pick(registry, 'identityKey', 'IdentityKey')) || engineId;
    const mapping = mapDxccEngineToComponent(engineId, dxccIdentityKey);
    const candidatePath = asString(pick(raw, 'dashboardPath', 'DashboardPath'));
    const dashboardPath = validateRelativeDashboardPath(candidatePath);
    if (candidatePath && candidatePath !== dashboardPath) warnings.push(`DXCC response contained an unapproved dashboardPath for ${engineId}; rejected and using validated fallback ${dashboardPath}.`);
    if (!candidatePath) warnings.push(`DXCC response omitted dashboardPath for ${engineId}; using validated fallback ${dashboardPath}.`);
    const engineSpecific = dashboardPath.startsWith('/engines/') && dashboardPath.length > '/engines/'.length;
    const alerts = asArray(pick(raw, 'alerts', 'Alerts')).map(parseAlert);
    const connections = asArray(pick(raw, 'connections', 'Connections')).map(parseConnection);
    const workerMonitored = asBool(pick(worker, 'monitored', 'Monitored'));
    const workerNote = asString(pick(worker, 'note', 'Note'));
    const notes = workerMonitored === false
      ? (workerNote || 'Worker health is not monitored by DXCC.')
      : workerNote;

    rows.push({
      engineId,
      engineName: asString(pick(raw, 'engineName', 'EngineName')) || engineId,
      category: asString(pick(raw, 'category', 'Category')),
      layer: asString(pick(raw, 'layer', 'Layer')),
      networkZone: asString(pick(raw, 'networkZone', 'NetworkZone')),
      dxccIdentityKey,
      dxccIdentityType: asString(pick(registry, 'identityType', 'IdentityType')),
      ownerUserId: asString(pick(raw, 'ownerUserId', 'OwnerUserId')),
      clientId: asString(pick(raw, 'clientId', 'ClientId')),
      identityStatus: asString(pick(registry, 'identityStatus', 'IdentityStatus')),
      registryEcosystemObject: asBool(pick(registry, 'ecosystemObject', 'EcosystemObject')),
      registryConnectivityIdentity: asBool(pick(registry, 'connectivityIdentity', 'ConnectivityIdentity')),
      registryEcosystemEnabled: asBool(pick(registry, 'ecosystemEnabled', 'EcosystemEnabled')),
      mappedEngineId: mapping.mappedEngineId,
      engineMappingStatus: mapping.engineMappingStatus,
      status,
      dxccStatus: rawStatus.toUpperCase(),
      lastHeartbeatUtc: asDateIso(pick(raw, 'lastHeartbeatUtc', 'LastHeartbeatUtc')),
      heartbeatAgeSeconds: asNumber(pick(raw, 'heartbeatAgeSeconds', 'HeartbeatAgeSeconds')),
      lastSnapshotUtc: asDateIso(pick(raw, 'lastSnapshotUtc', 'LastSnapshotUtc')),
      heartbeatSource: asString(pick(raw, 'heartbeatSource', 'HeartbeatSource')),
      connectionLatencyMs: asNumber(pick(raw, 'connectionLatencyMs', 'ConnectionLatencyMs')),
      averageLatencyMs: asNumber(pick(raw, 'averageLatencyMs', 'AverageLatencyMs')),
      latencySource: asString(pick(raw, 'latencySource', 'LatencySource')),
      connectionStatus: asString(pick(raw, 'connectionStatus', 'ConnectionStatus')),
      apiStatus: asString(pick(raw, 'apiStatus', 'ApiStatus')) ?? asString(pick(api, 'status', 'Status')),
      websocketStatus: asString(pick(raw, 'websocketStatus', 'WebsocketStatus', 'WebSocketStatus')) ?? asString(pick(websocket, 'status', 'Status')),
      workerStatus: asString(pick(raw, 'workerStatus', 'WorkerStatus')) ?? asString(pick(worker, 'status', 'Status')),
      healthProbeStatus: asString(pick(healthProbe, 'status', 'Status')),
      monitoringConfigured: asBool(pick(monitoring, 'configured', 'Configured')),
      apiMonitored: asBool(pick(api, 'monitored', 'Monitored')) ?? (asString(pick(raw, 'apiStatus', 'ApiStatus')) !== null ? true : null),
      websocketMonitored: asBool(pick(websocket, 'monitored', 'Monitored')) ?? (asString(pick(raw, 'websocketStatus', 'WebsocketStatus')) !== null ? true : null),
      workerMonitored: workerMonitored ?? (asString(pick(raw, 'workerStatus', 'WorkerStatus')) !== null ? true : null),
      healthProbeMonitored: asBool(pick(healthProbe, 'monitored', 'Monitored')),
      apiConnectionCount: asNumber(pick(api, 'connectionCount', 'ConnectionCount')),
      websocketConnectionCount: asNumber(pick(websocket, 'connectionCount', 'ConnectionCount')),
      workerNote,
      healthProbeLastCheckedAtUtc: asDateIso(pick(healthProbe, 'lastCheckedAt', 'LastCheckedAt')),
      healthProbeLatencyMs: asNumber(pick(healthProbe, 'latencyMs', 'LatencyMs')),
      healthProbeHttpStatus: asNumber(pick(healthProbe, 'httpStatus', 'HttpStatus')),
      connectionsTotal: asNumber(pick(summary, 'total', 'Total')) ?? (connections.length || null),
      worstConnectionStatus: asString(pick(summary, 'worstStatus', 'WorstStatus')),
      activeAlerts: Number(asNumber(pick(raw, 'activeAlerts', 'ActiveAlerts')) ?? alerts.length ?? 0),
      alerts,
      connections,
      lastSynchronizationUtc: startedIso,
      stale: status === 'STALE',
      available: true,
      dashboardPath,
      dashboardUrl: resolveDashboardUrl(baseUrl, dashboardPath),
      dashboardScope: engineSpecific ? 'engine-specific' : 'engine-catalogue',
      notes,
    });
  }
  if (rows.length === 0) warnings.push('DXCC returned an empty registered engine list.');

  const dataFreshness = pick(json, 'dataFreshness', 'DataFreshness') || {};
  const snapshot: DxccEngineConnectivitySnapshot = {
    success: true,
    source: 'dxcc',
    apiMode: 'v1',
    schemaVersion: asString(pick(json, 'schemaVersion', 'SchemaVersion')) || '1.0',
    baseUrl,
    available: true,
    stale: false,
    staleReason: null,
    error: null,
    errorCode: null,
    generatedAtUtc: nowIso,
    dxccGeneratedAtUtc: asDateIso(pick(json, 'generatedAtUtc', 'GeneratedAtUtc')) || nowIso,
    lastSuccessfulSyncUtc: startedIso,
    lastAttemptUtc: startedIso,
    nextPollUtc: new Date(opts.now.getTime() + opts.pollIntervalSeconds * 1000).toISOString(),
    pollIntervalSeconds: opts.pollIntervalSeconds,
    staleAfterSeconds: opts.staleAfterSeconds,
    thresholds,
    freshnessPolicy: asString(pick(dataFreshness, 'policy', 'Policy')) || 'heartbeat-age',
    consecutiveFailures: 0,
    credentialConfigured: opts.credentialConfigured,
    credentialSource: opts.credentialSource || null,
    alertsAvailable: true,
    lastRefreshDurationMs: Math.max(0, Math.round((opts.now.getTime() - opts.requestStarted.getTime()) * 10) / 10),
    etag: opts.etag || null,
    warnings,
    summary: summarizeDxccRows(rows),
    engines: rows,
    message: null,
  };
  return snapshot;
}

interface LegacyDxccConnection {
  connectionId: string;
  name: string;
  sourceIdentityKey: string;
  sourceName: string;
  destinationIdentityKey: string;
  destinationName: string;
  mode: string;
  protocol: string;
  wsUrl: string;
  status: string;
  authStatus: string;
  lastHeartbeatAt: string | null;
  lastSuccessAt: string | null;
  averageLatencyMs: number | null;
  lastFailureReason: string | null;
  totalDowntimeSeconds: number | null;
  retryCount: number | null;
  consecutiveFailures: number | null;
}

interface LegacyDxccIdentity {
  identityKey: string;
  identityType: string;
  name: string;
  ownerUserId: string | null;
  clientId: string | null;
  status: string | null;
}

interface LegacyDxccAlert {
  alertId: string;
  sourceType: string;
  sourceId: string;
  engineId: string | null;
  severity: string | null;
  status: string;
  title: string | null;
  message: string | null;
  createdAtUtc: string | null;
  updatedAtUtc: string | null;
}

function unwrapItems(value: any): any[] {
  if (Array.isArray(value)) return value;
  const items = pick(value, 'items', 'Items');
  return Array.isArray(items) ? items : [];
}

function parseLegacyConnection(raw: any): LegacyDxccConnection {
  return {
    connectionId: asString(pick(raw, 'connectionId', 'ConnectionId')) || '',
    name: asString(pick(raw, 'name', 'Name')) || '',
    sourceIdentityKey: asString(pick(raw, 'sourceIdentityKey', 'SourceIdentityKey')) || '',
    sourceName: asString(pick(raw, 'sourceName', 'SourceName')) || '',
    destinationIdentityKey: asString(pick(raw, 'destinationIdentityKey', 'DestinationIdentityKey')) || '',
    destinationName: asString(pick(raw, 'destinationName', 'DestinationName')) || '',
    mode: asString(pick(raw, 'mode', 'Mode')) || '',
    protocol: asString(pick(raw, 'protocol', 'Protocol')) || '',
    wsUrl: asString(pick(raw, 'wsUrl', 'WsUrl', 'WsURL')) || '',
    status: (asString(pick(raw, 'status', 'Status')) || '').toUpperCase(),
    authStatus: asString(pick(raw, 'authStatus', 'AuthStatus')) || '',
    lastHeartbeatAt: asDateIso(pick(raw, 'lastHeartbeatAt', 'LastHeartbeatAt', 'lastHeartbeatUtc', 'LastHeartbeatUtc')),
    lastSuccessAt: asDateIso(pick(raw, 'lastSuccessAt', 'LastSuccessAt')),
    averageLatencyMs: asNumber(pick(raw, 'averageLatencyMs', 'AverageLatencyMs')),
    lastFailureReason: asString(pick(raw, 'lastFailureReason', 'LastFailureReason')),
    totalDowntimeSeconds: asNumber(pick(raw, 'totalDowntimeSeconds', 'TotalDowntimeSeconds')),
    retryCount: asNumber(pick(raw, 'retryCount', 'RetryCount')),
    consecutiveFailures: asNumber(pick(raw, 'consecutiveFailures', 'ConsecutiveFailures')),
  };
}

function parseLegacyIdentity(raw: any): LegacyDxccIdentity {
  return {
    identityKey: asString(pick(raw, 'identityKey', 'IdentityKey')) || '',
    identityType: asString(pick(raw, 'identityType', 'IdentityType')) || '',
    name: asString(pick(raw, 'name', 'Name')) || '',
    ownerUserId: asString(pick(raw, 'ownerUserId', 'OwnerUserId')),
    clientId: asString(pick(raw, 'clientId', 'ClientId')),
    status: asString(pick(raw, 'status', 'Status')),
  };
}

function parseLegacyAlert(raw: any): LegacyDxccAlert {
  return {
    alertId: asString(pick(raw, 'alertId', 'AlertId', 'id', 'Id')) || '',
    sourceType: (asString(pick(raw, 'sourceType', 'SourceType')) || '').toLowerCase(),
    sourceId: asString(pick(raw, 'sourceId', 'SourceId')) || '',
    engineId: asString(pick(raw, 'engineId', 'EngineId')),
    severity: asString(pick(raw, 'severity', 'Severity')),
    status: (asString(pick(raw, 'status', 'Status')) || 'open').toLowerCase(),
    title: asString(pick(raw, 'title', 'Title')),
    message: asString(pick(raw, 'message', 'Message')),
    createdAtUtc: asDateIso(pick(raw, 'createdAt', 'CreatedAt', 'createdAtUtc', 'CreatedAtUtc')),
    updatedAtUtc: asDateIso(pick(raw, 'updatedAt', 'UpdatedAt', 'updatedAtUtc', 'UpdatedAtUtc')),
  };
}

function legacyStatusScore(status: string): number {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE': return 100;
    case 'DEGRADED':
    case 'RECONNECTING':
    case 'HANDSHAKE_PENDING': return 60;
    case 'FAILED': return 30;
    case 'DISCONNECTED': return 20;
    case 'DISABLED': return 5;
    default: return 0;
  }
}

function mapLegacyPresentationStatus(rawStatus: string, heartbeatAgeSeconds: number | null, staleAfterSeconds: number): DxccEngineStatus {
  switch (rawStatus) {
    case 'ACTIVE':
      if (heartbeatAgeSeconds === null) return 'STALE';
      return heartbeatAgeSeconds > staleAfterSeconds ? 'STALE' : 'LIVE';
    case 'DEGRADED':
    case 'RECONNECTING':
    case 'HANDSHAKE_PENDING':
      return 'DEGRADED';
    case 'DISCONNECTED':
    case 'FAILED':
      return 'DISCONNECTED';
    case 'DISABLED':
      return 'NOT_CONFIGURED';
    default:
      return 'UNAVAILABLE';
  }
}

function mapLegacyApiStatus(protocol: string, rawStatus: string): string {
  if (protocol === 'websocket') return 'NOT_APPLICABLE';
  switch (rawStatus) {
    case 'ACTIVE': return 'CONNECTED';
    case 'DEGRADED':
    case 'RECONNECTING':
    case 'HANDSHAKE_PENDING': return 'DEGRADED';
    case 'DISCONNECTED':
    case 'FAILED': return 'DISCONNECTED';
    case 'DISABLED': return 'DISABLED';
    default: return 'UNKNOWN';
  }
}

function mapLegacyWebsocketStatus(protocol: string, wsUrl: string, rawStatus: string): string {
  if (protocol === 'websocket') {
    switch (rawStatus) {
      case 'ACTIVE': return 'CONNECTED';
      case 'DEGRADED':
      case 'RECONNECTING':
      case 'HANDSHAKE_PENDING': return 'DEGRADED';
      case 'DISCONNECTED':
      case 'FAILED':
      case 'DISABLED': return 'DISCONNECTED';
      default: return 'UNKNOWN';
    }
  }
  return wsUrl ? 'NOT_REPORTED' : 'NOT_MONITORED';
}

function legacyLink(conn: LegacyDxccConnection, identityKey: string): DxccEngineConnectionLink {
  const isSource = conn.sourceIdentityKey.toLowerCase() === identityKey.toLowerCase();
  return {
    connectionId: conn.connectionId,
    name: conn.name,
    role: isSource ? 'SOURCE' : 'DESTINATION',
    peerName: isSource ? conn.destinationName : conn.sourceName,
    peerIdentityKey: isSource ? conn.destinationIdentityKey : conn.sourceIdentityKey,
    mode: conn.mode,
    protocol: conn.protocol,
    dxccStatus: conn.status,
    authStatus: conn.authStatus || null,
    averageLatencyMs: conn.averageLatencyMs,
    consecutiveFailures: conn.consecutiveFailures,
    retryCount: conn.retryCount,
    lastHeartbeatUtc: conn.lastHeartbeatAt,
  };
}

/**
 * Legacy DXCC fallback snapshot (used only when the consolidated v1 API is not
 * deployed). Mirrors Kuber Alpha's read-only legacy contract: engine identities
 * + connectivity connections + optional connectivity alerts. It never probes
 * engines or writes to DXCC.
 */
export function buildLegacyDxccSnapshot(input: {
  baseUrl: string;
  now: Date;
  requestStarted: Date;
  connectionsDto: any;
  identitiesDto: any;
  alertsDto?: any;
  alertsError?: string | null;
  pollIntervalSeconds: number;
  staleAfterSeconds: number;
  credentialConfigured: boolean;
  credentialSource?: string | null;
  apiMode: 'legacy' | 'legacy-fallback';
  warning?: string | null;
  alertsPath?: string;
}): DxccEngineConnectivitySnapshot {
  const now = input.now;
  const nowIso = now.toISOString();
  const startedIso = input.requestStarted.toISOString();
  const baseUrl = String(input.baseUrl || '').trim().replace(/\/+$/, '');
  const connections = unwrapItems(input.connectionsDto).map(parseLegacyConnection).filter((c) => c.connectionId);
  const identities = unwrapItems(input.identitiesDto).map(parseLegacyIdentity).filter((i) => i.identityKey && i.identityType.toLowerCase() === 'engine');
  const alertsAvailable = input.alertsDto !== undefined && input.alertsDto !== null && !input.alertsError;
  const alerts = alertsAvailable
    ? unwrapItems(input.alertsDto).map(parseLegacyAlert).filter((a) => !a.status || a.status === 'open')
    : [];
  const alertCounts = new Map<string, number>();
  for (const alert of alerts) {
    if (alert.sourceType !== 'connectivity' || !alert.sourceId) continue;
    alertCounts.set(alert.sourceId, (alertCounts.get(alert.sourceId) || 0) + 1);
  }

  const knownKeys = new Set(identities.map((i) => i.identityKey.toLowerCase()));
  for (const conn of connections) {
    for (const [key, name] of [[conn.sourceIdentityKey, conn.sourceName], [conn.destinationIdentityKey, conn.destinationName]] as Array<[string, string]>) {
      if (!key || !key.toLowerCase().startsWith('engine:')) continue;
      if (knownKeys.has(key.toLowerCase())) continue;
      knownKeys.add(key.toLowerCase());
      identities.push({ identityKey: key, identityType: 'engine', name: name || key, ownerUserId: null, clientId: null, status: 'unknown' });
    }
  }
  identities.sort((a, b) => a.identityKey.localeCompare(b.identityKey));

  const warnings: string[] = [];
  if (input.warning) warnings.unshift(input.warning);
  if (!alertsAvailable) warnings.push(`DXCC active connectivity alerts are unavailable${input.alertsError ? `: ${input.alertsError}` : ''}.`);
  if (identities.length === 0) warnings.push('DXCC legacy API returned no registered engine identities.');

  const rows: DxccEngineRow[] = [];
  for (const identity of identities) {
    const engineConnections = connections.filter((c) =>
      c.sourceIdentityKey.toLowerCase() === identity.identityKey.toLowerCase()
      || c.destinationIdentityKey.toLowerCase() === identity.identityKey.toLowerCase());
    const primary = engineConnections.slice().sort((a, b) => {
      const score = legacyStatusScore(b.status) - legacyStatusScore(a.status);
      if (score !== 0) return score;
      const bTime = b.lastHeartbeatAt ? new Date(b.lastHeartbeatAt).getTime() : 0;
      const aTime = a.lastHeartbeatAt ? new Date(a.lastHeartbeatAt).getTime() : 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.connectionId.localeCompare(b.connectionId);
    })[0] || null;
    const mapping = mapDxccEngineToComponent(identity.identityKey);
    const dashboardPath = '/departments/engines';
    const alertList: DxccEngineAlert[] = alerts
      .filter((a) => {
        if (a.sourceType !== 'connectivity') return false;
        if (a.engineId && (a.engineId.toLowerCase() === identity.identityKey.toLowerCase() || a.engineId.toLowerCase() === mapping.shortKey || a.engineId.toLowerCase() === mapping.mappedEngineId?.toLowerCase())) return true;
        return Boolean(a.sourceId && engineConnections.some((c) => c.connectionId === a.sourceId));
      })
      .map((a) => ({
        alertId: a.alertId, source: 'dxcc-legacy', engineId: a.engineId || identity.identityKey, severity: a.severity,
        rawSeverity: a.severity, severitySource: 'dxcc', status: a.status, title: a.title, message: a.message,
        createdAtUtc: a.createdAtUtc, updatedAtUtc: a.updatedAtUtc,
      }));
    const row: DxccEngineRow = {
      engineId: identity.identityKey,
      engineName: identity.name || mapping.shortKey || identity.identityKey,
      category: null,
      layer: null,
      networkZone: null,
      dxccIdentityKey: identity.identityKey,
      dxccIdentityType: identity.identityType,
      ownerUserId: identity.ownerUserId,
      clientId: identity.clientId,
      identityStatus: identity.status,
      mappedEngineId: mapping.mappedEngineId,
      engineMappingStatus: mapping.engineMappingStatus,
      status: 'NOT_CONFIGURED',
      dxccStatus: primary?.status || null,
      activeAlerts: alertsAvailable && primary ? (alertCounts.get(primary.connectionId) || 0) : 0,
      alerts: alertList,
      connections: engineConnections.map((c) => legacyLink(c, identity.identityKey)),
      lastSynchronizationUtc: startedIso,
      stale: false,
      available: true,
      dashboardPath,
      dashboardUrl: resolveDashboardUrl(baseUrl, dashboardPath),
      dashboardScope: 'engine-catalogue',
      notes: primary ? null : `No DXCC connection is registered for engine identity '${identity.identityKey}'.`,
      workerStatus: 'NOT_REPORTED',
      workerMonitored: false,
      workerNote: 'Worker health is not monitored by DXCC.',
    };
    if (primary) {
      const heartbeatAge = primary.lastHeartbeatAt
        ? Math.round(Math.max(0, (now.getTime() - new Date(primary.lastHeartbeatAt).getTime()) / 1000) * 10) / 10
        : null;
      const staleAfter = Math.max(5, input.staleAfterSeconds);
      row.status = mapLegacyPresentationStatus(primary.status, heartbeatAge, staleAfter);
      row.stale = row.status === 'STALE';
      row.connectionId = primary.connectionId;
      row.connectionName = primary.name;
      row.protocol = primary.protocol.toLowerCase() || null;
      row.mode = primary.mode || null;
      row.authStatus = primary.authStatus || null;
      row.connectionStatus = primary.status || null;
      row.lastHeartbeatUtc = primary.lastHeartbeatAt;
      row.heartbeatAgeSeconds = heartbeatAge;
      row.connectionLatencyMs = primary.averageLatencyMs;
      row.averageLatencyMs = primary.averageLatencyMs;
      row.apiStatus = mapLegacyApiStatus(primary.protocol.toLowerCase(), primary.status);
      row.websocketStatus = mapLegacyWebsocketStatus(primary.protocol.toLowerCase(), primary.wsUrl, primary.status);
      row.apiMonitored = primary.protocol.toLowerCase() !== 'websocket';
      row.websocketMonitored = primary.protocol.toLowerCase() === 'websocket' || Boolean(primary.wsUrl);
      row.connectionsTotal = engineConnections.length;
      const worst = engineConnections.slice().sort((a, b) => legacyStatusScore(a.status) - legacyStatusScore(b.status))[0];
      row.worstConnectionStatus = worst?.status || null;
      if (!alertsAvailable) {
        row.notes = row.notes ? `${row.notes} DXCC active alert count is temporarily unavailable.` : 'DXCC active alert count is temporarily unavailable.';
      } else if (!row.notes && row.status === 'STALE' && primary.status === 'ACTIVE' && heartbeatAge !== null) {
        row.notes = `DXCC heartbeat is ${heartbeatAge}s old (stale threshold ${staleAfter}s).`;
      } else if (!row.notes && row.status === 'STALE' && primary.status === 'ACTIVE') {
        row.notes = 'DXCC reports ACTIVE but no heartbeat timestamp is available; state is marked STALE.';
      } else if (!row.notes && row.status === 'NOT_CONFIGURED' && primary.status === 'DISABLED') {
        row.notes = 'DXCC connection is DISABLED.';
      }
    } else {
      row.apiStatus = 'NOT_CONFIGURED';
      row.websocketStatus = 'NOT_MONITORED';
      row.lastHeartbeatUtc = null;
      row.heartbeatAgeSeconds = null;
      row.connectionsTotal = 0;
    }
    rows.push(row);
  }

  return {
    success: true,
    source: 'dxcc',
    apiMode: input.apiMode,
    schemaVersion: 'legacy',
    legacyFallback: input.apiMode === 'legacy-fallback',
    v1EndpointStatus: input.apiMode === 'legacy-fallback' ? 'NOT_DEPLOYED' : 'BYPASSED',
    baseUrl,
    available: true,
    stale: false,
    staleReason: null,
    error: null,
    errorCode: null,
    generatedAtUtc: nowIso,
    dxccGeneratedAtUtc: null,
    lastSuccessfulSyncUtc: startedIso,
    lastAttemptUtc: startedIso,
    nextPollUtc: new Date(now.getTime() + input.pollIntervalSeconds * 1000).toISOString(),
    pollIntervalSeconds: input.pollIntervalSeconds,
    staleAfterSeconds: input.staleAfterSeconds,
    thresholds: { liveSeconds: 15, delayedSeconds: 45, staleSeconds: input.staleAfterSeconds },
    freshnessPolicy: 'heartbeat-age',
    consecutiveFailures: 0,
    credentialConfigured: input.credentialConfigured,
    credentialSource: input.credentialSource || null,
    alertsAvailable,
    lastRefreshDurationMs: Math.max(0, Math.round((now.getTime() - input.requestStarted.getTime()) * 10) / 10),
    etag: null,
    warnings,
    summary: summarizeDxccRows(rows),
    engines: rows,
    message: input.apiMode === 'legacy-fallback'
      ? 'DXCC consolidated v1 API is not deployed (HTTP 404/405); showing legacy DXCC read-only endpoints labelled legacy-fallback.'
      : null,
  };
}
