import { Injectable, Logger } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'crypto';

/**
 * Sprint 22 — Part 3.1 / Part 12 "secure API credentials".
 *
 * Provider secrets are sealed with AES-256-GCM. The ciphertext is bound to the
 * owning source row through the GCM additional-authenticated-data argument, so a
 * ciphertext copied onto another source row fails to decrypt instead of being
 * silently accepted. Key rotation is by key id: every envelope records the key
 * version that sealed it, and several versions can be active at once while old
 * rows are re-sealed one source at a time.
 *
 * Envelope format (compact, versioned):
 *
 *   v1.<keyVersion>.<base64url iv>.<base64url tag>.<base64url ciphertext>
 *
 * Nothing in this file logs, returns or stringifies plaintext secrets.
 */

export const VAULT_ENVELOPE_PREFIX = 'v1';
export const VAULT_KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const FALLBACK_SALT = 'algoiq.credential-vault.v1';

export class CredentialVaultError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = 'CredentialVaultError';
  }
}

export interface VaultKeyRing {
  activeVersion: number;
  keys: Map<number, Buffer>;
  /** True when the key was derived from JWT_SECRET because none was configured. */
  derived: boolean;
}

export interface SealedCredential {
  cipher: string;
  keyVersion: number;
}

function decodeKey(raw: string, label: string): Buffer {
  const value = raw.trim();
  let decoded: Buffer | null = null;

  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    decoded = Buffer.from(value, 'hex');
  } else {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    try {
      decoded = Buffer.from(normalized, 'base64');
    } catch {
      decoded = null;
    }
  }

  if (!decoded || decoded.length !== VAULT_KEY_BYTES) {
    throw new CredentialVaultError(
      'EXTERNAL-SRC-VAULT-KEY-INVALID',
      `${label} must decode to exactly ${VAULT_KEY_BYTES} bytes; generate one with ` +
        '`node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"`',
    );
  }
  return decoded;
}

/**
 * Builds the key ring from the environment.
 *
 * `CREDENTIAL_ENCRYPTION_KEYS` is a JSON object of `{ "<version>": "<base64 key>" }`
 * used during rotation; `CREDENTIAL_ENCRYPTION_KEY` (+ optional
 * `CREDENTIAL_ENCRYPTION_KEY_VERSION`) is the single-key form.
 *
 * Outside production only, a key is derived from JWT_SECRET so a developer
 * checkout works without extra setup. Production never falls back: a deployment
 * without a configured key fails on first use with a message that says how to
 * create one, rather than silently protecting secrets with a guessable key.
 */
export function loadVaultKeyRing(env: NodeJS.ProcessEnv = process.env): VaultKeyRing {
  const keys = new Map<number, Buffer>();

  const multi = env.CREDENTIAL_ENCRYPTION_KEYS?.trim();
  if (multi) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(multi);
    } catch {
      throw new CredentialVaultError(
        'EXTERNAL-SRC-VAULT-KEY-INVALID',
        'CREDENTIAL_ENCRYPTION_KEYS must be a JSON object of { "<version>": "<key>" }',
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new CredentialVaultError(
        'EXTERNAL-SRC-VAULT-KEY-INVALID',
        'CREDENTIAL_ENCRYPTION_KEYS must be a JSON object of { "<version>": "<key>" }',
      );
    }
    for (const [version, raw] of Object.entries(parsed as Record<string, unknown>)) {
      const parsedVersion = Number(version);
      if (!Number.isInteger(parsedVersion) || parsedVersion < 1) {
        throw new CredentialVaultError(
          'EXTERNAL-SRC-VAULT-KEY-INVALID',
          `CREDENTIAL_ENCRYPTION_KEYS contains a non-numeric version "${version}"`,
        );
      }
      if (typeof raw !== 'string') {
        throw new CredentialVaultError(
          'EXTERNAL-SRC-VAULT-KEY-INVALID',
          `CREDENTIAL_ENCRYPTION_KEYS["${version}"] must be a string`,
        );
      }
      keys.set(parsedVersion, decodeKey(raw, `CREDENTIAL_ENCRYPTION_KEYS["${version}"]`));
    }
  }

  const single = env.CREDENTIAL_ENCRYPTION_KEY?.trim();
  if (single) {
    const version = Number(env.CREDENTIAL_ENCRYPTION_KEY_VERSION ?? 1);
    if (!Number.isInteger(version) || version < 1) {
      throw new CredentialVaultError(
        'EXTERNAL-SRC-VAULT-KEY-INVALID',
        'CREDENTIAL_ENCRYPTION_KEY_VERSION must be a positive integer',
      );
    }
    keys.set(version, decodeKey(single, 'CREDENTIAL_ENCRYPTION_KEY'));
  }

  let derived = false;
  if (keys.size === 0) {
    const jwtSecret = env.JWT_SECRET;
    if (jwtSecret && env.NODE_ENV !== 'production') {
      keys.set(1, scryptSync(jwtSecret, FALLBACK_SALT, VAULT_KEY_BYTES));
      derived = true;
    }
  }

  if (keys.size === 0) {
    throw new CredentialVaultError(
      'EXTERNAL-SRC-VAULT-KEY-MISSING',
      'no credential encryption key is configured: set CREDENTIAL_ENCRYPTION_KEY ' +
        '(32 random bytes, base64 or hex) before registering external sources',
    );
  }

  const requestedActive = Number(env.CREDENTIAL_ENCRYPTION_KEY_VERSION);
  const activeVersion = Number.isInteger(requestedActive) && requestedActive >= 1
    ? requestedActive
    : Math.max(...keys.keys());

  if (!keys.has(activeVersion)) {
    throw new CredentialVaultError(
      'EXTERNAL-SRC-VAULT-KEY-INVALID',
      `active key version ${activeVersion} is not present in the configured key ring`,
    );
  }

  return { activeVersion, keys, derived };
}

export function isSealedCredential(value: unknown): value is string {
  return typeof value === 'string' && /^v1\.\d+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}

/** Returns the key version recorded in an envelope, or null when malformed. */
export function envelopeKeyVersion(cipher: string | null | undefined): number | null {
  if (!isSealedCredential(cipher)) return null;
  const version = Number(cipher.split('.')[1]);
  return Number.isInteger(version) ? version : null;
}

/** A stable fingerprint of a secret, safe to store and log (never reversible). */
export function fingerprintSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

const SECRET_KEY_PATTERN =
  /(secret|password|passwd|token|api[-_]?key|apikey|authorization|cookie|credential|private[-_]?key)/i;

/**
 * Recursively replaces anything that looks like a secret before a payload
 * reaches a log sink. Logging a provider payload verbatim is how credentials
 * leak, so every provider-facing log path goes through this.
 */
export function redactSecrets(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (depth > 6) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, depth + 1, seen));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (seen.has(record)) return '[circular]';
    seen.add(record);
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(record)) {
      output[key] = SECRET_KEY_PATTERN.test(key) ? '[REDACTED]' : redactSecrets(item, depth + 1, seen);
    }
    return output;
  }
  return '[unserialisable]';
}

@Injectable()
export class CredentialVaultService {
  private readonly logger = new Logger(CredentialVaultService.name);
  private cached: VaultKeyRing | null = null;
  private warnedAboutDerivedKey = false;

  /**
   * Seals a JSON credential object. `associatedData` must be the owning source
   * id: the same ciphertext cannot be moved to another source row.
   */
  seal(credentials: object, associatedData: string): SealedCredential {
    const keyRing = this.keyRing();
    const key = keyRing.keys.get(keyRing.activeVersion)!;
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', key, iv);

    const envelopeVersion = Buffer.from(`${VAULT_ENVELOPE_PREFIX}:${associatedData}`, 'utf8');
    cipher.setAAD(envelopeVersion);

    const plaintext = Buffer.from(JSON.stringify(credentials), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
      cipher: [
        VAULT_ENVELOPE_PREFIX,
        keyRing.activeVersion,
        iv.toString('base64url'),
        tag.toString('base64url'),
        encrypted.toString('base64url'),
      ].join('.'),
      keyVersion: keyRing.activeVersion,
    };
  }

  /** Opens a sealed credential object. Throws on tampering or a wrong source id. */
  open<T extends object = Record<string, unknown>>(
    sealed: string,
    associatedData: string,
  ): T {
    if (!isSealedCredential(sealed)) {
      throw new CredentialVaultError(
        'EXTERNAL-SRC-CREDENTIAL-UNREADABLE',
        'stored credential envelope is malformed; rotate the credentials for this source',
      );
    }

    const [, versionRaw, ivRaw, tagRaw, ctRaw] = sealed.split('.');
    const keyVersion = Number(versionRaw);
    const key = this.keyRing().keys.get(keyVersion);
    if (!key) {
      throw new CredentialVaultError(
        'EXTERNAL-SRC-CREDENTIAL-UNREADABLE',
        `credential envelope uses key version ${keyVersion}, which is not configured; ` +
          'restore that key or rotate the source credentials',
      );
    }

    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivRaw, 'base64url'));
      decipher.setAAD(Buffer.from(`${VAULT_ENVELOPE_PREFIX}:${associatedData}`, 'utf8'));
      decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(ctRaw, 'base64url')),
        decipher.final(),
      ]);
      const parsed = JSON.parse(decrypted.toString('utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('credential payload is not an object');
      }
      return parsed as T;
    } catch (error) {
      if (error instanceof CredentialVaultError) throw error;
      throw new CredentialVaultError(
        'EXTERNAL-SRC-CREDENTIAL-UNREADABLE',
        'stored credentials could not be decrypted (wrong key, wrong source or tampered envelope); ' +
          'rotate the credentials for this source',
      );
    }
  }

  /** True when an existing envelope was sealed with a retired key version. */
  needsRotation(sealed: string | null | undefined): boolean {
    if (!sealed) return false;
    return envelopeKeyVersion(sealed) !== this.keyRing().activeVersion;
  }

  /**
   * Constant-time webhook signature check: HMAC-SHA256 over
   * `<timestamp>.<raw body>`. The timestamp is part of the signed material so a
   * captured request cannot be replayed outside the tolerance window.
   */
  verifyWebhookSignature(params: {
    secret: string;
    signature: string;
    timestamp?: string | null;
    rawBody: string | Buffer;
    toleranceSeconds?: number;
    now?: number;
  }): { ok: boolean; code?: string; message?: string } {
    if (!params.signature) {
      return { ok: false, code: 'EXTERNAL-SRC-SIGNATURE-MISSING', message: 'missing webhook signature' };
    }

    const receivedHex = params.signature.trim().replace(/^sha256=/i, '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(receivedHex)) {
      return { ok: false, code: 'EXTERNAL-SRC-SIGNATURE-INVALID', message: 'malformed webhook signature' };
    }

    // In HMAC mode the timestamp is mandatory: without it the signed material
    // is only the body, so a captured request would be replayable forever.
    if (!params.timestamp) {
      return {
        ok: false,
        code: 'EXTERNAL-SRC-SIGNATURE-INVALID',
        message: 'missing webhook timestamp header (required in HMAC mode)',
      };
    }

    const tolerance = params.toleranceSeconds ?? 300;
    const sentAt = Number(params.timestamp);
    if (!Number.isFinite(sentAt)) {
      return { ok: false, code: 'EXTERNAL-SRC-SIGNATURE-INVALID', message: 'non-numeric timestamp' };
    }
    const nowSeconds = Math.floor((params.now ?? Date.now()) / 1000);
    // Accept both second and millisecond timestamps; reject anything outside the window.
    const sentSeconds = sentAt > 1e12 ? Math.floor(sentAt / 1000) : sentAt;
    if (Math.abs(nowSeconds - sentSeconds) > tolerance) {
      return {
        ok: false,
        code: 'EXTERNAL-SRC-SIGNATURE-EXPIRED',
        message: `webhook timestamp is outside the ${tolerance}s tolerance`,
      };
    }

    const body = Buffer.isBuffer(params.rawBody)
      ? params.rawBody
      : Buffer.from(params.rawBody, 'utf8');
    const signed = Buffer.concat([Buffer.from(`${params.timestamp}.`, 'utf8'), body]);

    const expectedHex = createHmac('sha256', params.secret).update(signed).digest('hex');

    const equal = timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(receivedHex, 'hex'));
    return equal
      ? { ok: true }
      : { ok: false, code: 'EXTERNAL-SRC-SIGNATURE-INVALID', message: 'webhook signature does not match' };
  }

  /**
   * Constant-time equality for a static shared secret header (Aalap sends
   * `X-Webhook-Secret`). Both values are hashed first so the comparison time
   * does not depend on the length of the supplied value.
   */
  verifySharedSecret(provided: string | null | undefined, expected: string): { ok: boolean; code?: string; message?: string } {
    if (!provided) {
      return { ok: false, code: 'EXTERNAL-SRC-SIGNATURE-MISSING', message: 'missing webhook secret header' };
    }
    const a = createHash('sha256').update(provided, 'utf8').digest();
    const b = createHash('sha256').update(expected, 'utf8').digest();
    const equal = timingSafeEqual(a, b);
    return equal
      ? { ok: true }
      : { ok: false, code: 'EXTERNAL-SRC-SIGNATURE-INVALID', message: 'webhook secret does not match' };
  }

  private keyRing(): VaultKeyRing {
    if (this.cached) return this.cached;
    try {
      const ring = loadVaultKeyRing();
      if (ring.derived && !this.warnedAboutDerivedKey) {
        this.warnedAboutDerivedKey = true;
        this.logger.warn(
          'credential vault is using a key derived from JWT_SECRET (development only); ' +
            'set CREDENTIAL_ENCRYPTION_KEY before storing real provider credentials',
        );
      }
      this.cached = ring;
      return ring;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(message);
      throw error;
    }
  }
}
