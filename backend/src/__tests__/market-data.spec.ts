import { describe, expect, it } from 'vitest';
import { HttpException } from '@nestjs/common';
import {
  GaneshClient,
  GaneshClientConfig,
  GaneshError,
  evaluateGaneshFreshness,
  loadGaneshClientConfig,
} from '../modules/market-data';
import { GaneshMarketDataService } from '../modules/market-data/market-data.service';
import { GaneshCandle } from '../modules/market-data/ganesh.client';

type MockReply = { status: number; body: string };

function mockFetch(
  handler: (url: string, init?: RequestInit) => MockReply | Promise<MockReply>,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const reply = await handler(url, init);
    return {
      status: reply.status,
      ok: reply.status >= 200 && reply.status < 300,
      text: async () => reply.body,
    } as unknown as Response;
  }) as typeof fetch;
}

const config: GaneshClientConfig = {
  baseUrl: 'http://ganesh.test',
  username: 'user',
  password: 'pass-secret',
  xbypass: 'bypass-secret',
  timeoutMs: 5000,
  maxPages: 5,
  defaultMaxAgeMs: 60_000,
};

function loginReply(token = 'tok_' + 'x'.repeat(24)) {
  return {
    status: 200,
    body: JSON.stringify({ Status: true, Result: { AccessToken: token, TokenExpiresIn: 3600 } }),
  };
}

function candle(ts: number, open = 100, high = 105, low = 99, close = 104): GaneshCandle {
  return { timestamp: ts, token: 4, open, high, low, close };
}

describe('Ganesh config + client', () => {
  it('reports missing configuration without inventing credentials', async () => {
    const loaded = loadGaneshClientConfig({ GANESH_BASE_URL: 'http://ganesh.test' });
    expect(loaded.config).toBeNull();
    expect(loaded.state.configured).toBe(false);
    expect(loaded.state.error).toContain('GANESH_USERNAME');
    const client = new GaneshClient(null);
    expect(client.isConfigured()).toBe(false);
    await expect(
      client.getOhlc({ token: 4, instrument: 'IXCM', bucketSize: '1 min', from: 1, to: 2 }),
    ).rejects.toMatchObject({ code: 'GANESH_CONFIG_INVALID' });
  });

  it('logs in, paginates, maps candles and sends required headers/body', async () => {
    let loginCalls = 0;
    const ohlcBodies: Array<Record<string, unknown>> = [];
    const fetchImpl = mockFetch(async (url, init) => {
      if (url.endsWith('/api/Auth/Login')) {
        loginCalls += 1;
        const headers = init?.headers as Record<string, string>;
        expect(headers['x-bypass']).toBe('bypass-secret');
        const body = JSON.parse(String(init?.body));
        expect(body).toEqual({ UserName: 'user', Password: 'pass-secret' });
        return loginReply();
      }
      if (url.endsWith('/api/Broadcast/GetOHLC')) {
        const headers = init?.headers as Record<string, string>;
        expect(headers.Authorization).toMatch(/^Bearer tok_/);
        expect(headers['x-bypass']).toBe('bypass-secret');
        const body = JSON.parse(String(init?.body));
        ohlcBodies.push(body);
        if (ohlcBodies.length === 1) {
          return {
            status: 200,
            body: JSON.stringify({
              Status: true,
              Result: {
                Data: [{ Timestamp: 1000, Token: 4, Open: 100, High: 105, Low: 99, Close: 104 }],
                NextCursor: 2000,
                HasMore: true,
              },
            }),
          };
        }
        return {
          status: 200,
          body: JSON.stringify({
            Status: true,
            Result: {
              Data: [{ Timestamp: 2000, Token: 4, Open: 104, High: 108, Low: 103, Close: 107 }],
              NextCursor: null,
              HasMore: false,
            },
          }),
        };
      }
      throw new Error(`unexpected URL ${url}`);
    });
    const client = new GaneshClient(config, { fetchImpl, now: () => 10_000 });
    const result = await client.getOhlc({
      token: 4,
      instrument: 'IXCM',
      bucketSize: '1 min',
      from: 1000,
      to: 3000,
      pageSize: 1,
    });
    expect(loginCalls).toBe(1);
    expect(result.pages).toBe(2);
    expect(result.candles).toHaveLength(2);
    expect(result.candles[1]).toEqual({
      timestamp: 2000,
      token: 4,
      open: 104,
      high: 108,
      low: 103,
      close: 107,
    });
    expect(ohlcBodies[0].cursor).toBeNull();
    expect(ohlcBodies[1].cursor).toBe(2000);
    expect(ohlcBodies[0].instrument).toBe('IXCM');
    expect(ohlcBodies[0].AlgoIQToken).toBe(0);
  });

  it('re-authenticates once on 401 and fails closed on API errors', async () => {
    let loginCalls = 0;
    let ohlcCalls = 0;
    const fetchImpl = mockFetch(async (url) => {
      if (url.endsWith('/api/Auth/Login')) {
        loginCalls += 1;
        return loginReply('tok_' + String(loginCalls).repeat(24));
      }
      ohlcCalls += 1;
      if (ohlcCalls === 1) return { status: 401, body: '{"Message":"expired"}' };
      return {
        status: 200,
        body: JSON.stringify({
          Status: true,
          Result: { Data: [{ Timestamp: 1000, Token: 4, Open: 1, High: 1, Low: 1, Close: 1 }], NextCursor: null, HasMore: false },
        }),
      };
    });
    const client = new GaneshClient(config, { fetchImpl, now: () => 10_000 });
    const result = await client.getOhlc({ token: 4, instrument: 'IXCM', bucketSize: '1 min', from: 1, to: 2000, pageSize: 10 });
    expect(result.candles).toHaveLength(1);
    expect(loginCalls).toBe(2);
    expect(ohlcCalls).toBe(2);

    const failing = new GaneshClient(config, {
      fetchImpl: mockFetch(async (url) => {
        if (url.endsWith('/api/Auth/Login')) return loginReply();
        return { status: 200, body: JSON.stringify({ Status: false, StatusCode: 400, Message: 'bad bucket' }) };
      }),
      now: () => 10_000,
    });
    await expect(
      failing.getOhlc({ token: 4, instrument: 'IXCM', bucketSize: 'bad', from: 1, to: 2000, pageSize: 10 }),
    ).rejects.toMatchObject({ code: 'GANESH_API_ERROR' });
  });

  it('rejects invalid request parameters before any network call', async () => {
    const client = new GaneshClient(config, {
      fetchImpl: mockFetch(() => {
        throw new Error('network should not be called');
      }),
      now: () => 10_000,
    });
    await expect(
      client.getOhlc({ token: 0, instrument: 'IXCM', bucketSize: '1 min', from: 1, to: 2 }),
    ).rejects.toMatchObject({ code: 'GANESH_INVALID_REQUEST' });
    await expect(
      client.getOhlc({ token: 4, instrument: 'IXCM', bucketSize: '1 min', from: 2, to: 1 }),
    ).rejects.toMatchObject({ code: 'GANESH_INVALID_REQUEST' });
    await expect(
      client.getOhlc({ token: 4, instrument: 'IXCM', bucketSize: '1 min', from: 1, to: 2, pageSize: 2001 }),
    ).rejects.toMatchObject({ code: 'GANESH_INVALID_REQUEST' });
  });

  it('does not expose credentials in client status', () => {
    const client = new GaneshClient(config, { fetchImpl: mockFetch(() => loginReply()), now: () => 10_000 });
    const serialized = JSON.stringify(client.status());
    expect(serialized).not.toContain('pass-secret');
    expect(serialized).not.toContain('bypass-secret');
    expect(serialized).not.toContain('user');
  });
});

describe('Ganesh freshness/integrity gate', () => {
  const freshCandle = candle(950_000);
  it('accepts fresh valid candles', () => {
    const result = evaluateGaneshFreshness([freshCandle], { now: 1_000_000, maxAgeMs: 60_000 });
    expect(result.status).toBe('FRESH');
    expect(result.fresh).toBe(true);
    expect(result.ageMs).toBe(50_000);
    expect(result.issues).toEqual([]);
  });

  it('blocks empty, stale, duplicate, out-of-order, invalid-OHLC and future data', () => {
    expect(evaluateGaneshFreshness([], { now: 1_000_000, maxAgeMs: 60_000 }).status).toBe('EMPTY');
    expect(evaluateGaneshFreshness([candle(800_000)], { now: 1_000_000, maxAgeMs: 60_000 }).status).toBe('STALE');
    const dup = evaluateGaneshFreshness([candle(950_000), candle(950_000)], { now: 1_000_000, maxAgeMs: 60_000 });
    expect(dup.status).toBe('INVALID');
    expect(dup.issues.some((issue) => issue.includes('DUPLICATE'))).toBe(true);
    const order = evaluateGaneshFreshness([candle(960_000), candle(950_000)], { now: 1_000_000, maxAgeMs: 60_000 });
    expect(order.status).toBe('INVALID');
    expect(order.issues.some((issue) => issue.includes('OUT_OF_ORDER'))).toBe(true);
    const badOhlc = evaluateGaneshFreshness([candle(950_000, 100, 99, 101, 100)], { now: 1_000_000, maxAgeMs: 60_000 });
    expect(badOhlc.status).toBe('INVALID');
    expect(badOhlc.issues.some((issue) => issue.includes('OHLC invariant'))).toBe(true);
    const future = evaluateGaneshFreshness([candle(1_100_000)], { now: 1_000_000, maxAgeMs: 60_000 });
    expect(future.status).toBe('INVALID');
    expect(future.issues.some((issue) => issue.includes('FUTURE'))).toBe(true);
  });
});

describe('GaneshMarketDataService fail-closed gate', () => {
  function serviceWithCandle(timestampOffsetMs: number, overrides?: Record<string, unknown>) {
    const fetchImpl = mockFetch(async (url) => {
      if (url.endsWith('/api/Auth/Login')) return loginReply();
      const ts = Date.now() + timestampOffsetMs;
      return {
        status: 200,
        body: JSON.stringify({
          Status: true,
          Result: {
            Data: [{ Timestamp: ts, Token: 4, Open: 100, High: 105, Low: 99, Close: 104, ...overrides }],
            NextCursor: null,
            HasMore: false,
          },
        }),
      };
    });
    const client = new GaneshClient(config, { fetchImpl, now: () => Date.now() });
    return new GaneshMarketDataService(client);
  }

  it('returns validated candles when fresh', async () => {
    const service = serviceWithCandle(-5_000);
    const result = await service.getOhlc({ token: 4, lookbackMinutes: 60, maxAgeMs: 60_000 });
    expect(result.source).toBe('GANESH');
    expect(result.candles).toHaveLength(1);
    expect(result.freshness.status).toBe('FRESH');
    expect(result.usedInDecision).toBe(false);
  });

  it('throws 503 on stale data when requireFresh=true, but returns stale when explicitly disabled', async () => {
    const service = serviceWithCandle(-10 * 60_000);
    await expect(service.getOhlc({ token: 4, maxAgeMs: 60_000 })).rejects.toMatchObject({
      status: 503,
    });
    try {
      await service.getOhlc({ token: 4, maxAgeMs: 60_000 });
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      const response = (error as HttpException).getResponse() as Record<string, unknown>;
      expect(response.code).toBe('GANESH_DATA_STALE');
    }
    const historical = await service.getOhlc({
      token: 4,
      maxAgeMs: 60_000,
      requireFresh: false,
    });
    expect(historical.freshness.status).toBe('STALE');
    expect(historical.candles).toHaveLength(1);
  });

  it('throws 503 on invalid OHLC even when freshness is not required', async () => {
    const service = serviceWithCandle(-5_000, { High: 90, Low: 110 });
    await expect(
      service.getOhlc({ token: 4, maxAgeMs: 60_000, requireFresh: false }),
    ).rejects.toMatchObject({ status: 503 });
  });
});
