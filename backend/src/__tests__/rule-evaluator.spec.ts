import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  atrSeries,
  bollingerSeries,
  emaSeries,
  historicalVolatilitySeries,
  lastTwo,
  macdSeries,
  rsiSeries,
  smaSeries,
} from '../modules/rule-evaluator/indicators';
import {
  RULE_FIELDS,
  parseCandles,
  parseTimeMinutes,
  resolveObservationMetrics,
  resolvePositionContext,
  exchangeClock,
} from '../modules/rule-evaluator/observation';
import {
  RULE_CAPABILITIES,
  evaluateEntryRules,
  evaluateRuleGroup,
  evaluateRuleNode,
} from '../modules/rule-evaluator/rule-tree.evaluator';
import {
  evaluateDisableRule,
  evaluateExit,
  evaluateStopLoss,
} from '../modules/rule-evaluator/exit-stop.evaluator';
import { RuleEvaluationService } from '../modules/rule-evaluator/rule-evaluation.service';
import { PrismaService } from '../common/prisma.service';

const obs = (input: Record<string, unknown>) => resolveObservationMetrics(input as any);

function node(field: string, operator: string, value: unknown, extra: Record<string, unknown> = {}) {
  return { id: `n-${field}-${operator}`, field, operator, value, category: 'PRICE', label: `${field} ${operator} ${value}`, ...extra };
}

describe('rule evaluator — indicators', () => {
  it('smaSeries averages the trailing window and leaves warm-up as null', () => {
    expect(smaSeries([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    expect(smaSeries([1, 2], 3)).toEqual([null, null]);
  });

  it('emaSeries seeds with the SMA and then applies the smoothing factor', () => {
    const ema = emaSeries([1, 2, 3, 4, 5], 3);
    expect(ema[0]).toBeNull();
    expect(ema[1]).toBeNull();
    expect(ema[2]).toBeCloseTo(2, 10);
    expect(ema[3]).toBeCloseTo(3, 10);
    expect(ema[4]).toBeCloseTo(4, 10);
  });

  it('rsiSeries reads 100 in a pure uptrend, 0 in a pure downtrend and 50 on a flat series', () => {
    const up = Array.from({ length: 20 }, (_, i) => 100 + i);
    const down = Array.from({ length: 20 }, (_, i) => 120 - i);
    const flat = Array.from({ length: 20 }, () => 100);
    expect(rsiSeries(up, 14)[19]).toBeCloseTo(100, 6);
    expect(rsiSeries(down, 14)[19]).toBeCloseTo(0, 6);
    expect(rsiSeries(flat, 14)[19]).toBe(50);
    expect(rsiSeries(up, 14)[13]).toBeNull();
  });

  it('macdSeries equals fast EMA minus slow EMA', () => {
    const closes = Array.from({ length: 40 }, (_, i) => 100 + i * 1.5);
    const { macd } = macdSeries(closes, 12, 26, 9);
    expect(macd[24]).toBeNull();
    expect(macd[25]).not.toBeNull();
    expect(macd[39]!).toBeGreaterThan(0);
    const flat = macdSeries(Array.from({ length: 40 }, () => 100), 12, 26, 9);
    expect(flat.macd[39]!).toBeCloseTo(0, 8);
  });

  it('bollingerSeries returns middle ± k·population-std', () => {
    const flat = bollingerSeries([5, 5, 5, 5, 5], 5, 2);
    expect(flat.upper[4]).toBeCloseTo(5, 10);
    expect(flat.lower[4]).toBeCloseTo(5, 10);
    const bands = bollingerSeries([1, 2, 3, 4, 5], 5, 2);
    const sd = Math.sqrt(2);
    expect(bands.middle[4]).toBeCloseTo(3, 10);
    expect(bands.upper[4]).toBeCloseTo(3 + 2 * sd, 10);
    expect(bands.lower[4]).toBeCloseTo(3 - 2 * sd, 10);
  });

  it('atrSeries computes Wilder ATR from true ranges', () => {
    const candles = Array.from({ length: 16 }, (_, i) => ({
      open: 100,
      high: 101 + i,
      low: 99 + i,
      close: 100 + i,
    }));
    // Every true range is 2 (high - low = 2; |high - prevClose| = 2; |low - prevClose| = 0).
    const atr = atrSeries(candles, 14);
    expect(atr[13]).toBeNull();
    expect(atr[14]).toBeCloseTo(2, 10);
    expect(atr[15]).toBeCloseTo(2, 10);
  });

  it('historicalVolatilitySeries is 0 for flat closes and positive for a moving series', () => {
    const flat = historicalVolatilitySeries(Array.from({ length: 25 }, () => 100), 20, 252);
    expect(flat[20]).toBeCloseTo(0, 10);
    const moving = Array.from({ length: 25 }, (_, i) => 100 + (i % 2 === 0 ? 1 : -1));
    expect(historicalVolatilitySeries(moving, 20, 252)[24]!).toBeGreaterThan(0);
  });

  it('lastTwo skips trailing nulls and returns the last two defined values', () => {
    expect(lastTwo([null, 1, 2, null, null])).toEqual({ current: 2, previous: 1 });
    expect(lastTwo([null, null])).toEqual({ current: null, previous: null });
  });
});

describe('rule evaluator — observation resolution', () => {
  it('derives price fields, indicators and previous values from candles', () => {
    const candles = Array.from({ length: 30 }, (_, i) => ({
      open: 100 + i,
      high: 102 + i,
      low: 99 + i,
      close: 101 + i,
      volume: 1000 + i,
    }));
    const m = obs({
      candles,
      asOf: '2026-12-16T04:45:00.000Z', // 10:15 IST, Wednesday
    });

    expect(m.values.price).toBe(130);
    expect(m.sources.price).toBe('DERIVED');
    expect(m.values.sma).toBeDefined();
    expect(m.sources.sma).toBe('COMPUTED');
    expect(m.values.rsi).toBeDefined();
    expect(m.values.macd).toBeDefined();
    expect(m.values.bb_upper).toBeDefined();
    expect(m.values.atr).toBeDefined();
    expect(m.values.hv).toBeDefined();
    expect(m.previous.price).toBe(129);
    expect(m.previous.ema).toBeDefined();
    expect(m.values.time).toBe('10:15');
    expect(m.values.day_of_week).toBe(3);
    // fields with no source in the observation are reported missing
    expect(m.missing).toEqual(expect.arrayContaining(['iv', 'delta', 'option_premium', 'days_to_expiry']));
  });

  it('lets explicit inputs win over computed values and records the source', () => {
    const candles = Array.from({ length: 30 }, (_, i) => ({ open: 100, high: 101, low: 99, close: 100 + i }));
    const m = obs({
      candles,
      rsi: 61,
      price: 500,
      sma: 111,
      time: '11:05',
      dayOfWeek: 1,
    });
    expect(m.values.rsi).toBe(61);
    expect(m.sources.rsi).toBe('INPUT');
    expect(m.values.price).toBe(500);
    expect(m.sources.price).toBe('INPUT');
    expect(m.values.sma).toBe(111);
    expect(m.values.time).toBe('11:05');
    expect(m.values.day_of_week).toBe(1);
  });

  it('computes premium_pct and iv_hv_ratio when their inputs exist', () => {
    const m = obs({ entryPremium: 100, optionPremium: 80, iv: 18, hv: 24 });
    expect(m.values.premium_pct).toBeCloseTo(-20, 10);
    expect(m.values.iv_hv_ratio).toBeCloseTo(0.75, 10);
    expect(m.sources.iv_hv_ratio).toBe('COMPUTED');
  });

  it('resolves all 25 rule fields when fully supplied', () => {
    const m = obs({
      price: 24850, open: 24750, high: 24900, low: 24700, close: 24860,
      time: '10:15', dayOfWeek: 2, daysToExpiry: 3,
      optionPremium: 120, premiumPct: 12, ivPercentile: 75,
      delta: 0.45, gamma: 0.02, theta: -8, vega: 12, iv: 16, hv: 22,
      rsi: 60, ema: 24650, sma: 24720, macd: 5, bbUpper: 25300, bbLower: 24200, atr: 30,
      previous: { price: 24750, ema: 24640, sma: 24680, rsi: 54, macd: -1 },
    });
    expect(RULE_FIELDS).toHaveLength(25);
    expect(m.missing).toEqual([]);
    expect(m.previous.price).toBe(24750);
  });

  it('rejects malformed candles and invalid observations', () => {
    expect(() => parseCandles([{ open: 1, high: 2 }])).toThrow(BadRequestException);
    expect(() => obs({ candles: 'nope' })).toThrow(BadRequestException);
    expect(() => resolveObservationMetrics('nope' as any)).toThrow(BadRequestException);
  });

  it('parses HH:MM times and exposes the exchange clock (IST)', () => {
    expect(parseTimeMinutes('09:30')).toBe(570);
    expect(parseTimeMinutes('15:15:00')).toBe(915);
    expect(parseTimeMinutes('24:00')).toBeNull();
    const clock = exchangeClock(new Date('2026-12-16T04:45:00.000Z'));
    expect(clock.time).toBe('10:15');
    expect(clock.dayOfWeek).toBe(3);
    expect(resolvePositionContext({ positionPnl: -100, elapsedMinutes: 12 })).toEqual({
      positionPnl: -100,
      positionPnlPct: undefined,
      highestPnl: undefined,
      elapsedMinutes: 12,
    });
  });
});

describe('rule evaluator — operators and logic', () => {
  const base = () =>
    obs({
      price: 24850, open: 24750, high: 24900, low: 24700, close: 24860,
      time: '10:15', dayOfWeek: 2, daysToExpiry: 3,
      optionPremium: 120, premiumPct: 12, ivPercentile: 75,
      delta: 0.45, gamma: 0.02, theta: -8, vega: 12, iv: 16, hv: 22,
      rsi: 60, ema: 24650, sma: 24720, macd: 5, bbUpper: 25300, bbLower: 24200, atr: 30,
      previous: { price: 24750, ema: 24900, sma: 24680, rsi: 54, macd: -1 },
    });

  it('evaluates numeric comparison operators', () => {
    const m = base();
    expect(evaluateRuleNode(node('price', '>', 24800), m).result).toBe(true);
    expect(evaluateRuleNode(node('price', '<', 24800), m).result).toBe(false);
    expect(evaluateRuleNode(node('price', '>=', 24850), m).result).toBe(true);
    expect(evaluateRuleNode(node('price', '<=', 24849), m).result).toBe(false);
    expect(evaluateRuleNode(node('day_of_week', '==', 2), m).result).toBe(true);
    expect(evaluateRuleNode(node('day_of_week', '!=', 0), m).result).toBe(true);
  });

  it('compares time strings as minutes and supports BETWEEN', () => {
    const m = base();
    expect(evaluateRuleNode(node('time', '>=', '09:30'), m).result).toBe(true);
    expect(evaluateRuleNode(node('time', '<=', '14:30'), m).result).toBe(true);
    expect(evaluateRuleNode(node('time', '>', '10:15'), m).result).toBe(false);
    expect(evaluateRuleNode(node('time', 'BETWEEN', '09:30|11:00'), m).result).toBe(true);
    expect(evaluateRuleNode(node('time', 'BETWEEN', '10:16|11:00'), m).result).toBe(false);
    expect(evaluateRuleNode(node('atr', 'BETWEEN', '25|35'), m).result).toBe(true);
    expect(evaluateRuleNode(node('atr', 'BETWEEN', '31|35'), m).result).toBe(false);
  });

  it('evaluates CROSSES_ABOVE / CROSSES_BELOW against the previous value', () => {
    const m = base(); // price 24850, previous price 24750
    expect(evaluateRuleNode(node('price', 'CROSSES_ABOVE', 24800), m).result).toBe(true);
    expect(evaluateRuleNode(node('price', 'CROSSES_ABOVE', 24700), m).result).toBe(false);
    expect(evaluateRuleNode(node('price', 'CROSSES_BELOW', 24800), m).result).toBe(false);
    expect(evaluateRuleNode(node('sma', 'CROSSES_ABOVE', 24700), m).result).toBe(true);
    expect(evaluateRuleNode(node('rsi', 'CROSSES_ABOVE', 55), m).result).toBe(true);
    expect(evaluateRuleNode(node('macd', 'CROSSES_ABOVE', 0), m).result).toBe(true);
    // ema 24650 crossed below price 24850 (previous ema 24900 > previous price 24750)
    expect(evaluateRuleNode(node('ema', 'CROSSES_BELOW', 'price'), m).result).toBe(true);
  });

  it('returns unknown (null) with a reason when data is missing — never false', () => {
    const m = obs({ price: 100, time: '10:00' });
    const missingRsi = evaluateRuleNode(node('rsi', '>', 55), m);
    expect(missingRsi.result).toBeNull();
    expect(missingRsi.reason).toBe('MISSING_INPUT');
    expect(missingRsi.missing).toEqual(['rsi']);

    const noPrevious = evaluateRuleNode(node('price', 'CROSSES_ABOVE', 90), obs({ price: 100 }));
    expect(noPrevious.result).toBeNull();
    expect(noPrevious.reason).toBe('PREVIOUS_VALUE_REQUIRED');
    expect(noPrevious.missing).toEqual(['previous.price']);

    const unsupportedField = evaluateRuleNode(node('wind_speed', '>', 5), m);
    expect(unsupportedField.result).toBeNull();
    expect(unsupportedField.reason).toBe('UNSUPPORTED_FIELD');

    const unsupportedOp = evaluateRuleNode(node('price', 'APPROX', 5), m);
    expect(unsupportedOp.result).toBeNull();
    expect(unsupportedOp.reason).toBe('UNSUPPORTED_OPERATOR');

    const badBetween = evaluateRuleNode(node('atr', 'BETWEEN', '10'), base());
    expect(badBetween.result).toBeNull();
    expect(badBetween.reason).toBe('INVALID_VALUE');

    const badRef = evaluateRuleNode(node('ema', '>', 'not-a-field'), base());
    expect(badRef.result).toBeNull();
    expect(badRef.reason).toBe('INVALID_VALUE');
  });

  it('combines groups with Kleene three-valued AND / OR / NOT and skips disabled groups', () => {
    const m = base();
    const t = node('price', '>', 1);
    const f = node('price', '<', 1);
    const unknownNode = node('unknown_field', '>', 1);

    // AND
    const andTrue = evaluateRuleGroup({ id: 'g', operator: 'AND', enabled: true, rules: [t, node('rsi', '>', 50)] }, m);
    expect(andTrue.result).toBe(true);
    expect(evaluateRuleGroup({ id: 'g', operator: 'AND', enabled: true, rules: [t, f] }, m).result).toBe(false);
    expect(evaluateRuleGroup({ id: 'g', operator: 'AND', enabled: true, rules: [t, unknownNode] }, m).result).toBeNull();
    expect(evaluateRuleGroup({ id: 'g', operator: 'AND', enabled: true, rules: [f, unknownNode] }, m).result).toBe(false);
    // OR
    expect(evaluateRuleGroup({ id: 'g', operator: 'OR', enabled: true, rules: [f, t] }, m).result).toBe(true);
    expect(evaluateRuleGroup({ id: 'g', operator: 'OR', enabled: true, rules: [f, unknownNode] }, m).result).toBeNull();
    expect(evaluateRuleGroup({ id: 'g', operator: 'OR', enabled: true, rules: [t, unknownNode] }, m).result).toBe(true);
    expect(evaluateRuleGroup({ id: 'g', operator: 'OR', enabled: true, rules: [f, f] }, m).result).toBe(false);
    // NOT negates the AND of its children
    expect(evaluateRuleGroup({ id: 'g', operator: 'NOT', enabled: true, rules: [f] }, m).result).toBe(true);
    expect(evaluateRuleGroup({ id: 'g', operator: 'NOT', enabled: true, rules: [t] }, m).result).toBe(false);
    expect(evaluateRuleGroup({ id: 'g', operator: 'NOT', enabled: true, rules: [unknownNode] }, m).result).toBeNull();
    // Disabled group is skipped
    const disabled = evaluateRuleGroup({ id: 'g', operator: 'AND', enabled: false, rules: [f] }, m);
    expect(disabled.skipped).toBe(true);
    // Nested groups
    const nested = evaluateRuleGroup(
      { id: 'root', operator: 'AND', enabled: true, rules: [t, { id: 'nested', operator: 'OR', enabled: true, rules: [f, node('rsi', '>=', 60)] }] },
      m,
    );
    expect(nested.result).toBe(true);
    expect(nested.children).toHaveLength(2);
    // Empty / all-disabled groups are undecidable, not automatically true
    const empty = evaluateRuleGroup({ id: 'g', operator: 'AND', enabled: true, rules: [] }, m);
    expect(empty.result).toBeNull();
    expect(empty.reason).toBe('NO_RULES');
  });

  it('entry rules: any enabled group matching is an entry; unknown beats false; no groups is not an entry', () => {
    const m = base();
    const entry = {
      maxRules: 50,
      groups: [
        { id: 'g1', operator: 'AND', enabled: true, rules: [node('price', '>', 24800), node('rsi', '>=', 55)] },
        { id: 'g2', operator: 'AND', enabled: true, rules: [node('price', '<', 100)] },
      ],
    };
    expect(evaluateEntryRules(entry, m).matched).toBe(true);
    expect(evaluateEntryRules({ groups: [{ id: 'g', operator: 'AND', enabled: false, rules: [node('price', '>', 0)] }] }, m).matched).toBe(false);
    const noRules = evaluateEntryRules({ groups: [] }, m);
    expect(noRules.matched).toBe(false);
    expect(noRules.reason).toBe('NO_RULES');
    expect(evaluateEntryRules(null, m).matched).toBe(false);

    const unknown = evaluateEntryRules(
      { groups: [{ id: 'g', operator: 'AND', enabled: true, rules: [node('price', '<', 100000), node('iv_percentile', '>', 90)] }] },
      obs({ price: 100, time: '10:00' }),
    );
    expect(unknown.matched).toBeNull();
    expect(unknown.missing).toEqual(expect.arrayContaining(['iv_percentile']));
  });
});

describe('rule evaluator — stop-loss, exit and disable rules', () => {
  const fullMetrics = () =>
    obs({
      price: 24850, time: '15:20', dayOfWeek: 2,
      optionPremium: 70, rsi: 40, ema: 24650, sma: 24720,
      previous: { ema: 24900, price: 24800 },
    });

  it('stop-loss checks: rupee stop, emergency stop, trailing, time stop, conditional group', () => {
    const config = {
      type: 'COMBINED_PREMIUM', enabled: true, value: 500, initialStop: 500, trailingStop: 250,
      timeBasedStop: 60, emergencyStop: 1200,
      conditionalStop: { id: 'cs', operator: 'AND', enabled: true, rules: [node('option_premium', '<=', 75)] },
    };
    const hit = evaluateStopLoss(config, fullMetrics(), { positionPnl: -650, highestPnl: 1000, elapsedMinutes: 70 });
    expect(hit.triggered).toBe(true);
    expect(hit.checks.find((c) => c.kind === 'STOP')?.result).toBe(true);
    // peak 1000 − P&L (−650) = 1650 ≥ 250 → trailing stop is also hit
    expect(hit.checks.find((c) => c.kind === 'TRAILING_STOP')?.result).toBe(true);
    expect(hit.checks.find((c) => c.kind === 'TIME_STOP')?.result).toBe(true);
    const calm = evaluateStopLoss(config, fullMetrics(), { positionPnl: -100, highestPnl: 100, elapsedMinutes: 10 });
    // conditional stop option_premium 70 <= 75 is true even when the rupee stop is calm
    expect(calm.checks.find((c) => c.kind === 'STOP')?.result).toBe(false);
    expect(calm.checks.find((c) => c.kind === 'CONDITIONAL_STOP')?.result).toBe(true);
    expect(calm.triggered).toBe(true);

    const withoutConditional = { ...config, conditionalStop: undefined };
    expect(evaluateStopLoss(withoutConditional, fullMetrics(), { positionPnl: -100, highestPnl: 100, elapsedMinutes: 10 }).triggered).toBe(false);
    const missing = evaluateStopLoss(withoutConditional, fullMetrics(), {});
    expect(missing.triggered).toBeNull();
    expect(missing.missing).toEqual(expect.arrayContaining(['positionPnl', 'highestPnl', 'elapsedMinutes']));
    expect(evaluateStopLoss({ ...withoutConditional, enabled: false }, fullMetrics(), { positionPnl: -9999 }).triggered).toBe(false);
  });

  it('trailing stop triggers when drawdown from the peak reaches trailingStop', () => {
    const config = { enabled: true, trailingStop: 250 };
    expect(evaluateStopLoss(config, fullMetrics(), { positionPnl: 700, highestPnl: 1000 }).triggered).toBe(true);
    expect(evaluateStopLoss(config, fullMetrics(), { positionPnl: 800, highestPnl: 1000 }).triggered).toBe(false);
  });

  it('emergency stop triggers past its threshold', () => {
    const config = { enabled: true, emergencyStop: 1200 };
    expect(evaluateStopLoss(config, fullMetrics(), { positionPnl: -1300 }).checks[0].result).toBe(true);
    expect(evaluateStopLoss(config, fullMetrics(), { positionPnl: -1100 }).checks[0].result).toBe(false);
  });

  it('exit checks: target, percentage, time exit, trailing exit, indicator/opposite rules, square-off and advisory partials', () => {
    const config = {
      type: 'TARGET_PERCENT', enabled: true, value: 750, percentage: 35,
      trailingActivation: 1000, trailDistance: 300, timeExit: 15,
      target: 'ENTIRE_PORTFOLIO', targetLegIds: [],
      partialExit: [{ percentage: 50, target: 350 }, { percentage: 25, target: 700 }],
      parameters: {
        trailingStopLoss: true,
        indicatorExit: node('rsi', '<', 45),
        oppositeSignalExit: node('ema', 'CROSSES_BELOW', 'price'),
        endOfDaySquareOff: '15:15',
      },
    };
    const triggered = evaluateExit(config, fullMetrics(), { positionPnl: 800, positionPnlPct: 40, highestPnl: 1200, elapsedMinutes: 20 });
    expect(triggered.triggered).toBe(true);
    expect(triggered.checks.find((c) => c.kind === 'TARGET')?.result).toBe(true);
    expect(triggered.checks.find((c) => c.kind === 'TARGET_PERCENT')?.result).toBe(true);
    expect(triggered.checks.find((c) => c.kind === 'TIME_EXIT')?.result).toBe(true);
    expect(triggered.checks.find((c) => c.kind === 'TRAILING_EXIT')?.result).toBe(true); // 1200 - 800 = 400 ≥ 300
    expect(triggered.checks.find((c) => c.kind === 'INDICATOR_EXIT')?.result).toBe(true);
    expect(triggered.checks.find((c) => c.kind === 'OPPOSITE_SIGNAL_EXIT')?.result).toBe(true);
    expect(triggered.checks.find((c) => c.kind === 'SQUARE_OFF')?.result).toBe(true);
    expect(triggered.advisory.map((c) => c.kind)).toEqual(['PARTIAL_TARGET', 'PARTIAL_TARGET']);
    expect(triggered.advisory.every((c) => c.advisory === true && c.result === true)).toBe(true);

    const calm = evaluateExit(
      { ...config, parameters: {}, partialExit: [] },
      fullMetrics(),
      { positionPnl: 100, positionPnlPct: 5, highestPnl: 120, elapsedMinutes: 2 },
    );
    expect(calm.triggered).toBe(false);
    // With no position state and no observation-based exit rule, the rupee/percent/time targets are undecidable.
    const unknown = evaluateExit({ enabled: true, value: 750, percentage: 35, timeExit: 15 }, fullMetrics(), {});
    expect(unknown.triggered).toBeNull();
    expect(unknown.missing).toEqual(expect.arrayContaining(['positionPnl', 'positionPnlPct', 'elapsedMinutes']));
    expect(evaluateExit({ ...config, enabled: false }, fullMetrics(), { positionPnl: 99999 }).triggered).toBe(false);
  });

  it('advisory partial targets never trigger a full exit on their own', () => {
    const result = evaluateExit(
      { enabled: true, partialExit: [{ percentage: 50, target: 350 }] },
      fullMetrics(),
      { positionPnl: 400, positionPnlPct: 10 },
    );
    expect(result.triggered).toBe(false);
    expect(result.advisory).toHaveLength(1);
    expect(result.advisory[0].result).toBe(true);
  });

  it('strategy disable rule gates entries', () => {
    const rules = {
      strategyDisableRules: {
        id: 'dis', operator: 'OR', enabled: true,
        rules: [node('time', '>=', '15:15'), node('price', '>', 26000)],
      },
    };
    expect(evaluateDisableRule(rules, fullMetrics()).triggered).toBe(true);
    expect(evaluateDisableRule(rules, obs({ price: 24850, time: '10:00' })).triggered).toBe(false);
    expect(evaluateDisableRule({ strategyDisableRules: { ...rules.strategyDisableRules, enabled: false } }, fullMetrics()).triggered).toBe(false);
    expect(evaluateDisableRule(null, fullMetrics()).triggered).toBe(false);
  });
});

describe('rule evaluator — capabilities contract', () => {
  it('every operator in the builder category map is implemented', () => {
    const supported = new Set(['>', '<', '>=', '<=', '==', '!=', 'BETWEEN', 'CROSSES_ABOVE', 'CROSSES_BELOW']);
    const operators = new Set<string>();
    for (const category of Object.values(RULE_CAPABILITIES)) {
      for (const ops of Object.values(category.fields)) ops.forEach((op) => operators.add(op));
    }
    expect([...operators].sort()).toEqual([...supported].sort());
    // every field in the capability map is part of the 25-field vocabulary
    const fields = new Set<string>();
    for (const category of Object.values(RULE_CAPABILITIES)) Object.keys(category.fields).forEach((f) => fields.add(f));
    expect(fields.size).toBe(25);
    for (const field of fields) expect(RULE_FIELDS).toContain(field);
  });
});

const masterStrategyDir = path.resolve(process.cwd(), '..', 'docs', 'master-testing', 'strategies');
const masterStrategyFiles = fs.existsSync(masterStrategyDir)
  ? fs.readdirSync(masterStrategyDir).filter((f) => f.endsWith('.strategy.json'))
  : [];
const hasMasterStrategyFixtures = masterStrategyFiles.length === 5;
if (!hasMasterStrategyFixtures) {
  console.warn(
    `[fixture] skipping master-strategy rule evaluator tests: expected 5 local fixture files in docs/master-testing/strategies, found ${masterStrategyFiles.length} (untracked local fixture absent).`,
  );
}
const masterStrategySuite = hasMasterStrategyFixtures ? describe : describe.skip;

masterStrategySuite('rule evaluator — all five master strategies are fully evaluable', () => {
  const dir = masterStrategyDir;
  const files = masterStrategyFiles;

  const fullObservation = {
    price: 24850, open: 24750, high: 24900, low: 24700, close: 24860, volume: 100000,
    time: '10:15', dayOfWeek: 2, daysToExpiry: 3,
    optionPremium: 70, premiumPct: 12, ivPercentile: 75,
    delta: 0.45, gamma: 0.02, theta: -8, vega: 12, iv: 16, hv: 22,
    rsi: 60, ema: 24650, sma: 24720, macd: 5, bbUpper: 25300, bbLower: 24200, atr: 30,
    previous: {
      price: 24750, open: 24700, high: 24800, low: 24650, close: 24760,
      ema: 24640, sma: 24680, rsi: 54, macd: -1,
    },
    positionPnl: -100, positionPnlPct: 5, highestPnl: 200, elapsedMinutes: 20,
  };

  it('finds the five master strategy files', () => {
    expect(files).toHaveLength(5);
  });

  for (const file of files) {
    it(`${file}: every leaf rule resolves (no unsupported field/operator, no missing input)`, () => {
      const strategy = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      const metrics = obs(fullObservation);
      const entry = evaluateEntryRules(strategy.entryRules, metrics);

      let leafCount = 0;
      const bad: string[] = [];
      const walk = (t: any) => {
        if (t.kind === 'RULE') {
          leafCount += 1;
          if (t.result === null) bad.push(`${t.field} ${t.operator} ${String(t.expected)}: ${t.reason}`);
        } else {
          (t.children ?? []).forEach(walk);
        }
      };
      entry.groups.forEach(walk);

      expect(leafCount).toBeGreaterThan(0);
      expect(bad).toEqual([]);
      expect(typeof entry.matched).toBe('boolean');

      const stop = evaluateStopLoss(strategy.stopLoss, metrics, resolvePositionContext(fullObservation));
      const exit = evaluateExit(strategy.exit, metrics, resolvePositionContext(fullObservation));
      expect([true, false, null]).toContain(stop.triggered);
      expect([true, false, null]).toContain(exit.triggered);
      // no check should throw or be invalid
      for (const c of [...stop.checks, ...exit.checks, ...exit.advisory]) {
        expect(c.reason).not.toBe('INVALID_VALUE');
      }
    });
  }

  it('across all master strategies, every entry rule uses a supported field and operator', () => {
    let total = 0;
    for (const file of files) {
      const strategy = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      const metrics = obs(fullObservation);
      const trace = evaluateEntryRules(strategy.entryRules, metrics);
      const walk = (t: any) => {
        if (t.kind === 'RULE') {
          total += 1;
          expect(t.reason).not.toBe('UNSUPPORTED_FIELD');
          expect(t.reason).not.toBe('UNSUPPORTED_OPERATOR');
        } else (t.children ?? []).forEach(walk);
      };
      trace.groups.forEach(walk);
    }
    expect(total).toBe(72);
  });
});

describe('RuleEvaluationService', () => {
  let service: RuleEvaluationService;
  let prisma: any;
  const strategy = {
    id: 'strategy-1',
    name: 'MST Test Strategy',
    version: '1.0.0',
    status: 'READY',
    entryRules: {
      maxRules: 50,
      groups: [{ id: 'g', operator: 'AND', enabled: true, rules: [node('price', '>', 24800), node('rsi', '>=', 55)] }],
    },
    stopLossConfig: { enabled: true, initialStop: 500 },
    exitConfig: { enabled: true, value: 750 },
    portfolioRules: { strategyDisableRules: { id: 'd', operator: 'OR', enabled: true, rules: [node('time', '>=', '15:15')] } },
  };

  beforeEach(() => {
    prisma = {
      strategy: { findUnique: vi.fn().mockResolvedValue(strategy) },
      strategyEvaluationLog: {
        create: vi.fn().mockResolvedValue({ id: 'eval-1' }),
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };
    service = new RuleEvaluationService(prisma as unknown as PrismaService);
  });

  const observation = { price: 24850, rsi: 60, time: '10:15', dayOfWeek: 2 };

  it('returns ENTRY and persists a signal-log row without touching execution', async () => {
    const result = await service.evaluateStrategy('strategy-1', observation, { userId: 'user-1' });

    expect(result.verdict).toBe('ENTRY');
    expect(result.entryMatched).toBe(true);
    expect(result.executed).toBe(false);
    expect(result.mode).toBe('OBSERVE_ONLY');
    expect(result.evaluationId).toBe('eval-1');
    expect(result.stopLoss.triggered).toBeNull(); // no positionPnl supplied
    expect(prisma.strategyEvaluationLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ strategyId: 'strategy-1', verdict: 'ENTRY', createdById: 'user-1' }),
      select: { id: true },
    });
    // The service has no order/instance/handoff dependency at all — only the
    // database and the read-only live market-data connector for evaluate-live.
    expect(Object.keys(service as any).sort()).toEqual(['liveMarketData', 'prisma']);
    expect(Object.keys(prisma)).not.toContain('strategyInstance');
  });

  it('returns HOLD when entry conditions are not met', async () => {
    const result = await service.evaluateStrategy('strategy-1', { price: 24000, rsi: 40, time: '10:15' });
    expect(result.verdict).toBe('HOLD');
    expect(result.entryMatched).toBe(false);
  });

  it('returns INSUFFICIENT_DATA listing what is missing', async () => {
    // Inside the entry window (does not depend on the wall-clock time the test runs at).
    const result = await service.evaluateStrategy('strategy-1', { price: 24850, time: '10:15' });
    expect(result.verdict).toBe('INSUFFICIENT_DATA');
    expect(result.entryMatched).toBeNull();
    expect(result.missingInputs).toEqual(expect.arrayContaining(['rsi']));
  });

  it('returns EXIT when a stop-loss is hit (takes precedence over entry)', async () => {
    const result = await service.evaluateStrategy('strategy-1', { ...observation, positionPnl: -600 });
    expect(result.verdict).toBe('EXIT');
    expect(result.stopTriggered).toBe(true);
    expect(result.exitTriggered).toBe(false);
    expect(result.summary).toMatch(/Would signal EXIT/);
  });

  it('returns DISABLED when the strategy disable rule matches', async () => {
    const result = await service.evaluateStrategy('strategy-1', { ...observation, time: '15:30' });
    expect(result.verdict).toBe('DISABLED');
    expect(result.disableRuleMatched).toBe(true);
  });

  it('does not persist when persist is false', async () => {
    const result = await service.evaluateStrategy('strategy-1', observation, { persist: false });
    expect(result.evaluationId).toBeNull();
    expect(prisma.strategyEvaluationLog.create).not.toHaveBeenCalled();
  });

  it('throws NotFound for an unknown strategy and BadRequest for a non-object observation', async () => {
    prisma.strategy.findUnique.mockResolvedValueOnce(null);
    await expect(service.evaluateStrategy('missing', observation)).rejects.toThrow(NotFoundException);
    await expect(service.evaluateStrategy('strategy-1', 'nope')).rejects.toThrow(BadRequestException);
  });

  it('lists evaluations with a strategy-existence check and returns one evaluation', async () => {
    prisma.strategyEvaluationLog.findMany.mockResolvedValue([{ id: 'eval-1', verdict: 'ENTRY' }]);
    const list = await service.listEvaluations('strategy-1', 5);
    expect(list[0]).toMatchObject({ id: 'eval-1', executed: false });
    expect(prisma.strategyEvaluationLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 5 }));

    prisma.strategyEvaluationLog.findUnique.mockResolvedValueOnce({ id: 'eval-1', verdict: 'ENTRY' });
    expect(await service.getEvaluation('eval-1')).toMatchObject({ id: 'eval-1', executed: false });
    prisma.strategyEvaluationLog.findUnique.mockResolvedValueOnce(null);
    await expect(service.getEvaluation('missing')).rejects.toThrow(NotFoundException);
  });

  it('exposes capabilities including all fields and the observe-only guarantee', () => {
    const caps = service.capabilities();
    expect(caps.mode).toBe('OBSERVE_ONLY');
    expect(caps.executed).toBe(false);
    expect(caps.fields).toHaveLength(25);
    expect(caps.operators.crossing).toEqual(['CROSSES_ABOVE', 'CROSSES_BELOW']);
  });
});
