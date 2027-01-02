import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { CredentialVaultService, redactSecrets } from '../external-source/credential-vault.service';
import {
  CONNECTIVITY_COMPONENTS,
  ConnectivityIdentityKind,
  ConnectivityLifecycleStatus,
  DEFAULT_HEARTBEAT_POLICY,
  HeartbeatPolicy,
  defaultConnections,
} from './connectivity.types';
import type { DxccEngineConnectivitySnapshot } from './dxcc-engine-connectivity';

export interface ConnectivityIdentityRecord {
  identityId: string;
  name: string;
  kind: ConnectivityIdentityKind;
  category: string;
  ownerUserId: string;
  clientId: string;
  active: boolean;
  description: string;
  remoteEngineId?: string;
  createdAtUtc: string;
  createdBy: string;
  updatedAtUtc?: string;
  updatedBy?: string;
}

export interface ConnectivityApiKeyRecord {
  keyId: string;
  identityId: string;
  label: string;
  last4: string;
  /** AES-256-GCM vault envelope; never returned to clients. */
  encryptedSecret: string;
  scopes: string[];
  createdAtUtc: string;
  createdBy: string;
  expiresAtUtc?: string | null;
  rotatedAtUtc?: string | null;
  replacedByKeyId?: string | null;
  rotatedFromKeyId?: string | null;
  graceExpiresAtUtc?: string | null;
  revokedAtUtc?: string | null;
  revokedBy?: string | null;
  revokedReason?: string | null;
  disabledAtUtc?: string | null;
  disabledBy?: string | null;
  lastUsedAtUtc?: string | null;
  useCount: number;
}

export interface ConnectivityApiKeyView {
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
  replacedByKeyId: string | null;
  rotatedFromKeyId: string | null;
  graceExpiresAtUtc: string | null;
  revokedAtUtc: string | null;
  revokedBy: string | null;
  revokedReason: string | null;
  disabledAtUtc: string | null;
  lastUsedAtUtc: string | null;
  useCount: number;
  expiryWarning: string | null;
}

export interface ScreenerRecord {
  screenerId: string;
  name: string;
  ownerUserId: string;
  clientId: string;
  description: string;
  active: boolean;
  createdAtUtc: string;
  createdBy: string;
  updatedAtUtc?: string;
}

export interface ScreenerKeyRecord {
  keyId: string;
  screenerId: string;
  label: string;
  last4: string;
  encryptedSecret: string;
  scopes: string[];
  createdAtUtc: string;
  createdBy: string;
  expiresAtUtc?: string | null;
  rotatedAtUtc?: string | null;
  replacedByKeyId?: string | null;
  rotatedFromKeyId?: string | null;
  graceExpiresAtUtc?: string | null;
  revokedAtUtc?: string | null;
  revokedBy?: string | null;
  revokedReason?: string | null;
  disabledAtUtc?: string | null;
  disabledBy?: string | null;
  lastUsedAtUtc?: string | null;
  useCount: number;
}

export interface ScreenerStrategyRecord {
  strategyId: string;
  screenerId: string;
  parentKeyId: string;
  strategyName: string;
  ownerUserId: string;
  clientId: string;
  source: string;
  configJson: string;
  configHash: string;
  provenanceHash: string;
  lifecycleStatus: string;
  validationStatus: string;
  kuberAlphaRegistrationStatus: string;
  createdAtUtc: string;
  createdBy: string;
  lastEventAtUtc?: string | null;
  eventCount: number;
}

export interface ScreenerEventRecord {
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
  signalJson: string;
  payloadHash: string;
  signatureVerified: boolean;
  severity?: string | null;
  message?: string | null;
  forwardedToKuberAlpha?: string | null;
}

export interface ConnectionCredentialRecord {
  provider: string;
  keyId: string;
  encryptedSecret: string;
  last4: string;
  scopes: string[];
  /** Optional legacy session username for DXCC read-only fallback (password is in encryptedSecret). */
  username?: string | null;
  authMode?: 'API_KEY' | 'SESSION' | string | null;
  expiresAtUtc?: string | null;
  createdAtUtc: string;
  createdBy: string;
  rotatedAtUtc?: string | null;
  lastUsedAtUtc?: string | null;
  useCount: number;
}

export interface ConnectionRecord {
  connectionId: string;
  name: string;
  sourceEngineId: string;
  destinationEngineId: string;
  direction: 'ONE_WAY' | 'TWO_WAY' | 'MULTI';
  protocol: 'REST' | 'WEBSOCKET' | 'REST+WEBSOCKET' | 'CUSTOM';
  adapter: 'kuber-alpha' | 'dxcc' | 'generic';
  baseUrl: string;
  remoteEngineId: string;
  endpoints: Record<string, string>;
  heartbeat: HeartbeatPolicy;
  enabled: boolean;
  autoReconnect: boolean;
  credential?: ConnectionCredentialRecord | null;
  /** Optional separate read-only credential (DXCC x-api-key with scope connectivity:read). */
  readCredential?: ConnectionCredentialRecord | null;
  status: ConnectivityLifecycleStatus;
  stage: ConnectivityLifecycleStatus;
  authStatus: 'UNKNOWN' | 'AUTHENTICATING' | 'AUTHENTICATED' | 'AUTH_FAILED' | 'NOT_CONFIGURED';
  lastError?: string | null;
  lastErrorCode?: string | null;
  lastHeartbeatAtUtc?: string | null;
  lastSuccessAtUtc?: string | null;
  lastFailureAtUtc?: string | null;
  lastHandshakeAtUtc?: string | null;
  lastHandshakeId?: string | null;
  lastLatencyMs?: number | null;
  averageLatencyMs?: number | null;
  latencySamples: number[];
  consecutiveMisses: number;
  retryCount: number;
  totalRetries: number;
  nextRetryAtUtc?: string | null;
  retryAttemptsExhausted: boolean;
  connectedSinceUtc?: string | null;
  downSinceUtc?: string | null;
  lastConnectedAtUtc?: string | null;
  totalDowntimeSeconds: number;
  heartbeatSequence: number;
  subscriptions: string[];
  notes: string;
  workerRestartCount?: number;
  lastWorkerRestartAtUtc?: string | null;
  createdAtUtc: string;
  createdBy: string;
  updatedAtUtc: string;
  updatedBy: string;
  lifecycleLog: Array<{ atUtc: string; from: string; to: string; reason: string }>;
}

export interface PersistentAlertRecord {
  alertId: string;
  connectionId: string;
  sourceEngineId: string;
  destinationEngineId: string;
  screenerId?: string | null;
  strategyId?: string | null;
  title: string;
  errorDescription: string;
  errorCode: string;
  credentialStatus: string;
  failureTimestampUtc: string;
  lastSuccessfulHeartbeatUtc?: string | null;
  retryCount: number;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  severity: 'WARNING' | 'CRITICAL';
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
  lastNotified?: boolean;
}

export interface ConnectivityAuditEntry {
  auditId: string;
  sequence: number;
  timestampUtc: string;
  actor: string;
  actorRole?: string;
  identity?: string;
  ownerUserId?: string;
  clientId?: string;
  sourceEngineId?: string;
  destinationEngineId?: string;
  screenerId?: string;
  strategyId?: string;
  keyId?: string;
  operation: string;
  result: 'SUCCESS' | 'FAILURE' | 'DENIED';
  failureReason?: string | null;
  detailsJson?: string;
}

interface ConnectivityPersistedState {
  version: 1;
  identities: ConnectivityIdentityRecord[];
  keys: ConnectivityApiKeyRecord[];
  screeners: ScreenerRecord[];
  screenerKeys: ScreenerKeyRecord[];
  screenerStrategies: ScreenerStrategyRecord[];
  screenerEvents: ScreenerEventRecord[];
  connections: ConnectionRecord[];
  alerts: PersistentAlertRecord[];
  audit: ConnectivityAuditEntry[];
  nonces: Record<string, number>;
  verifications: Record<string, {
    engineId: string; keyId: string; lastVerifiedAtUtc: string; lastFailureAtUtc?: string;
    source: string; lastCode: string; remoteIp?: string;
  }>;
  heartbeatHistory: Array<{ atUtc: string; connectionId: string; latencyMs: number; ok: boolean; status: string }>;
  dxccEngineConnectivity?: DxccEngineConnectivitySnapshot | null;
  sequence: number;
  auditSequence: number;
}

const MAX_AUDIT = 2000;
const MAX_EVENTS = 2000;
const MAX_HEARTBEAT_HISTORY = 1000;

@Injectable()
export class ConnectivityStore {
  private readonly logger = new Logger(ConnectivityStore.name);
  private readonly filePath: string;
  private readonly vault: CredentialVaultService;
  private state: ConnectivityPersistedState;
  private dirty = false;
  private saveTimer: NodeJS.Timeout | null = null;
  private flushing: Promise<void> | null = null;
  private writeSequence = 0;
  private flushes = 0;
  private readonly debounceMs: number;

  constructor(vault: CredentialVaultService) {
    this.vault = vault;
    const dir = process.env.CONNECTIVITY_DATA_DIR?.trim()
      ? path.resolve(process.env.CONNECTIVITY_DATA_DIR.trim())
      : path.resolve(process.cwd(), '.data', 'connectivity');
    fs.mkdirSync(dir, { recursive: true });
    this.filePath = path.join(dir, 'connectivity-state.json');
    this.state = this.load();
    this.seedDefaults();
    const rawDebounce = Number(process.env.CONNECTIVITY_STATE_SAVE_DEBOUNCE_MS);
    this.debounceMs = Number.isFinite(rawDebounce) && rawDebounce > 0 ? Math.min(2000, Math.max(5, Math.trunc(rawDebounce))) : 50;
    if (this.migrateState()) this.saveNow();
  }

  get path(): string {
    return this.filePath;
  }

  private emptyState(): ConnectivityPersistedState {
    return {
      version: 1,
      identities: [],
      keys: [],
      screeners: [],
      screenerKeys: [],
      screenerStrategies: [],
      screenerEvents: [],
      connections: [],
      alerts: [],
      audit: [],
      nonces: {},
      verifications: {},
      heartbeatHistory: [],
      dxccEngineConnectivity: null,
      sequence: 0,
      auditSequence: 0,
    };
  }

  private load(): ConnectivityPersistedState {
    try {
      if (!fs.existsSync(this.filePath)) return this.emptyState();
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (!raw || typeof raw !== 'object') return this.emptyState();
      const base = this.emptyState();
      return {
        ...base,
        ...raw,
        identities: Array.isArray(raw.identities) ? raw.identities : [],
        keys: Array.isArray(raw.keys) ? raw.keys : [],
        screeners: Array.isArray(raw.screeners) ? raw.screeners : [],
        screenerKeys: Array.isArray(raw.screenerKeys) ? raw.screenerKeys : [],
        screenerStrategies: Array.isArray(raw.screenerStrategies) ? raw.screenerStrategies : [],
        screenerEvents: Array.isArray(raw.screenerEvents) ? raw.screenerEvents : [],
        connections: Array.isArray(raw.connections) ? raw.connections : [],
        alerts: Array.isArray(raw.alerts) ? raw.alerts : [],
        audit: Array.isArray(raw.audit) ? raw.audit : [],
        nonces: raw.nonces && typeof raw.nonces === 'object' ? raw.nonces : {},
        verifications: raw.verifications && typeof raw.verifications === 'object' ? raw.verifications : {},
        heartbeatHistory: Array.isArray(raw.heartbeatHistory) ? raw.heartbeatHistory : [],
      };
    } catch (error) {
      this.logger.warn(`Connectivity store could not be loaded from ${this.filePath}; starting empty store: ${(error as Error)?.message || error}`);
      return this.emptyState();
    }
  }

  /**
   * Coalesced, debounced persistence: mutations mark the state dirty and
   * schedule one asynchronous atomic writer pass instead of synchronously
   * blocking the event loop on every save() call.
   */
  save(): void {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flush().catch((error) =>
        this.logger.error(`Connectivity store async flush failed: ${(error as Error)?.message || error}`),
      );
    }, this.debounceMs);
    this.saveTimer.unref?.();
  }

  /** Asynchronous coalesced flush; safe to call concurrently. */
  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      while (this.dirty) {
        this.dirty = false;
        const serialized = JSON.stringify(this.state, null, 2);
        const tmp = `${this.filePath}.${process.pid}.${++this.writeSequence}.tmp`;
        try {
          await fs.promises.writeFile(tmp, serialized, { encoding: 'utf8', mode: 0o600 });
          await fs.promises.rename(tmp, this.filePath);
          this.flushes += 1;
        } catch (error) {
          this.dirty = true;
          this.logger.error(`Connectivity store async save failed: ${(error as Error)?.message || error}`);
          try {
            if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
          } catch {
            /* ignore cleanup failure */
          }
          break;
        }
      }
    })().finally(() => {
      this.flushing = null;
      if (this.dirty && !this.saveTimer) this.save();
    });
    return this.flushing;
  }

  /** Synchronous atomic fallback used for initial migration and shutdown flush. */
  saveNow(): void {
    try {
      const serialized = JSON.stringify(this.state, null, 2);
      const tmp = `${this.filePath}.${process.pid}.${++this.writeSequence}.tmp`;
      fs.writeFileSync(tmp, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
      this.dirty = false;
      this.flushes += 1;
    } catch (error) {
      this.logger.error(`Connectivity store save failed: ${(error as Error)?.message || error}`);
      throw error;
    }
  }

  /** Flush pending debounced state synchronously on process/Nest shutdown. */
  flushSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dirty) return;
    try {
      this.saveNow();
    } catch (error) {
      this.logger.error(`Connectivity store shutdown flush failed: ${(error as Error)?.message || error}`);
    }
  }

  get persistenceStats(): { dirty: boolean; pendingTimer: boolean; flushes: number } {
    return { dirty: this.dirty, pendingTimer: Boolean(this.saveTimer), flushes: this.flushes };
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    for (const component of CONNECTIVITY_COMPONENTS) {
      if (!this.state.identities.some((i) => i.identityId === component.id)) {
        this.state.identities.push({
          identityId: component.id,
          name: component.name,
          kind: component.kind,
          category: component.category,
          ownerUserId: 'system',
          clientId: '',
          active: true,
          description: component.description,
          remoteEngineId: component.remoteEngineId,
          createdAtUtc: now,
          createdBy: 'system',
        });
      }
    }
    for (const definition of defaultConnections()) {
      if (!this.state.connections.some((c) => c.connectionId === definition.connectionId)) {
        const connection = this.buildConnectionRecord(definition as Record<string, any>, 'system', now);
        this.state.connections.push(connection);
      }
    }
  }

  private migrateState(): boolean {
    let changed = false;
    for (const connection of this.state.connections) {
      if (!Array.isArray(connection.latencySamples)) { connection.latencySamples = []; changed = true; }
      if (!Array.isArray(connection.subscriptions)) { connection.subscriptions = []; changed = true; }
      if (!Array.isArray(connection.lifecycleLog)) { connection.lifecycleLog = []; changed = true; }
      if (!connection.heartbeat) {
        connection.heartbeat = { ...DEFAULT_HEARTBEAT_POLICY };
        changed = true;
      }
      if (!connection.stage) { connection.stage = connection.status || 'DISCONNECTED'; changed = true; }
      if (connection.readCredential === undefined) { connection.readCredential = null; changed = true; }
    }
    if (this.state.dxccEngineConnectivity === undefined) { this.state.dxccEngineConnectivity = null; changed = true; }
    return changed;
  }

  buildConnectionRecord(input: Record<string, any>, actor: string, now = new Date().toISOString()): ConnectionRecord {
    const heartbeat = { ...DEFAULT_HEARTBEAT_POLICY, ...(input.heartbeat || {}) };
    return {
      connectionId: String(input.connectionId || `conn-${randomUUID().slice(0, 8)}`),
      name: String(input.name || `${input.sourceEngineId || 'engine'} -> ${input.destinationEngineId || 'engine'}`),
      sourceEngineId: String(input.sourceEngineId || 'strategy-factory'),
      destinationEngineId: String(input.destinationEngineId || ''),
      direction: input.direction || 'TWO_WAY',
      protocol: input.protocol || 'REST',
      adapter: input.adapter || 'generic',
      baseUrl: String(input.baseUrl || '').trim().replace(/\/+$/, ''),
      remoteEngineId: String(input.remoteEngineId || input.destinationEngineId || ''),
      endpoints: { ...(input.endpoints || {}) },
      heartbeat,
      enabled: input.enabled !== false,
      autoReconnect: input.autoReconnect !== false,
      credential: input.credential || null,
      readCredential: input.readCredential || null,
      status: input.enabled === false ? 'DISABLED' : 'DISCONNECTED',
      stage: input.enabled === false ? 'DISABLED' : 'DISCONNECTED',
      authStatus: input.credential ? 'UNKNOWN' : 'NOT_CONFIGURED',
      lastError: null,
      lastErrorCode: null,
      lastHeartbeatAtUtc: null,
      lastSuccessAtUtc: null,
      lastFailureAtUtc: null,
      lastHandshakeAtUtc: null,
      lastHandshakeId: null,
      lastLatencyMs: null,
      averageLatencyMs: null,
      latencySamples: [],
      consecutiveMisses: 0,
      retryCount: 0,
      totalRetries: 0,
      nextRetryAtUtc: null,
      retryAttemptsExhausted: false,
      connectedSinceUtc: null,
      downSinceUtc: null,
      lastConnectedAtUtc: null,
      totalDowntimeSeconds: 0,
      heartbeatSequence: 0,
      subscriptions: Array.isArray(input.subscriptions) ? input.subscriptions : [],
      notes: String(input.notes || ''),
      workerRestartCount: 0,
      lastWorkerRestartAtUtc: null,
      createdAtUtc: now,
      createdBy: actor,
      updatedAtUtc: now,
      updatedBy: actor,
      lifecycleLog: [{ atUtc: now, from: 'NEW', to: input.enabled === false ? 'DISABLED' : 'DISCONNECTED', reason: 'Connection configuration registered' }],
    };
  }

  // ---- state accessors (narrow, explicit mutation helpers to keep persistence consistent) ----

  get identities(): ConnectivityIdentityRecord[] { return this.state.identities; }
  get keys(): ConnectivityApiKeyRecord[] { return this.state.keys; }
  get screeners(): ScreenerRecord[] { return this.state.screeners; }
  get screenerKeys(): ScreenerKeyRecord[] { return this.state.screenerKeys; }
  get screenerStrategies(): ScreenerStrategyRecord[] { return this.state.screenerStrategies; }
  get screenerEvents(): ScreenerEventRecord[] { return this.state.screenerEvents; }
  get connections(): ConnectionRecord[] { return this.state.connections; }
  get alerts(): PersistentAlertRecord[] { return this.state.alerts; }
  get audit(): ConnectivityAuditEntry[] { return this.state.audit; }
  get verifications(): ConnectivityPersistedState['verifications'] { return this.state.verifications; }
  get heartbeatHistory(): ConnectivityPersistedState['heartbeatHistory'] { return this.state.heartbeatHistory; }
  get nonces(): Record<string, number> { return this.state.nonces; }
  get dxccEngineConnectivity(): DxccEngineConnectivitySnapshot | null { return this.state.dxccEngineConnectivity || null; }
  setDxccEngineConnectivity(snapshot: DxccEngineConnectivitySnapshot | null): void { this.state.dxccEngineConnectivity = snapshot; }

  appendAudit(entry: Omit<ConnectivityAuditEntry, 'auditId' | 'sequence' | 'timestampUtc'> & { timestampUtc?: string }): ConnectivityAuditEntry {
    this.state.auditSequence += 1;
    const safeDetails = entry.detailsJson
      ? JSON.stringify(redactSecrets(safeJsonParse(entry.detailsJson)))
      : undefined;
    const record: ConnectivityAuditEntry = {
      auditId: randomUUID(),
      sequence: this.state.auditSequence,
      timestampUtc: entry.timestampUtc || new Date().toISOString(),
      actor: entry.actor || 'system',
      actorRole: entry.actorRole,
      identity: entry.identity,
      ownerUserId: entry.ownerUserId,
      clientId: entry.clientId,
      sourceEngineId: entry.sourceEngineId,
      destinationEngineId: entry.destinationEngineId,
      screenerId: entry.screenerId,
      strategyId: entry.strategyId,
      keyId: entry.keyId,
      operation: entry.operation,
      result: entry.result || 'SUCCESS',
      failureReason: entry.failureReason || null,
      detailsJson: safeDetails,
    };
    this.state.audit.push(record);
    if (this.state.audit.length > MAX_AUDIT) this.state.audit.splice(0, this.state.audit.length - MAX_AUDIT);
    return record;
  }

  appendHeartbeatHistory(entry: { connectionId: string; latencyMs: number; ok: boolean; status: string; atUtc?: string }): void {
    this.state.heartbeatHistory.push({
      atUtc: entry.atUtc || new Date().toISOString(),
      connectionId: entry.connectionId,
      latencyMs: Math.max(0, Math.round(entry.latencyMs * 100) / 100),
      ok: entry.ok,
      status: entry.status,
    });
    if (this.state.heartbeatHistory.length > MAX_HEARTBEAT_HISTORY) {
      this.state.heartbeatHistory.splice(0, this.state.heartbeatHistory.length - MAX_HEARTBEAT_HISTORY);
    }
  }

  trimEvents(): void {
    if (this.state.screenerEvents.length > MAX_EVENTS) {
      this.state.screenerEvents.splice(0, this.state.screenerEvents.length - MAX_EVENTS);
    }
  }

  sealSecret(secret: string, context: string): string {
    return this.vault.seal({ secret }, context).cipher;
  }

  openSecret(cipher: string, context: string): string {
    const opened = this.vault.open<{ secret: string }>(cipher, context);
    return opened.secret;
  }
}

function safeJsonParse(value: string): unknown {
  try { return JSON.parse(value); } catch { return value; }
}
