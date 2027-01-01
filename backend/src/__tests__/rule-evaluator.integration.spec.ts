import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { RuleEvaluationService } from '../modules/rule-evaluator/rule-evaluation.service';

/**
 * Observe-only Rule Evaluation Engine — integration tests against real PostgreSQL.
 *
 * Proves the two things that matter beyond the unit tests:
 *   1. the signal log really persists (and is removed with its strategy), and
 *   2. evaluating a strategy creates NOTHING executable — no StrategyInstance,
 *      no execution event, no signal record — because the engine has no path to
 *      the execution domain at all.
 *
 * Skipped unless TEST_DATABASE_URL is set. Never point it at a real database.
 */

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

const RUN = `re_${Date.now().toString(36)}`;

const node = (field: string, operator: string, value: string | number | boolean) => ({
  id: `${field}-${operator}`,
  field,
  operator,
  value,
  category: 'PRICE',
  label: `${field} ${operator} ${value}`,
});

suite('Observe-only rule evaluation engine (real database)', () => {
  let prisma: PrismaClient;
  let service: RuleEvaluationService;
  let strategyId = '';

  // Stage 2 archived and dropped the legacy execution/instance/signal tables.
  // These helpers return 0 when a table is absent and count rows when a restored
  // database still carries the legacy table, so the observe-only test proves no
  // new executable records are created either way.
  const legacyCount = async (table: string): Promise<number> => {
    const reg = await prisma.$queryRawUnsafe<any[]>('SELECT to_regclass($1)::text AS reg', `public."${table}"`);
    if (!reg?.[0]?.reg) return 0;
    const rows = await prisma.$queryRawUnsafe<any[]>(`SELECT count(*)::int AS c FROM "${table}"`);
    return rows[0].c;
  };
  const beforeCounts = async () => ({
    instances: await legacyCount('StrategyInstance'),
    signals: await legacyCount('ExternalSignalRecord'),
    executionEvents: await legacyCount('StrategyExecutionEvent'),
  });

  beforeAll(async () => {
    prisma = new PrismaClient();
    service = new RuleEvaluationService(prisma as any);

    const strategy = await prisma.strategy.create({
      data: {
        name: `Rule evaluator IT ${RUN}`,
        status: 'READY',
        version: '1.0.0',
        tags: [],
        entryRules: {
          maxRules: 50,
          groups: [
            {
              id: 'g-entry',
              operator: 'AND',
              enabled: true,
              priority: 1,
              rules: [
                node('price', '>', 24800),
                node('rsi', '>=', 55),
                node('time', 'BETWEEN', '09:30|14:30'),
                node('day_of_week', '!=', 0),
                node('sma', 'CROSSES_ABOVE', 24700),
                node('iv_percentile', '>=', 60),
              ],
            },
          ],
        },
        stopLossConfig: {
          type: 'COMBINED_PREMIUM',
          enabled: true,
          initialStop: 500,
          emergencyStop: 1200,
          trailingStop: 250,
        },
        exitConfig: {
          type: 'TARGET_PERCENT',
          enabled: true,
          value: 750,
          percentage: 35,
          timeExit: 15,
          parameters: {
            indicatorExit: node('rsi', '<', 45),
            endOfDaySquareOff: '15:15',
          },
        },
        portfolioRules: {
          maxDelta: 500,
          strategyDisableRules: {
            id: 'dis',
            operator: 'OR',
            enabled: true,
            rules: [node('time', '>=', '15:15'), node('price', '>', 26000)],
          },
        },
      },
    });
    strategyId = strategy.id;
  }, 60000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.strategyEvaluationLog.deleteMany({ where: { strategyId } });
    await prisma.strategy.deleteMany({ where: { id: strategyId } });
    await prisma.$disconnect();
  }, 60000);

  const entryObservation = {
    price: 24850,
    time: '10:15',
    dayOfWeek: 2,
    rsi: 60,
    sma: 24720,
    previous: { sma: 24680 },
    ivPercentile: 70,
  };

  it('persists an ENTRY evaluation in the signal log and creates nothing executable', async () => {
    const before = await beforeCounts();

    const result = await service.evaluateStrategy(strategyId, entryObservation, { source: 'TEST' });

    expect(result.verdict).toBe('ENTRY');
    expect(result.executed).toBe(false);
    expect(result.mode).toBe('OBSERVE_ONLY');
    expect(result.evaluationId).toBeTruthy();
    expect(result.entryMatched).toBe(true);
    expect(result.missingInputs).toEqual([]);

    const log = await prisma.strategyEvaluationLog.findUniqueOrThrow({
      where: { id: result.evaluationId! },
    });
    expect(log.verdict).toBe('ENTRY');
    expect(log.mode).toBe('OBSERVE_ONLY');
    expect(log.strategyId).toBe(strategyId);
    expect(log.source).toBe('TEST');
    expect((log.trace as any)?.entry?.matched).toBe(true);
    expect((log.metrics as any)?.sources?.rsi).toBe('INPUT');

    const after = await beforeCounts();
    expect(after.instances).toBe(before.instances); // no instance created
    expect(after.signals).toBe(before.signals); // no external signal record
    expect(after.executionEvents).toBe(before.executionEvents); // no execution event
  }, 30000);

  it('returns HOLD when entry conditions fail', async () => {
    const result = await service.evaluateStrategy(strategyId, {
      ...entryObservation,
      price: 24000,
      rsi: 40,
    });
    expect(result.verdict).toBe('HOLD');
    expect(result.entryMatched).toBe(false);
  }, 30000);

  it('returns INSUFFICIENT_DATA and names the missing inputs (still logged)', async () => {
    const result = await service.evaluateStrategy(strategyId, { price: 24850, time: '10:15' });
    expect(result.verdict).toBe('INSUFFICIENT_DATA');
    expect(result.entryMatched).toBeNull();
    expect(result.missingInputs).toEqual(expect.arrayContaining(['rsi', 'iv_percentile', 'sma']));
    expect(result.evaluationId).toBeTruthy();
  }, 30000);

  it('returns EXIT with the triggered stop when position P&L breaches the stop', async () => {
    const result = await service.evaluateStrategy(strategyId, {
      ...entryObservation,
      positionPnl: -600,
    });
    expect(result.verdict).toBe('EXIT');
    expect(result.stopTriggered).toBe(true);
    expect(result.stopLoss.checks.find((c) => c.kind === 'STOP')?.result).toBe(true);
  }, 30000);

  it('returns DISABLED when the strategy disable rule matches', async () => {
    const result = await service.evaluateStrategy(strategyId, {
      ...entryObservation,
      time: '15:30',
    });
    expect(result.verdict).toBe('DISABLED');
    expect(result.disableRuleMatched).toBe(true);
  }, 30000);

  it('does not write a log when persist is false', async () => {
    const before = await prisma.strategyEvaluationLog.count({ where: { strategyId } });
    const result = await service.evaluateStrategy(strategyId, entryObservation, { persist: false });
    expect(result.evaluationId).toBeNull();
    const after = await prisma.strategyEvaluationLog.count({ where: { strategyId } });
    expect(after).toBe(before);
  }, 30000);

  it('lists the signal log newest-first and returns one full evaluation', async () => {
    const list = await service.listEvaluations(strategyId, 10);
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list[0]).toHaveProperty('verdict');
    expect(list[0]).toMatchObject({ executed: false });
    const latest = await service.getEvaluation(list[0].id);
    expect(latest.strategyId).toBe(strategyId);
    expect(latest).toHaveProperty('trace');
    expect(latest.executed).toBe(false);
  }, 30000);

  it('cascades the signal log when the strategy is deleted', async () => {
    const temp = await prisma.strategy.create({
      data: {
        name: `Rule evaluator cascade ${RUN}`,
        tags: [],
        entryRules: {
          maxRules: 10,
          groups: [{ id: 'g', operator: 'AND', enabled: true, rules: [node('price', '>', 1)] }],
        },
      },
    });
    const result = await service.evaluateStrategy(temp.id, { price: 2, time: '10:00' });
    expect(result.evaluationId).toBeTruthy();
    await prisma.strategy.delete({ where: { id: temp.id } });
    expect(await prisma.strategyEvaluationLog.count({ where: { strategyId: temp.id } })).toBe(0);
  }, 30000);
});
