import { Injectable, Logger, Optional } from '@nestjs/common';

/**
 * Sprint 26 — instrument master enrichment from the documented Surya Engine
 * API (`API Docs/Surya_ExternalEngine_API_Integration_Documentation_31082026.md`,
 * FO Contract dataset `/api/v1/MasterData/data?definitionId=1`).
 *
 * The Vega/TalkStrategy order API requires an instrument `Token`; some provider
 * webhooks (Aalap) supply underlying + expiry + strike + option type but no
 * token. This resolver maps those four values to the exchange contract master
 * and returns the token + board lot size from the authoritative source. It
 * never guesses: no match or an ambiguous match returns null.
 *
 * Configured by environment:
 *   SURYA_BASE_URL       e.g. http://192.168.190.120:9191
 *   SURYA_API_KEY        sent as X-API-KEY
 *   SURYA_CLIENT_CODE    optional, sent as X-CLIENT-CODE
 *   SURYA_DEFINITION_ID  default "1" (FO Contract)
 *   SURYA_TIMEOUT_MS     default 8000
 */

export interface InstrumentMasterConfig {
  baseUrl: string;
  apiKey: string;
  clientCode: string | null;
  definitionId: string;
  timeoutMs: number;
}

export interface InstrumentMasterState {
  configured: boolean;
  baseUrl?: string;
  definitionId?: string;
  error?: string;
}

export interface InstrumentMasterQuery {
  underlying: string;
  expiry: string | null;
  strike: number | null;
  side: string;
}

export interface ResolvedContract {
  underlying: string;
  expiry: string;
  strike: number;
  side: 'CE' | 'PE';
  token: string;
  lotSize: number | null;
}

interface CacheEntry {
  value: ResolvedContract | null;
  expiresAt: number;
}

interface InstrumentMasterOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function loadInstrumentMasterConfig(env: NodeJS.ProcessEnv = process.env): {
  state: InstrumentMasterState;
  config: InstrumentMasterConfig | null;
} {
  const baseUrl = env.SURYA_BASE_URL?.trim() ?? '';
  const apiKey = env.SURYA_API_KEY?.trim() ?? '';
  if (!baseUrl && !apiKey) {
    return { state: { configured: false }, config: null };
  }
  if (!baseUrl || !apiKey) {
    return {
      state: {
        configured: false,
        baseUrl: baseUrl || undefined,
        error: 'INSTRUMENT_MASTER_CONFIG_INVALID: SURYA_BASE_URL and SURYA_API_KEY are both required',
      },
      config: null,
    };
  }
  if (!isHttpUrl(baseUrl)) {
    return {
      state: {
        configured: false,
        error: 'INSTRUMENT_MASTER_CONFIG_INVALID: SURYA_BASE_URL must be an absolute http(s) URL',
      },
      config: null,
    };
  }
  const timeoutRaw = Number(env.SURYA_TIMEOUT_MS ?? 8000);
  const timeoutMs = Number.isFinite(timeoutRaw) ? Math.min(60000, Math.max(1000, timeoutRaw)) : 8000;
  const definitionId = (env.SURYA_DEFINITION_ID ?? '1').trim() || '1';

  return {
    state: { configured: true, baseUrl, definitionId },
    config: {
      baseUrl: baseUrl.replace(/\/+$/, ''),
      apiKey,
      clientCode: env.SURYA_CLIENT_CODE?.trim() || null,
      definitionId,
      timeoutMs,
    },
  };
}

function normaliseDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : trimmed;
}

@Injectable()
export class InstrumentMasterService {
  private readonly logger = new Logger(InstrumentMasterService.name);
  private readonly state: InstrumentMasterState;
  private readonly config: InstrumentMasterConfig | null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor(@Optional() options?: InstrumentMasterOptions) {
    const loaded = loadInstrumentMasterConfig(options?.env ?? process.env);
    this.state = loaded.state;
    this.config = loaded.config;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.now = options?.now ?? (() => Date.now());
  }

  status(): InstrumentMasterState {
    return { ...this.state };
  }

  isConfigured(): boolean {
    return this.state.configured && Boolean(this.config);
  }

  clearCache(): void {
    this.cache.clear();
  }

  cacheStats(): { entries: number; hits: number; misses: number; hitRate: number } {
    const lookups = this.cacheHits + this.cacheMisses;
    return {
      entries: this.cache.size,
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate: lookups > 0 ? Math.round((this.cacheHits / lookups) * 10000) / 100 : 0,
    };
  }

  /**
   * Resolves one option contract to its exchange token and board lot size.
   * Returns null when no contract matches uniquely or the master is unreachable.
   */
  async resolve(query: InstrumentMasterQuery): Promise<ResolvedContract | null> {
    if (!this.config) return null;
    const underlying = (query.underlying ?? '').trim().toUpperCase();
    const expiry = normaliseDate(query.expiry);
    const side = (query.side ?? '').trim().toUpperCase();
    const strike = query.strike;

    if (!underlying || !expiry || strike === null || !Number.isFinite(strike) || strike <= 0) {
      return null;
    }
    if (side !== 'CE' && side !== 'PE') return null;

    const cacheKey = `${underlying}|${expiry}|${strike}|${side}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > this.now()) {
      this.cacheHits += 1;
      return cached.value;
    }

    this.cacheMisses += 1;
    const value = await this.lookup({ underlying, expiry, strike, side });
    const ttl = value ? this.msUntilNextUtcMidnight() : 5 * 60_000;
    this.cache.set(cacheKey, { value, expiresAt: this.now() + ttl });
    return value;
  }

  private async lookup(
    query: { underlying: string; expiry: string; strike: number; side: 'CE' | 'PE' },
  ): Promise<ResolvedContract | null> {
    const config = this.config!;
    const params = new URLSearchParams({
      definitionId: config.definitionId,
      page: '1',
      pageSize: '50',
      TckrSymb: query.underlying,
      XpryDt: query.expiry,
      StrkPric: String(query.strike),
      OptnTp: query.side,
    });
    const url = `${config.baseUrl}/api/v1/MasterData/data?${params.toString()}`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-API-KEY': config.apiKey,
    };
    if (config.clientCode) headers['X-CLIENT-CODE'] = config.clientCode;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const response = await this.fetchImpl(url, { method: 'GET', headers, signal: controller.signal });
      const text = await response.text();
      if (!response.ok) {
        this.logger.warn(`Surya master data returned HTTP ${response.status} for ${query.underlying}`);
        return null;
      }
      let body: any;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        this.logger.warn('Surya master data returned unparseable JSON');
        return null;
      }
      if (!body || body.success === false) return null;
      const rows: unknown[] = Array.isArray(body?.data?.rows) ? body.data.rows : [];
      return this.pickUnique(rows, query);
    } catch (error) {
      this.logger.warn(
        `Surya master data lookup failed for ${query.underlying}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private pickUnique(
    rows: unknown[],
    query: { underlying: string; expiry: string; strike: number; side: 'CE' | 'PE' },
  ): ResolvedContract | null {
    const matches = rows
      .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
      .filter((row) => {
        const symbol = String(row.TckrSymb ?? '').trim().toUpperCase();
        const expiry = normaliseDate(row.XpryDt);
        const strike = Number(row.StrkPric);
        const optionType = String(row.OptnTp ?? '').trim().toUpperCase();
        const token = String(row.FinInstrmId ?? '').trim();
        return (
          symbol === query.underlying &&
          expiry === query.expiry &&
          Number.isFinite(strike) &&
          strike === query.strike &&
          optionType === query.side &&
          /^\d+$/.test(token) &&
          Number(token) > 0
        );
      });

    if (matches.length !== 1) {
      if (matches.length > 1) {
        this.logger.warn(
          `Surya master data returned ${matches.length} contracts for ${query.underlying} ${query.expiry} ${query.strike} ${query.side}; not guessing`,
        );
      }
      return null;
    }

    const row = matches[0];
    const lotRaw = Number(row.NewBrdLotQty ?? row.MinLot);
    return {
      underlying: query.underlying,
      expiry: query.expiry,
      strike: query.strike,
      side: query.side,
      token: String(row.FinInstrmId).trim(),
      lotSize: Number.isFinite(lotRaw) && lotRaw > 0 ? Math.round(lotRaw) : null,
    };
  }

  private msUntilNextUtcMidnight(): number {
    const now = new Date(this.now());
    const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    return Math.max(60_000, next - now.getTime());
  }
}
