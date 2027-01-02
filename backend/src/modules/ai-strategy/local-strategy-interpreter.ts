import { Injectable } from '@nestjs/common';
import {
  AiConditionDraft,
  AiLanguage,
  AiLegDraft,
  AiRiskDraft,
  AiStrategyConfiguration,
  AiStrategyDraft,
  AiValidationReport,
  Interpretation,
  InterpretInput,
  MandatoryField,
} from './ai-strategy.types';
import {
  buildExplanation,
  buildAiStrategyConfig,
  toStrategyBuilderPayload,
} from './ai-config-builder';
import { validateAiConfiguration } from './ai-validation';
import { mergeInterpretation } from './ai-field-registry';
import {
  normalizeExpiry,
  normalizeStrategyType,
  normalizeUnderlying,
  strategyTypeLabel,
  sanitizeConditions,
} from './ai-sanitize';

/**
 * Sprint 24 — deterministic interpreter used when no LLM is configured and as
 * the safe fallback when the LLM is unreachable.
 *
 * It only extracts what is literally in the message; anything it derives is
 * returned as `suggested` (AI_SUGGESTED), never as a user value. The API tells
 * the UI which interpreter produced each turn so this is never presented as an
 * LLM response.
 */

const KNOWN_INDICES = ['BANKNIFTY', 'FINNIFTY', 'NIFTY', 'SENSEX', 'BANKEX'];

export function detectLanguage(text: string): AiLanguage | null {
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  return null;
}

/** Parses "₹25,000", "25k", "1.5 lakh", "25000" into a positive number. */
export function parseAmount(raw: string): number | null {
  const match = /(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k|lakh|lac|cr|crore)?/i.exec(raw);
  if (!match) return null;
  const base = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(base) || base <= 0) return null;
  const suffix = (match[2] ?? '').toLowerCase();
  const multiplier =
    suffix === 'k'
      ? 1_000
      : suffix === 'lakh' || suffix === 'lac'
        ? 100_000
        : suffix === 'cr' || suffix === 'crore'
          ? 10_000_000
          : 1;
  const value = base * multiplier;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function amountNearKeyword(text: string, keyword: RegExp): number | null {
  const global = new RegExp(keyword.source, keyword.flags.includes('g') ? keyword.flags : `${keyword.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = global.exec(text)) !== null) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 40);
    const amountAfter = parseAmount(after.trimStart().replace(/^[\s:=\-]*(?:should\s+be|is|to|at|be)?[\s:=\-]*/i, ''));
    if (amountAfter !== null) return amountAfter;

    const before = text.slice(Math.max(0, match.index - 20), match.index);
    const amountBefore = parseAmount(before);
    if (amountBefore !== null) return amountBefore;
  }
  return null;
}

function extractUnderlying(message: string): string | null {
  const upper = message.toUpperCase();
  for (const symbol of KNOWN_INDICES) {
    if (new RegExp(`\\b${symbol}\\b`).test(upper)) return symbol;
  }
  const patterns = [
    /\b(?:on|for|in|of|trade)\s+([A-Z][A-Z0-9&-]{2,14})\b/i,
    /\b([A-Z]{3,15})\s+(?:iron\s*condor|iron\s*fly|short\s*straddle|long\s*straddle|short\s*strangle|long\s*strangle|strategy)\b/i,
  ];
  const stop = new Set([
    'IV', 'CE', 'PE', 'SL', 'ATR', 'EMA', 'SMA', 'VWAP', 'ATM', 'OTM', 'ITM', 'SELL', 'BUY',
    'CREATE', 'MAKE', 'BUILD', 'WANT', 'THE', 'AND', 'WITH', 'LOSS', 'MAX', 'STOP', 'TARGET',
    'WEEKLY', 'MONTHLY', 'STRATEGY', 'IRON', 'CONDOR', 'STRADDLE', 'STRANGLE', 'NSE', 'BSE', 'FNO',
    // Condition/strategy phrase words that must never be mistaken for a symbol
    // (e.g. "on expiry" in the audited prompt).
    'EXPIRY', 'EXPIRY_DAY', 'EXPIRYDAY', 'OPENING', 'OPENING_PRICE', 'OPEN', 'CLOSE', 'HIGH', 'LOW',
    'SPOT', 'PRICE', 'BELOW', 'ABOVE', 'UNDER', 'OVER', 'WHEN', 'IF', 'ONLY', 'DAY', 'WEEK', 'LOT', 'LOTS',
    'DAILY', 'RISK', 'CAPITAL', 'EQUITY', 'CUSTOM', 'MULTI', 'LEG', 'LEGS', 'MARKET',
  ]);
  for (const pattern of patterns) {
    const match = pattern.exec(upper);
    if (match && !stop.has(match[1]) && /[A-Z]/.test(match[1])) return match[1];
  }
  return null;
}

const RISK_KEYWORDS: Record<keyof AiRiskDraft, RegExp> = {
  trailingStopLoss: /trailing\s*(?:stop(?:\s*loss)?|sl)/i,
  maxDailyLoss: /(?:max(?:imum)?\s*)?daily\s*loss/i,
  overallStopLoss:
    /(?:max(?:imum)?\s+(?:acceptable\s+)?(?:loss|risk)|stop\s*loss(?:-|\s)?loss?|stop\s*loss|\bsl\b|नुकसान|स्टॉप\s*लॉस|નુકસાન|સ્ટોપ\s*લોસ)/i,
  overallTarget: /(?:profit\s*target|target|लक्ष्य|टारगेट|ટાર્ગેટ)/i,
  maxCapital: /(?:max(?:imum)?\s*capital|capital\s*(?:limit|cap)?)/i,
  capitalAllocation: /capital\s*allocation/i,
  maxOpenPositions: /(?:max(?:imum)?\s*(?:open\s*)?positions?)/i,
  maxLots: /(?:max(?:imum)?\s*lots?)/i,
  maxQuantityPerLeg: /(?:max(?:imum)?\s*quantity(?:\s*per\s*leg)?)/i,
  legStopLoss: /leg[\s-]*wise\s*(?:stop\s*loss|sl)/i,
  legTarget: /leg[\s-]*wise\s*target/i,
  quantityMultiplier: /quantity\s*multiplier/i,
  reEntryRules: /re[\s-]*entry/i,
  exitRules: /exit\s*rules?/i,
  timeBasedExit: /time[\s-]*based\s*exit/i,
  squareOffRules: /square[\s-]*off/i,
};

function extractRisk(message: string): AiRiskDraft | undefined {
  const risk: AiRiskDraft = {};

  for (const key of [
    'trailingStopLoss',
    'maxDailyLoss',
    'overallStopLoss',
    'overallTarget',
    'maxCapital',
    'maxOpenPositions',
    'maxLots',
    'maxQuantityPerLeg',
    'legStopLoss',
    'legTarget',
    'quantityMultiplier',
  ] as const) {
    const amount = amountNearKeyword(message, RISK_KEYWORDS[key]);
    if (amount !== null) {
      if (key === 'maxOpenPositions' || key === 'maxLots' || key === 'maxQuantityPerLeg') {
        if (Number.isInteger(amount)) (risk as Record<string, unknown>)[key] = amount;
      } else {
        (risk as Record<string, unknown>)[key] = amount;
      }
    }
  }

  // "₹25,000" alone as an answer is handled by the pending-question path.
  return Object.keys(risk).length > 0 ? risk : undefined;
}

/** Price/spot vs opening price: e.g. "spot is below opening price". */
function extractSpotVsOpenCondition(message: string): AiConditionDraft | null {
  const subject = '(?:spot|underlying|market|price|index|nifty|banknifty|finnifty|sensex|bankex)';
  const target = '(?:opening(?:\\s+price)?|open|day(?:\'s)?\\s+open)';
  const belowRe = new RegExp(
    `\\b${subject}\\b[^.;,\\n]{0,40}?\\b(?:below|under|less\\s+than|<)\\b[^.;,\\n]{0,30}?\\b${target}\\b`,
    'i',
  );
  const aboveRe = new RegExp(
    `\\b${subject}\\b[^.;,\\n]{0,40}?\\b(?:above|over|greater\\s+than|>)\\b[^.;,\\n]{0,30}?\\b${target}\\b`,
    'i',
  );
  if (belowRe.test(message)) {
    return {
      field: 'price',
      operator: '<',
      value: 'open',
      label: 'Spot price < open',
      category: 'PRICE',
    };
  }
  if (aboveRe.test(message)) {
    return {
      field: 'price',
      operator: '>',
      value: 'open',
      label: 'Spot price > open',
      category: 'PRICE',
    };
  }
  return null;
}

/** Expiry-day trigger: "on expiry", "expiry day", "days to expiry 0", "0 DTE". */
function isExpiryDayCondition(message: string): boolean {
  return /\b(?:on\s+(?:the\s+)?expiry(?:\s+day)?|at\s+expiry(?:\s+day)?|expiry\s*[- ]?day|days?\s+to\s+expiry\s*(?:=|==|is|equals)?\s*0|0\s*dte|zero\s*dte)\b/i.test(
    message,
  );
}

function extractEntryConditions(message: string): {
  conditions?: AiConditionDraft[];
  ivConditions?: Record<string, unknown>;
  suggestedOnly?: boolean;
} {
  const conditions: AiConditionDraft[] = [];
  let ivConditions: Record<string, unknown> | undefined;

  // Expiry-day and spot-vs-open rules (audited strategy pattern).
  if (isExpiryDayCondition(message)) {
    conditions.push({
      field: 'days_to_expiry',
      operator: '==',
      value: 0,
      label: 'On expiry day (days to expiry = 0)',
      category: 'TIME',
    });
  }
  const spotVsOpen = extractSpotVsOpenCondition(message);
  if (spotVsOpen) conditions.push(spotVsOpen);

  const ivMatch = /\biv\b[^0-9]{0,25}(\d{1,3})/i.exec(message);
  if (ivMatch) {
    const value = Number(ivMatch[1]);
    if (Number.isFinite(value) && value > 0 && value <= 100) {
      const below = /\b(?:below|under|less)\b/i.test(message);
      const field = 'iv_percentile';
      const operator = below ? '<=' : '>=';
      conditions.push({
        field,
        operator,
        value,
        label: `IV percentile ${operator} ${value}`,
        category: 'PREMIUM',
      });
      ivConditions = below ? { maxPercentile: value } : { minPercentile: value };
    }
  } else if (
    conditions.length === 0 &&
    /\biv\b|iv\s*(?:based|percentile|rank|crush|condition)/i.test(message)
  ) {
    // Keep the earlier suggestion behaviour for a vague IV phrase with no
    // explicit condition: surface a labelled suggestion instead of a user rule.
    const field = 'iv_percentile';
    return {
      conditions: [
        {
          field,
          operator: '>=',
          value: 70,
          label: 'IV percentile >= 70',
          category: 'PREMIUM',
        },
      ],
      ivConditions: { minPercentile: 70 },
      suggestedOnly: true,
    };
  }

  if (conditions.length === 0) return {};
  return {
    conditions,
    ...(ivConditions ? { ivConditions } : {}),
  };
}

function extractLegs(message: string, delta: number | null): AiLegDraft[] | undefined {
  const sellBoth = /\bsell\s+(?:both\s+)?(?:ce|call)\s*(?:and|&|\+)\s*(?:pe|put)\b/i.test(message) ||
    /\bsell\s+(?:both\s+)?(?:pe|put)\s*(?:and|&|\+)\s*(?:ce|call)\b/i.test(message);
  const buyBoth = /\bbuy\s+(?:both\s+)?(?:ce|call)\s*(?:and|&|\+)\s*(?:pe|put)\b/i.test(message) ||
    /\bbuy\s+(?:both\s+)?(?:pe|put)\s*(?:and|&|\+)\s*(?:ce|call)\b/i.test(message);

  if (sellBoth || buyBoth) {
    const action = sellBoth ? 'SELL' : 'BUY';
    const method = delta !== null ? 'DELTA' : 'STRATEGY_DEFAULT';
    return (['CE', 'PE'] as const).map((side) => ({
      action: action as AiLegDraft['action'],
      side,
      strikeMethod: method as AiLegDraft['strikeMethod'],
      ...(delta !== null ? { delta } : {}),
    }));
  }

  // Single/multiple explicit legs such as "SELL ATM CE" or "BUY OTM PE".
  const legPattern =
    /\b(sell|buy)\s+(?:(\d+)\s*lots?\s+)?(?:(ATM|ITM|OTM|DELTA|PREMIUM|FIXED(?:_PRICE)?)\s+)?(CE|CALL|PE|PUT)\b/gi;
  const premiumMatch = /\bpremium\s*(?:of|around|about|=|:|@)?\s*(\d+(?:\.\d+)?)\b/i.exec(message);
  const legs: AiLegDraft[] = [];
  let match: RegExpExecArray | null;
  while ((match = legPattern.exec(message)) !== null) {
    const action = match[1].toUpperCase() as AiLegDraft['action'];
    const side = match[4].toUpperCase() === 'PE' || match[4].toUpperCase() === 'PUT' ? 'PE' : 'CE';
    const methodRaw = (match[3] ?? '').toUpperCase();
    const strikeMethod: AiLegDraft['strikeMethod'] =
      methodRaw === 'ATM' || methodRaw === 'ITM' || methodRaw === 'OTM' || methodRaw === 'DELTA' || methodRaw === 'PREMIUM'
        ? methodRaw
        : methodRaw.startsWith('FIXED')
          ? 'FIXED'
          : 'STRATEGY_DEFAULT';
    const leg: AiLegDraft = { action, side, strikeMethod };
    if (match[2]) {
      const lots = Number(match[2]);
      if (Number.isInteger(lots) && lots > 0) leg.lots = lots;
    }
    if (strikeMethod === 'DELTA' && delta !== null) leg.delta = delta;
    if (strikeMethod === 'PREMIUM' && premiumMatch) {
      const premium = Number(premiumMatch[1]);
      if (Number.isFinite(premium) && premium > 0) leg.premium = premium;
    }
    legs.push(leg);
  }
  return legs.length > 0 ? legs : undefined;
}

function suggestedLegs(strategyType: string, targetDelta: number | null): AiLegDraft[] | undefined {
  const deltaLeg = (action: AiLegDraft['action'], side: AiLegDraft['side'], delta: number): AiLegDraft => ({
    action,
    side,
    strikeMethod: 'DELTA',
    delta,
  });
  const atmLoop = (action: AiLegDraft['action']): AiLegDraft[] => [
    { action, side: 'CE', strikeMethod: 'ATM' },
    { action, side: 'PE', strikeMethod: 'ATM' },
  ];
  const otm = (action: AiLegDraft['action']): AiLegDraft[] => [
    { action, side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
    { action, side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
  ];

  const shortDelta = targetDelta ?? 20;
  const wingDelta = Math.max(1, Math.round(shortDelta / 2));

  switch (strategyType) {
    case 'IRON_CONDOR':
      return [
        deltaLeg('SELL', 'CE', shortDelta),
        deltaLeg('SELL', 'PE', shortDelta),
        deltaLeg('BUY', 'CE', wingDelta),
        deltaLeg('BUY', 'PE', wingDelta),
      ];
    case 'IRON_FLY':
      return [
        ...atmLoop('SELL'),
        { action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
        { action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
      ];
    case 'SHORT_STRADDLE':
      return atmLoop('SELL');
    case 'LONG_STRADDLE':
      return atmLoop('BUY');
    case 'SHORT_STRANGLE':
      return otm('SELL');
    case 'LONG_STRANGLE':
      return otm('BUY');
    case 'BULL_CALL_SPREAD':
      return [
        { action: 'BUY', side: 'CE', strikeMethod: 'ATM' },
        { action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 },
      ];
    case 'BEAR_PUT_SPREAD':
      return [
        { action: 'BUY', side: 'PE', strikeMethod: 'ATM' },
        { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 },
      ];
    default:
      return undefined;
  }
}

function updateFromPendingAnswer(
  message: string,
  pendingField: MandatoryField | null,
  updates: Partial<AiStrategyDraft>,
  risk: AiRiskDraft | undefined,
): void {
  if (!pendingField) return;
  const trimmed = message.trim();
  if (!trimmed) return;

  if (pendingField === 'expiry' && !updates.expiry) {
    const direct = normalizeExpiry(trimmed);
    const token = normalizeExpiry(trimmed.toLowerCase().split(/\s+/)[0] ?? '');
    if (direct) updates.expiry = direct;
    else if (token) updates.expiry = token;
    else if (/\b(week|weekly|साप्ताहिक|સાપ્તાહિક)\b/i.test(message)) updates.expiry = 'WEEKLY';
    else if (/\b(month|monthly|मासिक|માસિક)\b/i.test(message)) updates.expiry = 'MONTHLY';
    else if (/\b(quarter|quarterly)\b/i.test(message)) updates.expiry = 'QUARTERLY';
  }

  if (pendingField === 'legs' && !updates.legs) {
    const deltaMatch = /\bdelta\s*(?:of|around|about|=|~|≈|at)?\s*(\d{1,2})\b/i.exec(trimmed);
    const delta = deltaMatch ? Number(deltaMatch[1]) : null;
    const legs = extractLegs(trimmed, delta !== null && delta >= 1 && delta <= 99 ? delta : null);
    if (legs) updates.legs = legs;
  }

  if (pendingField === 'risk' && !risk) {
    const amount = parseAmount(trimmed);
    if (amount !== null) {
      updates.risk = { ...(updates.risk ?? {}), overallStopLoss: amount };
    }
  }

  if (pendingField === 'underlying' && !updates.underlying) {
    const firstToken = trimmed.split(/\s+/)[0] ?? '';
    const candidate = normalizeUnderlying(firstToken);
    const notAnUnderlying = new Set([
      'SELL', 'BUY', 'ATM', 'ITM', 'OTM', 'CE', 'PE', 'CALL', 'PUT', 'WHEN', 'ON', 'IF', 'AT',
      'WEEKLY', 'MONTHLY', 'QUARTERLY', 'CUSTOM', 'STRATEGY', 'MAX', 'LOSS', 'RISK', 'ENTRY', 'EXIT',
    ]);
    if (candidate && !notAnUnderlying.has(candidate) && !/^\d+(?:\.\d+)?$/.test(candidate)) {
      updates.underlying = candidate;
    }
  }

  if (pendingField === 'strategyType' && !updates.strategyType) {
    const candidate = normalizeStrategyType(trimmed);
    if (candidate) updates.strategyType = candidate;
  }

  if (pendingField === 'entryConditions' && !updates.entryConditions) {
    const parsed = extractEntryConditions(trimmed);
    if (parsed.conditions && !parsed.suggestedOnly) {
      updates.entryConditions = parsed.conditions;
      if (parsed.ivConditions) updates.ivConditions = parsed.ivConditions;
    }
  }
}

const REPLY_TEXT: Record<AiLanguage, { updated: string; suggested: string; unclear: string }> = {
  en: {
    updated: "Understood — I've updated the strategy requirement.",
    suggested: 'I filled the remaining gaps with AI suggestions; they are labelled and you can change any of them.',
    unclear: "I couldn't map that to a strategy parameter. Mention the underlying, strategy type, expiry, entry condition or risk limit.",
  },
  hi: {
    updated: 'समझ गया — मैंने strategy requirement अपडेट कर दी है।',
    suggested: 'बाकी जानकारी के लिए मैंने AI suggestions दिए हैं; ये labelled हैं और आप इन्हें बदल सकते हैं।',
    unclear: 'मैं इसे किसी strategy parameter से नहीं जोड़ पाया। Underlying, strategy type, expiry, entry condition या risk limit बताइए।',
  },
  gu: {
    updated: 'સમજ્યો — મેં strategy requirement અપડેટ કરી છે.',
    suggested: 'બાકીની માહિતી માટે મેં AI suggestions આપ્યા છે; તે labelled છે અને તમે તેને બદલી શકો છો.',
    unclear: 'હું તેને કોઈ strategy parameter સાથે જોડી શક્યો નથી. Underlying, strategy type, expiry, entry condition કે risk limit જણાવો.',
  },
};

@Injectable()
export class LocalStrategyInterpreter {
  interpret(input: InterpretInput): Interpretation {
    const message = input.message ?? '';
    const language: AiLanguage = detectLanguage(message) ?? input.language ?? 'en';

    const updates: Partial<AiStrategyDraft> = {};
    const assumptions: string[] = [];
    const unresolved: string[] = [];

    const pendingField = input.pendingField;

    // --- Explicit values ---
    const underlying = extractUnderlying(message);
    if (underlying) updates.underlying = underlying;

    const strategyType = normalizeStrategyType(message);
    if (strategyType) updates.strategyType = strategyType;

    const expiryDirect = normalizeExpiry(message.trim());
    if (expiryDirect) updates.expiry = expiryDirect;
    else if (/\bweekly\b/i.test(message)) updates.expiry = 'WEEKLY';
    else if (/\bmonthly\b/i.test(message)) updates.expiry = 'MONTHLY';
    else if (/\bquarterly\b/i.test(message)) updates.expiry = 'QUARTERLY';

    const deltaMatch = /\bdelta\s*(?:of|around|about|=|~|≈|at)?\s*(\d{1,2})\b/i.exec(message);
    const delta = deltaMatch ? Number(deltaMatch[1]) : null;
    if (delta !== null && delta >= 1 && delta <= 99) {
      updates.deltaConditions = { targetDelta: delta };
    }

    const iv = extractEntryConditions(message);
    if (iv.conditions && !iv.suggestedOnly) {
      updates.entryConditions = iv.conditions;
      if (iv.ivConditions) updates.ivConditions = iv.ivConditions;
    }

    const extractedRisk = extractRisk(message);
    if (extractedRisk) updates.risk = extractedRisk;

    const legs = extractLegs(message, delta);
    if (legs) updates.legs = legs;

    const lotsMatch = /(\d+)\s*lots?\b/i.exec(message);
    if (lotsMatch) {
      const lots = Number(lotsMatch[1]);
      if (Number.isInteger(lots) && lots > 0) updates.quantity = { ...(updates.quantity ?? {}), lots };
    }
    const qtyMatch = /\b(?:quantity|qty)\s*(?:of|=|:|to)?\s*(\d+)\b/i.exec(message);
    if (qtyMatch) {
      const qty = Number(qtyMatch[1]);
      if (Number.isInteger(qty) && qty > 0) {
        updates.quantity = { ...(updates.quantity ?? {}), quantity: qty };
      }
    }

    const nameMatch = /\b(?:named?|called)\s+["']?([A-Za-z0-9][A-Za-z0-9 _-]{2,60})["']?/i.exec(message);
    if (nameMatch) {
      const candidate = nameMatch[1].trim();
      // Avoid capturing "named weekly" style answers to other questions.
      if (!/^(weekly|monthly|quarterly)$/i.test(candidate)) updates.name = candidate;
    }

    // --- Pending-question answer ---
    updateFromPendingAnswer(message, pendingField, updates, extractedRisk);

    // --- Suggestions (never overwrite user values) ---
    const afterUser = mergeInterpretation(input.draft, input.fieldSources, {
      updates,
      suggested: {},
    });
    const previewDraft = afterUser.draft;
    const suggested: Partial<AiStrategyDraft> = {};

    // Wait until the instrument and structure are known so an early generic
    // "AI Custom Strategy" name does not lock in before later answers arrive.
    if (!previewDraft.name && previewDraft.underlying && previewDraft.strategyType) {
      suggested.name = `${previewDraft.underlying} ${strategyTypeLabel(previewDraft.strategyType)}`;
    }

    if (previewDraft.strategyType && (!previewDraft.legs || previewDraft.legs.length === 0)) {
      const targetDelta =
        typeof (previewDraft.deltaConditions as Record<string, unknown> | undefined)?.targetDelta === 'number'
          ? Number((previewDraft.deltaConditions as Record<string, unknown>).targetDelta)
          : delta;
      const legSuggestion = suggestedLegs(previewDraft.strategyType, targetDelta);
      if (legSuggestion) {
        suggested.legs = legSuggestion;
        assumptions.push(
          `Leg structure suggested for ${strategyTypeLabel(previewDraft.strategyType)}: ` +
            legSuggestion
              .map((leg) => `${leg.action} ${leg.side} ${leg.strikeMethod === 'DELTA' ? `~${leg.delta} delta` : leg.strikeMethod === 'OTM' ? 'OTM' : 'ATM'}`)
              .join(', ') +
            '. Change it if you want a different structure.',
        );
      }
    }

    if ((!previewDraft.entryConditions || previewDraft.entryConditions.length === 0) && iv.suggestedOnly && iv.conditions) {
      suggested.entryConditions = iv.conditions;
      if (iv.ivConditions) suggested.ivConditions = iv.ivConditions;
      assumptions.push('Entry condition suggested: IV percentile at or above 70 (not specified by the user).');
    }

    if (!previewDraft.strikeSelection && previewDraft.legs && previewDraft.legs.length > 0) {
      const first = previewDraft.legs[0];
      suggested.strikeSelection = {
        method: first.strikeMethod === 'STRATEGY_DEFAULT' ? 'ATM' : first.strikeMethod,
        ...(typeof first.delta === 'number' ? { value: first.delta } : {}),
      };
    }

    const changed =
      Object.keys(updates).length > 0 || (pendingField !== null && updateFromPendingChanged(updates));
    const replyParts: string[] = [];
    if (changed) replyParts.push(REPLY_TEXT[language].updated);
    if (Object.keys(suggested).length > 0) replyParts.push(REPLY_TEXT[language].suggested);
    if (replyParts.length === 0) {
      replyParts.push(REPLY_TEXT[language].unclear);
      unresolved.push('Message did not contain a recognisable strategy parameter.');
    }

    return {
      reply: replyParts.join(' '),
      updates,
      suggested,
      assumptions,
      unresolved,
      language,
    };
  }

  /**
   * Optional helper used by the service for the "Ask AI to Explain" action when
   * no LLM is configured: build the deterministic explanation directly.
   */
  explain(config: AiStrategyConfiguration, validation: AiValidationReport, language: AiLanguage): string {
    return buildExplanation(config, validation, language);
  }

  /** Exposed for tests: build the full canonical config from a draft. */
  previewConfig(draft: AiStrategyDraft, sources: Record<string, string>) {
    const config = buildAiStrategyConfig(draft, sources as any);
    return {
      config,
      validation: validateAiConfiguration(config),
      builderPayload: toStrategyBuilderPayload(config),
    };
  }
}

function updateFromPendingChanged(updates: Partial<AiStrategyDraft>): boolean {
  return Object.keys(updates).length > 0;
}

export { sanitizeConditions };
