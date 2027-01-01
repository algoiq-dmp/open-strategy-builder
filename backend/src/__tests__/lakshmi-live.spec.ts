import { describe, expect, it, vi } from 'vitest';
import {
  LakshmiLiveService,
  buildLakshmiWsUrl,
  loadLakshmiLiveConfig,
  mapLakshmiTick,
  mapTickToQuote,
  maskLakshmiUrl,
  parseLakshmiMessage,
  validateLakshmiSubscription,
  LAKSHMI_DEFAULT_SUBSCRIPTIONS,
} from '../modules/market-data/lakshmi-live.service';

describe('Lakshmi Algo WebSocket config (API v1.0 / wire protocol 2.2)', () => {
  it('loads guide defaults and a unique client token without exposing it', () => {
    const cfg = loadLakshmiLiveConfig({ NODE_ENV: 'production' });
    expect(cfg.enabled).toBe(true);
    expect(cfg.url).toBe('wss://wssreact.talkoptions.in/');
    expect(cfg.token).toBe('auto-strategy-factory');
    expect(cfg.reconnectDelaySeconds).toBe(3);
    expect(cfg.autoAtmOptions).toBe(false);
    expect(cfg.atmUnderlying).toBe('NIFTY');
    expect(cfg.atmTargets).toEqual([
      { underlying: 'NIFTY', exchange: 1, definitionId: '1', strikeSteps: 0 },
      { underlying: 'SENSEX', exchange: 2, definitionId: '22', strikeSteps: 0 },
    ]);
    expect(cfg.defaultSubscriptions).toEqual(LAKSHMI_DEFAULT_SUBSCRIPTIONS);
    expect(cfg.defaultSubscriptions.map((s) => `${s.exchange}:${s.feedSegment}:${s.token}`)).toEqual([
      '1:IX_CM:4',
      '1:IX_CM:8',
      '1:IX_CM:1',
      '1:IX_CM:2',
      '1:IX_CM:5',
      '1:IX_CM:25',
      '1:IX_CM:29',
      '2:IX_CM:1',
      '2:IX_CM:2',
      '2:IX_CM:4',
      '2:IX_CM:12',
      '2:IX_CM:34',
    ]);
    const masked = maskLakshmiUrl(buildLakshmiWsUrl(cfg.url, cfg.token));
    expect(masked).toContain('token=***');
    expect(masked).not.toContain('auto-strategy-factory');
  });

  it('is disabled by default in tests unless explicitly enabled and validates overrides', () => {
    expect(loadLakshmiLiveConfig({ VITEST: '1' }).enabled).toBe(false);
    expect(loadLakshmiLiveConfig({ NODE_ENV: 'test' }).enabled).toBe(false);
    expect(loadLakshmiLiveConfig({ VITEST: '1', LAKSHMI_WS_ENABLED: 'true' }).enabled).toBe(true);

    const custom = loadLakshmiLiveConfig({
      NODE_ENV: 'production',
      LAKSHMI_WS_SUBSCRIPTIONS: JSON.stringify([
        { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: 4 },
        { exchange: 3, lvl: 1, feedSegment: 'FO', token: 9999 },
        { exchange: 1, lvl: 2, feedSegment: 'IX_CM', token: 4 }, // invalid -> ignored
      ]),
    });
    expect(custom.defaultSubscriptions).toHaveLength(2);
    expect(custom.defaultSubscriptions[1]).toMatchObject({ exchange: 3, lvl: 1, feedSegment: 'FO', token: '9999' });

    const malformed = loadLakshmiLiveConfig({ NODE_ENV: 'production', LAKSHMI_WS_SUBSCRIPTIONS: '{bad' });
    expect(malformed.defaultSubscriptions).toHaveLength(12);
  });

  it('accepts legacy TALKOPTIONS_WS_* env names as a fallback', () => {
    const cfg = loadLakshmiLiveConfig({
      VITEST: '1',
      TALKOPTIONS_WS_ENABLED: 'true',
      TALKOPTIONS_WS_URL: 'wss://legacy.example/ws',
      TALKOPTIONS_WS_TOKEN: 'legacy-token',
    });
    expect(cfg.enabled).toBe(true);
    expect(cfg.url).toBe('wss://legacy.example/ws');
    expect(cfg.token).toBe('legacy-token');
    // Primary LAKSHMI_WS_* wins over legacy when both are present.
    const primary = loadLakshmiLiveConfig({
      VITEST: '1',
      LAKSHMI_WS_URL: 'wss://lakshmi.example/ws',
      TALKOPTIONS_WS_URL: 'wss://legacy.example/ws',
    });
    expect(primary.url).toBe('wss://lakshmi.example/ws');
  });

  it('validates subscription requests per Lakshmi spec rules', () => {
    expect(validateLakshmiSubscription({ exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: 4, subscribe: true }))
      .toMatchObject({ ok: true, subscription: { exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: '4', subscribe: true } });

    expect(validateLakshmiSubscription({ lvl: 1, feedSegment: 'ix_cm', token: '4', subscribe: true }))
      .toMatchObject({ ok: true, subscription: { exchange: 1, feedSegment: 'IX_CM', token: '4' } });

    for (const bad of [
      { exchange: 1, lvl: 2, feedSegment: 'IX_CM', token: 4, subscribe: true },
      { exchange: 3, lvl: 1, feedSegment: 'CM', token: 1, subscribe: true },
      { exchange: 2, lvl: 1, feedSegment: 'CD', token: 1, subscribe: true },
      { exchange: 9, lvl: 1, feedSegment: 'FO', token: 1, subscribe: true },
      { exchange: 1, lvl: 3, feedSegment: 'FO', token: 1, subscribe: true },
      { exchange: 1, lvl: 1, feedSegment: 'NOPE', token: 1, subscribe: true },
      { exchange: 1, lvl: 1, feedSegment: 'FO', token: '', subscribe: true },
      { exchange: 1, lvl: 1, feedSegment: 'FO', token: 1, subscribe: 'yes' },
      null,
    ]) {
      expect(validateLakshmiSubscription(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('Lakshmi Algo WebSocket protocol parsing', () => {
  it('parses hello/ping/ack/nack/warning/policy control messages', () => {
    expect(parseLakshmiMessage('{"type":"ping"}')).toEqual({ kind: 'ping' });
    expect(parseLakshmiMessage(JSON.stringify({
      type: 'hello', protocolVersion: '2.2', server: 'AlgoWSServer', serverVersion: '1.0',
      heartbeat: { enabled: true, intervalSeconds: 30, maxMissedPings: 3 },
      exchanges: [{ code: 1, name: 'NSE', enabled: true, segments: ['CM', 'FO', 'CD', 'IX_CM'] }],
    }))).toMatchObject({
      kind: 'hello', protocolVersion: '2.2', server: 'AlgoWSServer',
      heartbeat: { enabled: true, intervalSeconds: 30, maxMissedPings: 3 },
    });
    expect(parseLakshmiMessage(JSON.stringify({
      type: 'ack', requestId: 'abc', action: 'subscribe', success: true, alreadySubscribed: true,
    }))).toMatchObject({ kind: 'ack', requestId: 'abc', action: 'subscribe', success: true, alreadySubscribed: true });
    expect(parseLakshmiMessage(JSON.stringify({
      type: 'nack', requestId: 'abc', action: 'subscribe', success: false, errorCode: 'INVALID_SUBSCRIPTION', message: 'bad lvl',
    }))).toMatchObject({ kind: 'nack', errorCode: 'INVALID_SUBSCRIPTION' });
    expect(parseLakshmiMessage(JSON.stringify({
      type: 'warning', code: 'HEARTBEAT_GRACE', graceSeconds: 30, message: 'Send pong',
    }))).toMatchObject({ kind: 'warning', code: 'HEARTBEAT_GRACE', graceSeconds: 30 });
    expect(parseLakshmiMessage(JSON.stringify({
      type: 'policy', requestId: 'p1', heartbeat: { enabled: true }, exchanges: [],
    }))).toMatchObject({ kind: 'policy', requestId: 'p1' });
    expect(parseLakshmiMessage('{bad')).toMatchObject({ kind: 'invalid' });
  });

  it('maps type 100 Level 1 tick wrappers + payload fields', () => {
    const now = '2026-12-17T07:00:00.000Z';
    const msg = {
      type: 100,
      exchange: 1,
      sequence: 12,
      feedTime: '2026-12-17T06:59:59.500Z',
      receivedAt: '2026-12-17T06:59:59.700Z',
      data: JSON.stringify({
        Token: 4, FeedSegment: 'IX_CM', LTP: 25619.2, Change: -47.5, ChangePer: -0.185,
        Open: 25670, High: 25700, Low: 25590, Close: 25666.7, PClose: 25666.7, Volume: 0, OI: 0,
        LTT: '2026-12-17T12:29:59',
      }),
    };
    const parsed = parseLakshmiMessage(JSON.stringify(msg), now);
    expect(parsed.kind).toBe('tick');
    if (parsed.kind !== 'tick') return;
    expect(parsed.tick).toMatchObject({
      exchange: 1, feedSegment: 'IX_CM', token: '4', type: 100, sequence: 12,
      feedTime: '2026-12-17T06:59:59.500Z', receivedAt: '2026-12-17T06:59:59.700Z',
      ltp: 25619.2, change: -47.5, changePer: -0.185, open: 25670, high: 25700, low: 25590,
      close: 25666.7, pClose: 25666.7, volume: 0, oi: 0, ltt: '2026-12-17T12:29:59',
    });

    const quote = mapTickToQuote(parsed.tick, 15, Date.parse('2026-12-17T07:00:00.000Z'));
    expect(quote).toMatchObject({
      symbol: 'NIFTY', name: 'NIFTY 50', price: 25619.2, change: -47.5, changePercent: -0.185,
      open: 25670, high: 25700, low: 25590, prevClose: 25666.7, source: 'LAKSHMI_WS', stale: false,
    });
    expect(quote?.ageSeconds).toBeCloseTo(0.3, 3);

    const staleQuote = mapTickToQuote(parsed.tick, 1, Date.parse('2026-12-17T07:01:00.000Z'));
    expect(staleQuote?.stale).toBe(true);
  });

  it('maps Level 2 depth ticks without inventing LTP and ignores malformed data', () => {
    const depth = mapLakshmiTick({
      type: 101, exchange: 1, sequence: 1,
      data: JSON.stringify({ Token: 12345, FeedSegment: 'FO', Bids: [{ Qty: 10, Price: 100, Orders: 1 }], Asks: [] }),
    }, '2026-12-17T07:00:00.000Z');
    expect(depth).toMatchObject({ type: 101, token: '12345', feedSegment: 'FO', ltp: null });
    expect(mapTickToQuote(depth!)).toBeNull();

    expect(mapLakshmiTick({ type: 100, data: '{bad' })).toBeNull();
    expect(mapLakshmiTick({ type: 100, data: JSON.stringify({ FeedSegment: 'IX_CM' }) })).toBeNull();
  });
});

describe('LakshmiLiveService state machine (no network)', () => {
  it('tracks hello, ticks, quotes and subscription requests/ack/nack', () => {
    const service = new LakshmiLiveService();
    service.handleRawMessage(JSON.stringify({
      type: 'hello', protocolVersion: '2.2', heartbeat: { enabled: true, intervalSeconds: 30 },
      exchanges: [{ code: 1, name: 'NSE', enabled: true, segments: ['IX_CM', 'FO'] }],
    }), new Date('2026-12-17T07:00:00.000Z'));
    expect(service.getStatus()).toMatchObject({
      enabled: false, connected: false, protocolVersion: '2.2', protocolAligned: true,
      latestTickCount: 0, messagesReceived: 1,
    });

    service.handleRawMessage(JSON.stringify({
      type: 100, exchange: 1, sequence: 1, feedTime: '2026-12-17T06:59:59Z', receivedAt: '2026-12-17T07:00:00Z',
      data: JSON.stringify({ Token: 4, FeedSegment: 'IX_CM', LTP: 25619.2, Change: -47.5, ChangePer: -0.18 }),
    }), new Date('2026-12-17T07:00:00.000Z'));
    expect(service.getStatus()).toMatchObject({ ticksReceived: 1, latestTickCount: 1 });
    const snap = service.getSnapshot(Date.parse('2026-12-17T07:00:01.000Z'));
    expect((snap.quotes as any[]).length).toBe(1);
    expect((snap.quotes as any[])[0]).toMatchObject({ symbol: 'NIFTY', price: 25619.2 });
    expect((snap.ticks as any[]).length).toBe(1);
    expect((snap.status as any).lastTickAgeSeconds).toBe(1);

    // Simulate an open socket to exercise subscribe -> nack cleanup and unsubscribe.
    const sent: Record<string, unknown>[] = [];
    (service as any).socket = { readyState: 1, send: (data: string) => sent.push(JSON.parse(data)), close: () => {} };
    (service as any).connected = true;

    const added = service.subscribe({ exchange: 1, lvl: 1, feedSegment: 'FO', token: 12345, subscribe: true });
    expect(added.ok).toBe(true);
    expect(added.sent).toBe(true);
    expect(sent[0]).toMatchObject({ exchange: 1, lvl: 1, feedSegment: 'FO', token: '12345', subscribe: true });
    expect((service.getStatus().subscriptions as any[]).some((s) => s.feedSegment === 'FO' && s.token === '12345')).toBe(true);
    expect((service.getStatus().pendingRequestCount as number)).toBe(1);

    service.handleRawMessage(JSON.stringify({
      type: 'nack', requestId: added.requestId, action: 'subscribe', success: false,
      errorCode: 'UNKNOWN_SEGMENT', message: 'rejected',
    }), new Date('2026-12-17T07:00:02.000Z'));
    expect(service.getStatus().lastNack).toMatchObject({ errorCode: 'UNKNOWN_SEGMENT', requestId: added.requestId });
    expect((service.getStatus().subscriptions as any[]).some((s) => s.token === '12345')).toBe(false);
    expect((service.getStatus().pendingRequestCount as number)).toBe(0);

    const removed = service.subscribe({ exchange: 1, lvl: 1, feedSegment: 'IX_CM', token: 4, subscribe: false });
    expect(removed.ok).toBe(true);
    expect(removed.sent).toBe(true);
    expect((service.getStatus().subscriptions as any[]).some((s) => s.exchange === 1 && s.token === '4' && s.feedSegment === 'IX_CM')).toBe(false);
    expect((service.getSnapshot().quotes as any[]).length).toBe(0);
    expect((service.getSnapshot().ticks as any[]).length).toBe(0);

    const bad = service.subscribe({ exchange: 1, lvl: 2, feedSegment: 'IX_CM', token: 4, subscribe: true });
    expect(bad).toMatchObject({ ok: false, code: 'INVALID_SUBSCRIPTION' });
  });

  it('resolves ATM CE/PE from Surya FO master and subscribes live FO tokens', async () => {
    const service = new LakshmiLiveService();
    (service as any).suryaConfig = {
      baseUrl: 'http://surya.test', apiKey: 'test-key', clientCode: null, definitionId: '1', timeoutMs: 2000,
    };
    const sent: any[] = [];
    (service as any).socket = { readyState: 1, send: (data: string) => sent.push(JSON.parse(data)), close: () => {} };
    (service as any).connected = true;
    service.handleRawMessage(JSON.stringify({
      type: 100, exchange: 1, sequence: 1, receivedAt: '2026-12-17T07:20:00.000Z',
      data: JSON.stringify({ Token: 4, FeedSegment: 'IX_CM', LTP: 25642.75 }),
    }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        success: true,
        isStaleData: false,
        data: {
          page: 1, pageSize: 20000, totalPages: 1,
          rows: [
            { FinInstrmId: '58626', TckrSymb: 'NIFTY', XpryDt: '2099-12-31', StrkPric: '25650', OptnTp: 'CE', NewBrdLotQty: '65', StockNm: 'NIFTY26D2225650CE' },
            { FinInstrmId: '58630', TckrSymb: 'NIFTY', XpryDt: '2099-12-31', StrkPric: '25650', OptnTp: 'PE', NewBrdLotQty: '65', StockNm: 'NIFTY26D2225650PE' },
            { FinInstrmId: '58625', TckrSymb: 'NIFTY', XpryDt: '2099-12-31', StrkPric: '25600', OptnTp: 'CE', NewBrdLotQty: '65', StockNm: 'NIFTY26D2225600CE' },
            { FinInstrmId: '99999', TckrSymb: 'BANKNIFTY', XpryDt: '2099-12-31', StrkPric: '25650', OptnTp: 'CE', NewBrdLotQty: '30', StockNm: 'OTHER' },
          ],
        },
      }),
    } as any);
    try {
      const result = await service.subscribeAtmOptions({ underlying: 'NIFTY', exchange: 1, strikeSteps: 0 });
      expect(result).toMatchObject({
        ok: true, underlying: 'NIFTY', exchange: 1, expiry: '2099-12-31',
        spot: 25642.75, atmStrike: 25650, strikes: [25650],
      });
      expect(result.contracts).toHaveLength(2);
      expect(result.contracts?.[0]).toMatchObject({ token: '58626', side: 'CE', strike: 25650, lotSize: 65, subscribed: true });
      expect(result.contracts?.[1]).toMatchObject({ token: '58630', side: 'PE', strike: 25650, lotSize: 65, subscribed: true });
      expect(sent.filter((m) => m.feedSegment === 'FO' && m.subscribe === true).map((m) => m.token)).toEqual(['58626', '58630']);
      const subs = service.getStatus().subscriptions as any[];
      expect(subs.some((s) => s.feedSegment === 'FO' && s.token === '58626')).toBe(true);
      expect(subs.some((s) => s.feedSegment === 'FO' && s.token === '58630')).toBe(true);
      expect(fetchSpy.mock.calls[0][0]).toContain('/api/v1/MasterData/data?definitionId=1');
      const fetchHeaders = JSON.stringify(fetchSpy.mock.calls[0][1]?.headers);
      expect(fetchHeaders).toContain('X-API-KEY');
      expect(fetchHeaders).not.toContain('58626');

      // Live FO tick maps to an option quote with Surya metadata.
      service.handleRawMessage(JSON.stringify({
        type: 100, exchange: 1, sequence: 2, receivedAt: '2026-12-17T07:20:01.000Z',
        data: JSON.stringify({ Token: 58626, FeedSegment: 'FO', LTP: 169.2, Change: -12.3, ChangePer: -6.8, OI: 4024475, Volume: 54031965 }),
      }), new Date('2026-12-17T07:20:01.000Z'));
      const snap = service.getSnapshot(Date.parse('2026-12-17T07:20:02.000Z'));
      const options = snap.options as any[];
      expect(options).toHaveLength(1);
      expect(options[0]).toMatchObject({
        token: '58626', symbol: 'NIFTY26D2225650CE', underlying: 'NIFTY', strike: 25650, side: 'CE',
        price: 169.2, oi: 4024475, volume: 54031965, stale: false,
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('resolves BSE SENSEX ATM CE/PE from Surya BSE FO master (definitionId=22)', async () => {
    const service = new LakshmiLiveService();
    (service as any).suryaConfig = {
      baseUrl: 'http://surya.test', apiKey: 'test-key', clientCode: null, definitionId: '1', timeoutMs: 2000,
    };
    const sent: any[] = [];
    (service as any).socket = { readyState: 1, send: (data: string) => sent.push(JSON.parse(data)), close: () => {} };
    (service as any).connected = true;
    service.handleRawMessage(JSON.stringify({
      type: 100, exchange: 2, sequence: 1, receivedAt: '2026-12-17T07:20:00.000Z',
      data: JSON.stringify({ Token: 1, FeedSegment: 'IX_CM', LTP: 83434 }),
    }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        success: true,
        isStaleData: false,
        data: {
          page: 1, pageSize: 20000, totalPages: 1,
          rows: [
            { Token: '822640', Symbol: 'SENSEX', ExpiryDate: '17-DEC-2026', StrikePrice: '83400', OptionType: 'CE', LotSize: '20', Stype: 'IO' },
            { Token: '822820', Symbol: 'SENSEX', ExpiryDate: '17-DEC-2026', StrikePrice: '83400', OptionType: 'PE', LotSize: '20', Stype: 'IO' },
            { Token: '822855', Symbol: 'SENSEX', ExpiryDate: '17-DEC-2026', StrikePrice: '83300', OptionType: 'CE', LotSize: '20', Stype: 'IO' },
            { Token: '99999', Symbol: 'RELIANCE', ExpiryDate: '17-DEC-2026', StrikePrice: '83400', OptionType: 'CE', LotSize: '20', Stype: 'SO' },
          ],
        },
      }),
    } as any);
    try {
      const result = await service.subscribeAtmOptions({ underlying: 'SENSEX', exchange: 2, definitionId: '22', strikeSteps: 0 });
      expect(result).toMatchObject({
        ok: true, underlying: 'SENSEX', exchange: 2, expiry: '2026-12-17',
        spot: 83434, atmStrike: 83400, strikes: [83400],
      });
      expect(result.contracts).toHaveLength(2);
      expect(result.contracts?.[0]).toMatchObject({ token: '822640', side: 'CE', strike: 83400, lotSize: 20, subscribed: true, symbol: 'SENSEX2026121783400CE' });
      expect(result.contracts?.[1]).toMatchObject({ token: '822820', side: 'PE', strike: 83400, lotSize: 20, subscribed: true });
      expect(sent.filter((m) => m.exchange === 2 && m.feedSegment === 'FO' && m.subscribe === true).map((m) => m.token)).toEqual(['822640', '822820']);
      const firstUrl = String(fetchSpy.mock.calls[0][0]);
      expect(firstUrl).toContain('/api/v1/MasterData/data?definitionId=22');
      expect(firstUrl).toContain('Symbol=SENSEX');
      expect(firstUrl).not.toContain('TckrSymb=');

      service.handleRawMessage(JSON.stringify({
        type: 100, exchange: 2, sequence: 2, receivedAt: '2026-12-17T07:20:01.000Z',
        data: JSON.stringify({ Token: 822640, FeedSegment: 'FO', LTP: 133, Change: -5.5, ChangePer: -3.97, OI: 2929520, Volume: 197133020 }),
      }), new Date('2026-12-17T07:20:01.000Z'));
      const snap = service.getSnapshot(Date.parse('2026-12-17T07:20:02.000Z'));
      const options = snap.options as any[];
      expect(options.find((o) => o.token === '822640')).toMatchObject({
        exchange: 2, underlying: 'SENSEX', expiry: '2026-12-17', strike: 83400, side: 'CE',
        lotSize: 20, price: 133, oi: 2929520, volume: 197133020, stale: false,
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('answers server ping with pong when a socket is open', () => {
    const service = new LakshmiLiveService();
    const sent: any[] = [];
    (service as any).socket = { readyState: 1, send: (data: string) => sent.push(JSON.parse(data)), close: () => {} };
    (service as any).connected = true;
    service.handleRawMessage('{"type":"ping"}', new Date('2026-12-17T07:00:00.000Z'));
    expect(sent).toEqual([{ type: 'pong' }]);
    const warn = vi.fn();
    (service as any).logger = { log: vi.fn(), warn, debug: vi.fn() };
    service.handleRawMessage('{"type":"warning","code":"HEARTBEAT_GRACE","message":"Send pong","graceSeconds":30}');
    expect(service.getStatus().lastWarning).toMatchObject({ code: 'HEARTBEAT_GRACE', graceSeconds: 30 });
  });
});
