import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHmac, randomBytes } from 'crypto';
import {
  CredentialVaultError,
  CredentialVaultService,
  envelopeKeyVersion,
  fingerprintSecret,
  isSealedCredential,
  loadVaultKeyRing,
  redactSecrets,
} from '../modules/external-source/credential-vault.service';

const KEY_ONE = randomBytes(32).toString('base64');
const KEY_TWO = randomBytes(32).toString('base64');

describe('credential vault (Part 3.1 / Part 12)', () => {
  let vault: CredentialVaultService;
  let savedEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    savedEnv = { ...process.env };
    process.env.CREDENTIAL_ENCRYPTION_KEY = KEY_ONE;
    process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION = '1';
    delete process.env.CREDENTIAL_ENCRYPTION_KEYS;
    vault = new CredentialVaultService();
  });

  afterEach(() => {
    for (const key of [
      'CREDENTIAL_ENCRYPTION_KEY',
      'CREDENTIAL_ENCRYPTION_KEY_VERSION',
      'CREDENTIAL_ENCRYPTION_KEYS',
    ]) {
      const value = savedEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('seals and opens a credential object without exposing the plaintext', () => {
    const sealed = vault.seal({ apiKey: 'super-secret-key' }, 'source-1');

    expect(sealed.keyVersion).toBe(1);
    expect(sealed.cipher).not.toContain('super-secret-key');
    expect(sealed.cipher.startsWith('v1.1.')).toBe(true);
    expect(isSealedCredential(sealed.cipher)).toBe(true);
    expect(envelopeKeyVersion(sealed.cipher)).toBe(1);

    expect(vault.open(sealed.cipher, 'source-1')).toEqual({ apiKey: 'super-secret-key' });
  });

  it('binds the envelope to its source id (AAD): copying it to another row fails', () => {
    const sealed = vault.seal({ apiKey: 'abc' }, 'source-1');

    expect(() => vault.open(sealed.cipher, 'source-2')).toThrowError(CredentialVaultError);
    try {
      vault.open(sealed.cipher, 'source-2');
    } catch (error) {
      expect((error as CredentialVaultError).code).toBe('EXTERNAL-SRC-CREDENTIAL-UNREADABLE');
    }
  });

  it('rejects a tampered envelope instead of returning corrupted credentials', () => {
    const sealed = vault.seal({ password: 'hunter2' }, 'source-1');
    const parts = sealed.cipher.split('.');
    const ciphertext = parts[4];
    parts[4] = `${ciphertext.slice(0, -2)}${ciphertext.endsWith('AA') ? 'BB' : 'AA'}`;

    expect(() => vault.open(parts.join('.'), 'source-1')).toThrowError(CredentialVaultError);
  });

  it('opens envelopes sealed with a retired key and flags them for rotation', () => {
    const old = vault.seal({ token: 'old' }, 'source-1');

    process.env.CREDENTIAL_ENCRYPTION_KEYS = JSON.stringify({ 1: KEY_ONE, 2: KEY_TWO });
    process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION = '2';
    delete process.env.CREDENTIAL_ENCRYPTION_KEY;

    const rotated = new CredentialVaultService();
    expect(rotated.needsRotation(old.cipher)).toBe(true);
    expect(rotated.open(old.cipher, 'source-1')).toEqual({ token: 'old' });

    const reSealed = rotated.seal({ token: 'new' }, 'source-1');
    expect(reSealed.keyVersion).toBe(2);
    expect(rotated.needsRotation(reSealed.cipher)).toBe(false);
  });

  it('fails loudly when the envelope names a key version that is not configured', () => {
    const sealed = vault.seal({ apiKey: 'abc' }, 'source-1');

    process.env.CREDENTIAL_ENCRYPTION_KEYS = JSON.stringify({ 9: KEY_TWO });
    process.env.CREDENTIAL_ENCRYPTION_KEY_VERSION = '9';
    delete process.env.CREDENTIAL_ENCRYPTION_KEY;

    const other = new CredentialVaultService();
    expect(() => other.open(sealed.cipher, 'source-1')).toThrowError(/not configured/);
  });

  it('never derives a key from JWT_SECRET in production', () => {
    expect(() =>
      loadVaultKeyRing({ NODE_ENV: 'production', JWT_SECRET: 'secret' }),
    ).toThrowError(/CREDENTIAL_ENCRYPTION_KEY/);
  });

  it('rejects a configured key of the wrong length', () => {
    expect(() => loadVaultKeyRing({ CREDENTIAL_ENCRYPTION_KEY: 'dG9vLXNob3J0' })).toThrowError(
      /32 bytes/,
    );
  });

  it('accepts hex keys as well as base64', () => {
    const hex = randomBytes(32).toString('hex');
    const ring = loadVaultKeyRing({ CREDENTIAL_ENCRYPTION_KEY: hex });
    expect(ring.keys.get(1)?.length).toBe(32);
  });

  it('redacts secrets recursively but keeps ordinary fields', () => {
    const redacted = redactSecrets({
      strategyId: 'IVS-1',
      apiKey: 'abc',
      nested: { password: 'p', Authorization: 'Bearer x', instrument: 'NIFTY' },
      list: [{ token: 't', qty: 2 }],
    }) as Record<string, any>;

    expect(redacted.strategyId).toBe('IVS-1');
    expect(redacted.apiKey).toBe('[REDACTED]');
    expect(redacted.nested.password).toBe('[REDACTED]');
    expect(redacted.nested.Authorization).toBe('[REDACTED]');
    expect(redacted.nested.instrument).toBe('NIFTY');
    expect(redacted.list[0].token).toBe('[REDACTED]');
    expect(redacted.list[0].qty).toBe(2);
  });

  it('does not destroy non-secret configuration whose name merely contains "auth"', () => {
    const redacted = redactSecrets({
      endpoints: { auth: { path: '/token', method: 'POST' } },
      webhook: { signatureHeader: 'x-signature' },
      webhookSecret: 'shh',
      authType: 'JWT_LOGIN',
    }) as Record<string, any>;

    expect(redacted.endpoints.auth.path).toBe('/token');
    expect(redacted.webhook.signatureHeader).toBe('x-signature');
    expect(redacted.authType).toBe('JWT_LOGIN');
    expect(redacted.webhookSecret).toBe('[REDACTED]');
  });

  it('produces a non-reversible fingerprint', () => {
    const fingerprint = fingerprintSecret('super-secret');
    expect(fingerprint).toHaveLength(16);
    expect(fingerprint).not.toContain('super');
    expect(fingerprintSecret('super-secret')).toBe(fingerprint);
  });

  describe('webhook signatures', () => {
    const secret = 'webhook-shared-secret';
    const body = JSON.stringify({ hello: 'world' });
    const now = 1_766_000_000_000;

    const sign = (timestamp: string, payload: string) =>
      createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');

    it('accepts a correctly signed, fresh request', () => {
      const timestamp = String(Math.floor(now / 1000));
      const signature = sign(timestamp, body);

      expect(
        vault.verifyWebhookSignature({
          secret,
          signature: `sha256=${signature}`,
          timestamp,
          rawBody: body,
          now,
        }).ok,
      ).toBe(true);
    });

    it('rejects a body that changed after signing', () => {
      const timestamp = String(Math.floor(now / 1000));
      const signature = sign(timestamp, body);

      const result = vault.verifyWebhookSignature({
        secret,
        signature,
        timestamp,
        rawBody: JSON.stringify({ hello: 'tampered' }),
        now,
      });

      expect(result.ok).toBe(false);
      expect(result.code).toBe('EXTERNAL-SRC-SIGNATURE-INVALID');
    });

    it('rejects a replayed request outside the tolerance window', () => {
      const oldTimestamp = String(Math.floor(now / 1000) - 3600);
      const signature = sign(oldTimestamp, body);

      const result = vault.verifyWebhookSignature({
        secret,
        signature,
        timestamp: oldTimestamp,
        rawBody: body,
        now,
      });

      expect(result.ok).toBe(false);
      expect(result.code).toBe('EXTERNAL-SRC-SIGNATURE-EXPIRED');
    });

    it('rejects a missing or malformed signature', () => {
      expect(vault.verifyWebhookSignature({ secret, signature: '', rawBody: body }).code).toBe(
        'EXTERNAL-SRC-SIGNATURE-MISSING',
      );
      expect(
        vault.verifyWebhookSignature({ secret, signature: 'not-hex', rawBody: body }).code,
      ).toBe('EXTERNAL-SRC-SIGNATURE-INVALID');
    });
  });
});
