import { BadRequestException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service';
import { StrategySyncService } from '../strategy-sync/strategy-sync.service';
import {
  ALL_SCOPES,
  CONNECTIVITY_COMPONENTS,
  CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS,
  CONNECTIVITY_HEADERS,
  CONNECTIVITY_KEY_PREFIXES,
  CONNECTIVITY_PATHS,
  CONNECTIVITY_PROTOCOL_VERSION,
  CONNECTIVITY_SCOPES,
  ENGINE_SCOPES,
  HeartbeatPolicy,
  SCREENER_SCOPES,
  STRATEGY_FACTORY_CONNECTIVITY_BOUNDARY,
  canonicalEngineId,
  defaultConnections,
  getComponentDescriptor,
} from './connectivity.types';
import {
  DxccEngineConnectivitySnapshot,
  buildLegacyDxccSnapshot,
  buildV1DxccSnapshot,
  createEmptyDxccSnapshot,
  markDxccSnapshotNotModified,
  markDxccSnapshotStale,
} from './dxcc-engine-connectivity';
import {
  ConnectivityApiKeyRecord,
  ConnectivityApiKeyView,
  ConnectivityIdentityRecord,
  ConnectivityStore,
  ConnectionRecord,
  PersistentAlertRecord,
  ScreenerEventRecord,
  ScreenerKeyRecord,
  ScreenerRecord,
  ScreenerStrategyRecord,
} from './connectivity.store';
import {
  buildEngineCanonical,
  buildHandshakeResponseCanonical,
  buildKuberAlphaHeaders,
  buildScreenerCanonical,
  canonicalJsonString,
  engineHeadersFromRequest,
  isTimestampWithinTolerance,
  isValidNonce,
  isValidSignatureFormat,
  maskKey,
  newKeyId,
  newKeySecret,
  newNonce,
  parseTimestampSeconds,
  screenerHeadersFromRequest,
  sha256Hex,
  signCanonical,
  unixSeconds,
  verifyCanonicalSignature,
} from './connectivity-crypto';

export class ConnectivityHttpError extends HttpException {
  public readonly httpStatus: number;
  public readonly code: string;
  constructor(
    status: number,
    code: string,
    message: string,
  ) {
    super({ success: false, verified: false, error: code, code, message }, status);
    this.httpStatus = status;
    this.code = code;
    this.name = 'ConnectivityHttpError';
  }
}

type Actor = { id: string; role: string; name?: string; email?: string };

interface FetchResult {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  json: any;
  text: string;
  headers?: Record<string, string>;
  setCookies?: string[];
  error?: string;
}

export interface CreateKeyRequest {
  label?: string;
  scopes?: string[];
  expiresAtUtc?: string | null;
  validityDays?: number | null;
}

export interface CreateScreenerRequest {
  screenerId?: string;
  name?: string;
  ownerUserId?: string;
  clientId?: string;
  description?: string;
}

export interface RegisterScreenerStrategyRequest {
  strategyName?: string;
  ownerUserId?: string;
  clientId?: string;
  strategyId?: string;
  configJson?: string;
  config?: Record<string, unknown>;
  eventId?: string;
  parentKeyId?: string;
}

export interface ScreenerAlertRequest {
  eventId?: string;
  eventType?: string;
  strategyId?: string;
  strategyName?: string;
  ownerUserId?: string;
  clientId?: string;
  eventTimestampUtc?: string;
  protocolVersion?: string;
  severity?: string;
  message?: string;
  signal?: unknown;
}

export interface ScreenerStrategyRequest {
  strategyName?: string;
  ownerUserId?: string;
  clientId?: string;
  config?: Record<string, unknown>;
  eventId?: string;
}

@Injectable()
export class ConnectivityService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConnectivityService.name);
  private timer: NodeJS.Timeout | null = null;
  private dxccTimer: NodeJS.Timeout | null = null;
  private monitorRunning = false;
  private dxccRefreshRunning = false;
  private dxccLastAttemptMs = 0;
  private dxccLastAuditState: string | null = null;
  private dxccLegacySession: { baseUrl: string; username: string; cookie: string; expiresAtMs: number } | null = null;
  private readonly toleranceSeconds = (() => {
    const raw = Number(process.env.CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS ?? CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS);
    if (!Number.isFinite(raw) || raw <= 0) return CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS;
    return Math.min(86400, Math.max(10, Math.trunc(raw)));
  })();

  constructor(
    private readonly store: ConnectivityStore,
    private readonly prisma: PrismaService,
    @Optional() private readonly sync?: StrategySyncService,
    @Optional() private readonly integrationSettings?: IntegrationSettingsService,
  ) {}

  onModuleInit(): void {
    if (process.env.VITEST || process.env.CONNECTIVITY_MONITOR_DISABLED === 'true') return;
    const intervalMs = Math.max(1000, Number(process.env.CONNECTIVITY_MONITOR_TICK_MS || 1000));
    const runMonitor = () => {
      void this.runMonitorCycle().catch((error) =>
        this.logger.error(`Connectivity monitor cycle failed: ${(error as Error)?.message || error}`),
      );
    };
    const runDxcc = () => {
      void this.refreshDxccEngineConnectivityIfDue().catch((error) =>
        this.logger.error(`DXCC engine connectivity refresh failed: ${(error as Error)?.message || error}`),
      );
    };
    this.timer = setInterval(runMonitor, intervalMs);
    this.timer.unref?.();
    const dxccPollMs = Math.max(5000, Number(process.env.DXCC_ENGINE_CONNECTIVITY_POLL_SECONDS || 15) * 1000);
    this.dxccTimer = setInterval(runDxcc, dxccPollMs);
    this.dxccTimer.unref?.();
    const initialDelay = Math.max(1000, Number(process.env.DXCC_ENGINE_CONNECTIVITY_STARTUP_DELAY_SECONDS || 4) * 1000);
    const initial = setTimeout(runDxcc, initialDelay);
    initial.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.dxccTimer) clearInterval(this.dxccTimer);
    this.dxccTimer = null;
    // Persist any coalesced state changes synchronously before shutdown.
    this.store.flushSync?.();
  }

  // ============================================================ overview / catalog

  getCatalog() {
    return {
      protocolVersion: CONNECTIVITY_PROTOCOL_VERSION,
      boundary: STRATEGY_FACTORY_CONNECTIVITY_BOUNDARY,
      components: CONNECTIVITY_COMPONENTS.map((c) => ({
        ...c,
        registeredIdentity: this.store.identities.find((i) => i.identityId === c.id) || null,
      })),
      scopes: ALL_SCOPES,
      heartbeatDefaults: CONNECTIVITY_COMPONENTS[0]?.heartbeat,
    };
  }

  listIdentities(filters: { kind?: string; active?: string } = {}) {
    const kind = filters.kind?.toUpperCase();
    return this.store.identities
      .filter((i) => !kind || i.kind === kind)
      .map((identity) => this.identityView(identity));
  }

  private identityView(identity: ConnectivityIdentityRecord) {
    const keys = this.store.keys.filter((k) => k.identityId === identity.identityId).map((k) => this.toKeyView(k));
    return {
      ...identity,
      keys,
      totalKeys: keys.length,
      activeKeys: keys.filter((k) => k.usable).length,
    };
  }

  createOrUpdateIdentity(body: Record<string, any>, actor: Actor) {
    const identityId = String(body.identityId || body.engineId || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(identityId)) {
      throw new BadRequestException({ code: 'IDENTITY_ID_INVALID', message: 'identityId/engineId must be 2-64 chars of [a-z0-9_-].' });
    }
    const allowedKinds = ['ENGINE', 'SCREENER', 'STRATEGY', 'APPLICATION', 'INTEGRATION', 'AI_AGENT', 'EXTERNAL_PROVIDER', 'CLIENT_APPLICATION'];
    const kind = String(body.kind || 'ENGINE').toUpperCase();
    if (!allowedKinds.includes(kind)) throw new BadRequestException({ code: 'IDENTITY_KIND_INVALID', message: `Unknown identity kind '${kind}'.` });
    const ownerUserId = String(body.ownerUserId || actor.id || '').trim();
    const clientId = String(body.clientId || '').trim();
    const now = new Date().toISOString();
    const existing = this.store.identities.find((i) => i.identityId === identityId);
    if (existing) {
      existing.name = String(body.name || existing.name).trim();
      existing.description = String(body.description ?? existing.description);
      if (body.ownerUserId !== undefined) existing.ownerUserId = ownerUserId;
      if (body.clientId !== undefined) existing.clientId = clientId;
      if (body.active !== undefined) existing.active = body.active !== false;
      existing.updatedAtUtc = now;
      existing.updatedBy = actor.id;
    } else {
      this.store.identities.push({
        identityId,
        name: String(body.name || identityId).trim(),
        kind: kind as ConnectivityIdentityRecord['kind'],
        category: String(body.category || 'ENGINE'),
        ownerUserId,
        clientId,
        active: body.active !== false,
        description: String(body.description || ''),
        remoteEngineId: body.remoteEngineId ? String(body.remoteEngineId) : undefined,
        createdAtUtc: now,
        createdBy: actor.id,
      });
    }
    this.audit(actor, 'IDENTITY_REGISTERED', 'SUCCESS', { identity: identityId, kind, ownerUserId, clientId });
    this.store.save();
    return this.identityView(existing || this.store.identities[this.store.identities.length - 1]);
  }

  // ============================================================ API keys

  private keySeed(identity: ConnectivityIdentityRecord): string {
    if (identity.kind === 'ENGINE') return CONNECTIVITY_KEY_PREFIXES.ENGINE;
    if (identity.kind === 'SCREENER') return CONNECTIVITY_KEY_PREFIXES.SCREENER;
    if (identity.kind === 'APPLICATION') return CONNECTIVITY_KEY_PREFIXES.APPLICATION;
    if (identity.kind === 'INTEGRATION' || identity.kind === 'EXTERNAL_PROVIDER') return CONNECTIVITY_KEY_PREFIXES.INTEGRATION;
    if (identity.kind === 'AI_AGENT') return CONNECTIVITY_KEY_PREFIXES.AI_AGENT;
    return CONNECTIVITY_KEY_PREFIXES.APPLICATION;
  }

  private normalizeScopes(kind: string, requested: string[] | undefined): string[] {
    const allowed = kind === 'SCREENER' ? SCREENER_SCOPES : kind === 'ENGINE' ? ENGINE_SCOPES : ALL_SCOPES;
    const input = (requested || []).map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
    if (input.length === 0) return kind === 'SCREENER' ? [...SCREENER_SCOPES] : kind === 'ENGINE' ? [...ENGINE_SCOPES] : [...ALL_SCOPES];
    const unknown = input.filter((s) => !allowed.includes(s as any));
    if (unknown.length > 0) {
      throw new BadRequestException({ code: 'SCOPE_UNKNOWN', message: `Unknown scope(s) for ${kind}: ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}.` });
    }
    return Array.from(new Set(input));
  }

  private parseExpiry(expiresAtUtc?: string | null, validityDays?: number | null): string | null {
    if (validityDays !== undefined && validityDays !== null && Number.isFinite(Number(validityDays)) && Number(validityDays) > 0) {
      return new Date(Date.now() + Number(validityDays) * 86400_000).toISOString();
    }
    if (!expiresAtUtc) return null;
    const parsed = new Date(String(expiresAtUtc));
    if (Number.isNaN(parsed.getTime())) throw new BadRequestException({ code: 'EXPIRES_AT_INVALID', message: 'expiresAtUtc must be a valid ISO date.' });
    return parsed.toISOString();
  }

  private computeKeyStatus(record: { revokedAtUtc?: string | null; disabledAtUtc?: string | null; expiresAtUtc?: string | null; graceExpiresAtUtc?: string | null }, now = new Date()): string {
    if (record.revokedAtUtc) return 'REVOKED';
    if (record.disabledAtUtc) return 'DISABLED';
    if (record.graceExpiresAtUtc) {
      if (new Date(record.graceExpiresAtUtc).getTime() <= now.getTime()) return 'REVOKED';
      return 'GRACE';
    }
    if (record.expiresAtUtc && new Date(record.expiresAtUtc).getTime() <= now.getTime()) return 'EXPIRED';
    return 'ACTIVE';
  }

  private keyUsable(status: string): boolean {
    return status === 'ACTIVE' || status === 'GRACE';
  }

  private toKeyView(record: ConnectivityApiKeyRecord | ScreenerKeyRecord): ConnectivityApiKeyView {
    const now = new Date();
    const status = this.computeKeyStatus(record, now);
    const expires = record.expiresAtUtc ? new Date(record.expiresAtUtc).getTime() : null;
    const expiryWarning = expires && this.keyUsable(status) && expires - now.getTime() <= 7 * 86400_000
      ? `EXPIRES_SOON:${record.expiresAtUtc}`
      : null;
    return {
      keyId: record.keyId,
      identityId: 'identityId' in record ? record.identityId : record.screenerId,
      label: record.label,
      maskedKey: maskKey(record.keyId, record.last4),
      status,
      usable: this.keyUsable(status),
      scopes: [...record.scopes],
      createdAtUtc: record.createdAtUtc,
      createdBy: record.createdBy,
      expiresAtUtc: record.expiresAtUtc || null,
      rotatedAtUtc: record.rotatedAtUtc || null,
      replacedByKeyId: record.replacedByKeyId || null,
      rotatedFromKeyId: record.rotatedFromKeyId || null,
      graceExpiresAtUtc: record.graceExpiresAtUtc || null,
      revokedAtUtc: record.revokedAtUtc || null,
      revokedBy: record.revokedBy || null,
      revokedReason: record.revokedReason || null,
      disabledAtUtc: record.disabledAtUtc || null,
      lastUsedAtUtc: record.lastUsedAtUtc || null,
      useCount: record.useCount || 0,
      expiryWarning,
    };
  }

  listKeys(identityId?: string) {
    const target = identityId ? this.resolveIdentityId(identityId) : undefined;
    return this.store.keys
      .filter((k) => !target || k.identityId === target)
      .sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc))
      .map((k) => this.toKeyView(k));
  }

  private resolveIdentityId(idOrAlias: string): string {
    const raw = String(idOrAlias || '').trim().toLowerCase();
    if (!raw) return '';
    const direct = this.store.identities.find((i) => i.identityId.toLowerCase() === raw);
    if (direct) return direct.identityId;
    const byRemote = this.store.identities.find((i) => (i.remoteEngineId || '').toLowerCase() === raw);
    if (byRemote) return byRemote.identityId;
    const catalog = getComponentDescriptor(raw);
    if (catalog && this.store.identities.some((i) => i.identityId === catalog.id)) return catalog.id;
    if (canonicalEngineId(raw)) return canonicalEngineId(raw)!;
    throw new NotFoundException({ code: 'IDENTITY_NOT_FOUND', message: `Identity/engine '${idOrAlias}' is not registered.` });
  }

  createEngineKey(identityIdOrAlias: string, request: CreateKeyRequest, actor: Actor) {
    const identityId = this.resolveIdentityId(identityIdOrAlias);
    const identity = this.store.identities.find((i) => i.identityId === identityId)!;
    if (!identity.active) throw new BadRequestException({ code: 'IDENTITY_INACTIVE', message: `Identity '${identityId}' is inactive.` });
    if (identity.kind === 'SCREENER') {
      throw new BadRequestException({ code: 'USE_SCREENER_KEY_ENDPOINT', message: 'Screener Master API keys must be managed through /api/connectivity/screeners/:id/keys.' });
    }
    const scopes = this.normalizeScopes(identity.kind, request?.scopes);
    const expiresAtUtc = this.parseExpiry(request?.expiresAtUtc, request?.validityDays);
    const secret = newKeySecret();
    const keyId = newKeyId(this.keySeed(identity));
    const now = new Date().toISOString();
    const record: ConnectivityApiKeyRecord = {
      keyId,
      identityId,
      label: String(request?.label || 'API key').trim().slice(0, 120) || 'API key',
      last4: secret.slice(-4),
      encryptedSecret: this.store.sealSecret(secret, `connectivity-key:${keyId}`),
      scopes,
      createdAtUtc: now,
      createdBy: actor.id,
      expiresAtUtc,
      useCount: 0,
    };
    this.store.keys.push(record);
    this.audit(actor, 'API_KEY_CREATED', 'SUCCESS', { identity: identityId, keyId, scopes, expiresAtUtc });
    this.store.save();
    return {
      key: this.toKeyView(record),
      secret,
      warning: 'Copy this secret now. It is shown once and cannot be retrieved again.',
      connectionConfig: this.buildConnectionConfig(identity, record, secret),
    };
  }

  private findKeyOrThrow(keyId: string): ConnectivityApiKeyRecord {
    const key = this.store.keys.find((k) => k.keyId === keyId);
    if (!key) throw new NotFoundException({ code: 'KEY_NOT_FOUND', message: `API key '${keyId}' was not found.` });
    return key;
  }

  rotateKey(keyId: string, request: { graceSeconds?: number; expiresAtUtc?: string | null; validityDays?: number | null } | undefined, actor: Actor) {
    const existing = this.findKeyOrThrow(keyId);
    if (existing.revokedAtUtc) throw new BadRequestException({ code: 'KEY_REVOKED', message: 'Revoked keys cannot be rotated; create a new key instead.' });
    const identity = this.store.identities.find((i) => i.identityId === existing.identityId);
    if (!identity) throw new NotFoundException({ code: 'IDENTITY_NOT_FOUND', message: 'Identity not found for key.' });
    const now = new Date();
    const graceSecondsRaw = request?.graceSeconds ?? Number(process.env.CONNECTIVITY_ROTATION_GRACE_SECONDS || 300);
    const graceSeconds = Number.isFinite(Number(graceSecondsRaw)) ? Math.max(0, Math.min(86400, Math.trunc(Number(graceSecondsRaw)))) : 300;
    const secret = newKeySecret();
    const newKeyIdValue = newKeyId(this.keySeed(identity));
    const expiresAtUtc = this.parseExpiry(request?.expiresAtUtc, request?.validityDays) ?? existing.expiresAtUtc ?? null;
    const next: ConnectivityApiKeyRecord = {
      keyId: newKeyIdValue,
      identityId: existing.identityId,
      label: existing.label,
      last4: secret.slice(-4),
      encryptedSecret: this.store.sealSecret(secret, `connectivity-key:${newKeyIdValue}`),
      scopes: [...existing.scopes],
      createdAtUtc: now.toISOString(),
      createdBy: actor.id,
      expiresAtUtc,
      rotatedFromKeyId: existing.keyId,
      useCount: 0,
    };
    existing.replacedByKeyId = newKeyIdValue;
    existing.rotatedAtUtc = now.toISOString();
    existing.graceExpiresAtUtc = new Date(now.getTime() + graceSeconds * 1000).toISOString();
    this.store.keys.push(next);
    this.audit(actor, 'API_KEY_ROTATED', 'SUCCESS', { identity: existing.identityId, previousKeyId: existing.keyId, newKeyId: newKeyIdValue, graceSeconds });
    this.store.save();
    return {
      key: this.toKeyView(next),
      secret,
      warning: 'Copy the new secret now. It is shown once.',
      previousKey: this.toKeyView(existing),
      connectionConfig: this.buildConnectionConfig(identity, next, secret),
    };
  }

  revokeKey(keyId: string, body: { reason?: string } | undefined, actor: Actor) {
    const record = this.findKeyOrThrow(keyId);
    const now = new Date().toISOString();
    record.revokedAtUtc = now;
    record.revokedBy = actor.id;
    record.revokedReason = String(body?.reason || '').trim() || 'Revoked by operator';
    record.disabledAtUtc = null;
    this.audit(actor, 'API_KEY_REVOKED', 'SUCCESS', { identity: record.identityId, keyId, reason: record.revokedReason });
    this.store.save();
    return { revoked: true, key: this.toKeyView(record), note: 'Revocation is immediate for connectivity authentication. Existing risk monitoring, stop-loss and kill-switch protection are unaffected.' };
  }

  disableKey(keyId: string, actor: Actor) {
    const record = this.findKeyOrThrow(keyId);
    if (record.revokedAtUtc) throw new BadRequestException({ code: 'KEY_REVOKED', message: 'Revoked keys cannot be deactivated.' });
    record.disabledAtUtc = new Date().toISOString();
    record.disabledBy = actor.id;
    this.audit(actor, 'API_KEY_DEACTIVATED', 'SUCCESS', { identity: record.identityId, keyId });
    this.store.save();
    return { disabled: true, key: this.toKeyView(record) };
  }

  enableKey(keyId: string, actor: Actor) {
    const record = this.findKeyOrThrow(keyId);
    if (record.revokedAtUtc) throw new BadRequestException({ code: 'KEY_REVOKED', message: 'Revoked keys cannot be reactivated.' });
    if (record.expiresAtUtc && new Date(record.expiresAtUtc).getTime() <= Date.now()) {
      throw new BadRequestException({ code: 'KEY_EXPIRED', message: 'Expired keys cannot be reactivated; create or rotate a key with a future expiry.' });
    }
    record.disabledAtUtc = null;
    record.disabledBy = null;
    this.audit(actor, 'API_KEY_REACTIVATED', 'SUCCESS', { identity: record.identityId, keyId });
    this.store.save();
    return { activated: true, key: this.toKeyView(record) };
  }

  testKey(keyId: string, actor: Actor) {
    const record = this.findKeyOrThrow(keyId);
    const status = this.computeKeyStatus(record);
    let decryptOk = false;
    let secretFingerprint: string | null = null;
    try {
      const secret = this.store.openSecret(record.encryptedSecret, `connectivity-key:${keyId}`);
      decryptOk = Boolean(secret);
      secretFingerprint = sha256Hex(secret).slice(0, 16);
    } catch {
      decryptOk = false;
    }
    const ok = this.keyUsable(status) && decryptOk;
    this.audit(actor, 'API_KEY_TESTED', ok ? 'SUCCESS' : 'FAILURE', { identity: record.identityId, keyId, status, decryptOk });
    this.store.save();
    return { ok, keyId, identityId: record.identityId, status, usable: this.keyUsable(status), decryptOk, secretFingerprint, scopes: record.scopes, testedAtUtc: new Date().toISOString() };
  }

  keyUsage(keyId: string) {
    this.findKeyOrThrow(keyId);
    return {
      keyId,
      usage: this.store.audit
        .filter((a) => a.keyId === keyId && ['ENGINE_HANDSHAKE', 'ENGINE_HEARTBEAT', 'ENGINE_EVENT_INGESTED', 'SCREENER_ALERT_ACCEPTED', 'SCREENER_STRATEGY_CREATED', 'API_KEY_TESTED', 'CONNECTION_HEARTBEAT'].includes(a.operation))
        .slice(-200)
        .reverse(),
      audit: this.store.audit.filter((a) => a.keyId === keyId).slice(-100).reverse(),
    };
  }

  private buildConnectionConfig(identity: ConnectivityIdentityRecord, key: ConnectivityApiKeyRecord | ScreenerKeyRecord, secret?: string) {
    const base = process.env.PUBLIC_BASE_URL || process.env.STRATEGY_FACTORY_PUBLIC_URL || 'http://127.0.0.1:8031';
    return {
      componentId: identity.identityId,
      protocolVersion: CONNECTIVITY_PROTOCOL_VERSION,
      baseUrl: base.replace(/\/+$/, ''),
      endpoints: {
        handshake: CONNECTIVITY_PATHS.HANDSHAKE,
        heartbeat: CONNECTIVITY_PATHS.HEARTBEAT,
        engineEvent: CONNECTIVITY_PATHS.ENGINE_EVENT,
        screenerAlert: CONNECTIVITY_PATHS.SCREENER_ALERT,
        screenerStrategy: CONNECTIVITY_PATHS.SCREENER_STRATEGY,
      },
      keyId: key.keyId,
      // The raw secret is only echoed in the creation/rotation response, never persisted in config.
      ...(secret ? { secretHint: 'Copy the separate one-time secret shown above into the component server-side secret store.' } : {}),
      headers: identity.kind === 'SCREENER'
        ? ['X-AI-Screener-Id', 'X-AI-Key-Id', 'X-AI-Strategy-Id', 'X-AI-Timestamp', 'X-AI-Nonce', 'X-AI-Signature']
        : ['X-AI-Engine-Id', 'X-AI-Key-Id', 'X-AI-Timestamp', 'X-AI-Nonce', 'X-AI-Signature'],
      canonicalEngine: 'METHOD\\nPATH\\nsha256_hex(body)\\nengineId\\nkeyId\\ntimestamp\\nnonce',
      canonicalScreener: 'METHOD\\nPATH\\nsha256_hex(body)\\nscreenerId\\nkeyId\\nstrategyId\\ntimestamp\\nnonce',
    };
  }

  private registerKeyUse(key: ConnectivityApiKeyRecord | ScreenerKeyRecord): void {
    key.lastUsedAtUtc = new Date().toISOString();
    key.useCount = (key.useCount || 0) + 1;
  }

  private resolveKeyForUse(
    kind: 'engine' | 'screener',
    keyId: string,
    ownerId: string,
    requiredScope?: string,
  ): { ok: boolean; status: number; code: string; message: string; key?: ConnectivityApiKeyRecord | ScreenerKeyRecord; secret?: string; identity?: ConnectivityIdentityRecord; screener?: ScreenerRecord } {
    const records: Array<ConnectivityApiKeyRecord | ScreenerKeyRecord> = kind === 'screener' ? this.store.screenerKeys : this.store.keys;
    const key = records.find((k) => k.keyId === keyId.trim());
    if (!key) return { ok: false, status: 404, code: 'KEY_UNKNOWN', message: `API key '${keyId}' was not found.` };
    const keyOwnerId = kind === 'screener' ? (key as ScreenerKeyRecord).screenerId : (key as ConnectivityApiKeyRecord).identityId;
    if (!ownerId || keyOwnerId.toLowerCase() !== ownerId.trim().toLowerCase()) {
      return { ok: false, status: 403, code: kind === 'screener' ? 'KEY_SCREENER_MISMATCH' : 'KEY_IDENTITY_MISMATCH', message: 'API key does not belong to the supplied identity.' };
    }
    const status = this.computeKeyStatus(key);
    if (!this.keyUsable(status)) {
      const code = status === 'REVOKED' ? 'KEY_REVOKED' : status === 'DISABLED' ? 'KEY_DISABLED' : 'KEY_EXPIRED';
      return { ok: false, status: status === 'EXPIRED' ? 401 : 403, code, message: `API key ${key.keyId} is ${status} and cannot authenticate requests.` };
    }
    if (requiredScope && !key.scopes.includes(requiredScope)) {
      return { ok: false, status: 403, code: 'SCOPE_MISSING', message: `API key lacks required scope '${requiredScope}'.` };
    }
    let identity: ConnectivityIdentityRecord | undefined;
    let screener: ScreenerRecord | undefined;
    if (kind === 'screener') {
      screener = this.store.screeners.find((s) => s.screenerId === keyOwnerId);
      if (!screener) return { ok: false, status: 404, code: 'SCREENER_NOT_FOUND', message: 'Screener identity no longer exists.' };
      if (!screener.active) return { ok: false, status: 403, code: 'SCREENER_INACTIVE', message: `Screener '${screener.screenerId}' is inactive.` };
    } else {
      identity = this.store.identities.find((i) => i.identityId === keyOwnerId);
      if (!identity) return { ok: false, status: 404, code: 'IDENTITY_NOT_FOUND', message: 'Identity no longer exists.' };
      if (!identity.active) return { ok: false, status: 403, code: 'IDENTITY_INACTIVE', message: `Identity '${identity.identityId}' is inactive.` };
    }
    try {
      const secret = this.store.openSecret(key.encryptedSecret, `${kind === 'screener' ? 'connectivity-screener-key' : 'connectivity-key'}:${key.keyId}`);
      return { ok: true, status: 200, code: 'KEY_VALID', message: 'Key is usable.', key, secret, identity, screener };
    } catch {
      return { ok: false, status: 500, code: 'KEY_SECRET_UNAVAILABLE', message: 'Stored key secret cannot be decrypted; rotate the key.' };
    }
  }

  // ============================================================ Screener identity & N strategies

  private screenerView(screener: ScreenerRecord) {
    const keys = this.store.screenerKeys.filter((k) => k.screenerId === screener.screenerId).map((k) => this.toKeyView(k));
    const strategies = this.store.screenerStrategies.filter((s) => s.screenerId === screener.screenerId);
    const events = this.store.screenerEvents.filter((e) => e.screenerId === screener.screenerId);
    return {
      ...screener,
      keys,
      strategies,
      totalKeys: keys.length,
      activeKeys: keys.filter((k) => k.usable).length,
      strategyCount: strategies.length,
      eventCount: events.length,
      lastEventAtUtc: events.length ? events.map((e) => e.receivedAtUtc).sort().slice(-1)[0] : null,
    };
  }

  listScreeners() {
    return this.store.screeners.map((s) => this.screenerView(s));
  }

  getScreener(screenerId: string) {
    const screener = this.store.screeners.find((s) => s.screenerId.toLowerCase() === screenerId.trim().toLowerCase());
    if (!screener) throw new NotFoundException({ code: 'SCREENER_NOT_FOUND', message: `Screener '${screenerId}' was not found.` });
    return this.screenerView(screener);
  }

  async createScreener(body: CreateScreenerRequest, actor: Actor) {
    const ownerUserId = String(body?.ownerUserId || actor.id).trim();
    const owner = await this.prisma.user.findUnique({ where: { id: ownerUserId } }).catch(() => null);
    if (!owner || owner.isActive === false) {
      throw new BadRequestException({ code: 'OWNER_USER_NOT_FOUND', message: `Owner user '${ownerUserId}' does not exist or is inactive in Strategy Factory.` });
    }
    let clientId = String(body?.clientId || owner.clientId || '').trim();
    if (!clientId) {
      clientId = `CLIENT-${ownerUserId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
      try { await this.prisma.user.update({ where: { id: owner.id }, data: { clientId } }); } catch { /* best effort */ }
    }
    const name = String(body?.name || '').trim();
    if (!name) throw new BadRequestException({ code: 'SCREENER_NAME_REQUIRED', message: 'Screener name is required.' });
    let screenerId = String(body?.screenerId || '').trim().toUpperCase();
    if (screenerId) {
      if (!/^[A-Z0-9][A-Z0-9_-]{2,63}$/.test(screenerId)) throw new BadRequestException({ code: 'SCREENER_ID_INVALID', message: 'screenerId must be 3-64 chars of [A-Z0-9_-].' });
    } else {
      let n = this.store.screeners.length + 1;
      do { screenerId = `SCN${String(n++).padStart(3, '0')}`; } while (this.store.screeners.some((s) => s.screenerId === screenerId));
    }
    if (this.store.screeners.some((s) => s.screenerId === screenerId)) {
      throw new BadRequestException({ code: 'SCREENER_ID_EXISTS', message: `Screener '${screenerId}' already exists.` });
    }
    const now = new Date().toISOString();
    const screener: ScreenerRecord = {
      screenerId, name, ownerUserId, clientId,
      description: String(body?.description || ''),
      active: true, createdAtUtc: now, createdBy: actor.id,
    };
    this.store.screeners.push(screener);
    const createdKey = this.createScreenerKeyInternal(screener, { label: 'Master API Key' }, actor);
    this.audit(actor, 'SCREENER_REGISTERED', 'SUCCESS', { screenerId, ownerUserId, clientId, initialKeyId: createdKey.key.keyId });
    this.store.save();
    await this.syncScreenerToKuberAlpha(screener);
    return {
      screener: this.screenerView(screener),
      createdKey,
      note: 'One Screener = One Master API Key + N authorised strategies. Copy the secret now; it is shown once and never included in alert payloads.',
    };
  }

  private async syncScreenerToKuberAlpha(screener: ScreenerRecord): Promise<void> {
    try {
      const cfg = this.integrationSettings?.getRuntimeConfig();
      const baseUrl = String(cfg?.baseUrl || process.env.KUBER_ALPHA_BASE_URL || '').trim().replace(/\/+$/, '');
      const username = cfg?.username || process.env.KUBER_ALPHA_USERNAME || '';
      const password = cfg?.password || process.env.KUBER_ALPHA_PASSWORD || '';
      if (!this.integrationSettings || !baseUrl || !username || !password) return;
      const login = await this.fetchJson(`${baseUrl}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ Username: username, Password: password }),
      }, 8000);
      const token = login.json?.token || login.json?.Token;
      if (!login.ok || !token) return;
      const created = await this.fetchJson(`${baseUrl}/api/v1/connectivity/screeners`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          screenerId: screener.screenerId, name: screener.name, ownerUserId: screener.ownerUserId,
          clientId: screener.clientId, description: screener.description,
        }),
      }, 8000);
      const ok = created.ok || created.status === 409 || created.status === 400;
      this.audit(undefined, 'SCREENER_SYNCED_TO_KUBER_ALPHA', ok ? 'SUCCESS' : 'FAILURE', {
        screenerId: screener.screenerId, ownerUserId: screener.ownerUserId, clientId: screener.clientId,
        failureReason: ok ? null : `HTTP_${created.status}`,
        detailsJson: JSON.stringify({ connectionId: 'conn-strategy-factory-kuber-alpha', note: 'Kuber Alpha independent provenance validation requires the screener identity to be registered in its connectivity registry.' }),
      });
      this.store.save();
    } catch (error) {
      this.audit(undefined, 'SCREENER_SYNCED_TO_KUBER_ALPHA', 'FAILURE', {
        screenerId: screener.screenerId, failureReason: (error as Error)?.message || 'SYNC_ERROR',
      });
      this.store.save();
    }
  }

  private createScreenerKeyInternal(screener: ScreenerRecord, request: CreateKeyRequest, actor: Actor) {
    const scopes = this.normalizeScopes('SCREENER', request?.scopes);
    const expiresAtUtc = this.parseExpiry(request?.expiresAtUtc, request?.validityDays);
    const secret = newKeySecret();
    const keyId = newKeyId(CONNECTIVITY_KEY_PREFIXES.SCREENER);
    const record: ScreenerKeyRecord = {
      keyId, screenerId: screener.screenerId,
      label: String(request?.label || 'Master API Key').trim().slice(0, 120) || 'Master API Key',
      last4: secret.slice(-4),
      encryptedSecret: this.store.sealSecret(secret, `connectivity-screener-key:${keyId}`),
      scopes, createdAtUtc: new Date().toISOString(), createdBy: actor.id,
      expiresAtUtc, useCount: 0,
    };
    this.store.screenerKeys.push(record);
    this.audit(actor, 'SCREENER_KEY_CREATED', 'SUCCESS', { screenerId: screener.screenerId, keyId, scopes, expiresAtUtc, ownerUserId: screener.ownerUserId, clientId: screener.clientId });
    return {
      key: this.toKeyView(record),
      secret,
      warning: 'Copy this Screener Master API key now. It is shown once and cannot be retrieved again.',
      connectionConfigJson: JSON.stringify(this.buildConnectionConfig(
        { identityId: screener.screenerId, kind: 'SCREENER' } as ConnectivityIdentityRecord,
        record,
        secret,
      )),
    };
  }

  createScreenerKey(screenerId: string, request: CreateKeyRequest, actor: Actor) {
    const screener = this.store.screeners.find((s) => s.screenerId === screenerId.trim().toUpperCase());
    if (!screener) throw new NotFoundException({ code: 'SCREENER_NOT_FOUND', message: `Screener '${screenerId}' was not found.` });
    const created = this.createScreenerKeyInternal(screener, request || {}, actor);
    this.store.save();
    return created;
  }

  rotateScreenerKey(screenerId: string, keyId: string, request: { graceSeconds?: number; expiresAtUtc?: string | null; validityDays?: number | null } | undefined, actor: Actor) {
    const screener = this.store.screeners.find((s) => s.screenerId === screenerId.trim().toUpperCase());
    if (!screener) throw new NotFoundException({ code: 'SCREENER_NOT_FOUND', message: `Screener '${screenerId}' was not found.` });
    const existing = this.store.screenerKeys.find((k) => k.keyId === keyId && k.screenerId === screener.screenerId);
    if (!existing) throw new NotFoundException({ code: 'KEY_NOT_FOUND', message: `Screener key '${keyId}' was not found.` });
    if (existing.revokedAtUtc) throw new BadRequestException({ code: 'KEY_REVOKED', message: 'Revoked keys cannot be rotated; create a new key instead.' });
    const now = new Date();
    const graceRaw = request?.graceSeconds ?? Number(process.env.CONNECTIVITY_ROTATION_GRACE_SECONDS || 300);
    const graceSeconds = Number.isFinite(Number(graceRaw)) ? Math.max(0, Math.min(86400, Math.trunc(Number(graceRaw)))) : 300;
    const secret = newKeySecret();
    const newId = newKeyId(CONNECTIVITY_KEY_PREFIXES.SCREENER);
    const next: ScreenerKeyRecord = {
      keyId: newId, screenerId: screener.screenerId, label: existing.label, last4: secret.slice(-4),
      encryptedSecret: this.store.sealSecret(secret, `connectivity-screener-key:${newId}`),
      scopes: [...existing.scopes], createdAtUtc: now.toISOString(), createdBy: actor.id,
      expiresAtUtc: this.parseExpiry(request?.expiresAtUtc, request?.validityDays) ?? existing.expiresAtUtc ?? null,
      rotatedFromKeyId: existing.keyId, useCount: 0,
    };
    existing.replacedByKeyId = newId;
    existing.rotatedAtUtc = now.toISOString();
    existing.graceExpiresAtUtc = new Date(now.getTime() + graceSeconds * 1000).toISOString();
    this.store.screenerKeys.push(next);
    this.audit(actor, 'SCREENER_KEY_ROTATED', 'SUCCESS', { screenerId: screener.screenerId, previousKeyId: existing.keyId, newKeyId: newId, graceSeconds });
    this.store.save();
    return {
      key: this.toKeyView(next), secret,
      warning: 'Copy the new Screener Master API key now. It is shown once.',
      previousKey: this.toKeyView(existing),
      connectionConfigJson: JSON.stringify(this.buildConnectionConfig({ identityId: screener.screenerId, kind: 'SCREENER' } as ConnectivityIdentityRecord, next, secret)),
    };
  }

  revokeScreenerKey(screenerId: string, keyId: string, body: { reason?: string } | undefined, actor: Actor) {
    const existing = this.store.screenerKeys.find((k) => k.keyId === keyId && k.screenerId === screenerId.trim().toUpperCase());
    if (!existing) throw new NotFoundException({ code: 'KEY_NOT_FOUND', message: `Screener key '${keyId}' was not found.` });
    existing.revokedAtUtc = new Date().toISOString();
    existing.revokedBy = actor.id;
    existing.revokedReason = String(body?.reason || '').trim() || 'Revoked by operator';
    existing.disabledAtUtc = null;
    this.audit(actor, 'SCREENER_KEY_REVOKED', 'SUCCESS', { screenerId: existing.screenerId, keyId, reason: existing.revokedReason });
    this.store.save();
    return { revoked: true, key: this.toKeyView(existing), note: 'Revocation is immediate for screener authentication; existing risk monitoring/stop-loss/kill-switch functionality is unaffected.' };
  }

  disableScreenerKey(screenerId: string, keyId: string, actor: Actor) {
    const existing = this.store.screenerKeys.find((k) => k.keyId === keyId && k.screenerId === screenerId.trim().toUpperCase());
    if (!existing) throw new NotFoundException({ code: 'KEY_NOT_FOUND', message: `Screener key '${keyId}' was not found.` });
    if (existing.revokedAtUtc) throw new BadRequestException({ code: 'KEY_REVOKED', message: 'Revoked keys cannot be deactivated.' });
    existing.disabledAtUtc = new Date().toISOString();
    existing.disabledBy = actor.id;
    this.audit(actor, 'SCREENER_KEY_DEACTIVATED', 'SUCCESS', { screenerId: existing.screenerId, keyId });
    this.store.save();
    return { disabled: true, key: this.toKeyView(existing) };
  }

  enableScreenerKey(screenerId: string, keyId: string, actor: Actor) {
    const existing = this.store.screenerKeys.find((k) => k.keyId === keyId && k.screenerId === screenerId.trim().toUpperCase());
    if (!existing) throw new NotFoundException({ code: 'KEY_NOT_FOUND', message: `Screener key '${keyId}' was not found.` });
    if (existing.revokedAtUtc) throw new BadRequestException({ code: 'KEY_REVOKED', message: 'Revoked keys cannot be reactivated.' });
    if (existing.expiresAtUtc && new Date(existing.expiresAtUtc).getTime() <= Date.now()) throw new BadRequestException({ code: 'KEY_EXPIRED', message: 'Expired keys cannot be reactivated.' });
    existing.disabledAtUtc = null;
    existing.disabledBy = null;
    this.audit(actor, 'SCREENER_KEY_REACTIVATED', 'SUCCESS', { screenerId: existing.screenerId, keyId });
    this.store.save();
    return { activated: true, key: this.toKeyView(existing) };
  }

  testScreenerKey(screenerId: string, keyId: string, actor: Actor) {
    const existing = this.store.screenerKeys.find((k) => k.keyId === keyId && k.screenerId === screenerId.trim().toUpperCase());
    if (!existing) throw new NotFoundException({ code: 'KEY_NOT_FOUND', message: `Screener key '${keyId}' was not found.` });
    const resolved = this.resolveKeyForUse('screener', keyId, screenerId);
    if (!resolved.ok) {
      this.audit(actor, 'SCREENER_KEY_TESTED', 'FAILURE', { screenerId, keyId, failureReason: resolved.code });
      this.store.save();
      throw new ConnectivityHttpError(resolved.status, resolved.code, resolved.message);
    }
    this.audit(actor, 'SCREENER_KEY_TESTED', 'SUCCESS', { screenerId, keyId });
    this.store.save();
    return {
      ok: true, keyId: resolved.key!.keyId, screenerId: resolved.screener!.screenerId,
      ownerUserId: resolved.screener!.ownerUserId, clientId: resolved.screener!.clientId,
      scopes: resolved.key!.scopes, testedAtUtc: new Date().toISOString(),
      note: 'Key is active/grace, belongs to this screener and its stored secret decrypts successfully. A real signed request is still required to prove a screener caller.',
    };
  }

  // ============================================================ Screener strategy creation / provenance

  private parseStrategyConfig(rawConfig: unknown, rawJson?: string): Record<string, any> {
    let parsed: unknown = rawConfig;
    if (parsed === undefined || parsed === null) {
      if (!rawJson) return {};
      try { parsed = JSON.parse(rawJson); } catch { throw new ConnectivityHttpExceptionBadRequest('STRATEGY_CONFIG_INVALID_JSON', 'configJson must be valid JSON.'); }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ConnectivityHttpExceptionBadRequest('STRATEGY_CONFIG_INVALID', 'Strategy config must be a JSON object.');
    }
    return parsed as Record<string, any>;
  }

  private async createStrategyFromScreener(
    screener: ScreenerRecord,
    input: {
      strategyName: string; ownerUserId: string; clientId: string;
      config: Record<string, any>; parentKeyId: string; createdBy: string;
      strategyId?: string; source?: string;
      idempotency?: { eventId: string; rawBodyHash: string };
    },
  ): Promise<ScreenerStrategyRecord> {
    const strategyName = String(input.strategyName || '').trim();
    if (!strategyName) throw new ConnectivityHttpExceptionBadRequest('STRATEGY_NAME_REQUIRED', 'strategyName is required.');
    if (strategyName.length > 200) throw new ConnectivityHttpExceptionBadRequest('STRATEGY_NAME_INVALID', 'strategyName is too long.');
    const ownerUserId = String(input.ownerUserId || screener.ownerUserId).trim();
    const clientId = String(input.clientId || screener.clientId).trim();
    if (ownerUserId.toLowerCase() !== screener.ownerUserId.toLowerCase()) {
      throw new ConnectivityHttpExceptionBadRequest('OWNER_MISMATCH', 'ownerUserId does not match the authenticated screener identity.');
    }
    if (clientId.toLowerCase() !== screener.clientId.toLowerCase()) {
      throw new ConnectivityHttpExceptionBadRequest('CLIENT_MISMATCH', 'clientId does not match the authenticated screener identity.');
    }
    const owner = await this.prisma.user.findUnique({ where: { id: ownerUserId } }).catch(() => null);
    if (!owner || owner.isActive === false) {
      throw new ConnectivityHttpExceptionBadRequest('OWNER_USER_NOT_FOUND', `Owner user '${ownerUserId}' does not exist or is inactive.`);
    }
    if (input.strategyId) {
      const existingStrategy = await this.prisma.strategy.findUnique({ where: { id: input.strategyId } }).catch(() => null);
      if (!existingStrategy) throw new ConnectivityHttpExceptionBadRequest('STRATEGY_NOT_FOUND', `Strategy '${input.strategyId}' was not found.`);
      if (existingStrategy.ownerId && existingStrategy.ownerId !== ownerUserId) {
        throw new ConnectivityHttpExceptionBadRequest('OWNER_MISMATCH', 'Strategy ownership does not match the screener owner.');
      }
      if (this.store.screenerStrategies.some((s) => s.strategyId === existingStrategy.id)) {
        throw new ConnectivityHttpExceptionBadRequest('STRATEGY_ALREADY_REGISTERED', 'Strategy already has registered screener provenance.');
      }
      const configJson = canonicalJsonString(input.config || {});
      const configHash = sha256Hex(configJson);
      const now = new Date().toISOString();
      const provenanceHash = sha256Hex([screener.screenerId, input.parentKeyId, ownerUserId, clientId, existingStrategy.id, existingStrategy.name, configHash, now].join('|'));
      const provenance = {
        strategyId: existingStrategy.id, screenerId: screener.screenerId, parentKeyId: input.parentKeyId,
        ownerUserId, clientId, source: input.source || 'SCREENER', strategyName: existingStrategy.name,
        configHash, provenanceHash, registeredAtUtc: now, createdBy: input.createdBy,
      };
      // Sprint 6: reserve the eventId and attach provenance atomically in the same DB transaction.
      await this.prisma.$transaction(async (tx: any) => {
        if (input.idempotency) {
          await this.reserveScreenerStrategyEventTx(
            tx, screener.screenerId, input.idempotency.eventId, input.idempotency.rawBodyHash,
            existingStrategy.id, { strategyId: existingStrategy.id, provenanceHash, configHash },
          );
        }
        await tx.strategy.update({ where: { id: existingStrategy.id }, data: { provenance: provenance as any } });
      });
      const rec: ScreenerStrategyRecord = {
        strategyId: existingStrategy.id, screenerId: screener.screenerId, parentKeyId: input.parentKeyId,
        strategyName: existingStrategy.name, ownerUserId, clientId, source: input.source || 'SCREENER',
        configJson, configHash, provenanceHash,
        lifecycleStatus: 'REGISTERED_INACTIVE', validationStatus: 'PENDING_NORMAL_VALIDATION',
        kuberAlphaRegistrationStatus: 'PROVENANCE_REGISTERED', createdAtUtc: now, createdBy: input.createdBy, eventCount: 0,
      };
      this.store.screenerStrategies.push(rec);
      return rec;
    }

    const config = input.config || {};
    const now = new Date().toISOString();
    const strategyId = randomUUID();
    const configJson = canonicalJsonString(config);
    const configHash = sha256Hex(configJson);
    const provenanceHash = sha256Hex([screener.screenerId, input.parentKeyId, ownerUserId, clientId, strategyId, strategyName, configHash, now].join('|'));
    const provenance = {
      strategyId, screenerId: screener.screenerId, parentKeyId: input.parentKeyId,
      ownerUserId, clientId, source: input.source || 'SCREENER', strategyName,
      configHash, provenanceHash, registeredAtUtc: now, createdBy: input.createdBy,
    };
    const allowedJsonKeys = [
      'marketSelection', 'eligibility', 'entryRules', 'strikeConfig', 'hedgeConfig', 'positionSizing',
      'adjustments', 'stopLossConfig', 'riskPolicy', 'adjustmentPlan', 'exitConfig', 'portfolioRules',
      'journalConfig', 'legRelationship', 'widthConfig',
    ];
    const data: Record<string, any> = {
      id: strategyId,
      name: strategyName,
      description: typeof config.description === 'string' ? config.description : `Screener strategy from ${screener.name}`,
      family: typeof config.family === 'string' && config.family.trim() ? config.family.trim() : 'CUSTOM',
      category: typeof config.category === 'string' ? config.category : null,
      version: typeof config.version === 'string' ? config.version : '1.0.0',
      ownerId: ownerUserId,
      owner: owner.name || owner.username || ownerUserId,
      riskProfile: typeof config.riskProfile === 'string' ? config.riskProfile : 'MEDIUM',
      objective: typeof config.objective === 'string' ? config.objective : null,
      notes: typeof config.notes === 'string' ? config.notes : null,
      tags: Array.isArray(config.tags) ? config.tags.filter((x: unknown) => typeof x === 'string') : ['SCREENER', screener.screenerId],
      status: 'DRAFT',
      creationMode: 'EXTERNAL_SOURCE',
      provenance: provenance as any,
    };
    for (const key of allowedJsonKeys) {
      if (config[key] !== undefined) data[key] = config[key];
    }
    const legs = Array.isArray(config.legs) ? config.legs : [];
    const created = await this.prisma.$transaction(async (tx: any) => {
      // Sprint 6: DB-level idempotency via the unique IdempotencyRecord(scope,key)
      // constraint in the SAME transaction as the strategy create. Concurrent
      // duplicates race on the unique key and only one transaction commits.
      if (input.idempotency) {
        await this.reserveScreenerStrategyEventTx(
          tx, screener.screenerId, input.idempotency.eventId, input.idempotency.rawBodyHash,
          strategyId, { strategyId, provenanceHash, configHash },
        );
      }
      const row = await tx.strategy.create({
        data: {
          ...data,
          ...(legs.length
            ? {
                legs: {
                  create: legs.map((leg: any, index: number) => ({
                    action: leg?.action === 'SELL' ? 'SELL' : 'BUY',
                    side: leg?.side === 'PE' || leg?.side === 'FUT' ? leg.side : 'CE',
                    strikeMethod: typeof leg?.strikeMethod === 'string' ? leg.strikeMethod : 'ATM',
                    strikeDistance: Number.isFinite(Number(leg?.strikeDistance)) ? Math.max(0, Math.trunc(Number(leg.strikeDistance))) : 0,
                    expiry: leg?.expiry === 'MONTHLY' || leg?.expiry === 'QUARTERLY' ? leg.expiry : 'WEEKLY',
                    quantity: Math.max(1, Math.trunc(Number(leg?.quantity || 1))),
                    lotRatio: Math.max(1, Math.trunc(Number(leg?.lotRatio || 1))),
                    enabled: leg?.enabled !== false,
                    legNumber: index + 1,
                  })),
                },
              }
            : {}),
        } as any,
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      await tx.strategyVersion.create({
        data: { strategyId, version: 1, snapshot: row as any, changes: `Screener strategy created by ${input.createdBy}`, createdBy: input.createdBy },
      });
      return row;
    });
    const rec: ScreenerStrategyRecord = {
      strategyId, screenerId: screener.screenerId, parentKeyId: input.parentKeyId,
      strategyName, ownerUserId, clientId, source: input.source || 'SCREENER',
      configJson, configHash, provenanceHash,
      lifecycleStatus: 'REGISTERED_INACTIVE', validationStatus: 'PENDING_NORMAL_VALIDATION',
      kuberAlphaRegistrationStatus: 'PROVENANCE_REGISTERED', createdAtUtc: now, createdBy: input.createdBy, eventCount: 0,
    };
    this.store.screenerStrategies.push(rec);
    // Preserve source identity into canonical sync outbox (Strategy Factory -> Kuber Alpha).
    try { await this.sync?.enqueueStrategy(strategyId, 'STRATEGY_SAVED', input.createdBy); } catch (error) {
      this.logger.warn(`Screener strategy sync enqueue skipped for ${strategyId}: ${(error as Error)?.message || error}`);
    }
    return rec;
  }

  private async reserveScreenerStrategyEventTx(
    tx: any,
    screenerId: string,
    eventId: string,
    rawBodyHash: string,
    resourceId: string,
    result: Record<string, unknown>,
  ): Promise<void> {
    try {
      await tx.idempotencyRecord.create({
        data: {
          scope: `screener-strategy:${screenerId}`,
          key: eventId.trim().toLowerCase(),
          requestHash: rawBodyHash,
          status: 'COMPLETED',
          resourceId,
          result: result as any,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConnectivityHttpError(409, 'EVENT_ALREADY_PROCESSED', `eventId '${eventId}' was already processed.`);
      }
      throw error;
    }
  }

  async registerScreenerStrategy(screenerId: string, body: RegisterScreenerStrategyRequest, actor: Actor) {
    const screener = this.store.screeners.find((s) => s.screenerId === screenerId.trim().toUpperCase());
    if (!screener) throw new NotFoundException({ code: 'SCREENER_NOT_FOUND', message: `Screener '${screenerId}' was not found.` });
    const parentKeyId = String(body?.parentKeyId || this.store.screenerKeys.find((k) => k.screenerId === screener.screenerId && this.keyUsable(this.computeKeyStatus(k)))?.keyId || '');
    const config = this.parseStrategyConfig(body?.config, body?.configJson);
    const rec = await this.createStrategyFromScreener(screener, {
      strategyName: String(body?.strategyName || ''), ownerUserId: String(body?.ownerUserId || screener.ownerUserId),
      clientId: String(body?.clientId || screener.clientId), config, parentKeyId,
      createdBy: actor.id, strategyId: body?.strategyId,
    });
    this.audit(actor, 'SCREENER_STRATEGY_REGISTERED', 'SUCCESS', {
      screenerId: screener.screenerId, strategyId: rec.strategyId, strategyName: rec.strategyName,
      parentKeyId, provenanceHash: rec.provenanceHash, configHash: rec.configHash,
    });
    this.store.save();
    return rec;
  }

  // ============================================================ Signed screener inbound

  async verifyScreenerRequest(input: {
    method: string; path: string; rawBody: Buffer; headers: Record<string, any>;
    requiredScope: string; remoteIp?: string | null;
  }): Promise<{ screenerId: string; keyId: string; strategyId: string; ownerUserId: string; clientId: string; scopes: string[] }> {
    const h = screenerHeadersFromRequest(input.headers);
    const fail = (status: number, code: string, message: string, details?: Record<string, any>) => {
      this.audit(undefined, 'SCREENER_AUTH_FAILED', 'FAILURE', {
        screenerId: h.screenerId, keyId: h.keyId, strategyId: h.strategyId, failureReason: code,
        detailsJson: JSON.stringify({ code, path: input.path, remoteIp: input.remoteIp, ...(details || {}) }),
      });
      this.store.save();
      return new ConnectivityHttpError(status, code, message);
    };
    if (!h.screenerId) throw fail(401, 'SCREENER_ID_REQUIRED', 'X-AI-Screener-Id (or X-KA-Screener-Id) header is required.');
    if (!h.keyId) throw fail(401, 'SCREENER_KEY_ID_REQUIRED', 'X-AI-Key-Id header is required.');
    if (!isValidSignatureFormat(h.signature)) throw fail(401, 'SIGNATURE_INVALID_FORMAT', 'X-AI-Signature must be a 64-character hex HMAC-SHA256 value.');
    const ts = isTimestampWithinTolerance(h.timestamp, this.toleranceSeconds);
    if (!ts.ok) throw fail(401, ts.code === 'TIMESTAMP_INVALID' ? 'SIGNATURE_TIMESTAMP_INVALID' : 'SIGNATURE_TIMESTAMP_EXPIRED', 'Request timestamp is missing or outside the allowed replay window.');
    if (!isValidNonce(h.nonce)) throw fail(401, 'SIGNATURE_NONCE_INVALID', 'X-AI-Nonce must be 16-128 characters of [A-Za-z0-9_-].');
    if (!h.strategyId) throw fail(400, 'STRATEGY_ID_REQUIRED', 'X-AI-Strategy-Id header is required.');
    const resolved = this.resolveKeyForUse('screener', h.keyId, h.screenerId, input.requiredScope);
    if (!resolved.ok) throw fail(resolved.status, resolved.code, resolved.message);
    const canonical = buildScreenerCanonical(input.method, input.path, input.rawBody, resolved.screener!.screenerId, resolved.key!.keyId, h.strategyId, h.timestamp, h.nonce);
    if (!verifyCanonicalSignature(canonical, h.signature, resolved.secret!)) {
      throw fail(401, 'SIGNATURE_MISMATCH', 'Request signature does not match the Screener Master API key.');
    }
    if (!this.useNonce(`screener:${resolved.screener!.screenerId}:${resolved.key!.keyId}`, h.nonce, this.toleranceSeconds)) {
      throw fail(409, 'SIGNATURE_REPLAY', 'X-AI-Nonce was already used; sign a fresh request.');
    }
    this.registerKeyUse(resolved.key!);
    this.store.save();
    return {
      screenerId: resolved.screener!.screenerId, keyId: resolved.key!.keyId, strategyId: h.strategyId.trim(),
      ownerUserId: resolved.screener!.ownerUserId, clientId: resolved.screener!.clientId,
      scopes: resolved.key!.scopes,
    };
  }

  async acceptScreenerAlert(
    ctx: { screenerId: string; keyId: string; strategyId: string; ownerUserId: string; clientId: string },
    payload: ScreenerAlertRequest,
    rawPayloadHash: string,
    remoteIp?: string | null,
  ) {
    const eventId = String(payload?.eventId || '').trim();
    if (eventId.length < 4 || eventId.length > 128) throw new ConnectivityHttpError(400, 'EVENT_ID_REQUIRED', 'eventId (4-128 chars) is required.');
    if (payload.ownerUserId && payload.ownerUserId.trim().toLowerCase() !== ctx.ownerUserId.toLowerCase()) {
      throw new ConnectivityHttpError(403, 'OWNER_MISMATCH', 'ownerUserId does not match the authenticated screener identity.');
    }
    if (payload.clientId && payload.clientId.trim().toLowerCase() !== ctx.clientId.toLowerCase()) {
      throw new ConnectivityHttpError(403, 'CLIENT_MISMATCH', 'clientId does not match the authenticated screener identity.');
    }
    const strategyId = String(payload.strategyId || ctx.strategyId || '').trim();
    if (!strategyId) throw new ConnectivityHttpError(400, 'STRATEGY_ID_REQUIRED', 'strategyId is required.');
    if (strategyId.toLowerCase() !== ctx.strategyId.toLowerCase()) {
      throw new ConnectivityHttpError(403, 'STRATEGY_HEADER_MISMATCH', 'X-AI-Strategy-Id header must match the alert strategyId.');
    }
    const screener = this.store.screeners.find((s) => s.screenerId === ctx.screenerId)!;
    const strategy = this.store.screenerStrategies.find((s) => s.strategyId.toLowerCase() === strategyId.toLowerCase());
    if (!strategy) throw new ConnectivityHttpError(403, 'STRATEGY_NOT_AUTHORIZED', `Strategy '${strategyId}' is not registered under screener '${ctx.screenerId}'. Register the strategy before publishing alerts.`);
    if (strategy.screenerId !== ctx.screenerId) throw new ConnectivityHttpError(403, 'STRATEGY_SCREENER_MISMATCH', 'Strategy does not belong to this screener.');
    if (payload.strategyName && payload.strategyName.trim().toLowerCase() !== strategy.strategyName.toLowerCase()) {
      throw new ConnectivityHttpError(403, 'STRATEGY_NAME_MISMATCH', 'strategyName does not match the registered strategy identity.');
    }
    const existing = this.store.screenerEvents.find((e) => e.screenerId === ctx.screenerId && e.eventId.toLowerCase() === eventId.toLowerCase());
    if (existing) {
      this.audit(undefined, 'SCREENER_ALERT_DUPLICATE', 'SUCCESS', { screenerId: ctx.screenerId, keyId: ctx.keyId, strategyId, eventId, ownerUserId: ctx.ownerUserId, clientId: ctx.clientId });
      this.store.save();
      return { event: existing, duplicate: true };
    }
    const now = new Date().toISOString();
    const eventTime = payload.eventTimestampUtc && !Number.isNaN(new Date(payload.eventTimestampUtc).getTime())
      ? new Date(payload.eventTimestampUtc).toISOString() : now;
    const event: ScreenerEventRecord = {
      eventId, screenerId: ctx.screenerId, keyId: ctx.keyId, strategyId: strategy.strategyId,
      strategyName: strategy.strategyName, ownerUserId: ctx.ownerUserId, clientId: ctx.clientId,
      eventType: String(payload.eventType || 'SIGNAL').trim().toUpperCase() || 'SIGNAL',
      protocolVersion: String(payload.protocolVersion || CONNECTIVITY_PROTOCOL_VERSION),
      eventTimestampUtc: eventTime, receivedAtUtc: now,
      signalJson: JSON.stringify(payload.signal ?? {}),
      payloadHash: rawPayloadHash, signatureVerified: true,
      severity: payload.severity ? String(payload.severity).trim().toUpperCase() : null,
      message: payload.message ? String(payload.message) : null,
      forwardedToKuberAlpha: 'NOT_ATTEMPTED',
    };
    this.store.screenerEvents.push(event);
    this.store.trimEvents();
    strategy.lastEventAtUtc = now;
    strategy.eventCount += 1;
    strategy.kuberAlphaRegistrationStatus = event.forwardedToKuberAlpha === 'SENT' ? 'FORWARDED' : strategy.kuberAlphaRegistrationStatus;
    const forwardStatus = await this.forwardScreenerEventToKuberAlpha(event, screener, strategy);
    event.forwardedToKuberAlpha = forwardStatus;
    this.audit(undefined, 'SCREENER_ALERT_ACCEPTED', 'SUCCESS', {
      screenerId: ctx.screenerId, keyId: ctx.keyId, strategyId: strategy.strategyId, eventId,
      eventType: event.eventType, ownerUserId: ctx.ownerUserId, clientId: ctx.clientId,
      detailsJson: JSON.stringify({ payloadHash: rawPayloadHash, forwardedToKuberAlpha: forwardStatus, remoteIp }),
    });
    this.store.save();
    return { event, duplicate: false };
  }

  async registerStrategyFromSignedRequest(
    ctx: { screenerId: string; keyId: string; strategyId: string; ownerUserId: string; clientId: string },
    payload: ScreenerStrategyRequest & { configJson?: string },
    rawBody: Buffer,
  ) {
    const screener = this.store.screeners.find((s) => s.screenerId === ctx.screenerId)!;
    if (payload.ownerUserId && payload.ownerUserId.trim().toLowerCase() !== ctx.ownerUserId.toLowerCase()) {
      throw new ConnectivityHttpError(403, 'OWNER_MISMATCH', 'ownerUserId does not match the authenticated screener identity.');
    }
    if (payload.clientId && payload.clientId.trim().toLowerCase() !== ctx.clientId.toLowerCase()) {
      throw new ConnectivityHttpError(403, 'CLIENT_MISMATCH', 'clientId does not match the authenticated screener identity.');
    }
    const eventId = String(payload.eventId || '').trim();
    if (eventId.length < 4 || eventId.length > 128) {
      throw new ConnectivityHttpError(400, 'EVENT_ID_REQUIRED', 'eventId (4-128 chars) is required.');
    }
    const existing = this.store.screenerEvents.find((e) => e.screenerId === ctx.screenerId && e.eventId.toLowerCase() === eventId.toLowerCase());
    if (existing) throw new ConnectivityHttpError(409, 'EVENT_ALREADY_PROCESSED', `eventId '${eventId}' was already processed.`);
    const config = this.parseStrategyConfig(payload.config, payload.configJson);
    const rawBodyHash = sha256Hex(rawBody);
    const rec = await this.createStrategyFromScreener(screener, {
      strategyName: String(payload.strategyName || ''), ownerUserId: ctx.ownerUserId, clientId: ctx.clientId,
      config, parentKeyId: ctx.keyId, createdBy: `screener:${ctx.screenerId}:${ctx.keyId}`, source: 'SCREENER',
      idempotency: { eventId, rawBodyHash },
    });
    this.store.screenerEvents.push({
      eventId, screenerId: ctx.screenerId, keyId: ctx.keyId, strategyId: rec.strategyId,
      strategyName: rec.strategyName, ownerUserId: ctx.ownerUserId, clientId: ctx.clientId,
      eventType: 'STRATEGY_CREATED', protocolVersion: CONNECTIVITY_PROTOCOL_VERSION,
      eventTimestampUtc: new Date().toISOString(), receivedAtUtc: new Date().toISOString(),
      signalJson: JSON.stringify({ strategyId: rec.strategyId, provenanceHash: rec.provenanceHash, configHash: rec.configHash }),
      payloadHash: rawBodyHash, signatureVerified: true,
      severity: 'INFO', message: 'Screener strategy created with preserved provenance', forwardedToKuberAlpha: 'SYNC_OUTBOX',
    });
    this.store.trimEvents();
    this.audit(undefined, 'SCREENER_STRATEGY_CREATED', 'SUCCESS', {
      screenerId: ctx.screenerId, keyId: ctx.keyId, strategyId: rec.strategyId, strategyName: rec.strategyName,
      ownerUserId: ctx.ownerUserId, clientId: ctx.clientId,
      detailsJson: JSON.stringify({ provenanceHash: rec.provenanceHash, configHash: rec.configHash, rawBodyHash: sha256Hex(rawBody) }),
    });
    this.store.save();
    return rec;
  }

  private async forwardScreenerEventToKuberAlpha(event: ScreenerEventRecord, screener: ScreenerRecord, strategy: ScreenerStrategyRecord): Promise<string> {
    if (process.env.CONNECTIVITY_FORWARD_SCREENER_TO_KA !== 'true') return 'DISABLED_BY_CONFIG';
    const connection = this.store.connections.find((c) => c.adapter === 'kuber-alpha');
    if (!connection || !connection.credential) return 'KA_CREDENTIAL_NOT_CONFIGURED';
    try {
      const body = JSON.stringify({
        eventId: event.eventId, eventType: `SCREENER_${event.eventType}`,
        severity: event.severity || 'INFO', message: event.message || `Screener ${screener.screenerId} signal for ${strategy.strategyName}`,
        data: {
          provenance: {
            screenerId: screener.screenerId, keyId: event.keyId, strategyId: strategy.strategyId,
            strategyName: strategy.strategyName, ownerUserId: screener.ownerUserId, clientId: screener.clientId,
            eventId: event.eventId, eventTimestampUtc: event.eventTimestampUtc, protocolVersion: event.protocolVersion,
            provenanceHash: strategy.provenanceHash, configHash: strategy.configHash,
          },
          signal: safeParseJson(event.signalJson),
        },
      });
      const result = await this.sendSignedEngineRequest(connection, 'POST', connection.endpoints.event || '/api/v1/connectivity/inbound/engine/event', body);
      return result.ok ? 'SENT' : `FAILED:${result.status || result.error || 'ERROR'}`;
    } catch (error) {
      return `FAILED:${(error as Error)?.message || 'ERROR'}`;
    }
  }

  listScreenerStrategies(screenerId: string) {
    this.getScreener(screenerId);
    return this.store.screenerStrategies.filter((s) => s.screenerId === screenerId.trim().toUpperCase());
  }

  listScreenerEvents(screenerId?: string, limit = 100) {
    const lim = Math.max(1, Math.min(1000, Math.trunc(Number(limit) || 100)));
    return this.store.screenerEvents
      .filter((e) => !screenerId || e.screenerId === screenerId.trim().toUpperCase())
      .slice()
      .sort((a, b) => b.receivedAtUtc.localeCompare(a.receivedAtUtc))
      .slice(0, lim);
  }

  // ============================================================ Engine handshake, heartbeat & events (server side)

  private useNonce(scope: string, nonce: string, ttlSeconds: number): boolean {
    const now = Math.floor(Date.now() / 1000);
    const map = this.store.nonces;
    // clean expired nonces opportunistically
    for (const [key, expires] of Object.entries(map)) {
      if (!Number.isFinite(expires) || expires <= now) delete map[key];
    }
    const key = `${scope}:${nonce.trim()}`;
    if (map[key] && map[key] > now) return false;
    const effectiveTtl =
      Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? ttlSeconds
        : CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS;
    map[key] = now + Math.max(10, effectiveTtl) + 5;
    this.store.save();
    return true;
  }

  async verifyEngineRequest(input: {
    method: string; path: string; rawBody: Buffer; headers: Record<string, any>;
    requiredScope: string; source?: string; remoteIp?: string | null;
  }): Promise<{ engineId: string; keyId: string; identity: ConnectivityIdentityRecord; key: ConnectivityApiKeyRecord; secret: string; source: string }> {
    const h = engineHeadersFromRequest(input.headers);
    const source = input.source || 'EXTERNAL';
    const recordFailure = (engineId: string, code: string, message: string, status: number) => {
      const canonical = engineId ? this.resolveIdentityMaybe(engineId) : null;
      if (canonical) {
        this.store.verifications[canonical] = {
          engineId: canonical, keyId: h.keyId, lastVerifiedAtUtc: this.store.verifications[canonical]?.lastVerifiedAtUtc || '',
          lastFailureAtUtc: new Date().toISOString(), source, lastCode: code, remoteIp: input.remoteIp || undefined,
        };
      }
      this.audit(undefined, 'ENGINE_AUTH_FAILED', 'FAILURE', {
        identity: canonical || h.engineId, keyId: h.keyId, failureReason: code,
        detailsJson: JSON.stringify({ code, path: input.path, source, remoteIp: input.remoteIp }),
      });
      this.store.save();
      return new ConnectivityHttpError(status, code, message);
    };
    if (!h.engineId) throw recordFailure('', 'ENGINE_ID_REQUIRED', 'X-AI-Engine-Id (or X-KA-Engine-Id) header is required.', 401);
    const identity = this.resolveIdentityByEngineOrAlias(h.engineId);
    if (!identity) throw recordFailure(h.engineId, 'ENGINE_UNKNOWN_OR_INVALID', `Engine '${h.engineId}' is not registered.`, 401);
    if (!h.keyId) throw recordFailure(identity.identityId, 'KEY_ID_REQUIRED', 'X-AI-Key-Id header is required.', 401);
    if (!isValidSignatureFormat(h.signature)) throw recordFailure(identity.identityId, 'SIGNATURE_INVALID_FORMAT', 'X-AI-Signature must be a 64-character hex HMAC-SHA256 value.', 401);
    const ts = isTimestampWithinTolerance(h.timestamp, this.toleranceSeconds);
    if (!ts.ok) throw recordFailure(identity.identityId, ts.code === 'TIMESTAMP_INVALID' ? 'HANDSHAKE_TIMESTAMP_INVALID' : 'HANDSHAKE_TIMESTAMP_EXPIRED', 'Request timestamp is missing or outside the allowed replay window.', 401);
    if (!isValidNonce(h.nonce)) throw recordFailure(identity.identityId, 'HANDSHAKE_NONCE_INVALID', 'X-AI-Nonce must be 16-128 characters of [A-Za-z0-9_-].', 401);
    const resolved = this.resolveKeyForUse('engine', h.keyId, identity.identityId, input.requiredScope);
    if (!resolved.ok) throw recordFailure(identity.identityId, resolved.code, resolved.message, resolved.status);
    const canonical = buildEngineCanonical(input.method, input.path, input.rawBody, identity.identityId, resolved.key!.keyId, h.timestamp, h.nonce);
    if (!verifyCanonicalSignature(canonical, h.signature, resolved.secret!)) {
      // also try remote alias canonical (e.g., an engine signs with its own id alias)
      const alias = identity.remoteEngineId && identity.remoteEngineId !== identity.identityId
        ? buildEngineCanonical(input.method, input.path, input.rawBody, identity.remoteEngineId, resolved.key!.keyId, h.timestamp, h.nonce)
        : null;
      if (!alias || !verifyCanonicalSignature(alias, h.signature, resolved.secret!)) {
        throw recordFailure(identity.identityId, 'HANDSHAKE_SIGNATURE_MISMATCH', 'Request signature does not match the registered engine key.', 401);
      }
    }
    if (!this.useNonce(`engine:${identity.identityId}:${resolved.key!.keyId}`, h.nonce, this.toleranceSeconds)) {
      throw recordFailure(identity.identityId, 'HANDSHAKE_REPLAY', 'X-AI-Nonce was already used; sign a fresh request.', 409);
    }
    this.registerKeyUse(resolved.key!);
    this.store.verifications[identity.identityId] = {
      engineId: identity.identityId, keyId: resolved.key!.keyId,
      lastVerifiedAtUtc: new Date().toISOString(), source, lastCode: 'VERIFIED',
      remoteIp: input.remoteIp || undefined,
      lastFailureAtUtc: this.store.verifications[identity.identityId]?.lastFailureAtUtc,
    };
    this.store.save();
    return { engineId: identity.identityId, keyId: resolved.key!.keyId, identity, key: resolved.key as ConnectivityApiKeyRecord, secret: resolved.secret!, source };
  }

  private resolveIdentityMaybe(idOrAlias: string): string | null {
    try { return this.resolveIdentityId(idOrAlias); } catch { return null; }
  }

  private resolveIdentityByEngineOrAlias(id: string): ConnectivityIdentityRecord | undefined {
    const raw = String(id || '').trim().toLowerCase();
    if (!raw) return undefined;
    return this.store.identities.find((i) => i.identityId.toLowerCase() === raw || (i.remoteEngineId || '').toLowerCase() === raw);
  }

  inboundHandshakeResponse(verification: { engineId: string; keyId: string; secret: string }, requestNonce: string) {
    const serverTimestamp = unixSeconds();
    const responseCanonical = buildHandshakeResponseCanonical(verification.engineId, verification.keyId, serverTimestamp, requestNonce);
    const responseSignature = signCanonical(responseCanonical, verification.secret);
    this.audit(undefined, 'ENGINE_HANDSHAKE_VERIFIED', 'SUCCESS', { identity: verification.engineId, keyId: verification.keyId });
    this.store.save();
    return {
      verified: true,
      accepted: true,
      result: {
        ok: true, status: 200, code: 'HANDSHAKE_VERIFIED', engineId: verification.engineId, keyId: verification.keyId,
        serverTimestamp, serverSignature: responseSignature, requestNonce,
        message: 'Engine request authenticated and signed Strategy Factory response issued.',
      },
      serverTimestamp,
      serverSignature: responseSignature,
      requestNonce,
      receivedAtUtc: new Date().toISOString(),
      headers: {
        [CONNECTIVITY_HEADERS.SERVER_TIMESTAMP]: serverTimestamp,
        [CONNECTIVITY_HEADERS.SERVER_SIGNATURE]: responseSignature,
        [CONNECTIVITY_HEADERS.KA_SERVER_TIMESTAMP]: serverTimestamp,
        [CONNECTIVITY_HEADERS.KA_SERVER_SIGNATURE]: responseSignature,
      },
    };
  }

  inboundHeartbeatAccepted(verification: { engineId: string; keyId: string }, payload: Record<string, any>) {
    const connectionId = String(payload?.connectionId || '').trim();
    const connection = connectionId ? this.store.connections.find((c) => c.connectionId === connectionId) : undefined;
    if (connection) {
      const verifyingEngine = String(verification.engineId || '').trim().toLowerCase();
      const allowedEngines = [
        connection.sourceEngineId,
        connection.destinationEngineId,
        connection.remoteEngineId,
      ]
        .filter((value): value is string => Boolean(value && String(value).trim()))
        .map((value) => String(value).trim().toLowerCase());
      const ownsConnection = allowedEngines.includes(verifyingEngine);
      if (!connection.enabled || connection.status === 'DISABLED') {
        this.audit(undefined, 'ENGINE_HEARTBEAT_REJECTED', 'FAILURE', {
          identity: verification.engineId, keyId: verification.keyId, destinationEngineId: verification.engineId,
          failureReason: 'CONNECTION_DISABLED',
          detailsJson: JSON.stringify({ connectionId, receivedSequence: payload?.sequence ?? null }),
        });
        this.store.save();
        throw new ConnectivityHttpError(403, 'CONNECTION_DISABLED', 'Heartbeat cannot update a disabled connection.');
      }
      if (!ownsConnection) {
        this.audit(undefined, 'ENGINE_HEARTBEAT_REJECTED', 'FAILURE', {
          identity: verification.engineId, keyId: verification.keyId, destinationEngineId: verification.engineId,
          failureReason: 'CONNECTION_ENGINE_MISMATCH',
          detailsJson: JSON.stringify({ connectionId, receivedSequence: payload?.sequence ?? null }),
        });
        this.store.save();
        throw new ConnectivityHttpError(403, 'CONNECTION_ENGINE_MISMATCH', 'Signed engine is not a participant of this connection.');
      }
      connection.lastHeartbeatAtUtc = new Date().toISOString();
      connection.lastSuccessAtUtc = new Date().toISOString();
      connection.lastLatencyMs = Number.isFinite(Number(payload?.latencyMs)) ? Number(payload.latencyMs) : connection.lastLatencyMs;
      connection.status = 'ACTIVE';
      connection.stage = 'ACTIVE';
      connection.authStatus = 'AUTHENTICATED';
      connection.lastError = null;
      connection.lastErrorCode = null;
      connection.consecutiveMisses = 0;
      connection.retryCount = 0;
      connection.nextRetryAtUtc = null;
      connection.retryAttemptsExhausted = false;
      connection.connectedSinceUtc = connection.connectedSinceUtc || new Date().toISOString();
      connection.downSinceUtc = null;
      this.resolveConnectionAlerts(connection, 'Inbound authenticated heartbeat');
      this.store.appendHeartbeatHistory({ connectionId: connection.connectionId, latencyMs: Number(payload?.latencyMs || 0), ok: true, status: 'ACTIVE' });
    }
    this.audit(undefined, 'ENGINE_HEARTBEAT_ACCEPTED', 'SUCCESS', { identity: verification.engineId, keyId: verification.keyId, destinationEngineId: verification.engineId, detailsJson: JSON.stringify({ connectionId, receivedSequence: payload?.sequence ?? null }) });
    this.store.save();
    return {
      verified: true, accepted: true, type: 'HEARTBEAT', engineId: verification.engineId, keyId: verification.keyId,
      connectionId: connection?.connectionId || connectionId || null,
      receivedAtUtc: new Date().toISOString(),
    };
  }

  inboundEngineEventAccepted(verification: { engineId: string; keyId: string }, payload: Record<string, any>) {
    const eventId = String(payload?.eventId || `evt_${randomUUID().replace(/-/g, '')}`);
    const eventType = String(payload?.eventType || 'EVENT').toUpperCase();
    const severity = String(payload?.severity || 'INFO').toUpperCase();
    this.audit(undefined, 'ENGINE_EVENT_INGESTED', 'SUCCESS', {
      identity: verification.engineId, keyId: verification.keyId, strategyId: payload?.strategyId ? String(payload.strategyId) : undefined,
      detailsJson: JSON.stringify({ eventId, eventType, severity, message: payload?.message || null, data: payload?.data ?? null }),
    });
    this.store.save();
    return { verified: true, accepted: true, eventId, eventType, engineId: verification.engineId, keyId: verification.keyId, protocolVersion: CONNECTIVITY_PROTOCOL_VERSION, receivedAtUtc: new Date().toISOString() };
  }

  // ============================================================ Connections, credential, outbound adapter

  listConnections(filters: Record<string, string | undefined> = {}) {
    let rows = this.store.connections.slice();
    if (filters.engine) rows = rows.filter((c) => c.sourceEngineId === filters.engine || c.destinationEngineId === filters.engine);
    if (filters.status) rows = rows.filter((c) => c.status === filters.status || c.authStatus === filters.status);
    if (filters.destination) rows = rows.filter((c) => c.destinationEngineId === filters.destination);
    if (filters.source) rows = rows.filter((c) => c.sourceEngineId === filters.source);
    return rows.map((c) => this.connectionView(c));
  }

  getConnection(connectionId: string) {
    return this.connectionView(this.findConnectionOrThrow(connectionId));
  }

  private findConnectionOrThrow(connectionId: string): ConnectionRecord {
    const connection = this.store.connections.find((c) => c.connectionId === connectionId);
    if (!connection) throw new NotFoundException({ code: 'CONNECTION_NOT_FOUND', message: `Connection '${connectionId}' was not found.` });
    return connection;
  }

  private connectionView(connection: ConnectionRecord) {
    const openAlerts = this.store.alerts.filter((a) => a.connectionId === connection.connectionId && a.status !== 'RESOLVED');
    const uptimeSeconds = connection.status === 'ACTIVE' && connection.connectedSinceUtc
      ? Math.max(0, Math.round((Date.now() - new Date(connection.connectedSinceUtc).getTime()) / 1000))
      : 0;
    return {
      ...connection,
      credential: this.credentialView(connection.credential),
      readCredential: this.credentialView(connection.readCredential),
      uptimeSeconds,
      pendingAlerts: openAlerts.length,
      heartbeatConfig: connection.heartbeat,
      recentLatency: connection.latencySamples.slice(-20),
      verification: this.store.verifications[connection.sourceEngineId] || this.store.verifications[connection.destinationEngineId] || null,
    };
  }

  private credentialView(credential: ConnectionRecord['credential']) {
    if (!credential) return null;
    return {
      provider: credential.provider,
      keyId: credential.keyId,
      maskedKey: maskKey(credential.keyId || 'credential', credential.last4 || '????'),
      last4: credential.last4,
      scopes: credential.scopes,
      username: credential.username || null,
      authMode: credential.authMode || 'API_KEY',
      expiresAtUtc: credential.expiresAtUtc || null,
      createdAtUtc: credential.createdAtUtc,
      createdBy: credential.createdBy,
      rotatedAtUtc: credential.rotatedAtUtc || null,
      lastUsedAtUtc: credential.lastUsedAtUtc || null,
      useCount: credential.useCount || 0,
      status: credential.expiresAtUtc && new Date(credential.expiresAtUtc).getTime() <= Date.now() ? 'EXPIRED' : 'STORED',
    };
  }

  createConnection(body: Record<string, any>, actor: Actor) {
    const source = String(body?.sourceEngineId || '').trim();
    const destination = String(body?.destinationEngineId || '').trim();
    if (!source || !destination) throw new BadRequestException({ code: 'CONNECTION_ENDPOINTS_REQUIRED', message: 'sourceEngineId and destinationEngineId are required.' });
    if (this.store.connections.some((c) => c.connectionId === String(body?.connectionId || ''))) {
      throw new BadRequestException({ code: 'CONNECTION_ID_EXISTS', message: `Connection '${body.connectionId}' already exists.` });
    }
    const destinationDescriptor = getComponentDescriptor(destination);
    const existingAlias = this.resolveIdentityMaybe(source);
    const existingDest = this.resolveIdentityMaybe(destination);
    if (!existingAlias && !getComponentDescriptor(source)) throw new BadRequestException({ code: 'SOURCE_ENGINE_UNKNOWN', message: `Source '${source}' is not a registered/known engine.` });
    if (!existingDest && !destinationDescriptor) throw new BadRequestException({ code: 'DESTINATION_ENGINE_UNKNOWN', message: `Destination '${destination}' is not a registered/known engine.` });
    const allowedAdapters = ['kuber-alpha', 'dxcc', 'generic'];
    const adapter = allowedAdapters.includes(String(body?.adapter || '')) ? body.adapter : destinationDescriptor?.adapter || 'generic';
    const heartbeat = this.normalizeHeartbeat(body?.heartbeat || {});
    const record = this.store.buildConnectionRecord({
      ...body,
      adapter,
      heartbeat,
      baseUrl: body?.baseUrl || destinationDescriptor?.defaultBaseUrl || '',
      remoteEngineId: body?.remoteEngineId || destinationDescriptor?.remoteEngineId || destination,
      endpoints: { ...(destinationDescriptor?.endpoints || {}), ...(body?.endpoints || {}) },
    }, actor.id);
    this.store.connections.push(record);
    this.audit(actor, 'CONNECTION_CREATED', 'SUCCESS', { sourceEngineId: record.sourceEngineId, destinationEngineId: record.destinationEngineId, strategyId: undefined, detailsJson: JSON.stringify({ connectionId: record.connectionId, adapter: record.adapter, protocol: record.protocol, direction: record.direction }) });
    this.store.save();
    return this.connectionView(record);
  }

  updateConnection(connectionId: string, body: Record<string, any>, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    const before = { status: connection.status, baseUrl: connection.baseUrl, heartbeat: connection.heartbeat };
    if (body.name !== undefined) connection.name = String(body.name);
    if (body.sourceEngineId !== undefined) connection.sourceEngineId = String(body.sourceEngineId);
    if (body.destinationEngineId !== undefined) connection.destinationEngineId = String(body.destinationEngineId);
    if (body.direction !== undefined && ['ONE_WAY', 'TWO_WAY', 'MULTI'].includes(body.direction)) connection.direction = body.direction;
    if (body.protocol !== undefined && ['REST', 'WEBSOCKET', 'REST+WEBSOCKET', 'CUSTOM'].includes(body.protocol)) connection.protocol = body.protocol;
    if (body.adapter !== undefined && ['kuber-alpha', 'dxcc', 'generic'].includes(body.adapter)) connection.adapter = body.adapter;
    if (body.baseUrl !== undefined) connection.baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '');
    if (body.remoteEngineId !== undefined) connection.remoteEngineId = String(body.remoteEngineId || '');
    if (body.endpoints && typeof body.endpoints === 'object') connection.endpoints = { ...connection.endpoints, ...body.endpoints };
    if (body.heartbeat && typeof body.heartbeat === 'object') connection.heartbeat = this.normalizeHeartbeat({ ...connection.heartbeat, ...body.heartbeat });
    if (body.enabled !== undefined) {
      connection.enabled = body.enabled !== false;
      if (!connection.enabled) this.transition(connection, 'DISABLED', 'Disabled via configuration update');
      else if (connection.status === 'DISABLED') this.transition(connection, 'DISCONNECTED', 'Enabled via configuration update');
    }
    if (body.autoReconnect !== undefined) connection.autoReconnect = body.autoReconnect !== false;
    if (Array.isArray(body.subscriptions)) connection.subscriptions = body.subscriptions.map(String);
    if (body.notes !== undefined) connection.notes = String(body.notes);
    connection.updatedAtUtc = new Date().toISOString();
    connection.updatedBy = actor.id;
    this.audit(actor, 'CONNECTION_UPDATED', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, detailsJson: JSON.stringify({ connectionId, changed: Object.keys(body || {}) }) });
    this.store.save();
    return { ...this.connectionView(connection), before };
  }

  private normalizeHeartbeat(input: Record<string, any>): HeartbeatPolicy {
    const base = defaultConnections()[0]?.heartbeat as HeartbeatPolicy;
    const out = { ...base, ...(input || {}) };
    out.intervalSeconds = Math.max(1, Math.min(3600, Number(out.intervalSeconds) || 5));
    out.timeoutSeconds = Math.max(1, Math.min(60, Number(out.timeoutSeconds) || 3));
    out.missedThreshold = Math.max(1, Math.min(100, Math.trunc(Number(out.missedThreshold) || 3)));
    out.maxRetryAttempts = Math.max(1, Math.min(100, Math.trunc(Number(out.maxRetryAttempts) || 10)));
    out.alertRepeatSeconds = Math.max(5, Math.min(3600, Number(out.alertRepeatSeconds) || 60));
    out.backoffBaseMs = Math.max(100, Math.min(60000, Number(out.backoffBaseMs) || 1000));
    out.backoffMaxMs = Math.max(out.backoffBaseMs, Math.min(300000, Number(out.backoffMaxMs) || 60000));
    out.jitterRatio = Math.max(0, Math.min(0.5, Number(out.jitterRatio ?? 0.2)));
    return out;
  }

  importConnectionCredential(connectionId: string, body: { keyId?: string; secret?: string; expiresAtUtc?: string | null; scopes?: string[]; label?: string }, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    const secret = String(body?.secret || '').trim();
    if (!secret || secret.length < 8) throw new BadRequestException({ code: 'CREDENTIAL_SECRET_REQUIRED', message: 'A provider credential secret (min 8 chars) is required.' });
    const keyId = String(body?.keyId || `${connection.adapter}-${connection.connectionId}`).trim();
    const last4 = secret.slice(-4);
    const now = new Date().toISOString();
    const context = `connection-credential:${connection.connectionId}`;
    const existing = connection.credential;
    connection.credential = {
      provider: connection.adapter,
      keyId,
      encryptedSecret: this.store.sealSecret(secret, context),
      last4,
      scopes: Array.isArray(body?.scopes) && body.scopes.length ? body.scopes.map(String) : [...ALL_SCOPES],
      expiresAtUtc: body?.expiresAtUtc ? this.parseExpiry(body.expiresAtUtc) : existing?.expiresAtUtc || null,
      createdAtUtc: existing?.createdAtUtc || now,
      createdBy: existing?.createdBy || actor.id,
      rotatedAtUtc: existing ? now : undefined,
      lastUsedAtUtc: existing?.lastUsedAtUtc || null,
      useCount: existing?.useCount || 0,
    };
    connection.authStatus = 'UNKNOWN';
    connection.lastError = null;
    connection.lastErrorCode = null;
    connection.updatedAtUtc = now;
    connection.updatedBy = actor.id;
    this.audit(actor, 'CONNECTION_CREDENTIAL_IMPORTED', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, keyId, detailsJson: JSON.stringify({ connectionId: connection.connectionId, provider: connection.adapter, expiresAtUtc: connection.credential.expiresAtUtc }) });
    this.store.save();
    return { connectionId: connection.connectionId, credential: this.connectionView(connection).credential, note: 'Secret is sealed with AES-256-GCM and will never be returned by any API.' };
  }

  importConnectionReadCredential(connectionId: string, body: { keyId?: string; secret?: string; password?: string; username?: string; authMode?: string; expiresAtUtc?: string | null; scopes?: string[] }, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    const secret = String(body?.secret || body?.password || '').trim();
    if (!secret || secret.length < 8) throw new BadRequestException({ code: 'CREDENTIAL_SECRET_REQUIRED', message: 'A DXCC read-only API key or legacy password (min 8 chars) is required.' });
    const username = String(body?.username || '').trim();
    const authMode = String(body?.authMode || (username ? 'SESSION' : 'API_KEY')).toUpperCase() === 'SESSION' ? 'SESSION' : 'API_KEY';
    if (authMode === 'SESSION' && !username) throw new BadRequestException({ code: 'DXCC_READ_USERNAME_REQUIRED', message: 'A DXCC read-only username is required when importing legacy session credentials.' });
    const keyId = String(body?.keyId || (authMode === 'SESSION'
      ? `${connection.adapter}-read-session-${username}`
      : `${connection.adapter}-readonly-${connection.connectionId}`)).trim();
    const last4 = secret.slice(-4);
    const now = new Date().toISOString();
    const context = `connection-read-credential:${connection.connectionId}`;
    const existing = connection.readCredential;
    connection.readCredential = {
      provider: authMode === 'SESSION' ? `${connection.adapter}-read-only-session` : `${connection.adapter}-read-only`,
      keyId,
      encryptedSecret: this.store.sealSecret(secret, context),
      last4,
      scopes: Array.isArray(body?.scopes) && body.scopes.length ? body.scopes.map(String) : ['connectivity:read'],
      username: username || null,
      authMode,
      expiresAtUtc: body?.expiresAtUtc ? this.parseExpiry(body.expiresAtUtc) : existing?.expiresAtUtc || null,
      createdAtUtc: existing?.createdAtUtc || now,
      createdBy: existing?.createdBy || actor.id,
      rotatedAtUtc: existing ? now : undefined,
      lastUsedAtUtc: existing?.lastUsedAtUtc || null,
      useCount: existing?.useCount || 0,
    };
    this.dxccLegacySession = null;
    connection.updatedAtUtc = now;
    connection.updatedBy = actor.id;
    this.audit(actor, 'CONNECTION_READ_CREDENTIAL_IMPORTED', 'SUCCESS', {
      sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, keyId,
      detailsJson: JSON.stringify({
        connectionId: connection.connectionId, provider: connection.readCredential.provider,
        scopes: connection.readCredential.scopes, authMode, username: username || null,
        expiresAtUtc: connection.readCredential.expiresAtUtc,
      }),
    });
    this.store.save();
    return {
      connectionId: connection.connectionId,
      readCredential: this.credentialView(connection.readCredential),
      note: authMode === 'SESSION'
        ? 'DXCC read-only legacy session credential is sealed with AES-256-GCM and never returned. Use Refresh DXCC Engines to read engine information and live status.'
        : 'Read-only API key is sealed with AES-256-GCM and never returned. Use Refresh DXCC Engines to read engine information and live status.',
    };
  }

  private openConnectionSecret(connection: ConnectionRecord): string | null {
    if (!connection.credential) return null;
    try {
      return this.store.openSecret(connection.credential.encryptedSecret, `connection-credential:${connection.connectionId}`);
    } catch {
      connection.authStatus = 'AUTH_FAILED';
      connection.lastErrorCode = 'CREDENTIAL_DECRYPT_FAILED';
      connection.lastError = 'Stored connection credential cannot be decrypted; import or rotate it.';
      return null;
    }
  }

  private openConnectionReadSecret(connection: ConnectionRecord): string | null {
    if (!connection.readCredential) return null;
    try {
      return this.store.openSecret(connection.readCredential.encryptedSecret, `connection-read-credential:${connection.connectionId}`);
    } catch {
      return null;
    }
  }

  async provisionKuberAlphaCredential(connectionId: string, body: { expiresAtUtc?: string | null; label?: string } | undefined, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    if (connection.adapter !== 'kuber-alpha') {
      throw new BadRequestException({ code: 'PROVISION_UNSUPPORTED', message: 'Automatic provisioning is supported only for the Kuber Alpha engine key adapter. Import a credential for DXCC/generic engines.' });
    }
    const cfg = this.integrationSettings?.getRuntimeConfig() ?? {
      baseUrl: process.env.KUBER_ALPHA_BASE_URL || connection.baseUrl,
      username: process.env.KUBER_ALPHA_USERNAME || '',
      password: process.env.KUBER_ALPHA_PASSWORD || '',
      serviceId: process.env.KUBER_ALPHA_SERVICE_ID || 'strategy-factory',
      apiKey: process.env.KUBER_ALPHA_SERVICE_SECRET || '',
    };
    const baseUrl = String(cfg.baseUrl || connection.baseUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl || !cfg.username || !cfg.password) {
      throw new BadRequestException({ code: 'KUBER_ALPHA_ADMIN_NOT_CONFIGURED', message: 'Kuber Alpha base URL, admin username and password must be configured in Integration Settings before provisioning an engine key.' });
    }
    const login = await this.fetchJson(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ Username: cfg.username, Password: cfg.password }),
    }, 10000);
    const token = login.json?.token || login.json?.Token;
    if (!login.ok || !token) {
      this.audit(actor, 'CONNECTION_CREDENTIAL_PROVISION_FAILED', 'FAILURE', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, failureReason: `LOGIN_HTTP_${login.status}` });
      this.store.save();
      throw new BadRequestException({ code: 'KUBER_ALPHA_LOGIN_FAILED', message: `Kuber Alpha admin login failed (HTTP ${login.status}).` });
    }
    const engineId = connection.remoteEngineId || 'strategy_builder';
    const create = await this.fetchJson(`${baseUrl}/api/v1/connectivity/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        engineId,
        label: String(body?.label || 'Strategy Factory Connectivity'),
        expiresAtUtc: body?.expiresAtUtc || null,
      }),
    }, 10000);
    const keyId = create.json?.key?.keyId || create.json?.Key?.KeyId;
    const secret = create.json?.secret || create.json?.Secret;
    if (!create.ok || !keyId || !secret) {
      this.audit(actor, 'CONNECTION_CREDENTIAL_PROVISION_FAILED', 'FAILURE', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, failureReason: `CREATE_KEY_HTTP_${create.status}` });
      this.store.save();
      throw new BadRequestException({ code: 'KUBER_ALPHA_KEY_PROVISION_FAILED', message: `Kuber Alpha engine key provisioning failed (HTTP ${create.status})${create.json?.error?.message ? `: ${create.json.error.message}` : ''}.` });
    }
    connection.baseUrl = baseUrl;
    connection.remoteEngineId = engineId;
    connection.credential = {
      provider: 'kuber-alpha',
      keyId: String(keyId),
      encryptedSecret: this.store.sealSecret(String(secret), `connection-credential:${connection.connectionId}`),
      last4: String(secret).slice(-4),
      scopes: ['engine.handshake', 'engine.heartbeat', 'engine.events.write'],
      expiresAtUtc: body?.expiresAtUtc || null,
      createdAtUtc: new Date().toISOString(),
      createdBy: actor.id,
      useCount: 0,
    };
    connection.authStatus = 'UNKNOWN';
    connection.updatedAtUtc = new Date().toISOString();
    connection.updatedBy = actor.id;
    this.audit(actor, 'CONNECTION_CREDENTIAL_PROVISIONED', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, keyId: String(keyId), detailsJson: JSON.stringify({ connectionId: connection.connectionId, remoteEngineId: engineId }) });
    this.store.save();
    return { connectionId: connection.connectionId, remoteEngineId: engineId, credential: this.connectionView(connection).credential, note: 'Kuber Alpha engine key created and sealed in Strategy Factory. Secret was never logged.' };
  }

  validateConnectionKey(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    if (!connection.credential) return { ok: false, code: 'CREDENTIAL_NOT_CONFIGURED', message: 'No connection credential is stored. Import or provision one.', connectionId };
    const expires = connection.credential.expiresAtUtc ? new Date(connection.credential.expiresAtUtc).getTime() : null;
    const expired = expires !== null && expires <= Date.now();
    const secret = this.openConnectionSecret(connection);
    const ok = Boolean(secret) && !expired;
    const code = !secret ? 'CREDENTIAL_DECRYPT_FAILED' : expired ? 'CREDENTIAL_EXPIRED' : 'CREDENTIAL_VALID';
    if (!ok) {
      connection.authStatus = expired ? 'AUTH_FAILED' : 'AUTH_FAILED';
      connection.lastErrorCode = code;
      connection.lastError = 'Connection credential is expired or unreadable.';
    }
    this.audit(actor, 'CONNECTION_KEY_VALIDATED', ok ? 'SUCCESS' : 'FAILURE', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, keyId: connection.credential.keyId, failureReason: ok ? null : code });
    this.store.save();
    return { ok, code, connectionId, keyId: connection.credential.keyId, provider: connection.credential.provider, expiresAtUtc: connection.credential.expiresAtUtc || null, authStatus: connection.authStatus };
  }

  private transition(connection: ConnectionRecord, to: ConnectionRecord['status'], reason: string): void {
    const from = connection.status;
    connection.status = to;
    connection.stage = to;
    connection.lifecycleLog.push({ atUtc: new Date().toISOString(), from, to, reason });
    if (connection.lifecycleLog.length > 200) connection.lifecycleLog.splice(0, connection.lifecycleLog.length - 200);
  }

  private async fetchJson(url: string, init: { method: string; headers?: Record<string, string>; body?: string }, timeoutSeconds: number): Promise<FetchResult> {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutSeconds * 1000));
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      const text = await response.text();
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => { headers[String(key).toLowerCase()] = String(value); });
      const anyHeaders = response.headers as any;
      const setCookies: string[] = typeof anyHeaders.getSetCookie === 'function'
        ? anyHeaders.getSetCookie()
        : (headers['set-cookie'] ? [headers['set-cookie']] : []);
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = null; }
      return { ok: response.ok, status: response.status, latencyMs: Date.now() - started, json, text, headers, setCookies };
    } catch (error) {
      return { ok: false, status: null, latencyMs: Date.now() - started, json: null, text: '', error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendSignedEngineRequest(connection: ConnectionRecord, method: string, pathValue: string, body: string, engineIdOverride?: string): Promise<FetchResult> {
    const secret = this.openConnectionSecret(connection);
    if (!secret || !connection.credential) return { ok: false, status: null, latencyMs: 0, json: null, text: '', error: 'CREDENTIAL_NOT_CONFIGURED' };
    const engineId = engineIdOverride || connection.remoteEngineId || connection.destinationEngineId;
    const timestamp = unixSeconds();
    const nonce = newNonce();
    const canonical = buildEngineCanonical(method, pathValue, body, engineId, connection.credential.keyId, timestamp, nonce);
    const signature = signCanonical(canonical, secret);
    const headers = buildKuberAlphaHeaders(engineId, connection.credential.keyId, timestamp, nonce, signature);
    const url = `${connection.baseUrl.replace(/\/+$/, '')}${pathValue.startsWith('/') ? pathValue : `/${pathValue}`}`;
    const result = await this.fetchJson(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body }, connection.heartbeat.timeoutSeconds);
    if (connection.credential) {
      connection.credential.lastUsedAtUtc = new Date().toISOString();
      connection.credential.useCount = (connection.credential.useCount || 0) + 1;
    }
    return result;
  }

  private async sendDxccRequest(connection: ConnectionRecord, pathValue: string, payload: Record<string, any>): Promise<FetchResult> {
    const secret = this.openConnectionSecret(connection);
    if (!secret || !connection.credential) return { ok: false, status: null, latencyMs: 0, json: null, text: '', error: 'CREDENTIAL_NOT_CONFIGURED' };
    const url = `${connection.baseUrl.replace(/\/+$/, '')}${pathValue.startsWith('/') ? pathValue : `/${pathValue}`}`;
    const result = await this.fetchJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': secret },
      body: JSON.stringify(payload),
    }, connection.heartbeat.timeoutSeconds);
    connection.credential.lastUsedAtUtc = new Date().toISOString();
    connection.credential.useCount = (connection.credential.useCount || 0) + 1;
    return result;
  }

  async sendHandshake(connection: ConnectionRecord, actor?: Actor): Promise<{ ok: boolean; code: string; message: string; latencyMs: number; details?: any }> {
    if (!connection.credential) return { ok: false, code: 'CREDENTIAL_NOT_CONFIGURED', message: 'Connection credential is missing.', latencyMs: 0 };
    if (!connection.baseUrl) return { ok: false, code: 'ENDPOINT_NOT_CONFIGURED', message: 'Connection baseUrl is missing.', latencyMs: 0 };
    this.transition(connection, 'CONNECTING', 'Handshake initiated');
    this.transition(connection, 'AUTHENTICATING', 'Validating credential');
    const secret = this.openConnectionSecret(connection);
    if (!secret) {
      connection.authStatus = 'AUTH_FAILED';
      this.transition(connection, 'FAILED', 'Credential validation failed');
      return { ok: false, code: 'CREDENTIAL_INVALID', message: connection.lastError || 'Credential invalid.', latencyMs: 0 };
    }
    const credentialExpired = connection.credential.expiresAtUtc && new Date(connection.credential.expiresAtUtc).getTime() <= Date.now();
    if (credentialExpired) {
      connection.authStatus = 'AUTH_FAILED';
      connection.lastErrorCode = 'CREDENTIAL_EXPIRED';
      connection.lastError = 'Connection credential is expired.';
      this.transition(connection, 'FAILED', 'Credential expired');
      return { ok: false, code: 'CREDENTIAL_EXPIRED', message: 'Connection credential is expired; import/rotate credential.', latencyMs: 0 };
    }
    this.transition(connection, 'HANDSHAKE_PENDING', 'Performing authenticated handshake');
    let result: { ok: boolean; code: string; message: string; latencyMs: number; details?: any };
    if (connection.adapter === 'kuber-alpha') {
      const pathValue = connection.endpoints.handshake || '/api/v1/connectivity/inbound/handshake';
      const body = JSON.stringify({ type: 'hello', connectionId: connection.connectionId, engineId: connection.remoteEngineId || 'strategy_builder', protocolVersion: CONNECTIVITY_PROTOCOL_VERSION, sentAt: new Date().toISOString() });
      const res = await this.sendSignedEngineRequest(connection, 'POST', pathValue, body);
      const verified = res.ok && (res.json?.verified === true || res.json?.result?.ok === true);
      result = verified
        ? { ok: true, code: 'HANDSHAKE_VERIFIED', message: 'Kuber Alpha signed handshake verified.', latencyMs: res.latencyMs, details: { httpStatus: res.status, serverTimestamp: res.json?.serverTimestamp ?? res.json?.result?.serverTimestamp } }
        : { ok: false, code: res.status === 401 || res.status === 403 ? 'HANDSHAKE_AUTH_FAILED' : 'HANDSHAKE_FAILED', message: res.error || res.json?.message || res.json?.result?.message || `HTTP ${res.status}`, latencyMs: res.latencyMs, details: { httpStatus: res.status, code: res.json?.code || res.json?.result?.code } };
    } else if (connection.adapter === 'dxcc') {
      const protocolVersion = String(connection.heartbeat && (connection as any).protocolVersion || '1.0');
      const initPayload = { connectionId: connection.connectionId, action: 'initiate', protocolVersion, encryption: 'tls' };
      const initiated = await this.sendDxccRequest(connection, connection.endpoints.handshake || '/api/connectivity/handshake', initPayload);
      const handshakeId = initiated.json?.handshakeId || initiated.json?.HandshakeId;
      const nonce = initiated.json?.nonce || initiated.json?.Nonce;
      if (initiated.ok && handshakeId && nonce) {
        const ack = await this.sendDxccRequest(connection, connection.endpoints.handshake || '/api/connectivity/handshake', {
          connectionId: connection.connectionId, action: 'ack', handshakeId, nonce,
        });
        result = ack.ok
          ? { ok: true, code: 'HANDSHAKE_ACKNOWLEDGED', message: 'DXCC handshake acknowledged.', latencyMs: ack.latencyMs, details: { handshakeId } }
          : { ok: false, code: 'HANDSHAKE_ACK_FAILED', message: ack.error || ack.json?.message || `HTTP ${ack.status}`, latencyMs: ack.latencyMs };
      } else {
        result = { ok: false, code: 'HANDSHAKE_FAILED', message: initiated.error || initiated.json?.message || `HTTP ${initiated.status}`, latencyMs: initiated.latencyMs };
      }
    } else {
      const pathValue = connection.endpoints.handshake || '/api/connectivity/inbound/handshake';
      const body = JSON.stringify({ type: 'hello', connectionId: connection.connectionId, protocolVersion: CONNECTIVITY_PROTOCOL_VERSION });
      const res = await this.sendSignedEngineRequest(connection, 'POST', pathValue, body, connection.sourceEngineId);
      result = res.ok ? { ok: true, code: 'HANDSHAKE_VERIFIED', message: 'Generic handshake accepted.', latencyMs: res.latencyMs } : { ok: false, code: 'HANDSHAKE_FAILED', message: res.error || res.json?.message || `HTTP ${res.status}`, latencyMs: res.latencyMs };
    }
    const now = new Date().toISOString();
    if (result.ok) {
      connection.authStatus = 'AUTHENTICATED';
      connection.lastHandshakeAtUtc = now;
      connection.lastHandshakeId = result.details?.handshakeId || connection.connectionId;
      connection.lastError = null;
      connection.lastErrorCode = null;
      this.audit(actor, 'CONNECTION_HANDSHAKE', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, detailsJson: JSON.stringify({ connectionId: connection.connectionId, code: result.code, latencyMs: result.latencyMs }) });
    } else {
      connection.authStatus = result.code.includes('AUTH') || result.code.includes('CREDENTIAL') ? 'AUTH_FAILED' : connection.authStatus;
      connection.lastError = result.message;
      connection.lastErrorCode = result.code;
      connection.lastFailureAtUtc = now;
      this.audit(actor, 'CONNECTION_HANDSHAKE', 'FAILURE', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, failureReason: result.code, detailsJson: JSON.stringify({ connectionId: connection.connectionId, message: result.message }) });
    }
    this.store.save();
    return result;
  }

  async sendHeartbeat(connection: ConnectionRecord, actor?: Actor): Promise<{ ok: boolean; code: string; message: string; latencyMs: number; details?: any }> {
    if (!connection.credential) return { ok: false, code: 'CREDENTIAL_NOT_CONFIGURED', message: 'Connection credential is missing.', latencyMs: 0 };
    if (!connection.baseUrl) return { ok: false, code: 'ENDPOINT_NOT_CONFIGURED', message: 'Connection baseUrl is missing.', latencyMs: 0 };
    connection.heartbeatSequence = (connection.heartbeatSequence || 0) + 1;
    let result: { ok: boolean; code: string; message: string; latencyMs: number; details?: any };
    if (connection.adapter === 'kuber-alpha') {
      const pathValue = connection.endpoints.heartbeat || '/api/v1/connectivity/inbound/heartbeat';
      const body = JSON.stringify({
        type: 'heartbeat', connectionId: connection.connectionId, sequence: connection.heartbeatSequence,
        engineId: connection.remoteEngineId || 'strategy_builder', protocolVersion: CONNECTIVITY_PROTOCOL_VERSION,
        latencyMs: connection.lastLatencyMs || 0, sentAt: new Date().toISOString(),
      });
      const res = await this.sendSignedEngineRequest(connection, 'POST', pathValue, body);
      const verified = res.ok && (res.json?.verified === true || res.json?.accepted === true);
      result = verified
        ? { ok: true, code: 'HEARTBEAT_OK', message: 'Kuber Alpha application heartbeat acknowledged.', latencyMs: res.latencyMs, details: { sequence: connection.heartbeatSequence, httpStatus: res.status } }
        : { ok: false, code: res.status === 401 || res.status === 403 ? 'HEARTBEAT_AUTH_FAILED' : 'HEARTBEAT_FAILED', message: res.error || res.json?.message || `HTTP ${res.status}`, latencyMs: res.latencyMs, details: { httpStatus: res.status } };
    } else if (connection.adapter === 'dxcc') {
      const payload = {
        connectionId: connection.connectionId, sequence: connection.heartbeatSequence,
        latencyMs: Math.round(connection.lastLatencyMs || 0), status: 'ACTIVE',
        sentAt: new Date().toISOString(), protocolVersion: '1.0',
      };
      const res = await this.sendDxccRequest(connection, connection.endpoints.heartbeat || '/api/connectivity/heartbeat', payload);
      if (res.ok) {
        const bodyStatus = String(res.json?.status || '').toUpperCase();
        if (bodyStatus === 'HANDSHAKE_PENDING' && (res.json?.handshakeId || res.json?.nonce)) {
          await this.sendDxccRequest(connection, connection.endpoints.handshake || '/api/connectivity/handshake', {
            connectionId: connection.connectionId, action: 'ack', handshakeId: res.json.handshakeId, nonce: res.json.nonce,
          });
          const retry = await this.sendDxccRequest(connection, connection.endpoints.heartbeat || '/api/connectivity/heartbeat', payload);
          result = retry.ok ? { ok: true, code: 'HEARTBEAT_OK', message: 'DXCC application heartbeat acknowledged after handshake ack.', latencyMs: retry.latencyMs } : { ok: false, code: 'HEARTBEAT_FAILED', message: retry.error || `HTTP ${retry.status}`, latencyMs: retry.latencyMs };
        } else {
          result = { ok: true, code: 'HEARTBEAT_OK', message: 'DXCC application heartbeat acknowledged.', latencyMs: res.latencyMs };
        }
      } else if (res.status === 202) {
        const challengeId = res.json?.handshakeId;
        const nonce = res.json?.nonce;
        if (challengeId && nonce) {
          await this.sendDxccRequest(connection, connection.endpoints.handshake || '/api/connectivity/handshake', { connectionId: connection.connectionId, action: 'ack', handshakeId: challengeId, nonce });
        } else {
          const init = await this.sendDxccRequest(connection, connection.endpoints.handshake || '/api/connectivity/handshake', { connectionId: connection.connectionId, action: 'initiate', protocolVersion: '1.0', encryption: 'tls' });
          if (init.ok && init.json?.handshakeId && init.json?.nonce) {
            await this.sendDxccRequest(connection, connection.endpoints.handshake || '/api/connectivity/handshake', { connectionId: connection.connectionId, action: 'ack', handshakeId: init.json.handshakeId, nonce: init.json.nonce });
          }
        }
        result = { ok: false, code: 'HEARTBEAT_HANDSHAKE_PENDING', message: 'DXCC heartbeat returned 202 HANDSHAKE_PENDING; ack sent, retry required.', latencyMs: res.latencyMs };
      } else {
        result = { ok: false, code: 'HEARTBEAT_FAILED', message: res.error || res.json?.message || `HTTP ${res.status}`, latencyMs: res.latencyMs };
      }
    } else {
      const pathValue = connection.endpoints.heartbeat || '/api/connectivity/inbound/heartbeat';
      const body = JSON.stringify({ type: 'heartbeat', connectionId: connection.connectionId, sequence: connection.heartbeatSequence, sentAt: new Date().toISOString() });
      const res = await this.sendSignedEngineRequest(connection, 'POST', pathValue, body, connection.sourceEngineId);
      result = res.ok ? { ok: true, code: 'HEARTBEAT_OK', message: 'Heartbeat acknowledged.', latencyMs: res.latencyMs } : { ok: false, code: 'HEARTBEAT_FAILED', message: res.error || res.json?.message || `HTTP ${res.status}`, latencyMs: res.latencyMs };
    }
    const now = new Date().toISOString();
    connection.lastHeartbeatAtUtc = now;
    connection.lastLatencyMs = Math.round(result.latencyMs * 100) / 100;
    if (result.latencyMs > 0) {
      connection.latencySamples.push(connection.lastLatencyMs);
      if (connection.latencySamples.length > 100) connection.latencySamples.splice(0, connection.latencySamples.length - 100);
      connection.averageLatencyMs = Math.round((connection.latencySamples.reduce((a, b) => a + b, 0) / connection.latencySamples.length) * 100) / 100;
    }
    if (result.ok) {
      const retriesAtRecovery = connection.retryCount || connection.totalRetries || 0;
      connection.lastSuccessAtUtc = now;
      connection.lastError = null;
      connection.lastErrorCode = null;
      connection.consecutiveMisses = 0;
      connection.nextRetryAtUtc = null;
      connection.retryAttemptsExhausted = false;
      connection.authStatus = 'AUTHENTICATED';
      connection.connectedSinceUtc = connection.connectedSinceUtc || now;
      connection.lastConnectedAtUtc = now;
      this.transition(connection, 'ACTIVE', 'Application-level heartbeat verified');
      this.resolveConnectionAlerts(connection, 'Connection restored: authenticated application heartbeat verified', new Date(), retriesAtRecovery);
      connection.retryCount = 0;
      connection.totalRetries = 0;
      connection.downSinceUtc = null;
      this.store.appendHeartbeatHistory({ connectionId: connection.connectionId, latencyMs: result.latencyMs, ok: true, status: 'ACTIVE' });
      this.audit(actor, 'CONNECTION_HEARTBEAT', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, detailsJson: JSON.stringify({ connectionId: connection.connectionId, latencyMs: result.latencyMs, sequence: connection.heartbeatSequence }) });
    } else {
      connection.lastFailureAtUtc = now;
      connection.lastError = result.message;
      connection.lastErrorCode = result.code;
      if (connection.downSinceUtc === null || connection.downSinceUtc === undefined) connection.downSinceUtc = now;
      if (!connection.connectedSinceUtc) connection.connectedSinceUtc = null;
      const priorConnected = connection.connectedSinceUtc;
      if (priorConnected) {
        connection.totalDowntimeSeconds = (connection.totalDowntimeSeconds || 0);
      }
      connection.consecutiveMisses = (connection.consecutiveMisses || 0) + 1;
      this.store.appendHeartbeatHistory({ connectionId: connection.connectionId, latencyMs: result.latencyMs, ok: false, status: connection.status });
      this.audit(actor, 'CONNECTION_HEARTBEAT', 'FAILURE', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, failureReason: result.code, detailsJson: JSON.stringify({ connectionId: connection.connectionId, message: result.message, missed: connection.consecutiveMisses }) });
    }
    this.store.save();
    return result;
  }

  // ============================================================ Manual connection actions

  async testConnection(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    if (!connection.enabled) return { ok: false, connection: this.connectionView(connection), code: 'CONNECTION_DISABLED', message: 'Connection is disabled.' };
    const checks: Array<{ name: string; ok: boolean; detail: string; latencyMs?: number }> = [];
    if (!connection.baseUrl) {
      checks.push({ name: 'configuration', ok: false, detail: 'baseUrl is not configured' });
      this.transition(connection, 'DISCONNECTED', 'Configuration incomplete');
      connection.lastErrorCode = 'ENDPOINT_NOT_CONFIGURED'; connection.lastError = 'baseUrl is not configured';
      this.store.save();
      return { ok: false, connection: this.connectionView(connection), checks };
    }
    checks.push({ name: 'configuration', ok: true, detail: `adapter=${connection.adapter} baseUrl=${connection.baseUrl}` });
    const keyCheck = this.validateConnectionKey(connectionId, actor);
    checks.push({ name: 'credential', ok: keyCheck.ok, detail: keyCheck.code });
    if (!keyCheck.ok) {
      return { ok: false, connection: this.connectionView(connection), checks };
    }
    const handshake = await this.sendHandshake(connection, actor);
    checks.push({ name: 'handshake', ok: handshake.ok, detail: `${handshake.code}: ${handshake.message}`, latencyMs: handshake.latencyMs });
    if (!handshake.ok) {
      this.recordFailureAndRetry(connection, handshake.code, handshake.message, 'TEST');
      return { ok: false, connection: this.connectionView(connection), checks };
    }
    const heartbeat = await this.sendHeartbeat(connection, actor);
    checks.push({ name: 'heartbeat', ok: heartbeat.ok, detail: `${heartbeat.code}: ${heartbeat.message}`, latencyMs: heartbeat.latencyMs });
    if (!heartbeat.ok) {
      this.recordFailureAndRetry(connection, heartbeat.code, heartbeat.message, 'TEST');
    } else {
      this.resolveConnectionAlerts(connection, 'Manual connection test succeeded');
    }
    this.store.save();
    return { ok: heartbeat.ok, connection: this.connectionView(connection), checks };
  }

  async handshakeConnection(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    const result = await this.sendHandshake(connection, actor);
    if (!result.ok) this.recordFailureAndRetry(connection, result.code, result.message, 'HANDSHAKE');
    return { ...result, connection: this.connectionView(connection) };
  }

  async heartbeatConnection(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    const result = await this.sendHeartbeat(connection, actor);
    if (!result.ok) this.recordFailureAndRetry(connection, result.code, result.message, 'HEARTBEAT');
    return { ...result, connection: this.connectionView(connection) };
  }

  async reconnectConnection(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    this.transition(connection, 'RECONNECTING', 'Manual reconnect requested');
    connection.nextRetryAtUtc = null;
    const handshake = await this.sendHandshake(connection, actor);
    if (!handshake.ok) {
      this.recordFailureAndRetry(connection, handshake.code, handshake.message, 'RECONNECT');
      return { ok: false, connection: this.connectionView(connection), handshake };
    }
    const heartbeat = await this.sendHeartbeat(connection, actor);
    if (!heartbeat.ok) {
      this.recordFailureAndRetry(connection, heartbeat.code, heartbeat.message, 'RECONNECT');
      return { ok: false, connection: this.connectionView(connection), handshake, heartbeat };
    }
    this.resolveConnectionAlerts(connection, 'Manual reconnect restored connection');
    this.store.save();
    return { ok: true, connection: this.connectionView(connection), handshake, heartbeat };
  }

  restartConnectionWorker(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    // Only this supervised connection worker state is reset; no engine/trading process restart.
    connection.consecutiveMisses = 0;
    connection.retryCount = 0;
    connection.nextRetryAtUtc = null;
    connection.retryAttemptsExhausted = false;
    connection.workerRestartCount = (connection.workerRestartCount || 0) + 1;
    connection.lastWorkerRestartAtUtc = new Date().toISOString();
    if (connection.enabled) this.transition(connection, 'RECONNECTING', 'Connection worker state restarted (idempotent, no trading action)');
    connection.updatedAtUtc = new Date().toISOString();
    connection.updatedBy = actor.id;
    this.audit(actor, 'CONNECTION_WORKER_RESTARTED', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, detailsJson: JSON.stringify({ connectionId, workerRestartCount: connection.workerRestartCount }) });
    this.store.save();
    return { ok: true, connection: this.connectionView(connection), note: 'Only the connection worker state was restarted; no trading engine, order, position or risk monitoring process was touched.' };
  }

  disconnectConnection(connectionId: string, actor: Actor) {
    const connection = this.findConnectionOrThrow(connectionId);
    connection.enabled = false;
    connection.nextRetryAtUtc = null;
    this.transition(connection, 'DISABLED', 'Disconnected by operator');
    connection.updatedAtUtc = new Date().toISOString();
    connection.updatedBy = actor.id;
    this.audit(actor, 'CONNECTION_DISCONNECTED', 'SUCCESS', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, detailsJson: JSON.stringify({ connectionId }) });
    this.store.save();
    return { ok: true, connection: this.connectionView(connection) };
  }

  connectionLogs(connectionId: string) {
    const connection = this.findConnectionOrThrow(connectionId);
    return {
      connectionId,
      lifecycleLog: connection.lifecycleLog.slice(-200),
      audit: this.store.audit.filter((a) => (a.sourceEngineId === connection.sourceEngineId && a.destinationEngineId === connection.destinationEngineId) || (a.detailsJson || '').includes(connection.connectionId)).slice(-200),
      heartbeatHistory: this.store.heartbeatHistory.filter((h) => h.connectionId === connectionId).slice(-200),
    };
  }

  // ============================================================ Heartbeat recovery / persistent alerts

  recordFailureAndRetry(connection: ConnectionRecord, code: string, message: string, source: string = 'MONITOR', now = new Date()): void {
    const policy = connection.heartbeat;
    connection.retryCount = (connection.retryCount || 0) + 1;
    connection.totalRetries = (connection.totalRetries || 0) + 1;
    connection.lastFailureAtUtc = now.toISOString();
    connection.lastError = message;
    connection.lastErrorCode = code;
    if (!connection.downSinceUtc) connection.downSinceUtc = now.toISOString();
    if (connection.retryCount >= policy.maxRetryAttempts) {
      connection.retryAttemptsExhausted = true;
      connection.nextRetryAtUtc = null;
      this.transition(connection, 'FAILED', `Retry attempts exhausted (${connection.retryCount}/${policy.maxRetryAttempts}): ${code}`);
      this.raisePersistentAlert(connection, code, message, now);
    } else if (connection.autoReconnect) {
      const exponent = Math.max(0, connection.retryCount - 1);
      const base = Math.min(policy.backoffMaxMs, policy.backoffBaseMs * Math.pow(2, exponent));
      const jitter = base * policy.jitterRatio * (Math.random() * 2 - 1);
      const delay = Math.max(250, Math.round(base + jitter));
      connection.nextRetryAtUtc = new Date(now.getTime() + delay).toISOString();
      const target = connection.consecutiveMisses >= policy.missedThreshold ? 'DEGRADED' : 'RECONNECTING';
      this.transition(connection, target, `Failure ${code} (${connection.retryCount}/${policy.maxRetryAttempts}); retry scheduled in ${delay}ms`);
      this.audit(undefined, 'CONNECTION_RETRY_SCHEDULED', 'FAILURE', { sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId, failureReason: code, detailsJson: JSON.stringify({ connectionId: connection.connectionId, retryCount: connection.retryCount, nextRetryAtUtc: connection.nextRetryAtUtc, delayMs: delay, source }) });
    } else {
      this.transition(connection, 'DEGRADED', `Failure ${code}; auto-reconnect disabled`);
    }
    connection.updatedAtUtc = now.toISOString();
    this.store.save();
  }

  private raisePersistentAlert(connection: ConnectionRecord, code: string, message: string, now = new Date()): void {
    const existing = this.store.alerts.find((a) => a.connectionId === connection.connectionId && a.status !== 'RESOLVED');
    const policy = connection.heartbeat;
    const credentialStatus = connection.credential
      ? (connection.credential.expiresAtUtc && new Date(connection.credential.expiresAtUtc).getTime() <= now.getTime() ? 'EXPIRED' : connection.authStatus)
      : 'NOT_CONFIGURED';
    const corrective = this.correctiveAction(connection, code);
    const stamp = now.toISOString();
    if (existing) {
      existing.errorDescription = message;
      existing.errorCode = code;
      existing.retryCount = connection.retryCount;
      existing.credentialStatus = credentialStatus;
      existing.lastSuccessfulHeartbeatUtc = connection.lastSuccessAtUtc || null;
      existing.correctiveAction = corrective;
      existing.severity = 'CRITICAL';
      existing.status = existing.status === 'ACKNOWLEDGED' ? 'ACKNOWLEDGED' : 'OPEN';
      existing.lastNotifiedAtUtc = stamp;
      existing.notificationCount += 1;
      existing.lastNotified = true;
    } else {
      const alert: PersistentAlertRecord = {
        alertId: `alert_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        connectionId: connection.connectionId,
        sourceEngineId: connection.sourceEngineId,
        destinationEngineId: connection.destinationEngineId,
        title: `Connection FAILED: ${connection.sourceEngineId} -> ${connection.destinationEngineId}`,
        errorDescription: message,
        errorCode: code,
        credentialStatus,
        failureTimestampUtc: connection.lastFailureAtUtc || stamp,
        lastSuccessfulHeartbeatUtc: connection.lastSuccessAtUtc || null,
        retryCount: connection.retryCount,
        status: 'OPEN',
        severity: 'CRITICAL',
        correctiveAction: corrective,
        repeatSeconds: policy.alertRepeatSeconds,
        firstNotifiedAtUtc: stamp,
        lastNotifiedAtUtc: stamp,
        notificationCount: 1,
        lastNotified: true,
        recoveryNotificationAtUtc: null,
      };
      this.store.alerts.push(alert);
      this.audit(undefined, 'CONNECTION_ALERT_RAISED', 'FAILURE', {
        sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId,
        failureReason: code, detailsJson: JSON.stringify({ alertId: alert.alertId, connectionId: connection.connectionId, message, retryCount: connection.retryCount, repeatSeconds: policy.alertRepeatSeconds, correctiveAction: corrective }),
      });
    }
    this.store.save();
  }

  private correctiveAction(connection: ConnectionRecord, code: string): string {
    if (code.includes('CREDENTIAL') || code.includes('AUTH') || code.includes('KEY')) {
      return connection.adapter === 'kuber-alpha'
        ? 'Validate the Kuber Alpha engine key in Settings -> API & Connectivity; provision a new key or import a rotated credential, then test the connection.'
        : 'Validate/import the provider API key in Settings -> API & Connectivity, verify expiry, then test the connection.';
    }
    if (connection.adapter === 'dxcc') return 'Verify DXCC_BASE_URL reachability, DXCC connectivity/ingest key (x-api-key), and handshake/ACTIVE state in DXCC.';
    if (connection.adapter === 'kuber-alpha') return 'Verify Kuber Alpha Gateway health/readiness and the connectivity inbound endpoints, then reconnect.';
    return 'Inspect connection logs, verify endpoint reachability and credentials, then reconnect or restart the connection worker.';
  }

  resolveConnectionAlerts(connection: ConnectionRecord, reason: string, now = new Date(), retriesAtRecovery?: number): void {
    const stamp = now.toISOString();
    let recovered = false;
    for (const alert of this.store.alerts) {
      if (alert.connectionId !== connection.connectionId || alert.status === 'RESOLVED') continue;
      alert.status = 'RESOLVED';
      alert.resolvedAtUtc = stamp;
      alert.resolvedBy = 'system:recovery';
      alert.resolution = reason;
      alert.recoveryNotificationAtUtc = stamp;
      alert.totalRetriesAtResolution = retriesAtRecovery ?? connection.retryCount;
      alert.downtimeSeconds = connection.downSinceUtc
        ? Math.max(0, Math.round((now.getTime() - new Date(connection.downSinceUtc).getTime()) / 1000))
        : 0;
      alert.lastNotified = false;
      recovered = true;
      this.audit(undefined, 'CONNECTION_RECOVERY_NOTIFICATION', 'SUCCESS', {
        sourceEngineId: connection.sourceEngineId, destinationEngineId: connection.destinationEngineId,
        detailsJson: JSON.stringify({
          alertId: alert.alertId, connectionId: connection.connectionId, recoveredAtUtc: stamp,
          downtimeSeconds: alert.downtimeSeconds, retryCount: connection.retryCount, resolution: reason,
        }),
      });
    }
    if (connection.downSinceUtc) {
      connection.totalDowntimeSeconds = (connection.totalDowntimeSeconds || 0) + Math.max(0, Math.round((now.getTime() - new Date(connection.downSinceUtc).getTime()) / 1000));
      connection.downSinceUtc = null;
    }
    if (recovered) this.store.save();
  }

  listAlerts(filters: { status?: string; connectionId?: string; includeResolved?: string } = {}) {
    const includeResolved = filters.includeResolved === 'true' || filters.status === 'ALL' || filters.status === 'RESOLVED';
    return this.store.alerts
      .filter((a) => {
        if (filters.connectionId && a.connectionId !== filters.connectionId) return false;
        if (filters.status && filters.status !== 'ALL' && a.status !== filters.status.toUpperCase()) return false;
        if (!includeResolved && a.status === 'RESOLVED') return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.failureTimestampUtc.localeCompare(a.failureTimestampUtc));
  }

  acknowledgeAlert(alertId: string, actor: Actor, note?: string) {
    const alert = this.store.alerts.find((a) => a.alertId === alertId);
    if (!alert) throw new NotFoundException({ code: 'ALERT_NOT_FOUND', message: `Alert '${alertId}' was not found.` });
    alert.acknowledgedAtUtc = new Date().toISOString();
    alert.acknowledgedBy = actor.id;
    if (alert.status === 'OPEN') alert.status = 'ACKNOWLEDGED';
    alert.lastNotified = false;
    this.audit(actor, 'CONNECTION_ALERT_ACKNOWLEDGED', 'SUCCESS', { detailsJson: JSON.stringify({ alertId, connectionId: alert.connectionId, note: note || null }) });
    this.store.save();
    return { acknowledged: true, alert, note: 'Acknowledging does not resolve the incident or suppress ongoing health monitoring/repeat alerts.' };
  }

  resolveAlert(alertId: string, body: { resolution?: string } | undefined, actor: Actor) {
    const alert = this.store.alerts.find((a) => a.alertId === alertId);
    if (!alert) throw new NotFoundException({ code: 'ALERT_NOT_FOUND', message: `Alert '${alertId}' was not found.` });
    alert.status = 'RESOLVED';
    alert.resolvedAtUtc = new Date().toISOString();
    alert.resolvedBy = actor.id;
    alert.resolution = String(body?.resolution || '').trim() || 'Resolved by administrator';
    alert.lastNotified = false;
    this.audit(actor, 'CONNECTION_ALERT_RESOLVED', 'SUCCESS', { detailsJson: JSON.stringify({ alertId, connectionId: alert.connectionId, resolution: alert.resolution }) });
    this.store.save();
    return { resolved: true, alert };
  }

  /** Monitor tick: send due heartbeats, schedule retries, repeat alerts. Safe/idempotent; never places orders. */
  async runMonitorCycle(now = new Date()): Promise<{ processed: number; alertsRepeated: number }> {
    if (this.monitorRunning) return { processed: 0, alertsRepeated: 0 };
    this.monitorRunning = true;
    let processed = 0;
    let alertsRepeated = 0;
    try {
      // repeat persistent alerts every repeatSeconds until restored or resolved
      for (const alert of this.store.alerts) {
        if (alert.status === 'RESOLVED') continue;
        const last = new Date(alert.lastNotifiedAtUtc || alert.firstNotifiedAtUtc).getTime();
        if (now.getTime() - last >= alert.repeatSeconds * 1000) {
          alert.lastNotifiedAtUtc = now.toISOString();
          alert.notificationCount += 1;
          alert.lastNotified = true;
          alertsRepeated += 1;
          this.audit(undefined, 'CONNECTION_ALERT_REPEATED', 'FAILURE', {
            sourceEngineId: alert.sourceEngineId, destinationEngineId: alert.destinationEngineId,
            failureReason: alert.errorCode,
            detailsJson: JSON.stringify({ alertId: alert.alertId, connectionId: alert.connectionId, notificationCount: alert.notificationCount, repeatSeconds: alert.repeatSeconds }),
          });
        }
      }
      const dueConnections: ConnectionRecord[] = [];
      for (const connection of this.store.connections) {
        if (!connection.enabled || connection.status === 'DISABLED') continue;
        if (!connection.credential) {
          if (connection.authStatus !== 'NOT_CONFIGURED') connection.authStatus = 'NOT_CONFIGURED';
          if (connection.status !== 'DISCONNECTED') this.transition(connection, 'DISCONNECTED', 'Credential not configured');
          continue;
        }
        const lastHeartbeat = connection.lastHeartbeatAtUtc ? new Date(connection.lastHeartbeatAtUtc).getTime() : 0;
        const intervalMs = Math.max(1, connection.heartbeat.intervalSeconds) * 1000;
        const nextRetry = connection.nextRetryAtUtc ? new Date(connection.nextRetryAtUtc).getTime() : 0;
        const due = connection.status === 'FAILED'
          ? false
          : (nextRetry > 0 ? now.getTime() >= nextRetry : (!lastHeartbeat || now.getTime() - lastHeartbeat >= intervalMs));
        if (due) dueConnections.push(connection);
      }
      processed = dueConnections.length;
      const rawConcurrency = Number(process.env.CONNECTIVITY_MONITOR_CONCURRENCY || 4);
      const concurrency = Number.isFinite(rawConcurrency) && rawConcurrency > 0
        ? Math.min(16, Math.max(1, Math.trunc(rawConcurrency)))
        : 4;
      let nextIndex = 0;
      const probeConnection = async (connection: ConnectionRecord): Promise<void> => {
        if (connection.retryCount > 0 || connection.status === 'RECONNECTING' || connection.status === 'DEGRADED') {
          const hs = await this.sendHandshake(connection);
          if (!hs.ok) {
            this.recordFailureAndRetry(connection, hs.code, hs.message, 'MONITOR', now);
            return;
          }
        }
        const hb = await this.sendHeartbeat(connection);
        if (!hb.ok) {
          this.recordFailureAndRetry(connection, hb.code, hb.message, 'MONITOR', now);
        } else {
          if (connection.retryAttemptsExhausted) connection.retryAttemptsExhausted = false;
          connection.updatedAtUtc = now.toISOString();
        }
      };
      if (dueConnections.length > 0) {
        const workers = Array.from({ length: Math.min(concurrency, dueConnections.length) }, async () => {
          while (nextIndex < dueConnections.length) {
            const connection = dueConnections[nextIndex++];
            await probeConnection(connection);
          }
        });
        await Promise.all(workers);
      }
      try {
        this.store.save();
      } catch (error) {
        this.logger.error(`Connectivity monitor state save failed: ${(error as Error)?.message || error}`);
      }
      return { processed, alertsRepeated };
    } finally {
      this.monitorRunning = false;
    }
  }

  // ============================================================ DXCC engine information & live status (read-only)

  private dxccPollIntervalSeconds(): number {
    return Math.max(5, Math.min(300, Math.trunc(Number(process.env.DXCC_ENGINE_CONNECTIVITY_POLL_SECONDS || 15) || 15)));
  }

  private dxccStaleAfterSeconds(): number {
    return Math.max(10, Math.min(900, Math.trunc(Number(process.env.DXCC_ENGINE_CONNECTIVITY_STALE_SECONDS || 45) || 45)));
  }

  private findDxccConnection(): ConnectionRecord | null {
    return this.store.connections.find((c) => c.connectionId === 'conn-strategy-factory-dxcc')
      || this.store.connections.find((c) => c.adapter === 'dxcc')
      || null;
  }

  private resolveDxccReadCredential(connection: ConnectionRecord | null): {
    apiKey?: string; session?: { username: string; password: string };
    source?: string; from?: 'read' | 'env' | 'connection'; errorCode?: string; error?: string;
  } {
    if (!connection) return { errorCode: 'DXCC_CONNECTION_NOT_CONFIGURED', error: 'DXCC connection is not configured.' };
    if (connection.readCredential) {
      const secret = this.openConnectionReadSecret(connection);
      if (!secret) return { errorCode: 'DXCC_READ_CREDENTIAL_UNREADABLE', error: 'Stored DXCC read-only credential cannot be decrypted; import the read-only key again.' };
      const authMode = String(connection.readCredential.authMode || (connection.readCredential.username ? 'SESSION' : 'API_KEY')).toUpperCase();
      if (authMode === 'SESSION' || connection.readCredential.username) {
        const username = String(connection.readCredential.username || '').trim();
        if (!username) return { errorCode: 'DXCC_READ_USERNAME_MISSING', error: 'Stored DXCC read-only session credential has no username; import the username and password again.' };
        return { session: { username, password: secret }, source: `read-only session ${username} (${connection.readCredential.keyId})`, from: 'read' };
      }
      return { apiKey: secret, source: `read-only API key ${connection.readCredential.keyId}`, from: 'read' };
    }
    const envUser = String(process.env.DXCC_READ_ONLY_USERNAME || process.env.DXCC_READ_USERNAME || '').trim();
    const envPass = String(process.env.DXCC_READ_ONLY_PASSWORD || process.env.DXCC_READ_PASSWORD || '').trim();
    if (envUser && envPass) return { session: { username: envUser, password: envPass }, source: 'environment DXCC_READ_ONLY_USERNAME/PASSWORD', from: 'env' };
    const envKey = String(process.env.DXCC_READ_ONLY_API_KEY || process.env.DXCC_READ_API_KEY || process.env.DXCC_API_KEY || '').trim();
    if (envKey) return { apiKey: envKey, source: 'environment DXCC_READ_ONLY_API_KEY', from: 'env' };
    if (connection.credential) {
      const secret = this.openConnectionSecret(connection);
      if (secret) return { apiKey: secret, source: `connection credential ${connection.credential.keyId}`, from: 'connection' };
    }
    return {
      errorCode: 'DXCC_READ_CREDENTIAL_NOT_CONFIGURED',
      error: 'DXCC read-only credential is not configured. Import the DXCC read-only API key (x-api-key scope connectivity:read) or legacy read-only username/password on conn-strategy-factory-dxcc, or set DXCC_READ_ONLY_API_KEY / DXCC_READ_ONLY_USERNAME + DXCC_READ_ONLY_PASSWORD.',
    };
  }

  private touchDxccReadCredential(connection: ConnectionRecord | null, resolved: { from?: 'read' | 'env' | 'connection' }): void {
    if (!connection || resolved.from === 'env') return;
    const cred = resolved.from === 'read' ? connection.readCredential : connection.credential;
    if (!cred) return;
    cred.lastUsedAtUtc = new Date().toISOString();
    cred.useCount = (cred.useCount || 0) + 1;
  }

  getDxccEngineConnectivitySnapshot(): DxccEngineConnectivitySnapshot {
    const stored = this.store.dxccEngineConnectivity;
    if (stored) return stored;
    const connection = this.findDxccConnection();
    const baseUrl = (connection?.baseUrl || process.env.DXCC_BASE_URL || 'http://192.168.190.112:8080').replace(/\/+$/, '');
    const resolved = this.resolveDxccReadCredential(connection);
    const pollIntervalSeconds = this.dxccPollIntervalSeconds();
    const staleAfterSeconds = this.dxccStaleAfterSeconds();
    if (resolved.errorCode) {
      return createEmptyDxccSnapshot({
        baseUrl, now: new Date(), error: resolved.error, errorCode: resolved.errorCode,
        credentialConfigured: false, credentialSource: 'not-configured',
        pollIntervalSeconds, staleAfterSeconds, credentialNote: resolved.error,
      });
    }
    return createEmptyDxccSnapshot({
      baseUrl, now: new Date(), credentialConfigured: Boolean(resolved.apiKey || resolved.session), credentialSource: resolved.source,
      pollIntervalSeconds, staleAfterSeconds,
    });
  }

  getDxccEngine(engineId: string) {
    const snapshot = this.getDxccEngineConnectivitySnapshot();
    const key = String(engineId || '').trim().toLowerCase();
    const row = snapshot.engines.find((e) => {
      const values = [e.engineId, e.dxccIdentityKey, e.mappedEngineId].filter(Boolean).map((v) => String(v).toLowerCase());
      return values.includes(key) || values.some((v) => v.endsWith(`:${key}`));
    });
    if (!row) {
      throw new NotFoundException({ code: 'DXCC_ENGINE_NOT_FOUND', message: `No DXCC engine information row for '${engineId}'.` });
    }
    return {
      success: snapshot.success, source: snapshot.source, apiMode: snapshot.apiMode, schemaVersion: snapshot.schemaVersion,
      generatedAtUtc: snapshot.generatedAtUtc, dxccGeneratedAtUtc: snapshot.dxccGeneratedAtUtc,
      available: snapshot.available, stale: snapshot.stale, lastSuccessfulSyncUtc: snapshot.lastSuccessfulSyncUtc,
      error: snapshot.error, errorCode: snapshot.errorCode, engine: row,
    };
  }

  private async ensureDxccLegacySession(baseUrl: string, session: { username: string; password: string }, timeoutSeconds: number): Promise<{ ok: boolean; cookie?: string; code?: string; message?: string }> {
    if (this.dxccLegacySession
      && this.dxccLegacySession.baseUrl === baseUrl
      && this.dxccLegacySession.username === session.username
      && this.dxccLegacySession.expiresAtMs > Date.now() + 60_000) {
      return { ok: true, cookie: this.dxccLegacySession.cookie };
    }
    const loginPath = String(process.env.DXCC_READ_ONLY_LOGIN_PATH || '/api/auth/login');
    const loginUrl = `${baseUrl}${loginPath.startsWith('/') ? loginPath : `/${loginPath}`}`;
    const login = await this.fetchJson(loginUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ loginName: session.username, password: session.password }),
    }, timeoutSeconds);
    if (!login.ok) {
      if (login.status === 401 || login.status === 403) return { ok: false, code: 'DXCC_AUTH_REJECTED', message: `DXCC legacy read-only login failed (HTTP ${login.status}). Verify DXCC read-only username/password.` };
      if (login.status === null) return { ok: false, code: 'DXCC_UNREACHABLE', message: `DXCC legacy read-only login failed: ${login.error || 'timeout'}.` };
      return { ok: false, code: 'DXCC_AUTH_FAILED', message: `DXCC legacy read-only login failed (HTTP ${login.status}).` };
    }
    const cookieParts = (login.setCookies || [])
      .flatMap((c) => String(c || '').split(/,(?=\s*[A-Za-z0-9_\-]+=)/))
      .map((c) => c.split(';')[0].trim())
      .filter(Boolean);
    if (!cookieParts.length && login.headers?.['set-cookie']) {
      const raw = login.headers['set-cookie'].split(/,(?=\s*[A-Za-z0-9_\-]+=)/).map((c) => c.split(';')[0].trim()).filter(Boolean);
      cookieParts.push(...raw);
    }
    if (!cookieParts.length) {
      return { ok: false, code: 'DXCC_AUTH_NO_SESSION', message: 'DXCC legacy read-only login succeeded but no session cookie was returned.' };
    }
    const cookie = cookieParts.join('; ');
    let expiresAtMs = Date.now() + 8 * 3600_000;
    const expiresRaw = login.json?.expiresAt || login.json?.ExpiresAt;
    if (expiresRaw) {
      const parsed = new Date(expiresRaw).getTime();
      if (Number.isFinite(parsed) && parsed > Date.now()) expiresAtMs = parsed;
    }
    this.dxccLegacySession = { baseUrl, username: session.username, cookie, expiresAtMs };
    return { ok: true, cookie };
  }

  private async fetchDxccLegacyJson(
    baseUrl: string,
    pathValue: string,
    session: { username: string; password: string },
    timeoutSeconds: number,
  ): Promise<{ ok: boolean; json?: any; code?: string; message?: string }> {
    let lastError: { code: string; message: string } = { code: 'DXCC_LEGACY_FAILED', message: 'DXCC legacy read failed.' };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const auth = await this.ensureDxccLegacySession(baseUrl, session, timeoutSeconds);
      if (!auth.ok || !auth.cookie) return { ok: false, code: auth.code || 'DXCC_AUTH_FAILED', message: auth.message || 'DXCC legacy authentication failed.' };
      const url = `${baseUrl}${pathValue.startsWith('/') ? pathValue : `/${pathValue}`}`;
      const res = await this.fetchJson(url, { method: 'GET', headers: { Accept: 'application/json', Cookie: auth.cookie } }, timeoutSeconds);
      if ((res.status === 401 || res.status === 403) && attempt === 0) {
        this.dxccLegacySession = null;
        lastError = { code: 'DXCC_AUTH_REJECTED', message: `DXCC legacy read rejected the read-only session for ${pathValue.split('?')[0]} (HTTP ${res.status}).` };
        continue;
      }
      if (!res.ok) {
        const bodyError = res.json?.error;
        const bodyMessage = String((bodyError && typeof bodyError === 'object' ? bodyError.message : null) || res.json?.message || res.json?.Message || '').trim();
        if (res.status === 401 || res.status === 403) return { ok: false, code: 'DXCC_AUTH_REJECTED', message: `DXCC legacy read rejected the read-only session for ${pathValue.split('?')[0]} (HTTP ${res.status}).` };
        if (res.status === null) return { ok: false, code: 'DXCC_UNREACHABLE', message: `DXCC legacy read ${pathValue.split('?')[0]} unreachable: ${res.error || 'timeout'}.` };
        return { ok: false, code: `DXCC_LEGACY_HTTP_${res.status}`, message: bodyMessage || `DXCC legacy read ${pathValue.split('?')[0]} returned HTTP ${res.status}.` };
      }
      if (!res.json) return { ok: false, code: 'DXCC_INVALID_RESPONSE', message: `DXCC legacy read ${pathValue.split('?')[0]} returned an empty/unreadable response.` };
      return { ok: true, json: res.json };
    }
    return { ok: false, ...lastError };
  }

  private async fetchDxccLegacySnapshot(
    connection: ConnectionRecord,
    baseUrl: string,
    resolved: { session?: { username: string; password: string }; source?: string },
    opts: {
      previous: DxccEngineConnectivitySnapshot | null;
      started: Date;
      pollIntervalSeconds: number;
      staleAfterSeconds: number;
      apiMode: 'legacy' | 'legacy-fallback';
      warning?: string | null;
    },
  ): Promise<DxccEngineConnectivitySnapshot> {
    const timeoutSeconds = Math.max(3, Math.min(60, Number(process.env.DXCC_ENGINE_CONNECTIVITY_TIMEOUT_SECONDS || 12) || 12));
    const session = resolved.session;
    if (!session) {
      return markDxccSnapshotStale(opts.previous, {
        now: new Date(), error: 'DXCC legacy read-only username/password is not configured.',
        errorCode: 'DXCC_READ_CREDENTIAL_NOT_CONFIGURED',
        pollIntervalSeconds: opts.pollIntervalSeconds, staleAfterSeconds: opts.staleAfterSeconds,
        credentialConfigured: false, credentialSource: resolved.source || 'not-configured',
      });
    }
    const connectionsPath = connection.endpoints?.connections || '/api/connectivity/connections';
    const identitiesPath = connection.endpoints?.identities || '/api/connectivity/identities';
    const alertsBase = connection.endpoints?.alerts || '/api/alerts';
    const alertsSeparator = alertsBase.includes('?') ? '&' : '?';
    const alertsPath = `${alertsBase}${alertsSeparator}sourceType=connectivity&status=open&limit=200`;
    const alertsPromise: Promise<{ ok: boolean; json?: any; code?: string; message?: string }> = this.fetchDxccLegacyJson(baseUrl, alertsPath, session, timeoutSeconds)
      .catch((e) => ({ ok: false, code: 'DXCC_LEGACY_ALERTS_FAILED', message: e instanceof Error ? e.message : String(e) }));
    const [connectionsRes, identitiesRes, alertsRes] = await Promise.all([
      this.fetchDxccLegacyJson(baseUrl, connectionsPath, session, timeoutSeconds),
      this.fetchDxccLegacyJson(baseUrl, identitiesPath, session, timeoutSeconds),
      alertsPromise,
    ]);
    if (!connectionsRes.ok || !identitiesRes.ok) {
      const failure = !connectionsRes.ok ? connectionsRes : identitiesRes;
      return markDxccSnapshotStale(opts.previous, {
        now: new Date(), error: failure.message || 'DXCC legacy read failed.',
        errorCode: failure.code || 'DXCC_LEGACY_FAILED',
        pollIntervalSeconds: opts.pollIntervalSeconds, staleAfterSeconds: opts.staleAfterSeconds,
        credentialConfigured: true, credentialSource: resolved.source || null,
      });
    }
    return buildLegacyDxccSnapshot({
      baseUrl, now: new Date(), requestStarted: opts.started,
      connectionsDto: connectionsRes.json, identitiesDto: identitiesRes.json,
      alertsDto: alertsRes.ok && 'json' in alertsRes ? alertsRes.json : undefined,
      alertsError: alertsRes.ok ? null : (alertsRes.message || alertsRes.code || 'unavailable'),
      pollIntervalSeconds: opts.pollIntervalSeconds, staleAfterSeconds: opts.staleAfterSeconds,
      credentialConfigured: true, credentialSource: resolved.source || null,
      apiMode: opts.apiMode, warning: opts.warning || null,
    });
  }

  async refreshDxccEngineConnectivity(actor?: Actor, opts: { manual?: boolean } = {}): Promise<DxccEngineConnectivitySnapshot> {
    const previous = this.store.dxccEngineConnectivity;
    if (this.dxccRefreshRunning) return this.getDxccEngineConnectivitySnapshot();
    this.dxccRefreshRunning = true;
    const startedMs = Date.now();
    const started = new Date(startedMs);
    this.dxccLastAttemptMs = startedMs;
    const pollIntervalSeconds = this.dxccPollIntervalSeconds();
    const staleAfterSeconds = this.dxccStaleAfterSeconds();
    const connection = this.findDxccConnection();
    const baseUrl = (connection?.baseUrl || process.env.DXCC_BASE_URL || 'http://192.168.190.112:8080').replace(/\/+$/, '');
    const resolved = this.resolveDxccReadCredential(connection);
    const credentialConfigured = Boolean(resolved.apiKey || resolved.session);
    let snapshot: DxccEngineConnectivitySnapshot | null = null;
    try {
      if (!connection) {
        snapshot = markDxccSnapshotStale(previous, {
          now: new Date(), error: 'DXCC connection is not configured.', errorCode: 'DXCC_CONNECTION_NOT_CONFIGURED',
          pollIntervalSeconds, staleAfterSeconds, credentialConfigured: false, credentialSource: 'not-configured',
        });
      } else if (resolved.errorCode || (!resolved.apiKey && !resolved.session)) {
        snapshot = markDxccSnapshotStale(previous, {
          now: new Date(), error: resolved.error || 'DXCC read-only credential is not configured.',
          errorCode: resolved.errorCode || 'DXCC_READ_CREDENTIAL_NOT_CONFIGURED',
          pollIntervalSeconds, staleAfterSeconds, credentialConfigured: false, credentialSource: resolved.source || 'not-configured',
        });
      } else {
        const endpointRaw = connection.endpoints?.engines || process.env.DXCC_ENGINE_CONNECTIVITY_PATH || '/api/v1/engines/connectivity';
        const endpoint = endpointRaw.startsWith('/') ? endpointRaw : `/${endpointRaw}`;
        const timeoutSeconds = Math.max(3, Math.min(60, Number(process.env.DXCC_ENGINE_CONNECTIVITY_TIMEOUT_SECONDS || 12) || 12));
        let v1NotDeployed: { status: number | null; message: string } | null = null;
        if (resolved.apiKey) {
          const headers: Record<string, string> = { Accept: 'application/json', 'x-api-key': resolved.apiKey };
          if (previous?.etag) headers['If-None-Match'] = previous.etag;
          const res = await this.fetchJson(`${baseUrl}${endpoint}`, { method: 'GET', headers }, timeoutSeconds);
          const now = new Date();
          const body = res.json;
          if (res.status === 304 && previous) {
            snapshot = markDxccSnapshotNotModified(previous, now, started, {
              pollIntervalSeconds, staleAfterSeconds, credentialConfigured: true, credentialSource: resolved.source,
            });
            this.touchDxccReadCredential(connection, resolved);
          } else if (res.ok && body && (body.success === true || body.Success === true)) {
            const etag = res.headers?.etag || res.headers?.['etag'] || null;
            snapshot = buildV1DxccSnapshot(body, {
              baseUrl, now, requestStarted: started, pollIntervalSeconds, staleAfterSeconds,
              credentialConfigured: true, credentialSource: resolved.source, etag,
            });
            this.touchDxccReadCredential(connection, resolved);
          } else if (res.status === 404 || res.status === 405) {
            v1NotDeployed = {
              status: res.status,
              message: `DXCC consolidated API ${endpoint} returned HTTP ${res.status} and is not deployed on this DXCC host.`,
            };
          } else {
            const bodyError = body?.error;
            const dxccCode = String((bodyError && typeof bodyError === 'object' ? bodyError.code : bodyError) || body?.code || body?.Code || '').trim();
            const dxccMessage = String((bodyError && typeof bodyError === 'object' ? bodyError.message : null) || body?.message || body?.Message || '').trim();
            let code = 'DXCC_FETCH_FAILED';
            let message = dxccMessage || res.error || `DXCC engine connectivity request failed (HTTP ${res.status ?? 'n/a'}).`;
            if (res.status === 409) {
              code = 'DXCC_DEMO_MODE_ACTIVE';
              message = 'DXCC is operating in demo mode (DEMO_MODE_ACTIVE). Production engine connectivity refuses demo-mode data.';
            } else if (res.status === 429) {
              code = 'DXCC_RATE_LIMITED';
              message = dxccMessage || 'DXCC read-only rate limit reached; retry after the next poll interval.';
            } else if (res.status === 401 || res.status === 403) {
              code = 'DXCC_AUTH_REJECTED';
              message = `DXCC rejected the read-only x-api-key credential (HTTP ${res.status}). Verify the key has scope connectivity:read and is not expired.`;
            } else if (res.ok && (!body || body.success === false || body.Success === false)) {
              code = 'DXCC_API_ERROR';
              message = dxccMessage || 'DXCC consolidated API returned success=false.';
            } else if (res.status === null) {
              code = 'DXCC_UNREACHABLE';
              message = `DXCC engine connectivity API unreachable: ${res.error || 'timeout'}.`;
            } else if (dxccCode) {
              code = dxccCode.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
            }
            snapshot = markDxccSnapshotStale(previous, {
              now, error: message, errorCode: code, pollIntervalSeconds, staleAfterSeconds,
              credentialConfigured: true, credentialSource: resolved.source,
            });
          }
        }
        if (!snapshot) {
          if (resolved.session) {
            const useFallback = Boolean(resolved.apiKey && v1NotDeployed);
            const legacy = await this.fetchDxccLegacySnapshot(connection, baseUrl, resolved, {
              previous, started, pollIntervalSeconds, staleAfterSeconds,
              apiMode: useFallback ? 'legacy-fallback' : 'legacy',
              warning: useFallback
                ? `DXCC consolidated API ${endpoint} returned HTTP ${v1NotDeployed?.status} (DXCC_V1_NOT_DEPLOYED); using legacy DXCC read-only endpoints labelled legacy-fallback.`
                : null,
            });
            if (legacy.success) this.touchDxccReadCredential(connection, resolved);
            snapshot = legacy;
          } else if (v1NotDeployed) {
            snapshot = markDxccSnapshotStale(previous, {
              now: new Date(),
              error: `${v1NotDeployed.message} The DXCC consolidated v1 endpoint is not available and DXCC legacy read-only username/password is not configured. Import legacy read-only username/password on conn-strategy-factory-dxcc or set DXCC_READ_ONLY_USERNAME + DXCC_READ_ONLY_PASSWORD.`,
              errorCode: 'DXCC_V1_NOT_DEPLOYED',
              pollIntervalSeconds, staleAfterSeconds,
              credentialConfigured: true, credentialSource: resolved.source || null,
            });
          }
        }
      }
    } catch (error) {
      snapshot = markDxccSnapshotStale(previous, {
        now: new Date(), error: error instanceof Error ? `${error.name}: ${error.message}` : String(error), errorCode: 'DXCC_REFRESH_EXCEPTION',
        pollIntervalSeconds, staleAfterSeconds, credentialConfigured, credentialSource: resolved.source || null,
      });
    } finally {
      this.dxccRefreshRunning = false;
    }
    const finalSnapshot = snapshot || this.getDxccEngineConnectivitySnapshot();
    finalSnapshot.lastRefreshDurationMs = Math.max(0, Math.round((Date.now() - startedMs) * 10) / 10);
    this.store.setDxccEngineConnectivity(finalSnapshot);
    const auditState = `${finalSnapshot.success ? 'SUCCESS' : 'FAILURE'}:${finalSnapshot.errorCode || ''}:${finalSnapshot.available}:${finalSnapshot.stale}:${finalSnapshot.apiMode}`;
    if (opts.manual || this.dxccLastAuditState !== auditState) {
      this.audit(actor, 'DXCC_ENGINE_CONNECTIVITY_REFRESHED', finalSnapshot.success ? 'SUCCESS' : 'FAILURE', {
        sourceEngineId: 'strategy-factory', destinationEngineId: 'dxcc',
        failureReason: finalSnapshot.errorCode || null,
        detailsJson: JSON.stringify({
          engineCount: finalSnapshot.engines.length, available: finalSnapshot.available, stale: finalSnapshot.stale,
          apiMode: finalSnapshot.apiMode, legacyFallback: finalSnapshot.legacyFallback === true,
          summary: finalSnapshot.summary, credentialSource: finalSnapshot.credentialSource,
          error: finalSnapshot.error, manual: opts.manual === true,
        }),
      });
      this.dxccLastAuditState = auditState;
    }
    try {
      this.store.save();
    } catch (error) {
      this.logger.error(`DXCC engine connectivity state save failed: ${(error as Error)?.message || error}`);
    }
    return finalSnapshot;
  }

  async refreshDxccEngineConnectivityIfDue(): Promise<DxccEngineConnectivitySnapshot | null> {
    const connection = this.findDxccConnection();
    if (!connection) return null;
    // DXCC engine information/live status uses its own sealed read-only
    // credential and is decoupled from the optional heartbeat-framework worker:
    // disabling/stopping the heartbeat worker must not stop read-only DXCC data.
    const resolved = this.resolveDxccReadCredential(connection);
    if (!resolved.apiKey && !resolved.session) return null;
    const pollMs = this.dxccPollIntervalSeconds() * 1000;
    const storedAttemptMs = this.store.dxccEngineConnectivity?.lastAttemptUtc
      ? new Date(this.store.dxccEngineConnectivity.lastAttemptUtc).getTime()
      : 0;
    const lastAttempt = Math.max(this.dxccLastAttemptMs || 0, Number.isFinite(storedAttemptMs) ? storedAttemptMs : 0);
    if (lastAttempt > 0 && Date.now() - lastAttempt < pollMs) return this.getDxccEngineConnectivitySnapshot();
    return this.refreshDxccEngineConnectivity(undefined, { manual: false });
  }

  // ============================================================ Dashboard overview

  getOverview(filters: Record<string, string | undefined> = {}) {
    const now = new Date();
    const identities = this.store.identities;
    const screeners = this.store.screeners;
    const connections = this.store.connections.filter((c) => {
      if (filters.engine && c.sourceEngineId !== filters.engine && c.destinationEngineId !== filters.engine) return false;
      if (filters.status && c.status !== filters.status.toUpperCase()) return false;
      if (filters.from && c.updatedAtUtc < filters.from) return false;
      if (filters.to && c.updatedAtUtc > filters.to) return false;
      return true;
    });
    const connected = connections.filter((c) => c.status === 'ACTIVE');
    const disconnected = connections.filter((c) => ['DISCONNECTED', 'DISABLED'].includes(c.status));
    const degraded = connections.filter((c) => ['DEGRADED', 'RECONNECTING', 'CONNECTING', 'AUTHENTICATING', 'HANDSHAKE_PENDING'].includes(c.status));
    const failed = connections.filter((c) => c.status === 'FAILED');
    const allKeys = [...this.store.keys, ...this.store.screenerKeys];
    const keyStatuses = allKeys.map((k) => this.computeKeyStatus(k, now));
    const expiredKeys = keyStatuses.filter((s) => s === 'EXPIRED' || s === 'REVOKED').length;
    const expiringSoon = allKeys.filter((k) => {
      const status = this.computeKeyStatus(k, now);
      if (!this.keyUsable(status) || !k.expiresAtUtc) return false;
      const diff = new Date(k.expiresAtUtc).getTime() - now.getTime();
      return diff > 0 && diff <= 7 * 86400_000;
    }).map((k) => this.toKeyView(k));
    const latencies = connections.filter((c) => c.status === 'ACTIVE' && c.lastLatencyMs !== null && c.lastLatencyMs !== undefined).map((c) => Number(c.lastLatencyMs));
    const authFailures = this.store.audit.filter((a) => a.result === 'FAILURE' && /AUTH|SIGNATURE|KEY|HANDSHAKE|SCOPE|REPLAY/.test(a.operation + ' ' + (a.failureReason || ''))).length;
    const openAlerts = this.store.alerts.filter((a) => a.status !== 'RESOLVED');
    const strategies = this.store.screenerStrategies.filter((s) => {
      if (filters.screener && s.screenerId !== filters.screener.toUpperCase()) return false;
      if (filters.strategy && s.strategyId !== filters.strategy) return false;
      if (filters.user && s.ownerUserId !== filters.user) return false;
      if (filters.client && s.clientId !== filters.client) return false;
      return true;
    });
    const filteredScreeners = screeners.filter((s) => {
      if (filters.screener && s.screenerId !== filters.screener.toUpperCase()) return false;
      if (filters.user && s.ownerUserId !== filters.user) return false;
      if (filters.client && s.clientId !== filters.client) return false;
      return true;
    }).map((s) => this.screenerView(s));
    const filteredEvents = this.store.screenerEvents.filter((e) => {
      if (filters.screener && e.screenerId !== filters.screener.toUpperCase()) return false;
      if (filters.strategy && e.strategyId !== filters.strategy) return false;
      if (filters.user && e.ownerUserId !== filters.user) return false;
      if (filters.client && e.clientId !== filters.client) return false;
      return true;
    });
    const totalDowntimeSeconds = this.store.connections.reduce((sum, c) => sum + (c.totalDowntimeSeconds || 0), 0);
    const series = {
      uptime: connections.map((c) => ({ connectionId: c.connectionId, status: c.status, uptimeSeconds: c.status === 'ACTIVE' && c.connectedSinceUtc ? Math.max(0, Math.round((now.getTime() - new Date(c.connectedSinceUtc).getTime()) / 1000)) : 0 })),
      failures: this.store.alerts.map((a) => ({ atUtc: a.failureTimestampUtc, connectionId: a.connectionId, code: a.errorCode, resolvedAtUtc: a.resolvedAtUtc || null })),
      latency: this.store.heartbeatHistory.slice(-200),
      heartbeatHistory: this.store.heartbeatHistory.slice(-200),
      authFailures: this.store.audit.filter((a) => a.result === 'FAILURE' && /AUTH|SIGNATURE|KEY|HANDSHAKE/.test(a.operation)).slice(-100).map((a) => ({ atUtc: a.timestampUtc, operation: a.operation, reason: a.failureReason, identity: a.identity || a.screenerId })),
      recovery: this.store.alerts.filter((a) => a.status === 'RESOLVED').map((a) => ({ alertId: a.alertId, connectionId: a.connectionId, recoveredAtUtc: a.resolvedAtUtc, downtimeSeconds: a.downtimeSeconds, retries: a.totalRetriesAtResolution })),
    };
    const dxccSnapshot = this.getDxccEngineConnectivitySnapshot();
    const overallStatus = failed.length > 0 ? 'FAILED' : degraded.length > 0 ? 'DEGRADED' : disconnected.length === connections.length && connections.length > 0 ? 'DISCONNECTED' : 'HEALTHY';
    return {
      generatedAtUtc: now.toISOString(),
      overallStatus,
      boundary: STRATEGY_FACTORY_CONNECTIVITY_BOUNDARY,
      totals: {
        registeredEngines: identities.filter((i) => i.kind === 'ENGINE' || i.kind === 'APPLICATION').length,
        registeredIdentities: identities.length,
        registeredScreeners: filteredScreeners.length,
        registeredStrategies: filteredStrategiesUnique(this.store, strategies),
        configuredConnections: connections.length,
        activeConnections: connected.length,
        disconnectedConnections: disconnected.length,
        degradedConnections: degraded.length,
        failedConnections: failed.length,
        expiredApiKeys: expiredKeys,
        expiringApiKeys: expiringSoon.length,
        authenticationFailures: authFailures,
        averageLatencyMs: latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : null,
        totalDowntimeSeconds,
        pendingAlerts: openAlerts.length,
        activeScreenerKeys: [...this.store.screenerKeys].filter((k) => this.keyUsable(this.computeKeyStatus(k, now))).length,
        totalScreenerEvents: filteredEvents.length,
        dxccAvailable: dxccSnapshot.available ? 1 : 0,
        dxccEnginesTotal: dxccSnapshot.summary.totalEngines,
        dxccEnginesLive: dxccSnapshot.summary.live,
        dxccEnginesDegraded: dxccSnapshot.summary.degraded,
        dxccEnginesStale: dxccSnapshot.summary.stale,
        dxccActiveAlerts: dxccSnapshot.summary.activeAlerts,
      },
      dxccEngineConnectivity: dxccSnapshot,
      connections: connections.map((c) => this.connectionView(c)),
      screeners: filteredScreeners,
      strategies,
      recentEvents: filteredEvents.slice().sort((a, b) => b.receivedAtUtc.localeCompare(a.receivedAtUtc)).slice(0, 100),
      alerts: openAlerts,
      resolvedAlerts: this.store.alerts.filter((a) => a.status === 'RESOLVED').slice(-50).reverse(),
      expiringApiKeys: expiringSoon,
      identities: identities.map((i) => ({ identityId: i.identityId, name: i.name, kind: i.kind, active: i.active, ownerUserId: i.ownerUserId, clientId: i.clientId, updatedAtUtc: i.updatedAtUtc || i.createdAtUtc, verification: this.store.verifications[i.identityId] || null })),
      series,
      filters: {
        engine: filters.engine || null, screener: filters.screener || null, strategy: filters.strategy || null,
        user: filters.user || null, client: filters.client || null, status: filters.status || null,
        from: filters.from || null, to: filters.to || null,
      },
    };
  }

  recentAudit(limit = 300) {
    return this.store.audit.slice(-Math.max(1, Math.min(2000, limit))).reverse();
  }

  private audit(actor: Actor | undefined, operation: string, result: 'SUCCESS' | 'FAILURE' | 'DENIED', extra: Record<string, any> = {}): void {
    this.store.appendAudit({
      actor: actor?.email || actor?.name || 'system',
      actorRole: actor?.role,
      operation,
      result,
      identity: extra.identity,
      ownerUserId: extra.ownerUserId,
      clientId: extra.clientId,
      sourceEngineId: extra.sourceEngineId,
      destinationEngineId: extra.destinationEngineId,
      screenerId: extra.screenerId,
      strategyId: extra.strategyId,
      keyId: extra.keyId,
      failureReason: extra.failureReason || null,
      detailsJson: extra.detailsJson,
    });
  }
}

function filteredStrategiesUnique(store: ConnectivityStore, filtered: ScreenerStrategyRecord[]) {
  return new Set(filtered.map((s) => s.strategyId)).size;
}

class ConnectivityHttpExceptionBadRequest extends ConnectivityHttpError {
  constructor(code: string, message: string) {
    super(400, code, message);
  }
}

function safeParseJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return text; }
}
