import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { CredentialVaultService } from '../external-source/credential-vault.service';

export interface KuberAlphaIntegrationConfig {
  baseUrl: string;
  username: string;
  password: string;
  serviceId: string;
  apiKey: string;
}

export interface SaveKuberAlphaIntegrationInput {
  baseUrl?: string;
  username?: string;
  password?: string;
  serviceId?: string;
  apiKey?: string;
}

export interface KuberAlphaIntegrationStatus {
  provider: 'kuber-alpha';
  baseUrl: string;
  username: string;
  serviceId: string;
  hasPassword: boolean;
  hasApiKey: boolean;
  configured: boolean;
  source: 'saved' | 'environment' | 'none';
  updatedAt: string | null;
  updatedBy: string | null;
  handshakeUrl: string | null;
}

export interface HandshakeLegResult {
  ok: boolean;
  status: number;
  serviceId?: string | null;
  latencyMs: number;
  message: string;
}

export interface KuberAlphaHandshakeCallResult {
  ok: boolean;
  status: number;
  verifiedServiceId: string | null;
  handshakeId: string | null;
  callback: HandshakeLegResult | null;
  latencyMs: number;
  message: string;
}

export interface KuberAlphaHandshakeTestResult {
  ok: boolean;
  testedAt: string;
  login: HandshakeLegResult & { username?: string | null; role?: string | null };
  sfToKa: HandshakeLegResult;
  kaToSf: HandshakeLegResult | null;
  error: string | null;
}

interface StoredIntegrationSettings {
  version: 1;
  provider: 'kuber-alpha';
  cipher: string;
  updatedAt: string;
  updatedBy: string;
}

const VAULT_AAD = 'integration:kuber-alpha';

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildServiceSignature(
  method: string,
  requestPath: string,
  rawBody: string,
  timestamp: string,
  nonce: string,
  secret: string,
): string {
  const bodyHash = createHash('sha256').update(rawBody, 'utf8').digest('hex');
  const canonical = [method.toUpperCase(), requestPath, bodyHash, timestamp, nonce].join('\n');
  return createHmac('sha256', secret).update(canonical).digest('hex');
}

function asLegResult(value: unknown): HandshakeLegResult | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return {
    ok: record.ok === true,
    status: Number.isFinite(Number(record.status)) ? Number(record.status) : 0,
    serviceId:
      typeof record.serviceId === 'string'
        ? record.serviceId
        : typeof record.verifiedServiceId === 'string'
          ? record.verifiedServiceId
          : null,
    latencyMs: Number.isFinite(Number(record.latencyMs)) ? Number(record.latencyMs) : 0,
    message: typeof record.message === 'string' ? record.message : '',
  };
}

/**
 * Server-side encrypted settings for the Strategy Factory <-> Kuber Alpha link.
 *
 * Secrets (password/API key) are sealed with the existing AES-256-GCM credential
 * vault and persisted to an ignored local file; the API only ever returns masked
 * status flags. Existing environment variables seed the first save so local
 * credentials become visible/editable in Settings without committing secrets.
 */
@Injectable()
export class IntegrationSettingsService implements OnModuleInit {
  private readonly logger = new Logger(IntegrationSettingsService.name);
  private readonly settingsPath: string;
  private config: KuberAlphaIntegrationConfig | null = null;
  private stored: StoredIntegrationSettings | null = null;

  constructor(private readonly vault: CredentialVaultService) {
    const customPath = process.env.INTEGRATION_SETTINGS_PATH?.trim();
    this.settingsPath = customPath
      ? path.resolve(customPath)
      : path.resolve(process.cwd(), '.data', 'integration-settings.json');
  }

  onModuleInit(): void {
    this.loadFromDisk();
    if (!this.config) {
      const seeded = this.fromEnvironment();
      if (seeded.baseUrl || seeded.username || seeded.password || seeded.apiKey) {
        try {
          this.persist(seeded, 'environment-bootstrap');
          this.logger.log('Seeded encrypted Kuber Alpha integration settings from environment');
        } catch (error) {
          this.logger.warn(
            `Could not seed Kuber Alpha integration settings: ${(error as Error)?.message || error}`,
          );
        }
      }
    }
    this.applyRuntimeEnvironment();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.settingsPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')) as StoredIntegrationSettings;
      if (!parsed || parsed.provider !== 'kuber-alpha' || !parsed.cipher) return;
      const opened = this.vault.open<KuberAlphaIntegrationConfig>(parsed.cipher, VAULT_AAD);
      this.config = this.normalizeConfig(opened);
      this.stored = parsed;
    } catch (error) {
      this.logger.error(
        `Saved Kuber Alpha integration settings could not be opened; credentials must be saved again: ${(error as Error)?.message || error}`,
      );
      this.config = null;
      this.stored = null;
    }
  }

  private normalizeConfig(value: Partial<KuberAlphaIntegrationConfig> | null | undefined): KuberAlphaIntegrationConfig {
    return {
      baseUrl: normalizeBaseUrl(String(value?.baseUrl || '')),
      username: String(value?.username || '').trim(),
      password: String(value?.password || ''),
      serviceId: String(value?.serviceId || 'strategy-factory').trim() || 'strategy-factory',
      apiKey: String(value?.apiKey || '').trim(),
    };
  }

  private fromEnvironment(): KuberAlphaIntegrationConfig {
    return this.normalizeConfig({
      baseUrl: process.env.KUBER_ALPHA_BASE_URL,
      username: process.env.KUBER_ALPHA_USERNAME,
      password: process.env.KUBER_ALPHA_PASSWORD,
      serviceId: process.env.KUBER_ALPHA_SERVICE_ID || 'strategy-factory',
      apiKey: process.env.KUBER_ALPHA_SERVICE_SECRET,
    });
  }

  private persist(config: KuberAlphaIntegrationConfig, actor: string): void {
    const sealed = this.vault.seal(config, VAULT_AAD);
    const record: StoredIntegrationSettings = {
      version: 1,
      provider: 'kuber-alpha',
      cipher: sealed.cipher,
      updatedAt: new Date().toISOString(),
      updatedBy: actor || 'system',
    };
    const dir = path.dirname(this.settingsPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.settingsPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.settingsPath);
    this.config = config;
    this.stored = record;
  }

  private applyRuntimeEnvironment(): void {
    if (!this.config) return;
    if (this.config.baseUrl) process.env.KUBER_ALPHA_BASE_URL = this.config.baseUrl;
    if (this.config.username) process.env.KUBER_ALPHA_USERNAME = this.config.username;
    if (this.config.password) process.env.KUBER_ALPHA_PASSWORD = this.config.password;
    if (this.config.serviceId) process.env.KUBER_ALPHA_SERVICE_ID = this.config.serviceId;
    if (this.config.apiKey) process.env.KUBER_ALPHA_SERVICE_SECRET = this.config.apiKey;
  }

  getRuntimeConfig(): KuberAlphaIntegrationConfig | null {
    const cfg = this.config ?? this.fromEnvironment();
    return cfg.baseUrl || cfg.username || cfg.password || cfg.apiKey ? { ...cfg } : null;
  }

  /** Shared API key used for outbound SF -> KA service signatures. */
  getServiceApiKey(): string | null {
    return this.config?.apiKey?.trim() || process.env.KUBER_ALPHA_SERVICE_SECRET?.trim() || null;
  }

  /**
   * Secrets accepted for inbound signed callbacks to Strategy Factory:
   * saved shared API key first, then the legacy EXECUTION_SERVICE_SECRET env.
   */
  getInboundVerificationSecrets(): string[] {
    const values = [
      this.getServiceApiKey(),
      process.env.EXECUTION_SERVICE_SECRET?.trim() || null,
    ].filter((value): value is string => Boolean(value));
    return Array.from(new Set(values));
  }

  getStatus(): KuberAlphaIntegrationStatus {
    const cfg = this.config ?? this.fromEnvironment();
    const hasAny = Boolean(cfg.baseUrl || cfg.username || cfg.password || cfg.apiKey);
    return {
      provider: 'kuber-alpha',
      baseUrl: cfg.baseUrl,
      username: cfg.username,
      serviceId: cfg.serviceId || 'strategy-factory',
      hasPassword: Boolean(cfg.password),
      hasApiKey: Boolean(cfg.apiKey),
      configured: Boolean(cfg.baseUrl && cfg.username && cfg.password && cfg.serviceId && cfg.apiKey),
      source: this.config ? 'saved' : hasAny ? 'environment' : 'none',
      updatedAt: this.stored?.updatedAt ?? null,
      updatedBy: this.stored?.updatedBy ?? null,
      handshakeUrl: cfg.baseUrl ? `${cfg.baseUrl}/api/v1/strategy-sync/handshake` : null,
    };
  }

  save(input: SaveKuberAlphaIntegrationInput, actor: string): KuberAlphaIntegrationStatus {
    const base = this.config ?? this.fromEnvironment();
    const baseUrl = normalizeBaseUrl(
      typeof input.baseUrl === 'string' ? input.baseUrl : base.baseUrl,
    );
    if (!baseUrl || !isValidHttpUrl(baseUrl)) {
      throw new BadRequestException('Kuber Alpha base URL must be an absolute http(s) URL');
    }
    const username =
      typeof input.username === 'string' ? input.username.trim() : base.username;
    const serviceId =
      (typeof input.serviceId === 'string' ? input.serviceId.trim() : base.serviceId) ||
      'strategy-factory';
    if (serviceId.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(serviceId)) {
      throw new BadRequestException('Service ID may contain letters, numbers, dot, dash and underscore only');
    }
    const next = this.normalizeConfig({
      baseUrl,
      username,
      password:
        typeof input.password === 'string' && input.password.length > 0
          ? input.password
          : base.password,
      serviceId,
      apiKey:
        typeof input.apiKey === 'string' && input.apiKey.trim().length > 0
          ? input.apiKey.trim()
          : base.apiKey,
    });
    this.persist(next, actor);
    this.applyRuntimeEnvironment();
    return this.getStatus();
  }

  /**
   * Calls KA POST /api/v1/strategy-sync/handshake with a signed service request.
   * When verifyCallback=true Kuber Alpha verifies this request and then calls
   * Strategy Factory's signed /api/execution/service/handshake endpoint.
   */
  async callKuberAlphaHandshake(verifyCallback: boolean): Promise<KuberAlphaHandshakeCallResult> {
    const cfg = this.config ?? this.fromEnvironment();
    const started = Date.now();
    if (!cfg.baseUrl || !isValidHttpUrl(cfg.baseUrl) || !cfg.serviceId || !cfg.apiKey) {
      return {
        ok: false,
        status: 0,
        verifiedServiceId: null,
        handshakeId: null,
        callback: null,
        latencyMs: 0,
        message: 'Kuber Alpha integration settings are incomplete (base URL, service ID and API key are required)',
      };
    }
    const requestPath = '/api/v1/strategy-sync/handshake';
    const rawBody = JSON.stringify({ verifyCallback });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = randomUUID().replace(/-/g, '');
    const signature = buildServiceSignature(
      'POST',
      requestPath,
      rawBody,
      timestamp,
      nonce,
      cfg.apiKey,
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    timer.unref?.();
    try {
      const response = await fetch(`${cfg.baseUrl}${requestPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Id': cfg.serviceId,
          'X-Service-Timestamp': timestamp,
          'X-Service-Nonce': nonce,
          'X-Service-Signature': signature,
        },
        body: rawBody,
        signal: controller.signal,
      });
      const text = await response.text();
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      const latencyMs = Date.now() - started;
      const verifiedServiceId =
        typeof parsed?.verifiedServiceId === 'string' ? parsed.verifiedServiceId : null;
      const handshakeId =
        typeof parsed?.handshakeId === 'string' ? parsed.handshakeId : null;
      const callback = asLegResult(parsed?.callback);
      const inboundOk = response.ok && parsed?.ok !== false && Boolean(verifiedServiceId);
      const ok = inboundOk && (!callback || callback.ok);
      let message = '';
      if (ok) {
        message = callback
          ? 'Kuber Alpha verified SF → KA and completed the KA → SF callback'
          : 'Kuber Alpha verified the signed service handshake';
      } else if (inboundOk && callback && !callback.ok) {
        message = `Kuber Alpha verified SF → KA, but the KA → SF callback failed: ${callback.message || 'unknown error'}`;
      } else {
        message =
          parsed?.message ||
          parsed?.error?.message ||
          `Kuber Alpha handshake failed (HTTP ${response.status})`;
      }
      return {
        ok,
        status: response.status,
        verifiedServiceId,
        handshakeId,
        callback,
        latencyMs,
        message,
      };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'Kuber Alpha handshake timed out after 8s'
          : `Kuber Alpha handshake failed: ${(error as Error)?.message || String(error)}`;
      return {
        ok: false,
        status: 0,
        verifiedServiceId: null,
        handshakeId: null,
        callback: null,
        latencyMs,
        message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Validates the human login credentials and runs the full two-way handshake
   * from the Strategy Factory side (SF -> KA, then KA -> SF callback).
   */
  async testHandshake(): Promise<KuberAlphaHandshakeTestResult> {
    const cfg = this.config ?? this.fromEnvironment();
    const testedAt = new Date().toISOString();
    const login = await this.verifyLogin(cfg);
    const handshake = await this.callKuberAlphaHandshake(true);
    const inboundVerified =
      handshake.status >= 200 && handshake.status < 300 && Boolean(handshake.verifiedServiceId);
    const sfToKa: HandshakeLegResult = {
      ok: inboundVerified,
      status: handshake.status,
      serviceId: handshake.verifiedServiceId,
      latencyMs: handshake.latencyMs,
      message: inboundVerified
        ? 'Strategy Factory → Kuber Alpha signed handshake verified'
        : handshake.message,
    };
    const kaToSf = handshake.callback;
    const ok = login.ok && sfToKa.ok && Boolean(kaToSf?.ok);
    let error: string | null = null;
    if (!ok) {
      if (!login.ok) error = login.message;
      else if (!sfToKa.ok) error = sfToKa.message;
      else if (!kaToSf?.ok) error = kaToSf?.message || 'Kuber Alpha → Strategy Factory callback was not verified';
    }
    return { ok, testedAt, login, sfToKa, kaToSf, error };
  }

  private async verifyLogin(
    cfg: KuberAlphaIntegrationConfig,
  ): Promise<HandshakeLegResult & { username?: string | null; role?: string | null }> {
    const started = Date.now();
    if (!cfg.baseUrl || !isValidHttpUrl(cfg.baseUrl) || !cfg.username || !cfg.password) {
      return {
        ok: false,
        status: 0,
        latencyMs: 0,
        message: 'Kuber Alpha base URL, username and password are required',
      };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    timer.unref?.();
    try {
      const response = await fetch(`${cfg.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ Username: cfg.username, Password: cfg.password }),
        signal: controller.signal,
      });
      const latencyMs = Date.now() - started;
      const text = await response.text();
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      const ok = response.ok && Boolean(parsed?.token);
      return {
        ok,
        status: response.status,
        latencyMs,
        username: typeof parsed?.username === 'string' ? parsed.username : cfg.username,
        role: typeof parsed?.role === 'string' ? parsed.role : null,
        message: ok
          ? 'Kuber Alpha login accepted'
          : `Kuber Alpha login failed (HTTP ${response.status})`,
      };
    } catch (error) {
      return {
        ok: false,
        status: 0,
        latencyMs: Date.now() - started,
        message:
          error instanceof Error && error.name === 'AbortError'
            ? 'Kuber Alpha login timed out after 8s'
            : `Kuber Alpha login failed: ${(error as Error)?.message || String(error)}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
