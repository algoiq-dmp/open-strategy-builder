import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  StrategyEngineResolverService,
  analyzeStrategyRequirements,
  buildStrategyDependencyMap,
} from '../modules/engine-registry';
import { EngineConnectivityResult, EngineConnectivityStatus, EngineId } from '../modules/engine-registry/engine-registry.types';
import { StrategyLike } from '../modules/engine-registry/strategy-engine-resolver.types';

const masterStrategyFixtureDir = path.resolve(__dirname, '../../../docs/master-testing/strategies');
const masterStrategyFixtureFiles = fs.existsSync(masterStrategyFixtureDir)
  ? fs.readdirSync(masterStrategyFixtureDir).filter((file) => file.endsWith('.strategy.json'))
  : [];
const hasMasterStrategyFixtures = masterStrategyFixtureFiles.length === 5;
if (!hasMasterStrategyFixtures) {
  console.warn(
    `[fixture] skipping master-strategy dependency resolver test: expected 5 local fixtures in docs/master-testing/strategies, found ${masterStrategyFixtureFiles.length} (untracked local fixture absent).`,
  );
}
const masterStrategyTest = hasMasterStrategyFixtures ? it : it.skip;

function connectivity(engineId: EngineId, status: EngineConnectivityStatus): EngineConnectivityResult {
  return {
    engineId,
    engineName: engineId,
    checkedAt: '2026-12-16T12:00:00.000Z',
    status,
    reachable: status === 'READY',
    authenticated: status === 'READY',
    configured: status === 'READY',
    baseUrl: null,
    latencyMs: 1,
    detail: `${engineId} ${status}`,
    checks: [],
  };
}

const fixedNow = new Date('2026-12-16T12:00:00.000Z');

describe('Strategy Engine Dependency Resolver — requirement extraction', () => {
  it('does not route every engine for a minimal time-only fixed-token strategy', () => {
    const strategy: StrategyLike = {
      id: 's-min',
      name: 'Time-only fixed token',
      version: '1.0.0',
      family: 'CUSTOM',
      entryRules: {
        groups: [
          {
            id: 'g1',
            operator: 'AND',
            enabled: true,
            rules: [{ id: 'r1', category: 'TIME', field: 'time', operator: '>=', value: '09:30' }],
          },
        ],
      },
      legs: [
        {
          legNumber: 1,
          action: 'BUY',
          side: 'CE',
          strikeMethod: 'FIXED_PRICE',
          expiry: '2026-12-24',
          instrumentToken: '12345',
          enabled: true,
        },
      ],
    };
    const analysis = analyzeStrategyRequirements(strategy);
    expect(analysis.requirements).toEqual([]);
    const map = buildStrategyDependencyMap(strategy, analysis, [], {
      env: {},
      includeExecution: false,
      requireLiveData: false,
      now: fixedNow,
    });
    expect(map.requirements).toEqual([]);
    expect(map.engines).toEqual([]);
    expect(map.verdict).toBe('READY');
    expect(map.deployable).toBe(true);
  });

  it('derives capabilities from price/indicator/volatility/Greeks/premium rules and leg/strike needs', () => {
    const strategy: StrategyLike = {
      id: 's-rules',
      name: 'Rules',
      entryRules: {
        groups: [
          {
            id: 'g1',
            operator: 'AND',
            enabled: true,
            rules: [
              { id: 'r1', category: 'PRICE', field: 'close', operator: '>', value: 100 },
              { id: 'r2', category: 'INDICATOR', field: 'rsi', operator: '<', value: 30 },
              { id: 'r3', category: 'VOLATILITY', field: 'iv', operator: '>=', value: 15 },
              { id: 'r4', category: 'GREEKS', field: 'delta', operator: '>', value: 0.2 },
              { id: 'r5', category: 'PREMIUM', field: 'option_premium', operator: '>', value: 50 },
              { id: 'r6', category: 'TIME', field: 'time', operator: '<=', value: '14:30' },
            ],
          },
        ],
      },
      legs: [
        { legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'OTM', expiry: 'WEEKLY', enabled: true },
        { legNumber: 2, action: 'BUY', side: 'CE', strikeMethod: 'OTM', expiry: 'WEEKLY', enabled: true },
      ],
      portfolioRules: { maxMargin: 100000, maxDelta: 500 },
      adjustments: [{ id: 'a1', enabled: true, type: 'DELTA_NEUTRAL', action: 'ROLL_SHORT_LEG' }],
      stopLossConfig: { enabled: true, type: 'ATR', value: 20 },
      exitConfig: { enabled: true, type: 'TARGET_PERCENT', value: 30 },
    };
    const analysis = analyzeStrategyRequirements(strategy);
    const caps = analysis.requirements.map((r) => r.capability);
    expect(caps).toEqual(
      expect.arrayContaining([
        'ohlc',
        'instrument-master',
        'indicator-calculation',
        'options-analytics',
        'greeks-calculation',
        'adjustment-rules',
        'margin-intelligence',
      ]),
    );
    expect(caps).not.toContain('trading-signals');
    expect(caps).not.toContain('unsupported');
    const options = analysis.requirements.find((r) => r.capability === 'options-analytics');
    expect(options?.reasons.some((reason) => reason.includes('entryRules'))).toBe(true);
    expect(options?.reasons.some((reason) => reason.includes('legs[1]'))).toBe(true);
    const margin = analysis.requirements.find((r) => r.capability === 'margin-intelligence');
    expect(margin?.reasons[0]).toContain('portfolioRules.maxMargin');
    const adjustments = analysis.requirements.find((r) => r.capability === 'adjustment-rules');
    expect(adjustments?.reasons[0]).toContain('adjustments[0]');
  });

  it('scans exit parameters, conditional stops, eligibility, hedge rehedge rules and portfolio disable rules', () => {
    const strategy: StrategyLike = {
      id: 's-nested',
      name: 'Nested',
      entryRules: { groups: [] },
      eligibility: [
        { id: 'e1', condition: 'TRENDING', enabled: true },
        { id: 'e2', condition: 'VOLATILE', enabled: true, parameters: { minIv: 14 } },
        { id: 'e3', condition: 'IV_EXPANSION', enabled: true },
        { id: 'e4', condition: 'GAP', enabled: false },
      ],
      exitConfig: {
        enabled: true,
        type: 'TARGET_PERCENT',
        parameters: {
          indicatorExit: { field: 'ema', operator: 'CROSSES_BELOW', value: 'price' },
        },
      },
      stopLossConfig: {
        enabled: true,
        type: 'PORTFOLIO',
        conditionalStop: {
          id: 'c1',
          operator: 'OR',
          enabled: true,
          rules: [{ id: 'cr1', field: 'option_premium', operator: '<=', value: 75 }],
        },
      },
      hedgeConfig: {
        type: 'DYNAMIC',
        rehedgeRules: [
          {
            id: 'h1',
            operator: 'AND',
            enabled: true,
            rules: [{ id: 'hr1', field: 'vega', operator: '>', value: 10 }],
          },
        ],
      },
      portfolioRules: {
        maxTheta: 50,
        strategyDisableRules: {
          id: 'p1',
          operator: 'OR',
          enabled: true,
          rules: [{ id: 'pr1', field: 'atr', operator: '>', value: 40 }],
        },
      },
      legs: [],
    };
    const analysis = analyzeStrategyRequirements(strategy);
    const caps = analysis.requirements.map((r) => r.capability);
    expect(caps).toEqual(
      expect.arrayContaining([
        'ohlc',
        'indicator-calculation',
        'options-analytics',
        'greeks-calculation',
        'portfolio-analytics',
        'adjustment-rules',
      ]),
    );
    const reasons = analysis.requirements.flatMap((r) => r.reasons).join('\n');
    expect(reasons).toContain('exitConfig.parameters');
    expect(reasons).toContain('stopLossConfig.conditionalStop');
    expect(reasons).toContain('hedgeConfig.rehedgeRules');
    expect(reasons).toContain('portfolioRules.strategyDisableRules');
    expect(reasons).toContain('eligibility[0]');
    expect(reasons).toContain('eligibility[2]');
  });

  it('fails closed on unsupported rule categories/fields/AI exits', () => {
    const strategy: StrategyLike = {
      id: 's-bad',
      name: 'Unsupported',
      entryRules: {
        groups: [
          {
            id: 'g1',
            operator: 'AND',
            enabled: true,
            rules: [
              { id: 'r1', category: 'AI', field: 'ai_score', operator: '>', value: 0.7 },
              { id: 'r2', category: 'PRICE', field: 'mystery_metric', operator: '>', value: 1 },
            ],
          },
        ],
      },
      exitConfig: { enabled: true, type: 'AI' },
    };
    const analysis = analyzeStrategyRequirements(strategy);
    const unresolved = analysis.requirements.find((r) => r.capability === 'unsupported');
    expect(unresolved).toBeDefined();
    expect(unresolved!.reasons.length).toBeGreaterThanOrEqual(3);
    const map = buildStrategyDependencyMap(strategy, analysis, null, {
      includeExecution: false,
      requireLiveData: false,
      now: fixedNow,
    });
    expect(map.unresolved[0].capability).toBe('unsupported');
    expect(map.verdict).toBe('BLOCKED');
    expect(map.deployable).toBe(false);
  });

  it('produces deterministic config hash that changes on material config changes only', () => {
    const base: StrategyLike = {
      id: 's-hash',
      name: 'Hash',
      status: 'DRAFT',
      entryRules: {
        groups: [
          { id: 'g', operator: 'AND', enabled: true, rules: [{ id: 'r', category: 'PRICE', field: 'close', operator: '>', value: 100 }] },
        ],
      },
      legs: [{ legNumber: 1, action: 'BUY', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY' }],
    };
    const a = analyzeStrategyRequirements(base).configHash;
    const nonMaterial = analyzeStrategyRequirements({ ...base, id: 'other', status: 'READY' }).configHash;
    expect(nonMaterial).toBe(a);
    const changed = analyzeStrategyRequirements({
      ...base,
      entryRules: {
        groups: [
          { id: 'g', operator: 'AND', enabled: true, rules: [{ id: 'r', category: 'PRICE', field: 'close', operator: '>', value: 101 }] },
        ],
      },
    }).configHash;
    expect(changed).not.toBe(a);
  });
});

describe('Strategy Engine Dependency Resolver — resolution', () => {
  const ganeshStrategy: StrategyLike = {
    id: 's-ganesh',
    name: 'Ganesh only',
    entryRules: {
      groups: [
        { id: 'g', operator: 'AND', enabled: true, rules: [{ id: 'r', category: 'PRICE', field: 'close', operator: '>', value: 100 }] },
      ],
    },
  };

  it('static preview never claims deployability without connectivity check', () => {
    const analysis = analyzeStrategyRequirements(ganeshStrategy);
    const map = buildStrategyDependencyMap(ganeshStrategy, analysis, null, {
      includeExecution: false,
      requireLiveData: false,
      now: fixedNow,
    });
    expect(map.liveCheck).toBe(false);
    expect(map.deployable).toBe(false);
    expect(map.verdict).toBe('CONNECTIVITY_CHECK_REQUIRED');
    const ganesh = map.engines.find((e) => e.engineId === 'ganesh');
    expect(ganesh?.requirement).toBe('REQUIRED');
    expect(ganesh?.connectivityStatus).toBe('NOT_CHECKED');
    expect(ganesh?.ready).toBe(false);
  });

  it('satisfies mandatory capability only when candidate is READY and integrated (Ganesh PARTIAL)', () => {
    const analysis = analyzeStrategyRequirements(ganeshStrategy);
    const map = buildStrategyDependencyMap(
      ganeshStrategy,
      analysis,
      [connectivity('ganesh', 'READY')],
      { includeExecution: false, requireLiveData: false, now: fixedNow },
    );
    expect(map.verdict).toBe('READY');
    expect(map.deployable).toBe(true);
    expect(map.blockingReasons).toEqual([]);
    expect(map.engines.find((e) => e.engineId === 'ganesh')).toMatchObject({
      requirement: 'REQUIRED',
      connectivityStatus: 'READY',
      integrationStatus: 'PARTIAL',
      ready: true,
    });
  });

  it('service live check blocks when Ganesh connectivity is READY but the data-freshness gate fails', async () => {
    const strategy: StrategyLike = { ...ganeshStrategy, id: 's-fresh', name: 'Freshness gate' };
    const prisma = {
      strategy: { findUnique: vi.fn().mockResolvedValue(strategy) },
    };
    const connectivityMock = {
      checkAll: vi.fn().mockResolvedValue([connectivity('ganesh', 'READY')]),
    };
    const ganeshData = {
      getOhlc: vi.fn().mockRejectedValue({
        getResponse: () => ({
          code: 'GANESH_DATA_EMPTY',
          freshness: { issues: ['GANESH_DATA_EMPTY'] },
        }),
      }),
    };
    const service = new StrategyEngineResolverService(
      prisma as any,
      connectivityMock as any,
      ganeshData as any,
    );
    const map = await service.evaluateStrategy('s-fresh', {
      live: true,
      includeExecution: false,
      requireLiveData: false,
      env: {},
    });
    expect(map.verdict).toBe('BLOCKED');
    expect(map.deployable).toBe(false);
    expect(map.dataValidation?.[0]).toMatchObject({
      engineId: 'ganesh',
      capability: 'ohlc',
      ok: false,
      code: 'GANESH_DATA_EMPTY',
    });
    expect(map.engines.find((engine) => engine.engineId === 'ganesh')?.ready).toBe(false);
    expect(map.blockingReasons.join('\n')).toContain('Ganesh data freshness gate failed');
  });

  it('service live check succeeds when connectivity is READY and Ganesh data is fresh', async () => {
    const strategy: StrategyLike = { ...ganeshStrategy, id: 's-fresh-ok', name: 'Fresh OK' };
    const prisma = {
      strategy: { findUnique: vi.fn().mockResolvedValue(strategy) },
    };
    const connectivityMock = {
      checkAll: vi.fn().mockResolvedValue([connectivity('ganesh', 'READY')]),
    };
    const ganeshData = {
      getOhlc: vi.fn().mockResolvedValue({
        candles: [
          { timestamp: Date.now() - 1000, token: 4, open: 100, high: 105, low: 99, close: 104 },
        ],
        freshness: { status: 'FRESH', fresh: true, latestTimestamp: Date.now() - 1000, ageMs: 1000 },
      }),
    };
    const service = new StrategyEngineResolverService(
      prisma as any,
      connectivityMock as any,
      ganeshData as any,
    );
    const map = await service.evaluateStrategy('s-fresh-ok', {
      live: true,
      includeExecution: false,
      requireLiveData: false,
      env: {},
    });
    expect(map.verdict).toBe('READY');
    expect(map.deployable).toBe(true);
    expect(map.dataValidation?.[0]).toMatchObject({ ok: true, code: 'FRESH' });
  });

  it('blocks when the required engine is unreachable/blocked', () => {
    const analysis = analyzeStrategyRequirements(ganeshStrategy);
    const map = buildStrategyDependencyMap(
      ganeshStrategy,
      analysis,
      [connectivity('ganesh', 'BLOCKED_CONFIG')],
      { includeExecution: false, requireLiveData: false, now: fixedNow },
    );
    expect(map.verdict).toBe('BLOCKED');
    expect(map.deployable).toBe(false);
    expect(map.blockingReasons.join('\n')).toContain('ganesh=BLOCKED_CONFIG');
    const ganesh = map.engines.find((e) => e.engineId === 'ganesh');
    expect(ganesh?.blockingReasons.some((reason) => reason.includes('BLOCKED_CONFIG'))).toBe(true);
  });

  it('blocks a READY engine that has no Strategy Factory integration path (Suchak)', () => {
    const strategy: StrategyLike = {
      id: 's-suchak',
      name: 'Indicator strategy',
      entryRules: {
        groups: [
          { id: 'g', operator: 'AND', enabled: true, rules: [{ id: 'r', category: 'INDICATOR', field: 'rsi', operator: '<', value: 30 }] },
        ],
      },
    };
    const analysis = analyzeStrategyRequirements(strategy);
    const map = buildStrategyDependencyMap(
      strategy,
      analysis,
      [connectivity('ganesh', 'READY'), connectivity('suchak', 'READY')],
      { includeExecution: false, requireLiveData: false, now: fixedNow },
    );
    expect(map.verdict).toBe('BLOCKED');
    expect(map.blockingReasons.join('\n')).toContain('suchak');
    expect(map.blockingReasons.join('\n')).toContain('NOT_INTEGRATED');
  });

  it('adds the Kuber Alpha orchestration requirement only (Stage 2: no local execution transport)', () => {
    const analysis = analyzeStrategyRequirements({ id: 's-exec', name: 'Exec' });
    const results = [connectivity('kuber-alpha', 'READY')];
    const ready = buildStrategyDependencyMap({ id: 's-exec', name: 'Exec' }, analysis, results, {
      env: { EXECUTION_TRANSPORT: 'NONE' },
      requireLiveData: false,
      now: fixedNow,
    });
    expect(ready.requirements.map((r) => r.capability)).toEqual(['strategy-orchestration']);
    expect(ready.requirements[0].status).toBe('SATISFIED');
    expect(ready.requirements.map((r) => r.capability)).not.toContain('order-execution');
    expect(ready.verdict).toBe('READY');
    expect(ready.deployable).toBe(true);
    const kuber = ready.engines.find((e) => e.engineId === 'kuber-alpha');
    expect(kuber?.capabilities).toEqual(expect.arrayContaining(['strategy-orchestration']));

    const blocked = buildStrategyDependencyMap({ id: 's-exec', name: 'Exec' }, analysis, [], {
      env: { EXECUTION_TRANSPORT: 'NONE' },
      requireLiveData: false,
      now: fixedNow,
    });
    expect(blocked.verdict).toBe('BLOCKED');
  });

  it('requires live feed by default and blocks when feed candidates are not usable', () => {
    const analysis = analyzeStrategyRequirements({ id: 's-live', name: 'Live' });
    const map = buildStrategyDependencyMap({ id: 's-live', name: 'Live' }, analysis, [], {
      includeExecution: false,
      // requireLiveData defaults to true
      now: fixedNow,
    });
    const feedReq = map.requirements.find((r) => r.capability === 'realtime-market-feed');
    expect(feedReq?.status).toBe('UNSATISFIED');
    expect(map.verdict).toBe('BLOCKED');
    expect(map.engines.filter((e) => e.capabilities.includes('realtime-market-feed'))).not.toHaveLength(0);
  });

  masterStrategyTest('maps the five canonical master strategy JSONs to expected capabilities (no unresolved)', () => {
    const dir = masterStrategyFixtureDir;
    const files = masterStrategyFixtureFiles.slice().sort();
    expect(files.length).toBe(5);
    for (const file of files) {
      const strategy = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as StrategyLike;
      const analysis = analyzeStrategyRequirements(strategy);
      const map = buildStrategyDependencyMap(strategy, analysis, null, { now: fixedNow });
      const caps = map.requirements.filter((r) => r.capability !== 'unsupported').map((r) => r.capability);
      expect(caps, file).toEqual(
        expect.arrayContaining([
          'ohlc',
          'instrument-master',
          'indicator-calculation',
          'options-analytics',
          'realtime-market-feed',
          'adjustment-rules',
          'margin-intelligence',
          'strategy-orchestration',
        ]),
      );
      expect(caps, file).not.toContain('unsupported');
      expect(map.verdict, file).toBe('CONNECTIVITY_CHECK_REQUIRED');
      expect(map.unresolved, file).toEqual([]);
    }
  });
});
