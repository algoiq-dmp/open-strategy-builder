import {
  AiConditionCategory,
  AiLanguage,
  AiStrategyConfiguration,
  AiStrategyDraft,
  AiStrategyLegConfig,
  AiValidationReport,
  FieldSource,
  RiskConfig,
} from './ai-strategy.types';
import {
  familyForBuilder,
  inferConditionCategory,
  strategyTypeLabel,
} from './ai-sanitize';
import { categoryForRuleField } from './ai-rule-vocabulary';

/**
 * Sprint 24 — Part 6.4 / 6.5: turn the merged draft into the one canonical
 * strategy definition, then into the payloads the existing engines consume
 * (a builder-compatible Strategy row, the canonical rule-template riskConfig,
 * and a human explanation).
 */

const KNOWN_INDICES = new Set(['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'BANKEX']);

function cleanNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function buildAiStrategyConfig(
  draft: AiStrategyDraft,
  fieldSources: Record<string, FieldSource>,
  extras: { assumptions?: string[]; warnings?: string[]; unresolved?: string[] } = {},
): AiStrategyConfiguration {
  const strategyType = draft.strategyType ?? 'CUSTOM_MULTI_LEG';
  const underlying = draft.underlying ?? 'UNKNOWN';
  const expiry = draft.expiry ?? 'WEEKLY';

  const defaultLots = draft.quantity?.lots ?? 1;
  const defaultQuantity = draft.quantity?.quantity ?? 1;

  const legs: AiStrategyLegConfig[] = (draft.legs ?? []).map((leg, index) => ({
    legNumber: index + 1,
    action: leg.action,
    side: leg.side,
    strikeMethod: leg.strikeMethod ?? 'STRATEGY_DEFAULT',
    strikeDistance: Math.max(0, Math.round(leg.strikeDistance ?? 0)),
    delta: cleanNumber(leg.delta),
    premium: cleanNumber(leg.premium),
    expiry,
    lots: Math.max(1, Math.round(leg.lots ?? defaultLots)),
    quantity: Math.max(1, Math.round(leg.quantity ?? defaultQuantity)),
  }));

  const riskDraft = draft.risk ?? {};
  const risk: RiskConfig = {};
  const riskFields: Array<keyof typeof riskDraft> = [
    'overallStopLoss',
    'overallTarget',
    'legStopLoss',
    'legTarget',
    'trailingStopLoss',
    'maxCapital',
    'maxDailyLoss',
    'maxOpenPositions',
    'maxLots',
    'maxQuantityPerLeg',
    'quantityMultiplier',
    'capitalAllocation',
    'reEntryRules',
    'exitRules',
    'timeBasedExit',
    'squareOffRules',
  ];
  for (const key of riskFields) {
    const value = riskDraft[key];
    if (value !== undefined && value !== null) {
      (risk as Record<string, unknown>)[key] = value;
    }
  }

  const firstLeg = legs[0];
  const fallbackMethod =
    firstLeg && firstLeg.strikeMethod !== 'STRATEGY_DEFAULT' ? firstLeg.strikeMethod : 'ATM';
  const strikeSelection = {
    method: draft.strikeSelection?.method ?? fallbackMethod,
    value:
      cleanNumber(draft.strikeSelection?.value) ??
      cleanNumber(firstLeg?.delta) ??
      cleanNumber((draft.deltaConditions as Record<string, unknown> | undefined)?.targetDelta) ??
      null,
  };

  const name =
    draft.name?.trim() ||
    `${underlying} ${strategyTypeLabel(strategyType)}`;

  const warnings = [...(extras.warnings ?? [])];
  if (!draft.expiry) warnings.push('Expiry was not specified; WEEKLY was used as a placeholder.');
  const quantitySpecifiedInDraft =
    fieldSources.quantity === 'USER' ||
    typeof draft.quantity?.lots === 'number' ||
    (draft.legs ?? []).some((leg) => typeof leg.lots === 'number');
  if (!quantitySpecifiedInDraft) {
    warnings.push('Quantity was not specified; defaulted to 1 lot. Confirm lot size and quantity before approval.');
  }

  return {
    schemaVersion: 1,
    name,
    description: draft.description?.trim() || null,
    strategyType,
    family: familyForBuilder(strategyType),
    underlying,
    exchange: draft.exchange ?? 'NSE',
    segment: draft.segment ?? 'FNO',
    expiry,
    marketConditions: draft.marketConditions ?? [],
    entryConditions: draft.entryConditions ?? [],
    exitConditions: draft.exitConditions ?? [],
    ivConditions: draft.ivConditions ?? {},
    deltaConditions: draft.deltaConditions ?? {},
    strikeSelection,
    legs,
    quantity: {
      lots: Math.max(1, Math.round(draft.quantity?.lots ?? firstLeg?.lots ?? 1)),
      quantity: Math.max(1, Math.round(draft.quantity?.quantity ?? firstLeg?.quantity ?? 1)),
      lotSize: draft.quantity?.lotSize ?? null,
    },
    risk,
    assumptions: [...(extras.assumptions ?? [])],
    warnings,
    unresolved: [...(extras.unresolved ?? [])],
    fieldSources: { ...fieldSources },
  };
}

/** Condition text in the RuleNode vocabulary of the manual builder. */
function toBuilderRule(condition: AiStrategyConfiguration['entryConditions'][number], index: number) {
  const field = String(condition.field ?? '').trim().toLowerCase();
  const category: AiConditionCategory =
    categoryForRuleField(field) ?? condition.category ?? inferConditionCategory(field);
  return {
    id: `ai-rule-${index + 1}`,
    field: condition.field,
    operator: condition.operator,
    value: condition.value,
    category,
    label:
      condition.label ??
      `${condition.field.replace(/_/g, ' ')} ${condition.operator} ${condition.value}`,
  };
}

export interface AiStrategyBuilderPayload {
  name: string;
  description?: string;
  family: string;
  category: string;
  objective?: string;
  notes?: string;
  tags: string[];
  marketSelection: Record<string, unknown>;
  eligibility: unknown[];
  entryRules: Record<string, unknown>;
  strikeConfig: Record<string, unknown>;
  hedgeConfig: Record<string, unknown>;
  positionSizing: Record<string, unknown>;
  adjustments: unknown[];
  stopLossConfig: Record<string, unknown>;
  /** D-U11 strategy-specific risk policy derived from the AI risk configuration. */
  riskPolicy: Record<string, unknown>;
  /** Default disabled Kavach adjustment plan aligned to the AI strategy identity. */
  adjustmentPlan: Record<string, unknown>;
  exitConfig: Record<string, unknown>;
  portfolioRules: Record<string, unknown>;
  journalConfig: Record<string, unknown>;
  legRelationship: Record<string, unknown>;
  widthConfig: Record<string, unknown>;
  legs: Array<Record<string, unknown>>;
}

/**
 * Derive a valid D-U11 riskPolicy from the AI configuration's risk block.
 * A positive overallStopLoss/trailingStopLoss enables the final stop loss;
 * adjustment permissions stay disabled until the operator configures them.
 */
export function deriveAiRiskPolicy(config: AiStrategyConfiguration): Record<string, unknown> {
  const risk = config.risk ?? {};
  const stopAmount =
    typeof risk.overallStopLoss === 'number' && Number.isFinite(risk.overallStopLoss) && risk.overallStopLoss > 0
      ? risk.overallStopLoss
      : 0;
  const trailingAmount =
    typeof risk.trailingStopLoss === 'number' && Number.isFinite(risk.trailingStopLoss) && risk.trailingStopLoss > 0
      ? risk.trailingStopLoss
      : 0;
  const stopEnabled = stopAmount > 0 || trailingAmount > 0;
  return {
    version: '1.0',
    stopLoss: {
      enabled: stopEnabled,
      maxLossAmount: stopAmount,
      maxLossPercent: 0,
      pnlThreshold: 0,
      triggerConditions: null,
      priority: 'FINAL',
      exitAllPositions: true,
      requireExitConfirmation: true,
      exitConfirmationTimeoutSeconds: 30,
      exitFailurePolicy: 'RETRY_RECONCILE',
      safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
    },
    adjustment: {
      enabled: false,
      permittedAdjustmentTypes: [],
      activationConditions: null,
      prohibitedConditions: null,
      adjustmentLossThreshold: 0,
      permittedLossRange: { minLoss: 0, maxLoss: 0 },
      maxAdjustmentCount: 0,
      deltaAdjustmentThreshold: 0,
      maxDeltaExposure: 0,
      maxExposureAfterAdjustment: { maxDeltaExposure: 0, maxNotional: 0 },
      postAdjustmentRiskValidation: true,
    },
  };
}

/** Default disabled Kavach adjustment plan matching the backend plan schema. */
export function deriveAiAdjustmentPlan(config: AiStrategyConfiguration): Record<string, unknown> {
  const expiryType = ['WEEKLY', 'MONTHLY', 'QUARTERLY'].includes(config.expiry) ? config.expiry : 'ANY';
  return {
    version: '1.0',
    configVersion: 1,
    underlying: config.underlying,
    expiryType,
    tradingSession: { start: '09:15', end: '15:30' },
    kavachMonitoringEnabled: false,
    adjustmentRulesEnabled: false,
    monitoring: { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null },
    stages: [],
  };
}

/**
 * The saved Strategy row must open cleanly in the existing manual builder
 * (Part 13 §C.10), so this emits the exact JSON blob shapes the builder's
 * mapper (`toDomainStrategy`) expects.
 */
export function toStrategyBuilderPayload(config: AiStrategyConfiguration): AiStrategyBuilderPayload {
  const isIndex = KNOWN_INDICES.has(config.underlying);
  const risk = config.risk;

  const rules = config.entryConditions.map(toBuilderRule);

  return {
    name: config.name,
    description: config.description ?? undefined,
    family: config.family,
    category: 'AI_ASSISTED',
    objective: 'Created with the AI strategy builder',
    notes: config.assumptions.length
      ? `AI assumptions: ${config.assumptions.join('; ')}`
      : undefined,
    tags: ['AI_ASSISTED', config.strategyType],
    marketSelection: {
      indices: isIndex ? [config.underlying] : [],
      stocks: isIndex ? [] : [config.underlying],
      expiry: [config.expiry],
      tradingHours: { start: '09:15', end: '15:30' },
      customSessions: [],
    },
    eligibility: [],
    entryRules: {
      groups: rules.length
        ? [
            {
              id: 'ai-entry-conditions',
              operator: 'AND',
              enabled: true,
              priority: 1,
              label: 'AI entry conditions',
              rules,
            },
          ]
        : [],
      maxRules: 50,
    },
    strikeConfig: {
      type: config.strikeSelection.method,
      offset: 0,
      ...(typeof config.strikeSelection.value === 'number'
        ? { delta: config.strikeSelection.value }
        : {}),
      dynamicRecalculation: false,
      target: 'ENTIRE_PORTFOLIO',
      targetLegIds: [],
      parameters: {},
    },
    hedgeConfig: {},
    positionSizing: {
      unit: 'LOTS',
      value: config.quantity.lots,
      minLots: 1,
      maxLots: risk.maxLots ?? config.quantity.lots,
      multiplier: risk.quantityMultiplier ?? 1,
      confidenceMultiplier: false,
      maxPosition: 0,
    },
    adjustments: [],
    stopLossConfig: {
      type: 'COMBINED_PREMIUM',
      enabled: typeof risk.overallStopLoss === 'number' || typeof risk.trailingStopLoss === 'number',
      value: risk.overallStopLoss ?? 0,
      initialStop: risk.overallStopLoss ?? 0,
      trailingStop: risk.trailingStopLoss ?? 0,
      timeBasedStop: 0,
      adaptiveStop: false,
      conditionalStop: {
        id: 'conditional',
        operator: 'AND',
        rules: [],
        enabled: false,
        priority: 1,
      },
      emergencyStop: 0,
      parameters: {},
    },
    riskPolicy: deriveAiRiskPolicy(config),
    adjustmentPlan: deriveAiAdjustmentPlan(config),
    exitConfig: {
      type: 'TARGET_POINTS',
      enabled: typeof risk.overallTarget === 'number' || config.exitConditions.length > 0,
      value: risk.overallTarget ?? 0,
      percentage: 0,
      trailingActivation: 0,
      trailDistance: 0,
      partialExit: [],
      timeExit: 0,
      target: 'ENTIRE_PORTFOLIO',
      targetLegIds: [],
      parameters: {
        ...(config.exitConditions.length ? { conditions: config.exitConditions } : {}),
      },
    },
    portfolioRules: {
      maxMargin: 0,
      maxCapital: risk.maxCapital ?? 0,
      maxDelta: 0,
      maxGamma: 0,
      maxVega: 0,
      maxTheta: 0,
      maxTrades: 0,
      maxPositions: risk.maxOpenPositions ?? 0,
      maxCorrelation: 0,
      circuitBreaker: risk.maxDailyLoss ?? 0,
      strategyDisableRules: { id: 'disable-rules', operator: 'AND', rules: [], enabled: false, priority: 1 },
    },
    journalConfig: {},
    legRelationship: {},
    widthConfig: {},
    legs: config.legs.map((leg) => ({
      legNumber: leg.legNumber,
      action: leg.action,
      side: leg.side,
      strikeMethod: leg.strikeMethod === 'STRATEGY_DEFAULT' ? 'ATM' : leg.strikeMethod,
      strikeDistance: leg.strikeDistance,
      expiry: leg.expiry,
      quantity: leg.quantity,
      lotRatio: 1,
      hedgeEnabled: false,
      adjustmentAllowed: true,
      independentStop: false,
      independentExit: false,
      enabled: true,
      ...(leg.delta !== null ? { delta: leg.delta } : {}),
      ...(leg.premium !== null ? { premium: leg.premium } : {}),
    })),
  };
}

function describeLeg(leg: AiStrategyLegConfig): string {
  const strike =
    leg.strikeMethod === 'DELTA' && leg.delta !== null
      ? `~${leg.delta} delta`
      : leg.strikeMethod === 'STRATEGY_DEFAULT'
        ? 'ATM'
        : `${leg.strikeMethod}${leg.strikeDistance ? ` by ${leg.strikeDistance}` : ''}`;
  return `${leg.lots} lot(s) ${leg.action} ${leg.side} ${strike}`;
}

export function buildExplanation(
  config: AiStrategyConfiguration,
  validation: AiValidationReport,
  language: AiLanguage = 'en',
): string {
  const legs = config.legs.map(describeLeg).join('; ') || 'no legs configured';
  const stop = config.risk.overallStopLoss;
  const target = config.risk.overallTarget;
  const maxCapital = config.risk.maxCapital;
  const statusLine = validation.ok
    ? language === 'hi'
      ? 'Validation पास हो गई है।'
      : language === 'gu'
        ? 'Validation પાસ થઈ ગઈ છે.'
        : 'Validation passed.'
    : language === 'hi'
      ? `Validation में ${validation.errors.length} समस्या(एँ) हैं।`
      : language === 'gu'
        ? `Validation માં ${validation.errors.length} સમસ્યા(ઓ) છે.`
        : `Validation has ${validation.errors.length} issue(s).`;

  const disclaimer =
    language === 'hi'
      ? 'यह जानकारी केवल explanation है; profitability का मूल्यांकन नहीं किया गया और save करने से live trading activate नहीं होती।'
      : language === 'gu'
        ? 'આ ફક્ત સમજૂતી છે; profitability નું મૂલ્યાંકન કરવામાં આવ્યું નથી અને save કરવાથી live trading activate થતી નથી.'
        : 'This is an explanation only; profitability was not evaluated and saving does not activate live trading.';

  if (language === 'hi') {
    return [
      `${config.name} — ${strategyTypeLabel(config.strategyType)} (${config.underlying}, ${config.exchange}/${config.segment}, ${config.expiry} expiry).`,
      `Entry logic: ${config.entryConditions.map((c) => c.label ?? `${c.field} ${c.operator} ${c.value}`).join('; ') || 'not set'}.`,
      `Legs: ${legs}.`,
      `Risk: ${stop ? `अधिकतम नुकसान ₹${stop}` : 'stop loss सेट नहीं'}, ${target ? `target ₹${target}` : 'target सेट नहीं'}${maxCapital ? `, अधिकतम capital ₹${maxCapital}` : ''}.`,
      config.assumptions.length ? `Assumptions: ${config.assumptions.join('; ')}.` : '',
      statusLine,
      disclaimer,
    ]
      .filter(Boolean)
      .join(' ');
  }

  if (language === 'gu') {
    return [
      `${config.name} — ${strategyTypeLabel(config.strategyType)} (${config.underlying}, ${config.exchange}/${config.segment}, ${config.expiry} expiry).`,
      `Entry logic: ${config.entryConditions.map((c) => c.label ?? `${c.field} ${c.operator} ${c.value}`).join('; ') || 'not set'}.`,
      `Legs: ${legs}.`,
      `Risk: ${stop ? `મહત્તમ નુકસાન ₹${stop}` : 'stop loss સેટ નથી'}, ${target ? `target ₹${target}` : 'target સેટ નથી'}${maxCapital ? `, મહત્તમ capital ₹${maxCapital}` : ''}.`,
      config.assumptions.length ? `Assumptions: ${config.assumptions.join('; ')}.` : '',
      statusLine,
      disclaimer,
    ]
      .filter(Boolean)
      .join(' ');
  }

  return [
    `${config.name} is a ${strategyTypeLabel(config.strategyType)} on ${config.underlying} (${config.exchange}/${config.segment}) using ${config.expiry.toLowerCase()} expiry.`,
    `Entry logic: ${config.entryConditions.map((c) => c.label ?? `${c.field} ${c.operator} ${c.value}`).join('; ') || 'not set'}.`,
    `Legs: ${legs}.`,
    `Risk: ${stop ? `maximum loss ₹${stop}` : 'no stop loss set'}, ${target ? `target ₹${target}` : 'no target set'}${maxCapital ? `, maximum capital ₹${maxCapital}` : ''}.`,
    config.assumptions.length ? `Assumptions: ${config.assumptions.join('; ')}.` : '',
    statusLine,
    disclaimer,
  ]
    .filter(Boolean)
    .join(' ');
}
