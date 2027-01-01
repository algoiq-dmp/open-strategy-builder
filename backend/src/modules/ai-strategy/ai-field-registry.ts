import {
  AiLanguage,
  AiStrategyDraft,
  DraftFieldKey,
  FieldSource,
  Interpretation,
  MANDATORY_FIELDS,
  MandatoryField,
  AiQuestion,
} from './ai-strategy.types';
import { normalizeStrategyType, normalizeUnderlying, normalizeExpiry } from './ai-sanitize';

/**
 * Sprint 24 — requirement field registry, question engine and deterministic
 * merge rules (Part 6.2 / 6.3 / 6.6).
 *
 * The merge is the guard that stops the model from silently overriding the
 * user: a USER field is never replaced by an AI suggestion, and a suggestion
 * only fills a field that has no user value yet.
 */

const QUESTION_TEXT: Record<MandatoryField, Record<AiLanguage, string>> = {
  underlying: {
    en: 'Which underlying instrument should this strategy trade (for example NIFTY or BANKNIFTY)?',
    hi: 'यह strategy किस underlying instrument पर चलनी चाहिए (जैसे NIFTY या BANKNIFTY)?',
    gu: 'આ strategy કયા underlying instrument પર ચાલવી જોઈએ (જેમ કે NIFTY કે BANKNIFTY)?',
  },
  strategyType: {
    en: 'Which strategy structure should I build (for example Iron Condor or Short Straddle)?',
    hi: 'मुझे कौन सी strategy structure बनानी चाहिए (जैसे Iron Condor या Short Straddle)?',
    gu: 'મારે કઈ strategy structure બનાવવી જોઈએ (જેમ કે Iron Condor કે Short Straddle)?',
  },
  expiry: {
    en: 'Should I use weekly or monthly expiry?',
    hi: 'क्या मैं साप्ताहिक (weekly) या मासिक (monthly) expiry उपयोग करूँ?',
    gu: 'શું હું સાપ્તાહિક (weekly) કે માસિક (monthly) expiry વાપરું?',
  },
  legs: {
    en: 'How many legs should the strategy have, and should each leg buy or sell (CE/PE)?',
    hi: 'Strategy में कितने legs हों और हर leg BUY हो या SELL (CE/PE)?',
    gu: 'Strategy માં કેટલા legs હોય અને દરેક leg BUY હોય કે SELL (CE/PE)?',
  },
  entryConditions: {
    en: 'What entry condition should trigger the strategy (for example IV percentile above 70)?',
    hi: 'Strategy को trigger करने के लिए entry condition क्या हो (जैसे IV percentile 70 से ऊपर)?',
    gu: 'Strategy ને trigger કરવા માટે entry condition શું હોય (જેમ કે IV percentile 70 થી ઉપર)?',
  },
  risk: {
    en: 'What is the maximum acceptable loss for this strategy (in ₹)?',
    hi: 'इस strategy के लिए अधिकतम स्वीकार्य नुकसान कितना है (₹ में)?',
    gu: 'આ strategy માટે મહત્તમ સ્વીકાર્ય નુકસાન કેટલું છે (₹ માં)?',
  },
};

const FIELD_LABELS: Record<MandatoryField, string> = {
  underlying: 'Underlying',
  strategyType: 'Strategy type',
  expiry: 'Expiry',
  legs: 'Leg structure',
  entryConditions: 'Entry conditions',
  risk: 'Maximum loss / risk',
};

export function questionFor(field: MandatoryField, language: AiLanguage): string {
  return QUESTION_TEXT[field][language] ?? QUESTION_TEXT[field].en;
}

export function labelForMandatoryField(field: MandatoryField): string {
  return FIELD_LABELS[field];
}

export function riskHasControl(risk: AiStrategyDraft['risk']): boolean {
  if (!risk) return false;
  // Must match the backend rule template requirement (validateRiskConfig).
  return (
    (typeof risk.overallStopLoss === 'number' && risk.overallStopLoss > 0) ||
    (typeof risk.overallTarget === 'number' && risk.overallTarget > 0) ||
    (typeof risk.maxDailyLoss === 'number' && risk.maxDailyLoss > 0) ||
    (typeof risk.maxCapital === 'number' && risk.maxCapital > 0)
  );
}

export function fieldIsFilled(draft: AiStrategyDraft, field: MandatoryField): boolean {
  switch (field) {
    case 'underlying':
      return Boolean(draft.underlying);
    case 'strategyType':
      return Boolean(draft.strategyType);
    case 'expiry':
      return Boolean(draft.expiry);
    case 'legs':
      return Array.isArray(draft.legs) && draft.legs.length > 0;
    case 'entryConditions':
      return Array.isArray(draft.entryConditions) && draft.entryConditions.length > 0;
    case 'risk':
      return riskHasControl(draft.risk);
  }
}

export function computeMissingFields(draft: AiStrategyDraft): MandatoryField[] {
  return MANDATORY_FIELDS.filter((field) => !fieldIsFilled(draft, field));
}

export function buildQuestions(missing: MandatoryField[], language: AiLanguage): AiQuestion[] {
  return missing.map((field) => ({ field, text: questionFor(field, language) }));
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return true;
}

export interface MergeResult {
  draft: AiStrategyDraft;
  fieldSources: Record<string, FieldSource>;
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/**
 * Merges one interpretation into the conversation draft.
 *
 * Rules:
 *  - `updates` are the user's words: always applied, marked USER.
 *  - `suggested` only fills fields that do not already have a USER value.
 *  - object-shaped fields (risk, quantity, conditions) merge per sub-key so a
 *    suggestion can fill one missing limit without touching a user limit.
 */
export function mergeInterpretation(
  currentDraft: AiStrategyDraft,
  currentSources: Record<string, FieldSource>,
  interpretation: Pick<Interpretation, 'updates' | 'suggested'>,
): MergeResult {
  const draft: AiStrategyDraft = clone(currentDraft) ?? {};
  const sources: Record<string, FieldSource> = { ...currentSources };

  const mergeObjectField = (key: DraftFieldKey, patch: Record<string, unknown> | undefined, mode: 'user' | 'suggested') => {
    if (!patch) return;
    const existing = (draft as Record<string, unknown>)[key];
    const base = existing && typeof existing === 'object' && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};
    let changed = false;

    for (const [subKey, value] of Object.entries(patch)) {
      if (!hasValue(value)) continue;
      if (mode === 'suggested' && hasValue(base[subKey])) continue;
      base[subKey] = clone(value);
      changed = true;
    }

    if (changed) {
      (draft as Record<string, unknown>)[key] = base;
      if (mode === 'user') sources[key] = 'USER';
      else if (sources[key] !== 'USER') sources[key] = 'AI_SUGGESTED';
    }
  };

  const mergeField = (key: DraftFieldKey, value: unknown, mode: 'user' | 'suggested') => {
    if (!hasValue(value)) return;

    if (key === 'risk' || key === 'quantity' || key === 'ivConditions' || key === 'deltaConditions' || key === 'executionPreferences' || key === 'strikeSelection') {
      mergeObjectField(key, value as Record<string, unknown>, mode);
      return;
    }

    if (mode === 'suggested') {
      if (sources[key] === 'USER') return;
      if (hasValue((draft as Record<string, unknown>)[key])) return;
      (draft as Record<string, unknown>)[key] = clone(value);
      sources[key] = 'AI_SUGGESTED';
      return;
    }

    (draft as Record<string, unknown>)[key] = clone(value);
    sources[key] = 'USER';
  };

  for (const [key, value] of Object.entries(interpretation.updates ?? {})) {
    if (!key) continue;
    mergeField(key as DraftFieldKey, value, 'user');
  }

  for (const [key, value] of Object.entries(interpretation.suggested ?? {})) {
    if (!key) continue;
    mergeField(key as DraftFieldKey, value, 'suggested');
  }

  // Derived safety defaults: only when the underlying is known and no explicit
  // value exists. Recorded as DEFAULT so the preview can say they were derived.
  if (draft.underlying) {
    if (!draft.exchange) {
      draft.exchange = 'NSE';
      sources.exchange = 'DEFAULT';
    }
    if (!draft.segment) {
      draft.segment = 'FNO';
      sources.segment = 'DEFAULT';
    }
  }
  if (!draft.strategyType && currentDraft.strategyType) {
    const normalized = normalizeStrategyType(currentDraft.strategyType);
    if (normalized) draft.strategyType = normalized;
  }
  if (!draft.underlying && currentDraft.underlying) {
    draft.underlying = normalizeUnderlying(currentDraft.underlying) ?? undefined;
  }
  if (!draft.expiry && currentDraft.expiry) {
    draft.expiry = normalizeExpiry(currentDraft.expiry) ?? undefined;
  }

  return { draft, fieldSources: sources };
}

/** Marks fields missing from the draft in the source map. */
export function finalizeSources(
  draft: AiStrategyDraft,
  sources: Record<string, FieldSource>,
): Record<string, FieldSource> {
  const output: Record<string, FieldSource> = { ...sources };
  const tracked: DraftFieldKey[] = [
    'underlying',
    'exchange',
    'segment',
    'strategyType',
    'expiry',
    'marketConditions',
    'entryConditions',
    'exitConditions',
    'ivConditions',
    'deltaConditions',
    'strikeSelection',
    'legs',
    'quantity',
    'risk',
    'executionPreferences',
  ];
  for (const key of tracked) {
    output[key] = hasValue((draft as Record<string, unknown>)[key])
      ? output[key] ?? 'AI_SUGGESTED'
      : 'MISSING';
  }
  return output;
}
