import { describe, it, expect, vi } from 'vitest';
import { ExternalAuthType } from '@prisma/client';
import { HttpProviderAdapter } from '../modules/external-source/provider-adapters/http-provider-adapter';
import {
  ProviderContext,
  ProviderContractError,
} from '../modules/external-source/provider-adapters/provider-adapter';

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return {
    sourceId: 'source-1',
    provider: 'AALAP',
    baseUrl: 'https://provider.example',
    authType: ExternalAuthType.API_KEY,
    clientId: null,
    username: null,
    credentials: { apiKey: 'key-123' },
    settings: {},
    ...overrides,
  };
}

function response(status: number, body: unknown, ok = status >= 200 && status < 300) {
  return {
    ok,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as Response;
}

describe('declarative HTTP provider adapter (Part 3.1 / 3.2)', () => {
  it('does not invent a connection-test endpoint', async () => {
    const adapter = new HttpProviderAdapter(vi.fn() as any);
    const result = await adapter.testConnection(context());

    expect(result.ok).toBe(false);
    expect(result.code).toBe('EXTERNAL-SRC-ENDPOINT-NOT-CONFIGURED');
  });

  it('reports authentication failure distinctly from a network failure', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: any) => response(401, { error: 'unauthorized' }));
    const adapter = new HttpProviderAdapter(fetchMock as any);

    const result = await adapter.testConnection(
      context({ settings: { endpoints: { test: { path: '/health' } } } }),
    );

    expect(result.ok).toBe(false);
    expect(result.code).toBe('EXTERNAL-SRC-AUTH-FAILED');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][1] as any).headers['x-api-key']).toBe('key-123');
  });

  it('reads the catalog through configured paths and never invents ids', async () => {
    const fetchMock = vi.fn(async () =>
      response(200, {
        data: {
          strategies: [
            { id: 'IVS-1', label: 'IV Spread', active: 'false', updated: '2026-12-01T10:00:00Z' },
            { id: 'IC-1', label: 'Iron Condor', active: 'true' },
          ],
        },
      }),
    );
    const adapter = new HttpProviderAdapter(fetchMock as any);

    const result = await adapter.listStrategies(
      context({
        settings: {
          endpoints: { listStrategies: { path: '/strategies', itemsPath: 'data.strategies' } },
          catalogMapping: {
            externalStrategyId: 'id',
            name: 'label',
            isTradable: 'active',
            providerUpdatedAt: 'updated',
          },
          catalogComplete: true,
        },
      }),
    );

    expect(result.complete).toBe(true);
    expect(result.strategies).toEqual([
      expect.objectContaining({
        externalStrategyId: 'IVS-1',
        name: 'IV Spread',
        isTradable: false,
        providerUpdatedAt: new Date('2026-12-01T10:00:00Z'),
      }),
      expect.objectContaining({ externalStrategyId: 'IC-1', isTradable: true, providerUpdatedAt: null }),
    ]);
  });

  it('fails the sync when a catalog item has no stable id', async () => {
    const fetchMock = vi.fn(async () => response(200, [{ name: 'IV Spread' }]));
    const adapter = new HttpProviderAdapter(fetchMock as any);

    await expect(
      adapter.listStrategies(
        context({ settings: { endpoints: { listStrategies: { path: '/strategies' } } } }),
      ),
    ).rejects.toMatchObject({ code: 'EXTERNAL-SRC-CATALOG-INVALID' });
  });

  it('retries a 5xx response but not a 4xx', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(503, { error: 'busy' }))
      .mockResolvedValueOnce(response(200, { ok: true }));
    const adapter = new HttpProviderAdapter(fetchMock as any);

    const result = await adapter.testConnection(
      context({
        settings: { endpoints: { test: { path: '/health' } }, retryAttempts: 1, retryBackoffMs: 0 },
      }),
    );

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const noRetryFetch = vi.fn(async () => response(404, { error: 'missing' }));
    const second = new HttpProviderAdapter(noRetryFetch as any);
    await second.testConnection(
      context({ settings: { endpoints: { test: { path: '/health' } }, retryAttempts: 3, retryBackoffMs: 0 } }),
    );
    expect(noRetryFetch).toHaveBeenCalledTimes(1);
  });

  it('exchanges credentials for a token once, then reuses it', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init: any) => {
      calls.push(`${init.method} ${url} ${init.headers.authorization ?? ''}`);
      if (url.endsWith('/auth')) {
        return response(200, { access_token: 'token-abc', expires_in: 3600 });
      }
      return response(200, [{ externalStrategyId: 'IVS-1', name: 'IV Spread' }]);
    });
    const adapter = new HttpProviderAdapter(fetchMock as any);
    const ctx = context({
      authType: ExternalAuthType.JWT_LOGIN,
      credentials: { username: 'u', password: 'p' },
      settings: {
        endpoints: {
          auth: { path: '/auth', method: 'POST' },
          listStrategies: { path: '/strategies' },
        },
      },
    });

    await adapter.listStrategies(ctx);
    await adapter.listStrategies(ctx);

    expect(fetchMock).toHaveBeenCalledTimes(3); // auth once, then two catalog reads
    expect(calls[1]).toContain('Bearer token-abc');
    expect(calls[2]).toContain('Bearer token-abc');
  });

  describe('signal parsing', () => {
    const adapter = new HttpProviderAdapter(vi.fn() as any);

    it('reads the canonical envelope when no mapping is configured', () => {
      const envelope = adapter.parseSignal(context(), {
        externalStrategyId: 'IVS-1',
        externalTradeReferenceId: 'AALAP-101',
        direction: 'entry',
        instrument: 'asianpaint',
        legs: [{ action: 'sell', side: 'ce', strike: 24000 }],
      });

      expect(envelope.direction).toBe('ENTRY');
      expect(envelope.instrument).toBe('asianpaint');
      expect(envelope.legs).toEqual([expect.objectContaining({ action: 'SELL', side: 'CE', strike: 24000 })]);
    });

    it('reads provider-specific field paths', () => {
      const envelope = adapter.parseSignal(
        context({
          settings: {
            signalMapping: {
              externalStrategyId: 'strategy.id',
              externalTradeReferenceId: 'tradeRef',
              direction: 'action',
              instrument: 'scrip',
              tradingDate: 'date',
            },
          },
        }),
        {
          strategy: { id: 'IVS-1' },
          tradeRef: 'AALAP-202',
          action: 'EXIT',
          scrip: 'MRF',
          date: '2026-12-15',
        },
      );

      expect(envelope).toMatchObject({
        externalStrategyId: 'IVS-1',
        externalTradeReferenceId: 'AALAP-202',
        direction: 'EXIT',
        instrument: 'MRF',
        tradingDate: '2026-12-15',
      });
    });

    it('rejects a signal with no trade reference instead of guessing one', () => {
      expect(() =>
        adapter.parseSignal(context(), {
          externalStrategyId: 'IVS-1',
          direction: 'ENTRY',
          instrument: 'NIFTY',
        }),
      ).toThrowError(ProviderContractError);

      try {
        adapter.parseSignal(context(), {
          externalStrategyId: 'IVS-1',
          direction: 'ENTRY',
          instrument: 'NIFTY',
        });
      } catch (error) {
        expect((error as ProviderContractError).code).toBe('EXTERNAL-SRC-SIGNAL-INVALID');
        expect((error as ProviderContractError).message).toMatch(/externalTradeReferenceId/);
      }
    });

    it('rejects an unknown direction', () => {
      expect(() =>
        adapter.parseSignal(context(), {
          externalStrategyId: 'IVS-1',
          externalTradeReferenceId: 'AALAP-1',
          direction: 'SQUARE_OFF',
          instrument: 'NIFTY',
        }),
      ).toThrowError(/SQUARE_OFF/);
    });
  });
});
