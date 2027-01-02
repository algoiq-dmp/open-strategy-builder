import { describe, expect, it, vi } from 'vitest';
import { LocalStrategyInterpreter } from '../modules/ai-strategy/local-strategy-interpreter';
import { LlmStrategyInterpreter, SYSTEM_PROMPT } from '../modules/ai-strategy/llm-strategy-interpreter';
import {
  buildAiStrategyConfig,
  toStrategyBuilderPayload,
  validateAiConfiguration,
} from '../modules/ai-strategy';
import {
  mergeInterpretation,
  finalizeSources,
  computeMissingFields,
  buildQuestions,
} from '../modules/ai-strategy/ai-field-registry';
import {
  inferConditionCategory,
  sanitizeDraftPatch,
} from '../modules/ai-strategy/ai-sanitize';
import {
  AI_CANONICAL_RULE_FIELDS,
  AI_RULE_CATEGORIES,
  categoryForRuleField,
} from '../modules/ai-strategy/ai-rule-vocabulary';
import type { AiStrategyDraft, InterpretInput } from '../modules/ai-strategy/ai-strategy.types';
import { validateAdjustmentPlan } from '../modules/strategies/adjustment-plan.validation';

const EXACT_PROMPT = 'SELL ATM CE WHEN ON EXPIRY SPOT IS BELOW OPENING PRICE';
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

function exactDraft(): AiStrategyDraft {
  return {
    name: 'NIFTY Expiry Short ATM CE',
    strategyType: 'CUSTOM_MULTI_LEG',
    underlying: 'NIFTY',
    exchange: 'NSE',
    segment: 'FNO',
    expiry: 'WEEKLY',
    entryConditions: [
      { field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' },
      { field: 'price', operator: '<', value: 'open', category: 'PRICE' },
    ],
    legs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }],
    quantity: { lots: 1 },
    risk: { overallStopLoss: 25000 },
  };
}

describe('AI remediation — canonical rule vocabulary & category inference', () => {
  it('maps every canonical rule field to its exact canonical category', () => {
    expect(AI_CANONICAL_RULE_FIELDS).toHaveLength(25);
    expect(AI_RULE_CATEGORIES).toEqual(['PRICE', 'TIME', 'PREMIUM', 'GREEKS', 'INDICATOR', 'VOLATILITY']);
    const expected: Record<string, string> = {
      price: 'PRICE', open: 'PRICE', high: 'PRICE', low: 'PRICE', close: 'PRICE',
      time: 'TIME', day_of_week: 'TIME', days_to_expiry: 'TIME',
      option_premium: 'PREMIUM', premium_pct: 'PREMIUM', iv_percentile: 'PREMIUM',
      delta: 'GREEKS', gamma: 'GREEKS', theta: 'GREEKS', vega: 'GREEKS',
      rsi: 'INDICATOR', ema: 'INDICATOR', sma: 'INDICATOR', macd: 'INDICATOR', bb_upper: 'INDICATOR', bb_lower: 'INDICATOR',
      iv: 'VOLATILITY', hv: 'VOLATILITY', iv_hv_ratio: 'VOLATILITY', atr: 'VOLATILITY',
    };
    for (const [field, category] of Object.entries(expected)) {
      expect(categoryForRuleField(field)).toBe(category);
      expect(inferConditionCategory(field)).toBe(category);
    }
    // Previously these returned the unsupported 'AI' category.
    expect(inferConditionCategory('open')).toBe('PRICE');
    expect(inferConditionCategory('high')).toBe('PRICE');
    expect(inferConditionCategory('low')).toBe('PRICE');
    expect(inferConditionCategory('close')).toBe('PRICE');
    expect(inferConditionCategory('days_to_expiry')).toBe('TIME');
    expect(inferConditionCategory('day_of_week')).toBe('TIME');
  });

  it('sanitizes canonical conditions, resolves safe aliases and drops unsupported fields/operators', () => {
    const patch = sanitizeDraftPatch({
      entryConditions: [
        { field: 'days_to_expiry', operator: '==', value: 0 },
        { field: 'price', operator: '<', value: 'open', category: 'VOLATILITY' },
        { field: 'spot', operator: '<', value: 'opening_price' },
        { field: 'vwap', operator: '>', value: 100 },
        { field: 'open', operator: 'CROSSES_ABOVE', value: 100 },
      ],
    });
    expect(patch.entryConditions).toEqual([
      { field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' },
      { field: 'price', operator: '<', value: 'open', category: 'PRICE' },
      { field: 'price', operator: '<', value: 'open', category: 'PRICE' },
    ]);
  });
});

describe('AI remediation — rule validation against canonical vocabulary', () => {
  const validateDraft = (overrides: Partial<AiStrategyDraft> = {}) => {
    const draft = { ...exactDraft(), ...overrides };
    const sources = finalizeSources(draft, {
      underlying: 'USER', strategyType: 'USER', expiry: 'USER',
      entryConditions: 'USER', legs: 'USER', risk: 'USER',
    });
    return validateAiConfiguration(buildAiStrategyConfig(draft, sources));
  };

  it('accepts the exact expiry-day spot-below-open short ATM CE strategy', () => {
    const report = validateDraft();
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    const payload = toStrategyBuilderPayload(buildAiStrategyConfig(exactDraft(), {}));
    expect(payload.family).toBe('CUSTOM_MULTI_LEG');
    expect(payload.legs).toEqual([
      expect.objectContaining({ action: 'SELL', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY' }),
    ]);
    const rules = (payload.entryRules.groups as any[])[0].rules;
    expect(rules).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
    ]);
  });

  it('warns when quantity is defaulted to 1 lot instead of silently assuming it', () => {
    const draft = { ...exactDraft(), quantity: undefined };
    const config = buildAiStrategyConfig(draft, {});
    expect(config.warnings.join(' ')).toMatch(/Quantity was not specified; defaulted to 1 lot/);
    const specified = buildAiStrategyConfig(exactDraft(), { quantity: 'USER' });
    expect(specified.warnings.join(' ')).not.toMatch(/Quantity was not specified/);
  });

  it('surfaces QUANTITY_DEFAULTED as a validation warning requiring acknowledgement', () => {
    const draft = { ...exactDraft(), quantity: undefined };
    const config = buildAiStrategyConfig(draft, {});
    const report = validateAiConfiguration(config);
    expect(report.warnings.map((w) => w.code)).toContain('QUANTITY_DEFAULTED');
  });

  it('warns when an assumption states a rule field absent from entryConditions', () => {
    const config = buildAiStrategyConfig(
      {
        ...exactDraft(),
        entryConditions: [{ field: 'price', operator: '<', value: 'open', category: 'PRICE' }],
      },
      { entryConditions: 'USER', risk: 'USER' },
      { assumptions: ['Entry only when RSI is above 60'], warnings: [] },
    );
    const report = validateAiConfiguration(config);
    expect(report.warnings.map((w) => w.code)).toContain('ASSUMPTION_RULE_NOT_IN_CONFIG');
    expect(report.warnings.find((w) => w.code === 'ASSUMPTION_RULE_NOT_IN_CONFIG')?.message).toMatch(/rsi/);

    const matched = buildAiStrategyConfig(
      {
        ...exactDraft(),
        entryConditions: [
          { field: 'price', operator: '<', value: 'open', category: 'PRICE' },
          { field: 'rsi', operator: '>', value: 60, category: 'INDICATOR' },
        ],
      },
      { entryConditions: 'USER', risk: 'USER' },
      { assumptions: ['Entry only when RSI is above 60'], warnings: [] },
    );
    const matchedReport = validateAiConfiguration(matched);
    expect(matchedReport.warnings.map((w) => w.code)).not.toContain('ASSUMPTION_RULE_NOT_IN_CONFIG');

    const generic = buildAiStrategyConfig(
      exactDraft(),
      { entryConditions: 'USER', risk: 'USER' },
      { assumptions: ['Leg structure suggested based on strategy type'], warnings: [] },
    );
    expect(validateAiConfiguration(generic).warnings.map((w) => w.code)).not.toContain('ASSUMPTION_RULE_NOT_IN_CONFIG');
  });

  it('emits a valid derived riskPolicy and default adjustmentPlan in the saved payload', () => {
    const config = buildAiStrategyConfig(exactDraft(), {});
    const payload = toStrategyBuilderPayload(config) as any;
    expect(payload.riskPolicy).toMatchObject({
      version: '1.0',
      stopLoss: {
        enabled: true,
        maxLossAmount: 25000,
        priority: 'FINAL',
        exitAllPositions: true,
      },
      adjustment: { enabled: false, maxAdjustmentCount: 0 },
    });
    expect(payload.adjustmentPlan).toMatchObject({
      version: '1.0',
      underlying: 'NIFTY',
      expiryType: 'WEEKLY',
      kavachMonitoringEnabled: false,
      adjustmentRulesEnabled: false,
      stages: [],
      monitoring: { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null },
    });
    const planResult = validateAdjustmentPlan(payload.adjustmentPlan, {
      riskPolicy: payload.riskPolicy,
      underlying: 'NIFTY',
      enforceRiskPolicy: true,
    });
    expect(planResult.valid).toBe(true);
  });

  it('rejects AI/PROBABILITY/mismatched categories and invalid operators/values', () => {
    const badCategory = validateDraft({
      entryConditions: [{ field: 'days_to_expiry', operator: '==', value: 0, category: 'AI' as any }],
    });
    expect(badCategory.ok).toBe(false);
    expect(badCategory.errors.map((e) => e.code)).toContain('ENTRY_CATEGORY_MISMATCH');

    const badFieldForCategory = validateDraft({
      entryConditions: [{ field: 'days_to_expiry', operator: '==', value: 0, category: 'PRICE' }],
    });
    expect(badFieldForCategory.errors.map((e) => e.code)).toContain('ENTRY_CATEGORY_MISMATCH');

    const badOperator = validateDraft({
      entryConditions: [{ field: 'open', operator: 'CROSSES_ABOVE', value: 100, category: 'PRICE' }],
    });
    expect(badOperator.errors.map((e) => e.code)).toContain('ENTRY_OPERATOR_INVALID');

    const badReference = validateDraft({
      entryConditions: [{ field: 'price', operator: '<', value: 'opening_price', category: 'PRICE' }],
    });
    expect(badReference.errors.map((e) => e.code)).toContain('ENTRY_VALUE_INVALID');

    const badDte = validateDraft({
      entryConditions: [{ field: 'days_to_expiry', operator: '==', value: -1, category: 'TIME' }],
    });
    expect(badDte.errors.map((e) => e.code)).toContain('ENTRY_VALUE_INVALID');

    const badUnsupportedField = validateDraft({
      entryConditions: [{ field: 'spot', operator: '<', value: 'open' }],
    });
    expect(badUnsupportedField.errors.map((e) => e.code)).toContain('ENTRY_FIELD_UNSUPPORTED');
  });
});

describe('AI remediation — local parser: single-leg & expiry/spot-vs-open', () => {
  it('parses the exact prompt into SELL ATM CE and BOTH entry conditions without misreading an underlying', () => {
    const result = applyTurn({}, {}, EXACT_PROMPT);
    expect(result.draft.underlying).toBeUndefined();
    expect(result.draft.legs).toEqual([{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }]);
    expect(result.draft.entryConditions).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
    ]);
    expect(result.fieldSources.legs).toBe('USER');
    expect(result.fieldSources.entryConditions).toBe('USER');
    expect(computeMissingFields(result.draft)).toEqual(['underlying', 'strategyType', 'expiry', 'risk']);
  });

  it('completes the exact prompt through pending answers and validates cleanly', () => {
    let state = applyTurn({}, {}, EXACT_PROMPT);
    for (const answer of ['NIFTY', 'CUSTOM_MULTI_LEG', 'Weekly', '25000']) {
      const pending = computeMissingFields(state.draft)[0] ?? null;
      state = applyTurn(state.draft, state.fieldSources, answer, pending);
    }
    expect(computeMissingFields(state.draft)).toEqual([]);
    expect(state.draft.underlying).toBe('NIFTY');
    expect(state.draft.strategyType).toBe('CUSTOM_MULTI_LEG');
    expect(state.draft.expiry).toBe('WEEKLY');
    expect(state.draft.risk?.overallStopLoss).toBe(25000);
    // Name suggestion waits until underlying + type are known instead of
    // locking in an early generic "AI Custom Strategy" name.
    expect(state.draft.name).toBe('NIFTY Custom Multi-Leg');

    const config = buildAiStrategyConfig(state.draft, state.fieldSources);
    const report = validateAiConfiguration(config);
    expect(report).toMatchObject({ ok: true, errors: [] });
    expect(config.entryConditions).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
    ]);
    const payload = toStrategyBuilderPayload(config);
    expect(payload.legs).toHaveLength(1);
    expect(payload.legs[0]).toMatchObject({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' });
    expect((payload.entryRules.groups as any[])[0].rules).toHaveLength(2);
  });

  it('supports single-leg variants, spot-above-open, and pending-answer extraction', () => {
    expect(applyTurn({}, {}, 'BUY OTM PE').draft.legs).toEqual([
      { action: 'BUY', side: 'PE', strikeMethod: 'OTM' },
    ]);
    expect(applyTurn({}, {}, 'SELL ATM CALL').draft.legs).toEqual([
      { action: 'SELL', side: 'CE', strikeMethod: 'ATM' },
    ]);
    expect(applyTurn({}, {}, 'SELL 2 LOTS ITM CE').draft.legs).toEqual([
      { action: 'SELL', side: 'CE', strikeMethod: 'ITM', lots: 2 },
    ]);
    const above = applyTurn({}, {}, 'Sell ATM CE when spot is above opening price on expiry day');
    expect(above.draft.entryConditions).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '>', value: 'open', category: 'PRICE' }),
    ]);
    const pendingLegs = applyTurn({}, {}, 'SELL ATM CE', 'legs');
    expect(pendingLegs.draft.legs).toEqual([{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }]);
    const pendingConditions = applyTurn({}, {}, 'on expiry spot below opening price', 'entryConditions');
    expect(pendingConditions.draft.entryConditions).toHaveLength(2);
    expect(applyTurn({}, {}, 'Strategy on ASIANPAINT').draft.underlying).toBe('ASIANPAINT');
  });
});

describe('AI remediation — enriched LLM prompt & deterministic safety net', () => {
  it('documents the canonical field vocabulary, field references and compound-condition rules', () => {
    expect(SYSTEM_PROMPT).toContain('days_to_expiry');
    expect(SYSTEM_PROMPT).toContain('"field":"days_to_expiry","operator":"==","value":0,"category":"TIME"');
    expect(SYSTEM_PROMPT).toContain('"field":"price","operator":"<","value":"open","category":"PRICE"');
    expect(SYSTEM_PROMPT).toContain('"category":"PREMIUM"');
    expect(SYSTEM_PROMPT).toMatch(/ONE condition object per clause/i);
    expect(SYSTEM_PROMPT).toMatch(/Never silently drop a clause/i);
    expect(SYSTEM_PROMPT).toContain('CUSTOM_MULTI_LEG');
  });

  function mockLlm(updates: Record<string, unknown>) {
    const gateway = {
      execute: vi.fn(async () => ({
        content: JSON.stringify({
          reply: 'Got it.',
          updates,
          suggested: {},
          assumptions: [],
          unresolved: [],
          language: 'en',
        }),
        model: 'mock-model',
        usage: {},
      })),
    };
    return { gateway, interpreter: new LlmStrategyInterpreter(gateway as any, local) };
  }

  it('recovers omitted entry conditions from the exact prompt via the local safety net', async () => {
    const { interpreter } = mockLlm({ legs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }] });
    const result = await interpreter.interpret(baseInput({ message: EXACT_PROMPT }));
    expect(result.updates.legs).toEqual([{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }]);
    expect(result.updates.entryConditions).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
    ]);
  });

  it('fills a partially dropped compound condition without duplicating existing rules', async () => {
    const { interpreter } = mockLlm({
      entryConditions: [{ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }],
    });
    const result = await interpreter.interpret(baseInput({ message: EXACT_PROMPT }));
    expect(result.updates.entryConditions).toHaveLength(2);
    expect(result.updates.entryConditions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
        expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
      ]),
    );

    const both = mockLlm({
      entryConditions: [
        { field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' },
        { field: 'price', operator: '<', value: 'open', category: 'PRICE' },
      ],
    });
    const duplicateCheck = await both.interpreter.interpret(baseInput({ message: EXACT_PROMPT }));
    expect(duplicateCheck.updates.entryConditions).toHaveLength(2);
  });
});
