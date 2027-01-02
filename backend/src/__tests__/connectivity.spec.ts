import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as http from 'http';
import { CredentialVaultService } from '../modules/external-source/credential-vault.service';
import { ConnectivityStore } from '../modules/connectivity/connectivity.store';
import { ConnectivityService, ConnectivityHttpError } from '../modules/connectivity/connectivity.service';
import { ConnectivityDocumentationService } from '../modules/connectivity/connectivity-documentation.service';
import {
  CONNECTIVITY_HEADERS,
  CONNECTIVITY_PATHS,
  CONNECTIVITY_SCOPES,
  DEFAULT_HEARTBEAT_POLICY,
} from '../modules/connectivity/connectivity.types';
import {
  buildEngineCanonical,
  buildHandshakeResponseCanonical,
  buildKuberAlphaHeaders,
  buildScreenerCanonical,
  newNonce,
  signCanonical,
  unixSeconds,
  verifyCanonicalSignature,
} from '../modules/connectivity/connectivity-crypto';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'connectivity-test-jwt-secret';
process.env.NODE_ENV = 'test';

const ACTOR = { id: 'admin-1', role: 'admin', email: 'admin@test.local' };
const TRADER = { id: 'trader-1', role: 'trader', email: 'trader@test.local' };

interface MockDb {
  users: any[];
  strategies: any[];
  versions: any[];
  idempotencyRecords: Map<string, any>;
  prisma: any;
}

function createMockPrisma(users: any[]): MockDb {
  const db: MockDb = {
    users: users.map((u) => ({ ...u })),
    strategies: [],
    versions: [],
    idempotencyRecords: new Map(),
    prisma: null,
  };
  const buildLegs = (legs: any[]) => (legs || []).map((l, i) => ({ ...l, id: l.id || `leg-${i + 1}`, legNumber: l.legNumber ?? i + 1 }));
  const createStrategy = async (data: any) => {
    const row: any = { ...data, id: data.id || `strategy-${db.strategies.length + 1}`, createdAt: new Date(), updatedAt: new Date() };
    const legs = data.legs?.create ? buildLegs(data.legs.create) : [];
    delete row.legs;
    row.legs = legs;
    if (row.provenance) {
      row.provenance = { ...row.provenance, strategyId: row.id };
    }
    db.strategies.push(row);
    return row;
  };
  const prisma: any = {
    user: {
      findUnique: async ({ where }: any) => db.users.find((u) => u.id === where.id) || null,
      update: async ({ where, data }: any) => {
        const u = db.users.find((x) => x.id === where.id);
        if (!u) return null;
        Object.assign(u, data);
        return u;
      },
    },
    strategy: {
      findUnique: async ({ where }: any) => db.strategies.find((s) => s.id === where.id) || null,
      update: async ({ where, data }: any) => {
        const s = db.strategies.find((x) => x.id === where.id);
        if (!s) return null;
        Object.assign(s, data);
        return s;
      },
      create: async ({ data }: any) => createStrategy(data),
    },
    strategyVersion: {
      create: async ({ data }: any) => {
        db.versions.push(data);
        return data;
      },
    },
    idempotencyRecord: {
      create: async ({ data }: any) => {
        const key = `${data.scope}|${data.key}`;
        if (db.idempotencyRecords.has(key)) {
          const err: any = new Error('Unique constraint failed on IdempotencyRecord(scope,key)');
          err.code = 'P2002';
          throw err;
        }
        db.idempotencyRecords.set(key, data);
        return data;
      },
    },
    $transaction: async (fn: any) => (typeof fn === 'function' ? fn(prisma) : Promise.all(fn)),
  };
  db.prisma = prisma;
  return db;
}

let tempDir: string;
let store: ConnectivityStore;
let db: MockDb;
let syncMock: any;
let integrationMock: any;
let service: ConnectivityService;
let docs: ConnectivityDocumentationService;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-connectivity-'));
  process.env.CONNECTIVITY_DATA_DIR = tempDir;
  process.env.CONNECTIVITY_MONITOR_DISABLED = 'true';
  store = new ConnectivityStore(new CredentialVaultService());
  db = createMockPrisma([
    { id: 'trader-1', email: 'trader@test.local', name: 'Trader', username: 'trader', role: 'trader', isActive: true, clientId: 'CLIENT-TRADER' },
    { id: 'trader-2', email: 'trader2@test.local', name: 'Trader Two', username: 'trader2', role: 'trader', isActive: true, clientId: 'CLIENT-TWO' },
  ]);
  syncMock = { enqueueStrategy: vi.fn().mockResolvedValue({ id: 'outbox-1' }) };
  integrationMock = null;
  service = new ConnectivityService(store, db.prisma, syncMock, integrationMock);
  docs = new ConnectivityDocumentationService(store);
});

afterEach(async () => {
  try { service?.onModuleDestroy(); } catch { /* ignore */ }
  try { await (store as any)?.flush?.(); } catch { /* ignore */ }
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

function engineHeaders(engineId: string, keyId: string, secret: string, method: string, pathValue: string, body: string, opts: { timestamp?: string; nonce?: string } = {}) {
  const timestamp = opts.timestamp || unixSeconds();
  const nonce = opts.nonce || newNonce();
  const canonical = buildEngineCanonical(method, pathValue, body, engineId, keyId, timestamp, nonce);
  const signature = signCanonical(canonical, secret);
  const headers = buildKuberAlphaHeaders(engineId, keyId, timestamp, nonce, signature);
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  return { headers: lower, timestamp, nonce, signature };
}

function screenerHeaders(screenerId: string, keyId: string, strategyId: string, secret: string, method: string, pathValue: string, body: string, opts: { timestamp?: string; nonce?: string } = {}) {
  const timestamp = opts.timestamp || unixSeconds();
  const nonce = opts.nonce || newNonce();
  const canonical = buildScreenerCanonical(method, pathValue, body, screenerId, keyId, strategyId, timestamp, nonce);
  const signature = signCanonical(canonical, secret);
  return {
    'x-ai-screener-id': screenerId,
    'x-ai-key-id': keyId,
    'x-ai-strategy-id': strategyId,
    'x-ai-timestamp': timestamp,
    'x-ai-nonce': nonce,
    'x-ai-signature': signature,
  };
}

interface FakeServer {
  baseUrl: string;
  close: () => Promise<void>;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }>;
  handler: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void | Promise<void>;
}

async function startFakeServer(): Promise<FakeServer> {
  const requests: FakeServer['requests'] = [];
  const state: FakeServer = {
    baseUrl: '',
    close: async () => undefined,
    requests,
    handler: (_req, res) => { res.statusCode = 404; res.end('{}'); },
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString('utf8'); });
    req.on('end', async () => {
      requests.push({ method: req.method || '', url: req.url || '', headers: req.headers, body });
      try { await state.handler(req, res, body); } catch (error) {
        res.statusCode = 500; res.end(JSON.stringify({ error: String(error) }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr: any = server.address();
  state.baseUrl = `http://127.0.0.1:${addr.port}`;
  state.close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  return state;
}

function jsonResponse(res: http.ServerResponse, status: number, payload: any) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

describe('Algo IQ Universal Engine Connectivity & Security — Strategy Factory', () => {
  describe('API key generation, status, rotation, revocation and secret hygiene', () => {
    it('generates keys, masks listing, tests, rotates with grace, disables/enables and revokes immediately', () => {
      const created = service.createEngineKey('ganesh', { label: 'primary', validityDays: 30 }, ACTOR);
      expect(created.secret).toMatch(/^[A-Za-z0-9_-]{40,}$/);
      expect(created.key.keyId).toMatch(/^ek_[a-f0-9]{32}$/);
      expect(created.key.status).toBe('ACTIVE');
      expect(created.key.maskedKey).not.toContain(created.secret);
      expect(created.connectionConfig.keyId).toBe(created.key.keyId);
      expect(JSON.stringify(created.connectionConfig)).not.toContain(created.secret);

      const listed = service.listKeys('ganesh');
      expect(listed).toHaveLength(1);
      expect(JSON.stringify(listed)).not.toContain(created.secret);
      expect(JSON.stringify(listed)).not.toContain('encryptedSecret');

      const tested = service.testKey(created.key.keyId, ACTOR);
      expect(tested.ok).toBe(true);
      expect(tested.decryptOk).toBe(true);

      const rotated = service.rotateKey(created.key.keyId, { graceSeconds: 60 }, ACTOR);
      expect(rotated.secret).not.toBe(created.secret);
      expect(rotated.key.status).toBe('ACTIVE');
      expect(rotated.previousKey?.status).toBe('GRACE');
      expect(service.listKeys('ganesh')).toHaveLength(2);

      const disabled = service.disableKey(rotated.key.keyId, ACTOR);
      expect(disabled.key.status).toBe('DISABLED');
      const enabled = service.enableKey(rotated.key.keyId, ACTOR);
      expect(enabled.key.status).toBe('ACTIVE');

      const revoked = service.revokeKey(rotated.key.keyId, { reason: 'compromised' }, ACTOR);
      expect(revoked.key.status).toBe('REVOKED');
      expect(service.testKey(rotated.key.keyId, ACTOR).ok).toBe(false);
      expect(() => service.rotateKey(rotated.key.keyId, {}, ACTOR)).toThrow();
      // Previous key remains usable until grace expires
      expect(service.testKey(created.key.keyId, ACTOR).ok).toBe(true);
    });

    it('rejects expired credentials and reports expiry warnings', () => {
      const past = new Date(Date.now() - 60_000).toISOString();
      const expired = service.createEngineKey('surya', { label: 'old', expiresAtUtc: past }, ACTOR);
      expect(expired.key.status).toBe('EXPIRED');
      expect(expired.key.usable).toBe(false);
      expect(service.testKey(expired.key.keyId, ACTOR).ok).toBe(false);
      const soon = new Date(Date.now() + 2 * 86400_000).toISOString();
      const expiring = service.createEngineKey('surya', { label: 'soon', expiresAtUtc: soon }, ACTOR);
      expect(expiring.key.expiryWarning).toMatch(/^EXPIRES_SOON:/);
      const overview = service.getOverview();
      expect(overview.expiringApiKeys.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Signed engine handshake, heartbeat and replay protection', () => {
    it('verifies handshake, returns signed response, rejects replay/wrong signature/expired timestamp/revoked key', async () => {
      const created = service.createEngineKey('ganesh', { label: 'handshake' }, ACTOR);
      const body = JSON.stringify({ type: 'hello' });
      const signed = engineHeaders('ganesh', created.key.keyId, created.secret, 'POST', CONNECTIVITY_PATHS.HANDSHAKE, body);
      const verification = await service.verifyEngineRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.HANDSHAKE, rawBody: Buffer.from(body), headers: signed.headers,
        requiredScope: CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE,
      });
      expect(verification.engineId).toBe('ganesh');
      const response = service.inboundHandshakeResponse(verification, signed.nonce);
      const expectedServerSig = signCanonical(
        buildHandshakeResponseCanonical('ganesh', created.key.keyId, response.serverTimestamp, signed.nonce),
        created.secret,
      );
      expect(response.serverSignature).toBe(expectedServerSig);
      expect(verifyCanonicalSignature(
        buildHandshakeResponseCanonical('ganesh', created.key.keyId, response.serverTimestamp, signed.nonce),
        response.serverSignature, created.secret,
      )).toBe(true);

      // replay same nonce
      await expect(service.verifyEngineRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.HANDSHAKE, rawBody: Buffer.from(body), headers: signed.headers,
        requiredScope: CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE,
      })).rejects.toMatchObject({ code: 'HANDSHAKE_REPLAY' });

      // wrong signature
      const bad = engineHeaders('ganesh', created.key.keyId, 'wrong-secret', 'POST', CONNECTIVITY_PATHS.HANDSHAKE, body);
      await expect(service.verifyEngineRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.HANDSHAKE, rawBody: Buffer.from(body), headers: bad.headers,
        requiredScope: CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE,
      })).rejects.toMatchObject({ code: 'HANDSHAKE_SIGNATURE_MISMATCH' });

      // expired timestamp
      const old = engineHeaders('ganesh', created.key.keyId, created.secret, 'POST', CONNECTIVITY_PATHS.HANDSHAKE, body, {
        timestamp: String(Math.floor(Date.now() / 1000) - 3600),
      });
      await expect(service.verifyEngineRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.HANDSHAKE, rawBody: Buffer.from(body), headers: old.headers,
        requiredScope: CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE,
      })).rejects.toMatchObject({ code: 'HANDSHAKE_TIMESTAMP_EXPIRED' });

      // revoked key rejected
      const second = service.createEngineKey('ganesh', { label: 'revoked' }, ACTOR);
      service.revokeKey(second.key.keyId, { reason: 'test' }, ACTOR);
      const revokedSigned = engineHeaders('ganesh', second.key.keyId, second.secret, 'POST', CONNECTIVITY_PATHS.HEARTBEAT, body);
      await expect(service.verifyEngineRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.HEARTBEAT, rawBody: Buffer.from(body), headers: revokedSigned.headers,
        requiredScope: CONNECTIVITY_SCOPES.ENGINE_HEARTBEAT,
      })).rejects.toMatchObject({ code: 'KEY_REVOKED' });

      // heartbeat accepted + key use recorded
      const hbBody = JSON.stringify({ type: 'heartbeat', sequence: 1 });
      const hb = engineHeaders('ganesh', created.key.keyId, created.secret, 'POST', CONNECTIVITY_PATHS.HEARTBEAT, hbBody);
      const hbVerification = await service.verifyEngineRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.HEARTBEAT, rawBody: Buffer.from(hbBody), headers: hb.headers,
        requiredScope: CONNECTIVITY_SCOPES.ENGINE_HEARTBEAT,
      });
      const accepted = service.inboundHeartbeatAccepted(hbVerification, { connectionId: 'missing', sequence: 1 });
      expect(accepted.verified).toBe(true);
      expect(accepted.accepted).toBe(true);
      expect(service.listKeys('ganesh').find((k) => k.keyId === created.key.keyId)?.useCount).toBeGreaterThanOrEqual(2);
    });

    it('rejects heartbeat spoofing for another engine or disabled connection', async () => {
      service.createConnection({
        connectionId: 'conn-heartbeat-owner',
        name: 'Heartbeat ownership test',
        sourceEngineId: 'ganesh',
        destinationEngineId: 'surya',
        adapter: 'generic',
      }, ACTOR);
      const ganeshKey = service.createEngineKey('ganesh', { label: 'hb-ganesh' }, ACTOR);
      const attackerKey = service.createEngineKey('dxcc', { label: 'hb-attacker' }, ACTOR);
      const signHeartbeat = async (engineId: string, key: { keyId: string }, secret: string, bodyObj: Record<string, any>) => {
        const body = JSON.stringify(bodyObj);
        const hb = engineHeaders(engineId, key.keyId, secret, 'POST', CONNECTIVITY_PATHS.HEARTBEAT, body);
        return service.verifyEngineRequest({
          method: 'POST', path: CONNECTIVITY_PATHS.HEARTBEAT, rawBody: Buffer.from(body), headers: hb.headers,
          requiredScope: CONNECTIVITY_SCOPES.ENGINE_HEARTBEAT,
        });
      };

      const ganeshVerification = await signHeartbeat('ganesh', ganeshKey.key, ganeshKey.secret, { type: 'heartbeat', connectionId: 'conn-heartbeat-owner', sequence: 1 });
      const accepted = service.inboundHeartbeatAccepted(ganeshVerification, { connectionId: 'conn-heartbeat-owner', sequence: 1 });
      expect(accepted.connectionId).toBe('conn-heartbeat-owner');
      expect(service.listConnections().find((c) => c.connectionId === 'conn-heartbeat-owner')?.status).toBe('ACTIVE');

      const spoofedVerification = await signHeartbeat('dxcc', attackerKey.key, attackerKey.secret, { type: 'heartbeat', connectionId: 'conn-heartbeat-owner', sequence: 2 });
      expect(() => service.inboundHeartbeatAccepted(spoofedVerification, { connectionId: 'conn-heartbeat-owner', sequence: 2 }))
        .toThrowError(/not a participant/);

      // Disabled connections cannot be revived by inbound heartbeats.
      service.updateConnection('conn-heartbeat-owner', { enabled: false }, ACTOR);
      const disabledVerification = await signHeartbeat('ganesh', ganeshKey.key, ganeshKey.secret, { type: 'heartbeat', connectionId: 'conn-heartbeat-owner', sequence: 3 });
      expect(() => service.inboundHeartbeatAccepted(disabledVerification, { connectionId: 'conn-heartbeat-owner', sequence: 3 }))
        .toThrowError(/disabled connection/i);
    });

    it('rejects invalid credential expiry dates with a 400 instead of a 500', () => {
      expect(() => service.importConnectionCredential(
        'conn-strategy-factory-dxcc',
        { keyId: 'bad-expiry', secret: 'super-secret-value-1234', expiresAtUtc: 'not-a-date' },
        ACTOR,
      )).toThrowError(/valid ISO date/);
    });
  });

  describe('Screener Master API keys, N strategies, signed alerts and provenance', () => {
    it('supports one screener with N authorised strategies and signed alerts with duplicate prevention', async () => {
      const created = await service.createScreener({
        screenerId: 'SCN001', name: 'Alpha Screener', ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER',
      }, ACTOR);
      expect(created.screener.screenerId).toBe('SCN001');
      expect(created.createdKey.key.keyId).toMatch(/^sk_/);
      expect(created.createdKey.secret).toBeTruthy();
      const keyId = created.createdKey.key.keyId;
      const secret = created.createdKey.secret;

      const strategyA = await service.registerScreenerStrategy('SCN001', {
        strategyName: 'NIFTY_STRADDLE', config: { family: 'SHORT_STRADDLE', legs: [{ action: 'SELL', side: 'CE' }, { action: 'SELL', side: 'PE' }] },
      }, TRADER);
      const strategyB = await service.registerScreenerStrategy('SCN001', {
        strategyName: 'BANKNIFTY_HEDGE', config: { family: 'CUSTOM' },
      }, TRADER);
      expect(strategyA.strategyId).not.toBe(strategyB.strategyId);
      expect(strategyA.screenerId).toBe('SCN001');
      expect(strategyA.lifecycleStatus).toBe('REGISTERED_INACTIVE');
      expect(strategyA.provenanceHash).toMatch(/^[a-f0-9]{64}$/);
      expect(db.strategies).toHaveLength(2);
      expect(db.strategies[0].provenance).toMatchObject({
        screenerId: 'SCN001', parentKeyId: keyId, ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER',
      });
      expect(syncMock.enqueueStrategy).toHaveBeenCalledTimes(2);

      // signed alert accepted (required identity fields + signature verified)
      const alertBody = JSON.stringify({
        eventId: 'evt-0001', eventType: 'SIGNAL', strategyId: strategyA.strategyId, strategyName: 'NIFTY_STRADDLE',
        ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER', protocolVersion: 'v1', severity: 'INFO',
        message: 'Breakout entry', signal: { price: 25650, action: 'ENTRY' },
      });
      const headers = screenerHeaders('SCN001', keyId, strategyA.strategyId, secret, 'POST', CONNECTIVITY_PATHS.SCREENER_ALERT, alertBody);
      const ctx = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, rawBody: Buffer.from(alertBody), headers,
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
      });
      const accepted = await service.acceptScreenerAlert(ctx, JSON.parse(alertBody), 'payload-hash');
      expect(accepted.duplicate).toBe(false);
      expect(accepted.event).toMatchObject({
        eventId: 'evt-0001', screenerId: 'SCN001', keyId, strategyId: strategyA.strategyId,
        strategyName: 'NIFTY_STRADDLE', ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER',
        eventType: 'SIGNAL', protocolVersion: 'v1', signatureVerified: true,
      });
      // duplicate event id idempotent
      const duplicate = await service.acceptScreenerAlert(ctx, JSON.parse(alertBody), 'payload-hash');
      expect(duplicate.duplicate).toBe(true);
      expect(service.listScreenerEvents('SCN001')).toHaveLength(1);

      // second strategy under same master key accepted
      const alert2Body = JSON.stringify({ eventId: 'evt-0002', strategyId: strategyB.strategyId, signal: { price: 1 } });
      const ctx2 = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, rawBody: Buffer.from(alert2Body),
        headers: screenerHeaders('SCN001', keyId, strategyB.strategyId, secret, 'POST', CONNECTIVITY_PATHS.SCREENER_ALERT, alert2Body),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
      });
      expect(ctx2.strategyId).toBe(strategyB.strategyId);

      // unknown strategy rejected
      await expect(service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, rawBody: Buffer.from(alertBody),
        headers: screenerHeaders('SCN001', keyId, 'not-registered', secret, 'POST', CONNECTIVITY_PATHS.SCREENER_ALERT, alertBody),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
      }).then((c) => service.acceptScreenerAlert(c, { ...JSON.parse(alertBody), strategyId: 'not-registered' }, 'h'))).rejects.toMatchObject({ code: 'STRATEGY_NOT_AUTHORIZED' });

      // owner mismatch rejected
      const mismatchBody = JSON.stringify({ eventId: 'evt-0003', strategyId: strategyA.strategyId, ownerUserId: 'trader-2' });
      const ctx3 = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, rawBody: Buffer.from(mismatchBody),
        headers: screenerHeaders('SCN001', keyId, strategyA.strategyId, secret, 'POST', CONNECTIVITY_PATHS.SCREENER_ALERT, mismatchBody),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
      });
      await expect(service.acceptScreenerAlert(ctx3, JSON.parse(mismatchBody), 'h')).rejects.toMatchObject({ code: 'OWNER_MISMATCH' });

      // rotated key + revocation
      const rotated = service.rotateScreenerKey('SCN001', keyId, { graceSeconds: 30 }, ACTOR);
      expect(rotated.previousKey?.status).toBe('GRACE');
      service.revokeScreenerKey('SCN001', rotated.key.keyId, { reason: 'test' }, ACTOR);
      await expect(service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, rawBody: Buffer.from(alertBody),
        headers: screenerHeaders('SCN001', rotated.key.keyId, strategyA.strategyId, rotated.secret, 'POST', CONNECTIVITY_PATHS.SCREENER_ALERT, alertBody),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
      })).rejects.toMatchObject({ code: 'KEY_REVOKED' });
    });

    it('real-time signed Screener strategy creation preserves provenance and prevents duplicate event/owner/client tampering', async () => {
      const created = await service.createScreener({
        screenerId: 'SCN002', name: 'Realtime Screener', ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER',
      }, ACTOR);
      const keyId = created.createdKey.key.keyId;
      const secret = created.createdKey.secret;
      const body = JSON.stringify({
        strategyName: 'FINNIFTY_BREAKOUT', eventId: 'create-0001',
        config: { family: 'CUSTOM', description: 'Screener generated realtime', legs: [{ action: 'BUY', side: 'CE', strikeMethod: 'ATM' }] },
      });
      const headers = screenerHeaders('SCN002', keyId, 'new-strategy-request-1', secret, 'POST', CONNECTIVITY_PATHS.SCREENER_STRATEGY, body);
      const ctx = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_STRATEGY, rawBody: Buffer.from(body), headers,
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE,
      });
      const record = await service.registerStrategyFromSignedRequest(ctx, JSON.parse(body), Buffer.from(body));
      expect(record).toMatchObject({
        screenerId: 'SCN002', parentKeyId: keyId, strategyName: 'FINNIFTY_BREAKOUT',
        ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER', lifecycleStatus: 'REGISTERED_INACTIVE',
      });
      expect(record.provenanceHash).toMatch(/^[a-f0-9]{64}$/);
      expect(db.strategies).toHaveLength(1);
      expect(db.strategies[0]).toMatchObject({
        name: 'FINNIFTY_BREAKOUT', status: 'DRAFT', creationMode: 'EXTERNAL_SOURCE', ownerId: 'trader-1',
      });
      expect(db.strategies[0].provenance).toMatchObject({
        screenerId: 'SCN002', parentKeyId: keyId, ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER',
        provenanceHash: record.provenanceHash, configHash: record.configHash,
      });
      expect(db.versions).toHaveLength(1);
      expect(syncMock.enqueueStrategy).toHaveBeenCalledWith(expect.any(String), 'STRATEGY_SAVED', `screener:SCN002:${keyId}`);

      // duplicate event id rejected
      const ctxDup = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_STRATEGY,
        rawBody: Buffer.from(body),
        headers: screenerHeaders('SCN002', keyId, 'new-strategy-request-1', secret, 'POST', CONNECTIVITY_PATHS.SCREENER_STRATEGY, body),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE,
      });
      await expect(service.registerStrategyFromSignedRequest(ctxDup, JSON.parse(body), Buffer.from(body)))
        .rejects.toMatchObject({ code: 'EVENT_ALREADY_PROCESSED' });

      // owner/client mismatch in signed payload rejected
      const mismatchBody = JSON.stringify({ strategyName: 'X', config: {}, ownerUserId: 'trader-2' });
      const ctxMismatch = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_STRATEGY, rawBody: Buffer.from(mismatchBody),
        headers: screenerHeaders('SCN002', keyId, 'req-2', secret, 'POST', CONNECTIVITY_PATHS.SCREENER_STRATEGY, mismatchBody),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE,
      });
      await expect(service.registerStrategyFromSignedRequest(ctxMismatch, JSON.parse(mismatchBody), Buffer.from(mismatchBody)))
        .rejects.toMatchObject({ code: 'OWNER_MISMATCH' });

      // Sprint 6: DB-level idempotency — concurrent duplicate event ids race on the unique
      // IdempotencyRecord(scope,key) constraint and only one strategy is created.
      const raceBody = JSON.stringify({
        strategyName: 'FINNIFTY_RACE', eventId: 'race-0001',
        config: { family: 'CUSTOM', legs: [{ action: 'BUY', side: 'CE', strikeMethod: 'ATM' }] },
      });
      const raceCtx = async (nonce: string) => service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_STRATEGY, rawBody: Buffer.from(raceBody),
        headers: screenerHeaders('SCN002', keyId, 'race-strategy', secret, 'POST', CONNECTIVITY_PATHS.SCREENER_STRATEGY, raceBody, { nonce }),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE,
      });
      const [raceCtxA, raceCtxB] = await Promise.all([raceCtx('race-nonce-a-123456'), raceCtx('race-nonce-b-123456')]);
      const strategiesBeforeRace = db.strategies.length;
      const raceResults = await Promise.allSettled([
        service.registerStrategyFromSignedRequest(raceCtxA, JSON.parse(raceBody), Buffer.from(raceBody)),
        service.registerStrategyFromSignedRequest(raceCtxB, JSON.parse(raceBody), Buffer.from(raceBody)),
      ]);
      expect(raceResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rejected = raceResults.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(rejected.reason).toMatchObject({ code: 'EVENT_ALREADY_PROCESSED' });
      expect(db.strategies.length).toBe(strategiesBeforeRace + 1);
      expect(db.idempotencyRecords.has('screener-strategy:SCN002|race-0001')).toBe(true);

      // Missing eventId is rejected (mandatory for signed strategy creation).
      const noEventBody = JSON.stringify({ strategyName: 'NO_EVENT', config: {} });
      const noEventCtx = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_STRATEGY, rawBody: Buffer.from(noEventBody),
        headers: screenerHeaders('SCN002', keyId, 'missing-event', secret, 'POST', CONNECTIVITY_PATHS.SCREENER_STRATEGY, noEventBody),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE,
      });
      await expect(service.registerStrategyFromSignedRequest(noEventCtx, JSON.parse(noEventBody), Buffer.from(noEventBody)))
        .rejects.toMatchObject({ code: 'EVENT_ID_REQUIRED' });

      // second screener cannot use strategy from first screener (multi-screener isolation)
      const second = await service.createScreener({ screenerId: 'SCN003', name: 'Other', ownerUserId: 'trader-2', clientId: 'CLIENT-TWO' }, ACTOR);
      const badBody = JSON.stringify({ eventId: 'evt-cross', strategyId: record.strategyId });
      const ctxCross = await service.verifyScreenerRequest({
        method: 'POST', path: CONNECTIVITY_PATHS.SCREENER_ALERT, rawBody: Buffer.from(badBody),
        headers: screenerHeaders('SCN003', second.createdKey.key.keyId, record.strategyId, second.createdKey.secret, 'POST', CONNECTIVITY_PATHS.SCREENER_ALERT, badBody),
        requiredScope: CONNECTIVITY_SCOPES.SCREENER_ALERTS_PUBLISH,
      });
      await expect(service.acceptScreenerAlert(ctxCross, JSON.parse(badBody), 'h')).rejects.toMatchObject({ code: 'STRATEGY_SCREENER_MISMATCH' });
    });

    it('requires registered owner user and forms a unique client ID mapping', async () => {
      await expect(service.createScreener({ screenerId: 'SCN404', name: 'Bad', ownerUserId: 'missing-user' }, ACTOR))
        .rejects.toThrow(/does not exist or is inactive/);
      const created = await service.createScreener({ screenerId: 'SCN004', name: 'No Client', ownerUserId: 'trader-1' }, ACTOR);
      expect(created.screener.clientId).toBe('CLIENT-TRADER');
    });
  });

  describe('Connections, handshake, heartbeat, retry exhaustion, persistent alerts and recovery', () => {
    it('runs guest handshake/heartbeat via generic adapter and recovers after retries exhausted', async () => {
      const fake = await startFakeServer();
      let fail = false;
      fake.handler = (req, res) => {
        if (req.url === '/api/connectivity/inbound/handshake') return jsonResponse(res, 200, { verified: true });
        if (req.url === '/api/connectivity/inbound/heartbeat') {
          if (fail) return jsonResponse(res, 503, { error: 'DOWN' });
          return jsonResponse(res, 200, { verified: true, accepted: true });
        }
        return jsonResponse(res, 404, {});
      };
      try {
        const connection = service.createConnection({
          connectionId: 'conn-generic-test', sourceEngineId: 'ganesh', destinationEngineId: 'surya',
          adapter: 'generic', baseUrl: fake.baseUrl, remoteEngineId: 'surya',
          endpoints: { handshake: '/api/connectivity/inbound/handshake', heartbeat: '/api/connectivity/inbound/heartbeat' },
          heartbeat: { ...DEFAULT_HEARTBEAT_POLICY, intervalSeconds: 5, timeoutSeconds: 3, maxRetryAttempts: 2, alertRepeatSeconds: 60 },
        }, ACTOR);
        expect(connection.status).toBe('DISCONNECTED');
        // credential missing -> test fails honestly
        const noCred = await service.testConnection('conn-generic-test', ACTOR);
        expect(noCred.ok).toBe(false);
        expect(noCred.checks?.some((c) => c.name === 'credential' && !c.ok)).toBe(true);

        service.importConnectionCredential('conn-generic-test', { keyId: 'surya-key-1', secret: 'super-secret-value-1234' }, ACTOR);
        const okTest = await service.testConnection('conn-generic-test', ACTOR);
        expect(okTest.ok).toBe(true);
        expect(okTest.connection.status).toBe('ACTIVE');
        expect(okTest.connection.authStatus).toBe('AUTHENTICATED');
        expect(fake.requests[0].headers['x-ai-engine-id'] || fake.requests[0].headers['x-ka-engine-id']).toBeTruthy();

        // failure path: retries scheduled with backoff, then exhausted => FAILED + persistent alert
        fail = true;
        const firstFailure = await service.heartbeatConnection('conn-generic-test', ACTOR);
        expect(firstFailure.ok).toBe(false);
        let conn = service.getConnection('conn-generic-test');
        expect(conn.status).toBe('RECONNECTING');
        expect(conn.retryCount).toBe(1);
        expect(conn.nextRetryAtUtc).toBeTruthy();
        expect(service.listAlerts({ connectionId: 'conn-generic-test' })).toHaveLength(0);

        const secondFailure = await service.heartbeatConnection('conn-generic-test', ACTOR);
        expect(secondFailure.ok).toBe(false);
        conn = service.getConnection('conn-generic-test');
        expect(conn.status).toBe('FAILED');
        expect(conn.retryAttemptsExhausted).toBe(true);
        const alerts = service.listAlerts({ connectionId: 'conn-generic-test' });
        expect(alerts).toHaveLength(1);
        expect(alerts[0]).toMatchObject({
          status: 'OPEN', severity: 'CRITICAL', connectionId: 'conn-generic-test',
          sourceEngineId: 'ganesh', destinationEngineId: 'surya', errorCode: 'HEARTBEAT_FAILED', retryCount: 2,
        });
        expect(alerts[0].correctiveAction).toBeTruthy();
        expect(alerts[0].lastSuccessfulHeartbeatUtc).toBeTruthy();
        expect(alerts[0].credentialStatus).toBe('AUTHENTICATED');

        // repeat alert every 60s while unresolved; ack does not suppress or resolve
        const ack = service.acknowledgeAlert(alerts[0].alertId, ACTOR, 'looking');
        expect(ack.alert.status).toBe('ACKNOWLEDGED');
        const future = new Date(Date.now() + 61_000);
        const tick = await service.runMonitorCycle(future);
        expect(tick.alertsRepeated).toBeGreaterThanOrEqual(1);
        const afterRepeat = service.listAlerts({ connectionId: 'conn-generic-test' })[0];
        expect(afterRepeat.notificationCount).toBeGreaterThanOrEqual(2);
        expect(afterRepeat.status).toBe('ACKNOWLEDGED');

        // no duplicate events/orders are created during retry/recovery
        const strategiesBefore = db.strategies.length;
        const eventsBefore = store.screenerEvents.length;

        // recovery: server healthy again, manual heartbeat succeeds -> alert resolved + recovery notification + ACTIVE
        fail = false;
        const recovered = await service.heartbeatConnection('conn-generic-test', ACTOR);
        expect(recovered.ok).toBe(true);
        conn = service.getConnection('conn-generic-test');
        expect(conn.status).toBe('ACTIVE');
        expect(conn.retryCount).toBe(0);
        expect(conn.downSinceUtc).toBeNull();
        const resolved = service.listAlerts({ connectionId: 'conn-generic-test', includeResolved: 'true' })[0];
        expect(resolved.status).toBe('RESOLVED');
        expect(resolved.resolvedAtUtc).toBeTruthy();
        expect(resolved.recoveryNotificationAtUtc).toBeTruthy();
        expect(resolved.downtimeSeconds).toBeGreaterThanOrEqual(0);
        expect(resolved.totalRetriesAtResolution).toBe(2);
        expect(store.audit.some((a) => a.operation === 'CONNECTION_RECOVERY_NOTIFICATION' && a.result === 'SUCCESS')).toBe(true);
        expect(db.strategies.length).toBe(strategiesBefore);
        expect(store.screenerEvents.length).toBe(eventsBefore);
        // recovery stops repeat alerts
        const tick2 = await service.runMonitorCycle(new Date(Date.now() + 180_000));
        expect(tick2.alertsRepeated).toBe(0);
      } finally {
        await fake.close();
      }
    });

    it('treats heartbeat timeout as failure (TCP alone is not health) and supports worker restart/disconnect actions', async () => {
      const fake = await startFakeServer();
      fake.handler = (_req, res) => {
        setTimeout(() => { if (!res.writableEnded) jsonResponse(res, 200, { verified: true }); }, 1500);
      };
      try {
        service.createConnection({
          connectionId: 'conn-timeout-test', sourceEngineId: 'ganesh', destinationEngineId: 'surya',
          adapter: 'generic', baseUrl: fake.baseUrl, remoteEngineId: 'surya',
          endpoints: { handshake: '/api/connectivity/inbound/handshake', heartbeat: '/api/connectivity/inbound/heartbeat' },
          heartbeat: { timeoutSeconds: 1, intervalSeconds: 5, maxRetryAttempts: 2 },
        }, ACTOR);
        service.importConnectionCredential('conn-timeout-test', { keyId: 'k-timeout', secret: 'long-secret-value-4' }, ACTOR);
        const hs = await service.handshakeConnection('conn-timeout-test', ACTOR);
        expect(hs.ok).toBe(false);
        const conn = service.getConnection('conn-timeout-test');
        expect(conn.status).toBe('RECONNECTING');
        expect(conn.lastErrorCode).toBe('HANDSHAKE_FAILED');
        const restart = service.restartConnectionWorker('conn-timeout-test', ACTOR);
        expect(restart.ok).toBe(true);
        expect(restart.connection.workerRestartCount).toBe(1);
        const disconnect = service.disconnectConnection('conn-timeout-test', ACTOR);
        expect(disconnect.connection.status).toBe('DISABLED');
        // disabled connection does not run monitor
        const tick = await service.runMonitorCycle(new Date(Date.now() + 10_000));
        expect(tick.processed).toBe(0);
      } finally {
        await fake.close();
      }
    });
  });

  describe('Kuber Alpha and DXCC adapters', () => {
    it('provisions a Kuber Alpha engine key, signs handshake/heartbeat and verifies ACTIVE state', async () => {
      const fake = await startFakeServer();
      let createdKeyId = 'ek_provisioned';
      let createdSecret = 'ka-provisioned-secret-12345';
      fake.handler = (req, res) => {
        if (req.url === '/api/auth/login') return jsonResponse(res, 200, { token: 'admin-jwt' });
        if (req.url === '/api/v1/connectivity/keys') return jsonResponse(res, 201, { key: { keyId: createdKeyId }, secret: createdSecret });
        if (req.url === '/api/v1/connectivity/inbound/handshake') {
          const body = JSON.parse(fake.requests.find((r) => r.url === '/api/v1/connectivity/inbound/handshake')?.body || '{}');
          return jsonResponse(res, 200, { verified: true, result: { ok: true }, serverTimestamp: '123', requestNonce: body.nonce || 'n' });
        }
        if (req.url === '/api/v1/connectivity/inbound/heartbeat') return jsonResponse(res, 200, { verified: true, accepted: true });
        return jsonResponse(res, 404, {});
      };
      try {
        integrationMock = { getRuntimeConfig: () => ({ baseUrl: fake.baseUrl, username: 'admin', password: 'secret', serviceId: 'strategy-factory', apiKey: 'svc' }) };
        service = new ConnectivityService(store, db.prisma, syncMock, integrationMock);
        // default connection already exists; ensure it points to fake server and update config
        service.updateConnection('conn-strategy-factory-kuber-alpha', {
          adapter: 'kuber-alpha', baseUrl: fake.baseUrl, remoteEngineId: 'strategy_builder',
          endpoints: { handshake: '/api/v1/connectivity/inbound/handshake', heartbeat: '/api/v1/connectivity/inbound/heartbeat' },
        }, ACTOR);
        const provisioned = await service.provisionKuberAlphaCredential('conn-strategy-factory-kuber-alpha', { label: 'test' }, ACTOR);
        expect(provisioned.credential?.keyId).toBe(createdKeyId);
        expect(JSON.stringify(provisioned)).not.toContain(createdSecret);
        const createReq = fake.requests.find((r) => r.url === '/api/v1/connectivity/keys');
        expect(createReq?.headers.authorization).toBe('Bearer admin-jwt');
        expect(JSON.parse(createReq?.body || '{}').engineId).toBe('strategy_builder');

        const tested = await service.testConnection('conn-strategy-factory-kuber-alpha', ACTOR);
        expect(tested.ok).toBe(true);
        expect(tested.connection.status).toBe('ACTIVE');
        const handshakeReq = fake.requests.find((r) => r.url === '/api/v1/connectivity/inbound/handshake');
        expect(handshakeReq?.headers['x-ka-engine-id']).toBe('strategy_builder');
        expect(handshakeReq?.headers['x-ka-key-id']).toBe(createdKeyId);
        expect(handshakeReq?.headers['x-ka-signature']).toMatch(/^[a-f0-9]{64}$/);
        const heartbeatReq = fake.requests.find((r) => r.url === '/api/v1/connectivity/inbound/heartbeat');
        expect(heartbeatReq?.headers['x-ka-engine-id']).toBe('strategy_builder');
        expect(service.listConnections().find((c) => c.connectionId === 'conn-strategy-factory-kuber-alpha')?.authStatus).toBe('AUTHENTICATED');
      } finally {
        await fake.close();
      }
    });

    it('connects to DXCC via validate/handshake/heartbeat with x-api-key', async () => {
      const fake = await startFakeServer();
      let handshakeId = 'hs-dxcc-1';
      fake.handler = (req, res, body) => {
        if (req.headers['x-api-key'] !== 'dxcc-ingest-key-123') return jsonResponse(res, 401, { error: 'bad key' });
        const payload = JSON.parse(body || '{}');
        if (req.url === '/api/connectivity/handshake' && payload.action === 'initiate') return jsonResponse(res, 200, { handshakeId, nonce: 'nonce-123' });
        if (req.url === '/api/connectivity/handshake' && payload.action === 'ack') return jsonResponse(res, 200, { status: 'ACTIVE' });
        if (req.url === '/api/connectivity/heartbeat') return jsonResponse(res, 200, { status: 'ACTIVE' });
        return jsonResponse(res, 404, {});
      };
      try {
        service.updateConnection('conn-strategy-factory-dxcc', {
          adapter: 'dxcc', baseUrl: fake.baseUrl, endpoints: { handshake: '/api/connectivity/handshake', heartbeat: '/api/connectivity/heartbeat' },
          heartbeat: { intervalSeconds: 5, timeoutSeconds: 3, maxRetryAttempts: 2 },
        }, ACTOR);
        service.importConnectionCredential('conn-strategy-factory-dxcc', { keyId: 'dxcc-key', secret: 'dxcc-ingest-key-123' }, ACTOR);
        const tested = await service.testConnection('conn-strategy-factory-dxcc', ACTOR);
        expect(tested.ok).toBe(true);
        expect(tested.connection.status).toBe('ACTIVE');
        const handshakes = fake.requests.filter((r) => r.url === '/api/connectivity/handshake');
        expect(handshakes.length).toBeGreaterThanOrEqual(2);
        expect(JSON.parse(handshakes[0].body).connectionId).toBe('conn-strategy-factory-dxcc');
        const heartbeat = fake.requests.find((r) => r.url === '/api/connectivity/heartbeat');
        expect(heartbeat?.headers['x-api-key']).toBe('dxcc-ingest-key-123');
        const hb = JSON.parse(heartbeat?.body || '{}');
        expect(hb.connectionId).toBe('conn-strategy-factory-dxcc');
        expect(hb.protocolVersion).toBe('1.0');
      } finally {
        await fake.close();
      }
    });
  });

  describe('Documentation generation and dashboard overview', () => {
    it('generates implementation-accurate MD and minimal PDF for engines and screeners', async () => {
      const created = await service.createScreener({ screenerId: 'SCN005', name: 'Docs Screener', ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER' }, ACTOR);
      const engineMd = docs.generateEngineMarkdown('kuber-alpha');
      expect(engineMd).toContain('# Kuber Alpha Gateway — Algo IQ Universal Connectivity & Security Guide');
      expect(engineMd).toContain('## 1. Component introduction');
      expect(engineMd).toContain('/api/connectivity/inbound/handshake');
      expect(engineMd).toContain('## 10. Integration examples');
      expect(engineMd).toContain('Python');
      expect(engineMd).toContain('JavaScript');
      expect(engineMd).toContain('C++');
      expect(engineMd).toContain('## 12. Error codes');
      expect(engineMd).not.toContain('/api/kuber-alpha/allocate');
      const pdf = docs.buildPdf('Test', engineMd);
      expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
      expect(pdf.length).toBeGreaterThan(1000);
      const screenerMd = docs.generateScreenerMarkdown(created.screener.screenerId);
      expect(screenerMd).toContain('one Screener = one Master API Key + N authorised strategies');
      expect(screenerMd).toContain('X-AI-Screener-Id');
      expect(screenerMd).toContain('SCN005');
      expect(docs.generateEngineMarkdown('unknown-engine')).toContain('not registered');
      expect(docs.generateOverviewMarkdown()).toContain('/api/connectivity/keys');
    });

    it('overview reports central dashboard metrics, filters and alert/downtime/AIT status', async () => {
      await service.createScreener({ screenerId: 'SCN006', name: 'Dash Screener', ownerUserId: 'trader-1', clientId: 'CLIENT-TRADER' }, ACTOR);
      const overview = service.getOverview();
      expect(overview.totals.registeredEngines).toBeGreaterThanOrEqual(8);
      expect(overview.totals.registeredScreeners).toBe(1);
      expect(overview.totals.configuredConnections).toBeGreaterThanOrEqual(2);
      expect(overview.totals.disconnectedConnections).toBeGreaterThanOrEqual(2);
      expect(overview.connections.find((c) => c.connectionId === 'conn-strategy-factory-kuber-alpha')).toBeTruthy();
      expect(overview.connections.find((c) => c.connectionId === 'conn-strategy-factory-dxcc')).toBeTruthy();
      expect(overview.series).toHaveProperty('latency');
      expect(overview.series).toHaveProperty('recovery');
      const filtered = service.getOverview({ screener: 'SCN006', user: 'trader-1', client: 'CLIENT-TRADER' });
      expect(filtered.totals.registeredScreeners).toBe(1);
      const none = service.getOverview({ screener: 'SCN999' });
      expect(none.totals.registeredScreeners).toBe(0);
    });
  });

  describe('Sprint 3 performance: coalesced persistence and bounded parallel heartbeats', () => {
    it('coalesces multiple save() calls into one async atomic flush and flushes on demand', async () => {
      const prevDebounce = process.env.CONNECTIVITY_STATE_SAVE_DEBOUNCE_MS;
      process.env.CONNECTIVITY_STATE_SAVE_DEBOUNCE_MS = '1000';
      try {
        const writerStore = new ConnectivityStore(new CredentialVaultService());
        const before = writerStore.persistenceStats.flushes;
        for (let i = 0; i < 53; i += 1) writerStore.save();
        expect(writerStore.persistenceStats.pendingTimer).toBe(true);
        expect(writerStore.persistenceStats.dirty).toBe(true);
        expect(writerStore.persistenceStats.flushes).toBe(before);
        await writerStore.flush();
        expect(writerStore.persistenceStats.flushes).toBe(before + 1);
        expect(writerStore.persistenceStats.dirty).toBe(false);
        const persisted = JSON.parse(fs.readFileSync(writerStore.path, 'utf8'));
        expect(persisted.version).toBe(1);
        expect(Array.isArray(persisted.connections)).toBe(true);
      } finally {
        if (prevDebounce === undefined) delete process.env.CONNECTIVITY_STATE_SAVE_DEBOUNCE_MS;
        else process.env.CONNECTIVITY_STATE_SAVE_DEBOUNCE_MS = prevDebounce;
      }
    });

    it('probes due connection heartbeats in parallel with bounded concurrency', async () => {
      const prevConcurrency = process.env.CONNECTIVITY_MONITOR_CONCURRENCY;
      process.env.CONNECTIVITY_MONITOR_CONCURRENCY = '3';
      let active = 0;
      let maxActive = 0;
      const originalSendHeartbeat = (service as any).sendHeartbeat.bind(service);
      try {
        for (let i = 0; i < 6; i += 1) {
          service.createOrUpdateIdentity({ identityId: `hb-src-${i}`, kind: 'ENGINE', name: `HB src ${i}` }, ACTOR);
          service.createOrUpdateIdentity({ identityId: `hb-dst-${i}`, kind: 'ENGINE', name: `HB dst ${i}` }, ACTOR);
          service.createConnection({
            connectionId: `conn-par-${i}`,
            name: `Parallel ${i}`,
            sourceEngineId: `hb-src-${i}`,
            destinationEngineId: `hb-dst-${i}`,
            adapter: 'generic',
            enabled: true,
          }, ACTOR);
          service.importConnectionCredential(`conn-par-${i}`, { keyId: `par-key-${i}`, secret: 'super-secret-value-1234' }, ACTOR);
        }
        (service as any).sendHeartbeat = async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await new Promise((resolve) => setTimeout(resolve, 20));
          active -= 1;
          return { ok: true, status: 200, latencyMs: 5, json: {}, text: '', headers: {} };
        };
        const result = await service.runMonitorCycle(new Date());
        expect(result.processed).toBeGreaterThanOrEqual(6);
        expect(maxActive).toBeGreaterThanOrEqual(2);
        expect(maxActive).toBeLessThanOrEqual(3);
      } finally {
        (service as any).sendHeartbeat = originalSendHeartbeat;
        if (prevConcurrency === undefined) delete process.env.CONNECTIVITY_MONITOR_CONCURRENCY;
        else process.env.CONNECTIVITY_MONITOR_CONCURRENCY = prevConcurrency;
      }
    });
  });

  describe('Audit 31 Dec hardening: timer/save failures and invalid tolerance values', () => {
    it('does not throw when connectivity state save fails during a monitor cycle', async () => {
      const originalSave = store.save.bind(store);
      (store as any).save = () => {
        throw new Error('disk full (simulated)');
      };
      try {
        await expect(service.runMonitorCycle()).resolves.toEqual(
          expect.objectContaining({ processed: expect.any(Number), alertsRepeated: expect.any(Number) }),
        );
      } finally {
        (store as any).save = originalSave;
      }
    });

    it('catches rejected monitor cycles from the background timer callback', async () => {
      const prevVitest = process.env.VITEST;
      const prevDisabled = process.env.CONNECTIVITY_MONITOR_DISABLED;
      const prevTick = process.env.CONNECTIVITY_MONITOR_TICK_MS;
      const spy = vi.spyOn(service, 'runMonitorCycle').mockRejectedValue(new Error('simulated monitor failure'));
      try {
        delete process.env.VITEST;
        process.env.CONNECTIVITY_MONITOR_DISABLED = 'false';
        process.env.CONNECTIVITY_MONITOR_TICK_MS = '1000';
        vi.useFakeTimers();
        service.onModuleInit();
        await vi.advanceTimersByTimeAsync(1100);
        expect(spy).toHaveBeenCalled();
        service.onModuleDestroy();
      } finally {
        service.onModuleDestroy();
        vi.useRealTimers();
        spy.mockRestore();
        if (prevVitest === undefined) delete process.env.VITEST;
        else process.env.VITEST = prevVitest;
        if (prevDisabled === undefined) delete process.env.CONNECTIVITY_MONITOR_DISABLED;
        else process.env.CONNECTIVITY_MONITOR_DISABLED = prevDisabled;
        if (prevTick === undefined) delete process.env.CONNECTIVITY_MONITOR_TICK_MS;
        else process.env.CONNECTIVITY_MONITOR_TICK_MS = prevTick;
      }
    });

    it('falls back to the default replay window when CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS is invalid', async () => {
      const prevTolerance = process.env.CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS;
      process.env.CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS = 'not-a-number';
      try {
        const hardened = new ConnectivityService(store, db.prisma, syncMock, integrationMock);
        const created = hardened.createEngineKey('ganesh', { label: 'tolerance-test' }, ACTOR);
        const body = JSON.stringify({ type: 'ping' });
        const oldTimestamp = unixSeconds(new Date(Date.now() - 10_000 * 1000));
        const headers = engineHeaders('ganesh', created.key.keyId, created.secret, 'POST', CONNECTIVITY_PATHS.HANDSHAKE, body, {
          timestamp: oldTimestamp,
        });
        await expect(
          hardened.verifyEngineRequest({
            method: 'POST',
            path: CONNECTIVITY_PATHS.HANDSHAKE,
            rawBody: Buffer.from(body),
            headers: headers.headers,
            requiredScope: CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE,
          }),
        ).rejects.toMatchObject({ code: 'HANDSHAKE_TIMESTAMP_EXPIRED', httpStatus: 401 });
      } finally {
        if (prevTolerance === undefined) delete process.env.CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS;
        else process.env.CONNECTIVITY_HANDSHAKE_TOLERANCE_SECONDS = prevTolerance;
      }
    });
  });
});
