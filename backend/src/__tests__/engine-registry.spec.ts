import { describe, expect, it } from 'vitest';
import {
  ENGINE_IDS,
  EngineConnectivityService,
  buildRegistryOverview,
  getEngine,
  listEngines,
} from '../modules/engine-registry';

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

const fixedNow = () => new Date('2026-12-16T12:00:00.000Z');

describe('Engine Registry catalog', () => {
  it('registers the documented core engines with evidence and unique ids', () => {
    const engines = listEngines();
    expect(engines.length).toBeGreaterThanOrEqual(12);
    expect(new Set(engines.map((e) => e.id)).size).toBe(engines.length);
    expect(ENGINE_IDS).toEqual(
      expect.arrayContaining([
        'ganesh',
        'surya',
        'suchak',
        'talkdelta',
        'talkoptions',
        'greeks',
        'aalap',
        'kuber-alpha',
        'vega',
        'kavach',
        'lakshmi',
        'garuda',
      ]),
    );
    for (const engine of engines) {
      expect(engine.purpose.length).toBeGreaterThan(10);
      expect(engine.capabilities.length).toBeGreaterThan(0);
      expect(engine.apiEndpoints.length).toBeGreaterThan(0);
      expect(engine.connectivity.method.length).toBeGreaterThan(2);
      expect(engine.connectivity.auth.length).toBeGreaterThan(2);
      expect(engine.inputData.length).toBeGreaterThan(0);
      expect(engine.outputData.length).toBeGreaterThan(0);
      expect(engine.errorCodes.length).toBeGreaterThan(0);
      if (engine.connectivity.documentedBaseUrl) {
        expect(() => new URL(engine.connectivity.documentedBaseUrl!)).not.toThrow();
      }
    }
  });

  it('keeps source-only engines honest and registers Lakshmi as the documented live broadcast feed', () => {
    for (const id of ['kavach', 'garuda']) {
      const engine = getEngine(id);
      expect(engine).toBeDefined();
      expect(['SOURCE_INSPECTION', 'CONTRACT_ONLY']).toContain(engine!.capabilityEvidence);
      expect(engine!.integration.status).toBe('NOT_INTEGRATED');
      expect(engine!.connectivity.documentedBaseUrl).toBeNull();
    }
    expect(getEngine('kavach')?.capabilityEvidence).toBe('SOURCE_INSPECTION');
    expect(getEngine('garuda')?.capabilityEvidence).toBe('CONTRACT_ONLY');
    const lakshmi = getEngine('lakshmi');
    expect(lakshmi?.name).toBe('Lakshmi Algo WebSocket');
    expect(lakshmi?.capabilityEvidence).toBe('DOCUMENTED_API');
    expect(lakshmi?.connectivity.documentedBaseUrl).toBe('wss://wssreact.talkoptions.in/');
    expect(lakshmi?.documentation[0]).toContain('Lakshmi_Algo_WebSocket_API_International_Standard_v1.0');
    expect(getEngine('talkoptions-ws')).toBeUndefined();
  });

  it('builds an overview summary and lists discovered-but-unregistered engines', () => {
    const overview = buildRegistryOverview(fixedNow());
    expect(overview.generatedAt).toBe('2026-12-16T12:00:00.000Z');
    expect(overview.summary.totalEngines).toBe(overview.engines.length);
    expect(overview.summary.integrated + overview.summary.partial + overview.summary.notIntegrated).toBe(
      overview.engines.length,
    );
    expect(overview.discoveredNotRegistered.map((e) => e.name)).toEqual(
      expect.arrayContaining(['Rakshak', 'Chitragupta', 'Manthan']),
    );
  });

  it('returns undefined for unknown engine ids', () => {
    expect(getEngine('hanuman')).toBeUndefined();
  });
});

describe('EngineConnectivityService — read-only probes', () => {
  it('reports Ganesh READY after login and test-auth with no secrets exposed', async () => {
    const password = 'super-secret-pw';
    const token = 'tok_' + 'x'.repeat(30);
    let loginCalls = 0;
    const fetchImpl = mockFetch(async (url, init) => {
      if (url.endsWith('/api/Auth/Login')) {
        loginCalls += 1;
        expect(init?.method).toBe('POST');
        expect((init?.headers as Record<string, string>)['x-bypass']).toBe('bypass-value');
        return {
          status: 200,
          body: JSON.stringify({ Status: true, Result: { AccessToken: token } }),
        };
      }
      if (url.endsWith('/api/Broadcast/test-auth')) {
        expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);
        return { status: 200, body: 'true' };
      }
      throw new Error(`unexpected URL ${url}`);
    });
    const service = new EngineConnectivityService();
    const result = await service.check('ganesh', {
      env: {
        GANESH_BASE_URL: 'http://192.168.190.120:9081',
        GANESH_USERNAME: 'user',
        GANESH_PASSWORD: password,
        GANESH_XBYPASS: 'bypass-value',
      },
      fetchImpl,
      now: fixedNow,
    });
    expect(result.status).toBe('READY');
    expect(result.reachable).toBe(true);
    expect(result.authenticated).toBe(true);
    expect(result.configured).toBe(true);
    expect(loginCalls).toBe(1);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(password);
    expect(serialized).not.toContain(token);
    expect(serialized).not.toContain('bypass-value');
  });

  it('reports Ganesh BLOCKED_CONFIG / UNREACHABLE without inventing credentials', async () => {
    const service = new EngineConnectivityService();
    const blocked = await service.check('ganesh', {
      env: {},
      fetchImpl: mockFetch(() => ({ status: 401, body: '' })),
      now: fixedNow,
    });
    expect(blocked.status).toBe('BLOCKED_CONFIG');
    expect(blocked.reachable).toBe(true);
    expect(blocked.authenticated).toBe(false);
    expect(blocked.detail).toContain('GANESH_USERNAME');

    const unreachable = await service.check('ganesh', {
      env: {},
      fetchImpl: mockFetch(() => {
        throw new Error('connect ECONNREFUSED');
      }),
      now: fixedNow,
    });
    expect(unreachable.status).toBe('UNREACHABLE');
    expect(unreachable.reachable).toBe(false);
  });

  it('Surya: public health OK + missing API key is BLOCKED_CONFIG, not READY', async () => {
    const service = new EngineConnectivityService();
    const fetchImpl = mockFetch((url) => {
      if (url.endsWith('/health')) return { status: 200, body: 'Healthy' };
      return { status: 401, body: '{"success":false}' };
    });
    const missing = await service.check('surya', { env: {}, fetchImpl, now: fixedNow });
    expect(missing.status).toBe('BLOCKED_CONFIG');
    expect(missing.reachable).toBe(true);
    expect(missing.detail).toContain('SURYA_API_KEY');

    const readyFetch = mockFetch((url, init) => {
      if (url.endsWith('/health')) return { status: 200, body: 'Healthy' };
      expect((init?.headers as Record<string, string>)['X-API-KEY']).toBe('key-1');
      return { status: 200, body: '{"success":true,"data":[]}' };
    });
    const ready = await service.check('surya', {
      env: { SURYA_API_KEY: 'key-1' },
      fetchImpl: readyFetch,
      now: fixedNow,
    });
    expect(ready.status).toBe('READY');
    expect(ready.authenticated).toBe(true);
  });

  it('Suchak/TalkDelta/Vega: closed port is UNREACHABLE; TalkDelta 404 is DEGRADED', async () => {
    const service = new EngineConnectivityService();
    const down = mockFetch(() => {
      throw new Error('connect ECONNREFUSED');
    });
    expect((await service.check('suchak', { env: {}, fetchImpl: down, now: fixedNow })).status).toBe(
      'UNREACHABLE',
    );
    expect((await service.check('vega', { env: {}, fetchImpl: down, now: fixedNow })).status).toBe(
      'UNREACHABLE',
    );

    const talkDelta404 = await service.check('talkdelta', {
      env: {},
      fetchImpl: mockFetch(() => ({ status: 404, body: 'Not Found' })),
      now: fixedNow,
    });
    expect(talkDelta404.status).toBe('DEGRADED');
    expect(talkDelta404.reachable).toBe(true);

    const talkDeltaReady = await service.check('talkdelta', {
      env: {},
      fetchImpl: mockFetch(() => ({ status: 200, body: '{"s":"success","portfolios":[]}' })),
      now: fixedNow,
    });
    expect(talkDeltaReady.status).toBe('READY');
  });

  it('Kuber Alpha: health OK + missing credentials is BLOCKED_CONFIG; with credentials READY', async () => {
    const service = new EngineConnectivityService();
    const healthOnly = mockFetch(() => ({ status: 200, body: '{"status":"Healthy"}' }));
    const blocked = await service.check('kuber-alpha', {
      env: {},
      fetchImpl: healthOnly,
      now: fixedNow,
    });
    expect(blocked.status).toBe('BLOCKED_CONFIG');
    expect(blocked.reachable).toBe(true);
    expect(blocked.authenticated).toBe(false);

    const token = 'ka_' + 'y'.repeat(30);
    const ready = await service.check('kuber-alpha', {
      env: { KUBER_ALPHA_USERNAME: 'admin', KUBER_ALPHA_PASSWORD: 'pw' },
      fetchImpl: mockFetch((url, init) => {
        if (url.endsWith('/api/health')) return { status: 200, body: '{"status":"Healthy"}' };
        if (url.endsWith('/api/auth/login')) {
          expect(init?.method).toBe('POST');
          return { status: 200, body: JSON.stringify({ Token: token }) };
        }
        if (url.endsWith('/api/engines/status')) {
          expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);
          return { status: 200, body: '{"engines":[{"engineName":"KAVACH","status":"Active"}]}' };
        }
        throw new Error(`unexpected ${url}`);
      }),
      now: fixedNow,
    });
    expect(ready.status).toBe('READY');
    expect(ready.authenticated).toBe(true);
    expect(JSON.stringify(ready)).not.toContain('pw');
  });

  it('Aalap checks public health; TalkOptions edge reachable without credentials is BLOCKED_CONFIG', async () => {
    const service = new EngineConnectivityService();
    const aalap = await service.check('aalap', {
      env: {},
      fetchImpl: mockFetch(() => ({
        status: 200,
        body: '{"Status":"Healthy","Environment":"Production"}',
      })),
      now: fixedNow,
    });
    expect(aalap.status).toBe('READY');

    const talkOptions = await service.check('talkoptions', {
      env: {},
      fetchImpl: mockFetch(() => ({ status: 200, body: '<html>ok</html>' })),
      now: fixedNow,
    });
    expect(talkOptions.status).toBe('BLOCKED_CONFIG');
    expect(talkOptions.reachable).toBe(true);
    expect(talkOptions.detail).toContain('TALKOPTIONS_USERNAME');
  });

  it('Kavach / Garuda without a standalone endpoint are NOT_IMPLEMENTED, never fake READY', async () => {
    const service = new EngineConnectivityService();
    for (const id of ['kavach', 'garuda'] as const) {
      const result = await service.check(id, { env: {}, now: fixedNow });
      expect(result.status).toBe('NOT_IMPLEMENTED');
      expect(result.reachable).toBe(false);
      expect(result.authenticated).toBe(false);
      expect(result.detail).toContain('no standalone API contract');
    }
  });

  it('Lakshmi Algo WebSocket probe is DEGRADED at best (HTTP reachability is not a verified WS handshake)', async () => {
    const service = new EngineConnectivityService();
    const result = await service.check('lakshmi', {
      env: {},
      fetchImpl: mockFetch(() => ({ status: 200, body: 'ok' })),
      now: fixedNow,
    });
    expect(result.status).toBe('DEGRADED');
    expect(result.detail).toContain('Lakshmi Algo WebSocket');
    expect(result.detail).toContain('NOT verified');
    const configured = await service.check('lakshmi', {
      env: { LAKSHMI_WS_URL: 'wss://wssreact.talkoptions.in/' },
      fetchImpl: mockFetch(() => ({ status: 200, body: 'ok' })),
      now: fixedNow,
    });
    expect(configured.configured).toBe(true);
  });

  it('checkAll tolerates unknown ids and returns per-engine results', async () => {
    const service = new EngineConnectivityService();
    const unknownId = 'not-an-engine';
    const results = await service.checkAll(
      {
        env: {},
        fetchImpl: mockFetch(() => ({ status: 401, body: '' })),
        now: fixedNow,
      },
      ['kavach', unknownId],
    );
    expect(results).toHaveLength(2);
    expect(results.find((r) => r.engineId === 'kavach')?.status).toBe('NOT_IMPLEMENTED');
    const unknown = results.find((r) => (r.engineId as string) === unknownId);
    expect(unknown?.status).toBe('NOT_IMPLEMENTED');
    expect(unknown?.detail).toContain('Unknown engine id');
  });
});
