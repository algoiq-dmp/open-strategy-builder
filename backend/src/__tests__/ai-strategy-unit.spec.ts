import { describe, it, expect } from 'vitest';
import {
  buildAiStrategyConfig,
  buildExplanation,
  toStrategyBuilderPayload,
  validateAiConfiguration,
  computeMissingFields,
  finalizeSources,
  mergeInterpretation,
  questionFor,
  sanitizeDraftPatch,
  normalizeExpiry,
  normalizeStrategyType,
  normalizeUnderlying,
  LocalStrategyInterpreter,
  AI_CONDITION_OPERATORS,
} from '../modules/ai-strategy';
import type {
  AiStrategyDraft,
  InterpretInput,
} from '../modules/ai-strategy';

const local = new LocalStrategyInterpreter();

function baseInput(overrides: Partial<InterpretInput> = {}): InterpretInput {
  return {
    message: '',
    history: [],
    draft: {},
    fieldSources: {},
    pendingField: null,
    language: 'en',
    ...overrides,
  };
}

function applyTurn(
  draft: AiStrategyDraft,
  fieldSources: Record<string, string>,
  message: string,
  pendingField: InterpretInput['pendingField'] = null,
) {
  const interpretation = local.interpret(
    baseInput({ message, draft, fieldSources: fieldSources as any, pendingField }),
  );
  const merged = mergeInterpretation(draft, fieldSources as any, interpretation);
  return {
    draft: merged.draft,
    fieldSources: finalizeSources(merged.draft, merged.fieldSources),
    interpretation,
  };
}

describe('AI sanitizers (untrusted LLM output)', () => {
  it('whitelists fields and normalises aliases', () => {
    const patch = sanitizeDraftPatch({
      underlying: 'nifty 50',
      strategyType: 'iron condor',
      expiry: 'weekly',
      unknownField: 'drop me',
      legs: [{ action: 'sell', side: 'call', strikeMethod: 'delta', delta: 20, lots: 2 }],
      risk: { maxLoss: '₹25,000', maxOpenPositions: 3, bogus: 99 },
    });

    expect(patch).toEqual({
      underlying: 'NIFTY',
      strategyType: 'IRON_CONDOR',
      expiry: 'WEEKLY',
      legs: [{ action: 'SELL', side: 'CE', strikeMethod: 'DELTA', delta: 20, lots: 2 }],
      risk: { overallStopLoss: 25000, maxOpenPositions: 3 },
    });
  });

  it('drops invalid values instead of storing them', () => {
    const patch = sanitizeDraftPatch({
      underlying: '!!!',
      expiry: 'tomorrow',
      exchange: 'NASDAQ',
      legs: [{ action: 'HOLD', side: 'CE' }, { action: 'SELL', side: 'PE', strikeMethod: 'ATM' }],
      risk: { overallStopLoss: -50, maxDailyLoss: 'lots' },
      entryConditions: [{ field: 'iv_percentile', operator: 'above or equal', value: 70 }],
    });

    expect(patch.underlying).toBeUndefined();
    expect(patch.expiry).toBeUndefined();
    expect(patch.exchange).toBeUndefined();
    expect(patch.legs).toHaveLength(1);
    expect(patch.risk).toBeUndefined();
    expect(patch.entryConditions?.[0]).toMatchObject({ operator: '>=', value: 70, category: 'PREMIUM' });
  });

  it('normalises helpers', () => {
    expect(normalizeUnderlying('bank nifty')).toBe('BANKNIFTY');
    expect(normalizeStrategyType('Short Strangle')).toBe('SHORT_STRANGLE');
    expect(normalizeExpiry('मासिक')).toBe('MONTHLY');
    expect(normalizeExpiry('સાપ્તાહિક')).toBe('WEEKLY');
    expect(AI_CONDITION_OPERATORS).toContain('>=');
  });
});

describe('draft merge rules (user beats AI suggestion)', () => {
  it('fills missing fields from suggestions but never overwrites a user value', () => {
    const current: AiStrategyDraft = { underlying: 'NIFTY', legs: undefined };
    const merged = mergeInterpretation(current, { underlying: 'USER' }, {
      updates: { risk: { overallStopLoss: 5000 } },
      suggested: {
        underlying: 'BANKNIFTY',
        legs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }],
        risk: { overallStopLoss: 999999, overallTarget: 8000 },
      },
    });

    expect(merged.draft.underlying).toBe('NIFTY');
    expect(merged.fieldSources.underlying).toBe('USER');
    expect(merged.draft.legs).toHaveLength(1);
    expect(merged.fieldSources.legs).toBe('AI_SUGGESTED');
    // user stop loss wins; suggested target fills a gap
    expect(merged.draft.risk).toEqual({ overallStopLoss: 5000, overallTarget: 8000 });
    expect(merged.fieldSources.risk).toBe('USER');
  });

  it('records derived exchange/segment as DEFAULT, not user values', () => {
    const merged = mergeInterpretation({}, {}, {
      updates: { underlying: 'NIFTY' },
      suggested: {},
    });
    expect(merged.draft.exchange).toBe('NSE');
    expect(merged.draft.segment).toBe('FNO');
    expect(merged.fieldSources.exchange).toBe('DEFAULT');
    expect(merged.fieldSources.segment).toBe('DEFAULT');
  });

  it('marks unfilled tracked fields as MISSING', () => {
    const sources = finalizeSources({ underlying: 'NIFTY' }, { underlying: 'USER' });
    expect(sources.expiry).toBe('MISSING');
    expect(sources.risk).toBe('MISSING');
  });
});

describe('local interpreter — spec example conversation', () => {
  it('understands the initial requirement and asks only for expiry', () => {
    const first = applyTurn(
      {},
      {},
      'I want to create an NIFTY IV-based Iron Condor strategy. Entry should happen when IV percentile is above 70. Maximum acceptable loss should be ₹25,000.',
    );

    expect(first.draft.underlying).toBe('NIFTY');
    expect(first.draft.strategyType).toBe('IRON_CONDOR');
    expect(first.draft.entryConditions?.[0]).toMatchObject({
      field: 'iv_percentile',
      operator: '>=',
      value: 70,
    });
    expect(first.draft.risk?.overallStopLoss).toBe(25000);
    expect(first.fieldSources.risk).toBe('USER');

    // Legs and name are AI suggestions, clearly labelled.
    expect(first.draft.legs).toHaveLength(4);
    expect(first.fieldSources.legs).toBe('AI_SUGGESTED');
    expect(first.fieldSources.name).toBe('AI_SUGGESTED');
    expect(first.interpretation.assumptions.join(' ')).toMatch(/Leg structure suggested/);

    expect(computeMissingFields(first.draft)).toEqual(['expiry']);
  });

  it('remembers the answer and completes the configuration on the next turn', () => {
    const first = applyTurn(
      {},
      {},
      'Create a NIFTY Iron Condor based on IV. Max loss 25,000.',
    );
    expect(computeMissingFields(first.draft)).toEqual(['expiry']);

    const second = applyTurn(first.draft, first.fieldSources, 'Weekly.', 'expiry');
    expect(second.draft.expiry).toBe('WEEKLY');
    expect(second.fieldSources.expiry).toBe('USER');
    expect(computeMissingFields(second.draft)).toEqual([]);

    // Previous answers are not re-asked or lost.
    expect(second.draft.underlying).toBe('NIFTY');
    expect(second.draft.risk?.overallStopLoss).toBe(25000);
  });

  it('configures actual fields from "sell CE and PE around Delta 20"', () => {
    const turn = applyTurn({}, {}, 'Sell CE and PE around Delta 20');
    expect(turn.draft.legs).toEqual([
      { action: 'SELL', side: 'CE', strikeMethod: 'DELTA', delta: 20 },
      { action: 'SELL', side: 'PE', strikeMethod: 'DELTA', delta: 20 },
    ]);
    expect(turn.fieldSources.legs).toBe('USER');
    expect(turn.draft.deltaConditions).toEqual({ targetDelta: 20 });
  });

  it('treats a bare amount as the answer to the max-loss question', () => {
    const turn = applyTurn({}, {}, '25000', 'risk');
    expect(turn.draft.risk?.overallStopLoss).toBe(25000);
  });

  it('maps "change stop loss to 15000" as a user update at any stage', () => {
    const first = applyTurn(
      {},
      {},
      'NIFTY Short Straddle weekly, max loss 25000, entry when IV percentile above 70',
    );
    const changed = applyTurn(first.draft, first.fieldSources, 'Change stop loss to 15000');
    expect(changed.draft.risk?.overallStopLoss).toBe(15000);
    expect(changed.draft.expiry).toBe('WEEKLY');
    expect(changed.fieldSources.risk).toBe('USER');
  });

  it('detects Hindi and Gujarati and localises the question', () => {
    const hindi = local.interpret(baseInput({ message: 'मुझे NIFTY पर आयरन कोंडोर बनाना है' }));
    expect(hindi.language).toBe('hi');
    expect(questionFor('expiry', 'hi')).toContain('साप्ताहिक');
    expect(questionFor('expiry', 'gu')).toContain('સાપ્તાહિક');

    const gujarati = local.interpret(baseInput({ message: 'મને NIFTY પર સ્ટ્રેટેજી બનાવવી છે' }));
    expect(gujarati.language).toBe('gu');
  });
});

describe('canonical configuration + builder payload', () => {
  const draft: AiStrategyDraft = {
    name: 'NIFTY Iron Condor',
    strategyType: 'IRON_CONDOR',
    underlying: 'NIFTY',
    exchange: 'NSE',
    segment: 'FNO',
    expiry: 'WEEKLY',
    entryConditions: [
      { field: 'iv_percentile', operator: '>=', value: 70, category: 'PREMIUM' },
    ],
    legs: [
      { action: 'SELL', side: 'CE', strikeMethod: 'DELTA', delta: 20 },
      { action: 'SELL', side: 'PE', strikeMethod: 'DELTA', delta: 20 },
      { action: 'BUY', side: 'CE', strikeMethod: 'DELTA', delta: 10 },
      { action: 'BUY', side: 'PE', strikeMethod: 'DELTA', delta: 10 },
    ],
    quantity: { lots: 1 },
    risk: { overallStopLoss: 25000, overallTarget: 40000, maxLots: 2, maxCapital: 100000 },
  };
  const sources = finalizeSources(draft, {
    underlying: 'USER',
    strategyType: 'USER',
    expiry: 'USER',
    entryConditions: 'USER',
    risk: 'USER',
    legs: 'USER',
    name: 'USER',
  });

  it('populates the canonical configuration from the draft', () => {
    const config = buildAiStrategyConfig(draft, sources, {
      assumptions: ['Legs suggested'],
      warnings: ['Confirm strikes'],
    });

    expect(config).toMatchObject({
      schemaVersion: 1,
      name: 'NIFTY Iron Condor',
      strategyType: 'IRON_CONDOR',
      family: 'IRON_CONDOR',
      underlying: 'NIFTY',
      expiry: 'WEEKLY',
      strikeSelection: { method: 'DELTA', value: 20 },
    });
    expect(config.legs).toHaveLength(4);
    expect(config.legs[0]).toMatchObject({ legNumber: 1, action: 'SELL', side: 'CE', delta: 20, lots: 1 });
    expect(config.risk).toMatchObject({ overallStopLoss: 25000, overallTarget: 40000, maxLots: 2 });
  });

  it('validates a complete configuration and reports that backtesting was not run', () => {
    const config = buildAiStrategyConfig(draft, sources);
    const report = validateAiConfiguration(config);

    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.checks.risk).toBe(true);
    expect(report.checks.legs).toBe(true);
    expect(report.backtest.executed).toBe(false);
    expect(report.backtest.reason).toMatch(/profitability was not evaluated/);
  });

  it('emits a builder-compatible payload that reopens in the manual builder', () => {
    const payload = toStrategyBuilderPayload(buildAiStrategyConfig(draft, sources));

    expect(payload).toMatchObject({
      name: 'NIFTY Iron Condor',
      family: 'IRON_CONDOR',
      category: 'AI_ASSISTED',
      tags: ['AI_ASSISTED', 'IRON_CONDOR'],
    });
    expect(payload.marketSelection).toMatchObject({ indices: ['NIFTY'], expiry: ['WEEKLY'] });
    expect(payload.entryRules.groups).toHaveLength(1);
    expect((payload.entryRules.groups as any[])[0].rules[0]).toMatchObject({
      field: 'iv_percentile',
      operator: '>=',
      value: 70,
      category: 'PREMIUM',
    });
    expect(payload.stopLossConfig).toMatchObject({ enabled: true, value: 25000 });
    expect(payload.exitConfig).toMatchObject({ enabled: true, value: 40000 });
    expect(payload.portfolioRules).toMatchObject({ maxCapital: 100000 });
    expect(payload.positionSizing).toMatchObject({ unit: 'LOTS', value: 1, maxLots: 2 });
    expect(payload.legs).toHaveLength(4);
    expect(payload.legs[0]).toMatchObject({
      legNumber: 1,
      action: 'SELL',
      side: 'CE',
      strikeMethod: 'DELTA',
      delta: 20,
      enabled: true,
    });
  });

  it('explains the strategy and never claims profitability', () => {
    const config = buildAiStrategyConfig(draft, sources);
    const report = validateAiConfiguration(config);
    const text = buildExplanation(config, report, 'en');

    expect(text).toContain('NIFTY Iron Condor');
    expect(text).toContain('maximum loss ₹25000');
    expect(text).toMatch(/profitability was not evaluated/);
    expect(text).toMatch(/does not activate live trading/);
    expect(text.toLowerCase()).not.toContain('guaranteed');
  });
});

describe('deterministic validation failures', () => {
  const base: AiStrategyDraft = {
    name: 'Test',
    strategyType: 'IRON_CONDOR',
    underlying: 'NIFTY',
    expiry: 'WEEKLY',
    entryConditions: [{ field: 'iv_percentile', operator: '>=', value: 70 }],
    legs: [
      { action: 'SELL', side: 'CE', strikeMethod: 'ATM' },
      { action: 'SELL', side: 'PE', strikeMethod: 'ATM' },
      { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
      { action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
    ],
    risk: { overallStopLoss: 25000, maxCapital: 100000 },
  };

  const validate = (draft: AiStrategyDraft) =>
    validateAiConfiguration(buildAiStrategyConfig(draft, {}));

  it('rejects a configuration with no legs', () => {
    const report = validate({ ...base, legs: [] });
    expect(report.ok).toBe(false);
    expect(report.errors.map((e) => e.code)).toContain('SCHEMA_LEGS_MISSING');
  });

  it('rejects an invalid expiry and unsupported exchange', () => {
    const report = validate({ ...base, expiry: 'DAILY', exchange: 'NASDAQ' });
    expect(report.errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(['EXPIRY_INVALID', 'EXCHANGE_UNSUPPORTED']),
    );
  });

  it('rejects a configuration with no risk control', () => {
    const report = validate({ ...base, risk: { maxLots: 2 } });
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.code === 'RISK_INVALID')).toBe(true);
  });

  it('detects conflicting limits (daily loss above capital) and lots above max lots', () => {
    const report = validate({
      ...base,
      quantity: { lots: 5 },
      risk: { overallStopLoss: 25000, maxCapital: 100000, maxDailyLoss: 200000, maxLots: 2 },
    });
    const codes = report.errors.map((e) => e.code);
    expect(codes).toContain('CONFLICT_DAILY_LOSS_EXCEEDS_CAPITAL');
    expect(codes).toContain('QUANTITY_EXCEEDS_MAX_LOTS');
  });

  it('requires a DELTA strike to carry a delta value', () => {
    const report = validate({
      ...base,
      legs: base.legs!.map((leg, index) =>
        index === 0 ? { ...leg, strikeMethod: 'DELTA' as const, delta: undefined } : leg,
      ),
    });
    expect(report.errors.map((e) => e.code)).toContain('LEG_DELTA_INVALID');
  });

  it('warns when the leg count does not match the strategy family', () => {
    const report = validate({ ...base, legs: base.legs!.slice(0, 2) });
    expect(report.warnings.map((w) => w.code)).toContain('LEG_COUNT_MISMATCH');
  });
});
