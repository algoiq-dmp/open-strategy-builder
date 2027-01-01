import { describe, it, expect, vi } from 'vitest';
import {
  InstrumentMasterService,
  loadInstrumentMasterConfig,
} from '../modules/reference-data/instrument-master.service';
import { buildServiceSignature } from '../modules/integration-settings/execution-service-auth.service';

describe('Surya instrument master resolver (Sprint 26, relocated reference-data)', () => {
  const config = {
    SURYA_BASE_URL: 'http://surya.test:9191',
    SURYA_API_KEY: 'surya-key',
    SURYA_CLIENT_CODE: 'algoiq',
  };

  it('is disabled unless both base URL and API key are configured', () => {
    expect(loadInstrumentMasterConfig({}).state.configured).toBe(false);
    const partial = loadInstrumentMasterConfig({ SURYA_BASE_URL: 'http://surya.test:9191' });
    expect(partial.state.configured).toBe(false);
    expect(partial.state.error).toMatch(/SURYA_BASE_URL and SURYA_API_KEY/);

    const ok = loadInstrumentMasterConfig(config);
    expect(ok.state).toMatchObject({ configured: true, baseUrl: 'http://surya.test:9191', definitionId: '1' });
    expect(JSON.stringify(ok.state)).not.toContain('surya-key');
  });

  it('resolves a unique contract to its token and board lot size, and caches it', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: true,
          data: {
            rows: [
              { FinInstrmId: '24500', TckrSymb: 'ASIANPAINT', XpryDt: '2026-12-24', StrkPric: '24000', OptnTp: 'CE', NewBrdLotQty: '250' },
              { FinInstrmId: '24501', TckrSymb: 'ASIANPAINT', XpryDt: '2026-12-24', StrkPric: '23000', OptnTp: 'PE', NewBrdLotQty: '250' },
            ],
          },
        }),
    }));
    const master = new InstrumentMasterService({
      env: config,
      fetchImpl: fetchMock as any,
      now: () => Date.UTC(2026, 11, 16, 5, 0, 0),
    });

    const resolved = await master.resolve({
      underlying: 'asianpaint',
      expiry: '2026-12-24',
      strike: 24000,
      side: 'CE',
    });
    expect(resolved).toEqual({
      underlying: 'ASIANPAINT',
      expiry: '2026-12-24',
      strike: 24000,
      side: 'CE',
      token: '24500',
      lotSize: 250,
    });

    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(String(url));
    expect(parsed.pathname).toBe('/api/v1/MasterData/data');
    expect(parsed.searchParams.get('definitionId')).toBe('1');
    expect(parsed.searchParams.get('TckrSymb')).toBe('ASIANPAINT');
    expect(parsed.searchParams.get('XpryDt')).toBe('2026-12-24');
    expect(parsed.searchParams.get('StrkPric')).toBe('24000');
    expect(parsed.searchParams.get('OptnTp')).toBe('CE');
    expect((init?.headers as Record<string, string>)['X-API-KEY']).toBe('surya-key');
    expect((init?.headers as Record<string, string>)['X-CLIENT-CODE']).toBe('algoiq');

    // Second identical query is served from the cache - no second HTTP call.
    await master.resolve({ underlying: 'ASIANPAINT', expiry: '2026-12-24', strike: 24000, side: 'CE' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never guesses on ambiguous or missing matches', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: true,
          data: {
            rows: [
              { FinInstrmId: '1', TckrSymb: 'NIFTY', XpryDt: '2026-12-24', StrkPric: '24000', OptnTp: 'CE', NewBrdLotQty: '50' },
              { FinInstrmId: '2', TckrSymb: 'NIFTY', XpryDt: '2026-12-24', StrkPric: '24000', OptnTp: 'CE', NewBrdLotQty: '50' },
            ],
          },
        }),
    }));
    const master = new InstrumentMasterService({ env: config, fetchImpl: fetchMock as any });

    expect(
      await master.resolve({ underlying: 'NIFTY', expiry: '2026-12-24', strike: 24000, side: 'CE' }),
    ).toBeNull();
    expect(
      await master.resolve({ underlying: 'NIFTY', expiry: '2026-12-24', strike: 25000, side: 'CE' }),
    ).toBeNull();
  });

  it('returns null instead of throwing when the master errors', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 503, text: async () => 'down' }));
    const master = new InstrumentMasterService({ env: config, fetchImpl: fetchMock as any });
    expect(
      await master.resolve({ underlying: 'NIFTY', expiry: '2026-12-24', strike: 24000, side: 'CE' }),
    ).toBeNull();
  });
});

describe('service request signature (shared integration auth)', () => {
  it('is deterministic and covers method, path, body hash, timestamp and nonce', () => {
    const base = {
      method: 'POST',
      path: '/api/execution/service/handshake',
      rawBody: '{"verifyCallback":false}',
      timestamp: '1766000000',
      nonce: 'nonce-1',
      secret: 'secret',
    };
    const signature = buildServiceSignature(base);
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(buildServiceSignature({ ...base })).toBe(signature);

    expect(buildServiceSignature({ ...base, rawBody: '{"verifyCallback":true}' })).not.toBe(signature);
    expect(buildServiceSignature({ ...base, path: '/api/integration-settings/kuber-alpha' })).not.toBe(signature);
    expect(buildServiceSignature({ ...base, timestamp: '1766000001' })).not.toBe(signature);
    expect(buildServiceSignature({ ...base, nonce: 'nonce-2' })).not.toBe(signature);
    expect(buildServiceSignature({ ...base, secret: 'other' })).not.toBe(signature);
  });
});
