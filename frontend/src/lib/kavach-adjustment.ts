import type {
  KavachAdjustmentPlan,
  KavachAdjustmentStage,
  KavachAdjustmentTemplate,
  KavachCompletionCriteria,
  KavachDeltaTrigger,
  KavachExpiryMode,
  KavachExpirySelection,
  KavachExpiryType,
  KavachMonitoringConfig,
  KavachOrderConstraints,
  KavachOrderPriority,
  KavachOrderType,
  KavachPriceTrigger,
  KavachRatioSpreadLeg,
  KavachRatioSpreadParams,
  KavachRecoveryAfterCompletion,
  KavachRestrictedRange,
  KavachSpreadParams,
  KavachStageDependencies,
  KavachStageRecovery,
  KavachStageTrigger,
  KavachStraddleBuyParams,
  KavachStrikeMethod,
  KavachStrikeSelection,
  KavachSyntheticStrangleParams,
  KavachTemplateType,
  KavachTriggerCombine,
  KavachTriggerDirection,
  RiskManagementPolicy,
} from "@/types";
import { TIME_RE, validateRuleLeaf } from "@/lib/rule-vocabulary";

export const KAVACH_PLAN_VERSION = "1.0" as const;

export const KAVACH_EXPIRY_TYPES: readonly KavachExpiryType[] = ["WEEKLY", "MONTHLY", "QUARTERLY", "ANY"];
export const KAVACH_TRIGGER_COMBINES: readonly KavachTriggerCombine[] = ["AND", "OR"];
export const KAVACH_TRIGGER_DIRECTIONS: readonly KavachTriggerDirection[] = ["ABOVE", "BELOW", "EITHER"];
export const KAVACH_STRIKE_METHODS: readonly KavachStrikeMethod[] = [
  "ATM", "ITM", "OTM", "DELTA", "FIXED", "STRIKE_DISTANCE",
];
export const KAVACH_EXPIRY_MODES: readonly KavachExpiryMode[] = [
  "STRATEGY_LEG", "CURRENT_WEEKLY", "CURRENT_MONTHLY", "NEXT_WEEKLY", "NEXT_MONTHLY", "EXPLICIT",
];
export const KAVACH_TEMPLATE_TYPES: readonly KavachTemplateType[] = [
  "STRADDLE_BUY",
  "SYNTHETIC_STRANGLE_BUY",
  "SYNTHETIC_STRANGLE_SELL",
  "BULL_SPREAD",
  "BEAR_SPREAD",
  "RATIO_SPREAD_1_1",
];
export const KAVACH_ORDER_TYPES: readonly KavachOrderType[] = ["MARKET", "LIMIT"];
export const KAVACH_ORDER_PRIORITIES: readonly KavachOrderPriority[] = ["NORMAL", "HIGH"];
export const KAVACH_COMPLETION_CRITERIA: readonly KavachCompletionCriteria[] = ["ALL_ORDERS_FILLED", "ANY_FILL"];

export const KAVACH_TEMPLATE_LABELS: Record<KavachTemplateType, string> = {
  STRADDLE_BUY: "Straddle Buy (BUY CE + BUY PE)",
  SYNTHETIC_STRANGLE_BUY: "Synthetic Strangle Buy (BUY OTM CE + BUY OTM PE)",
  SYNTHETIC_STRANGLE_SELL: "Synthetic Strangle Sell (SELL OTM CE + SELL OTM PE)",
  BULL_SPREAD: "Bull Spread (BUY lower CE + SELL higher CE)",
  BEAR_SPREAD: "Bear Spread (BUY higher PE + SELL lower PE)",
  RATIO_SPREAD_1_1: "Ratio Spread 1:1 (2-4 legs, equal ratios)",
};

export const KAVACH_FLOW_STEPS = [
  "Trigger",
  "Conditions",
  "Selected Adjustment",
  "Dependencies",
  "Kuber Alpha",
  "Vega",
] as const;

export function describeKavachFlow(): string {
  return KAVACH_FLOW_STEPS.join(" → ");
}

export const KAVACH_MIN_RATIO_LEGS = 2;
export const KAVACH_MAX_RATIO_LEGS = 4;

// ============================================================
// Defaults
// ============================================================

export function createDefaultStrikeSelection(method: KavachStrikeMethod = "ATM"): KavachStrikeSelection {
  return { method, value: null, delta: null, distance: null };
}

export function createDefaultExpirySelection(mode: KavachExpiryMode = "STRATEGY_LEG"): KavachExpirySelection {
  return { mode, expiry: null };
}

export function createDefaultKavachRatioLeg(optionType: "CE" | "PE" = "CE"): KavachRatioSpreadLeg {
  return {
    side: optionType === "CE" ? "SELL" : "BUY",
    optionType,
    strikeSelection: createDefaultStrikeSelection("OTM"),
    expirySelection: createDefaultExpirySelection("STRATEGY_LEG"),
    ratio: 1,
  };
}

export function createDefaultKavachTemplateParams(type: KavachTemplateType): KavachAdjustmentTemplate["params"] {
  switch (type) {
    case "STRADDLE_BUY":
      return {
        strikeSelection: createDefaultStrikeSelection("ATM"),
        expirySelection: createDefaultExpirySelection("STRATEGY_LEG"),
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 0,
      } satisfies KavachStraddleBuyParams;
    case "SYNTHETIC_STRANGLE_BUY":
    case "SYNTHETIC_STRANGLE_SELL":
      return {
        callStrikeSelection: createDefaultStrikeSelection("OTM"),
        putStrikeSelection: createDefaultStrikeSelection("OTM"),
        expirySelection: createDefaultExpirySelection("STRATEGY_LEG"),
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 0,
      } satisfies KavachSyntheticStrangleParams;
    case "BULL_SPREAD":
    case "BEAR_SPREAD":
      return {
        longStrikeSelection: createDefaultStrikeSelection("ATM"),
        shortStrikeSelection: createDefaultStrikeSelection("OTM"),
        expirySelection: createDefaultExpirySelection("STRATEGY_LEG"),
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 0,
      } satisfies KavachSpreadParams;
    case "RATIO_SPREAD_1_1":
      return {
        legs: [createDefaultKavachRatioLeg("CE"), createDefaultKavachRatioLeg("PE")],
        lots: 1,
        quantityMultiplier: 1,
        maxQuantity: 0,
      } satisfies KavachRatioSpreadParams;
  }
}

export function createDefaultKavachTemplate(type: KavachTemplateType = "STRADDLE_BUY"): KavachAdjustmentTemplate {
  switch (type) {
    case "STRADDLE_BUY":
      return { type, params: createDefaultKavachTemplateParams(type) as KavachStraddleBuyParams };
    case "SYNTHETIC_STRANGLE_BUY":
    case "SYNTHETIC_STRANGLE_SELL":
      return { type, params: createDefaultKavachTemplateParams(type) as KavachSyntheticStrangleParams };
    case "BULL_SPREAD":
    case "BEAR_SPREAD":
      return { type, params: createDefaultKavachTemplateParams(type) as KavachSpreadParams };
    case "RATIO_SPREAD_1_1":
      return { type, params: createDefaultKavachTemplateParams(type) as KavachRatioSpreadParams };
  }
}

export function createDefaultKavachDeltaTrigger(): KavachDeltaTrigger {
  return {
    enabled: false,
    upperLimit: null,
    lowerLimit: null,
    restrictedRange: null,
    direction: "ABOVE",
    inclusive: true,
  };
}

export function createDefaultKavachPriceTrigger(): KavachPriceTrigger {
  return {
    enabled: false,
    upperLimit: null,
    lowerLimit: null,
    restrictedRange: null,
    direction: "EITHER",
    inclusive: true,
  };
}

export function createDefaultKavachTrigger(): KavachStageTrigger {
  return {
    combine: "AND",
    delta: createDefaultKavachDeltaTrigger(),
    price: createDefaultKavachPriceTrigger(),
    conditions: null,
  };
}

export function createDefaultKavachDependencies(): KavachStageDependencies {
  return {
    requireExistingPosition: true,
    minAvailableMargin: 0,
    maxOpenPositions: 0,
    maxCeExposure: 0,
    maxPeExposure: 0,
    minAvailableQuantity: 0,
    requireExpiryStrikeValid: true,
    requirePreviousStageCompleted: true,
    requireRmsApproval: true,
    requireNoPendingOrders: true,
    minLoss: 0,
    maxLoss: 0,
  };
}

export function createDefaultKavachOrderConstraints(): KavachOrderConstraints {
  return {
    orderType: "MARKET",
    limitPrice: null,
    maxPrice: null,
    minPrice: null,
    maxSlippagePercent: 0,
    priority: "NORMAL",
  };
}

export function createDefaultKavachAfterCompletion(): KavachRecoveryAfterCompletion {
  const emptyLimit = () => ({ upperLimit: null, lowerLimit: null, restrictedRange: null });
  return { delta: emptyLimit(), price: emptyLimit() };
}

export function createDefaultKavachRecovery(): KavachStageRecovery {
  return {
    afterCompletion: createDefaultKavachAfterCompletion(),
    cooldownSeconds: 0,
    maxConsecutiveAdjustments: 1,
    completionCriteria: "ALL_ORDERS_FILLED",
    recheckTrigger: true,
    recheckAfterSeconds: 0,
    resetConditions: null,
  };
}

export function createDefaultKavachStage(
  index = 1,
  type: KavachTemplateType = "STRADDLE_BUY",
): KavachAdjustmentStage {
  const ordinal = Math.max(1, Math.trunc(index));
  return {
    stageId: `stage-${ordinal}`,
    name: `Stage ${ordinal}`,
    priority: ordinal,
    enabled: true,
    trigger: createDefaultKavachTrigger(),
    template: createDefaultKavachTemplate(type),
    dependencies: createDefaultKavachDependencies(),
    orderConstraints: createDefaultKavachOrderConstraints(),
    recovery: createDefaultKavachRecovery(),
  };
}

/**
 * Disabled-by-default policy: no universal adjustment is ever implied.
 * `stages: []` for a blank plan; monitoring and rules are both disabled.
 */
export function createDefaultAdjustmentPlan(overrides: Partial<KavachAdjustmentPlan> = {}): KavachAdjustmentPlan {
  const baseMonitoring: KavachMonitoringConfig = {
    intervalMs: 1000,
    dataSource: "TALKDELTA",
    portfolioName: null,
  };
  const basePlan: KavachAdjustmentPlan = {
    version: "1.0",
    configVersion: 1,
    underlying: "NIFTY",
    expiryType: "ANY",
    tradingSession: { start: "09:15", end: "15:30" },
    kavachMonitoringEnabled: false,
    adjustmentRulesEnabled: false,
    monitoring: baseMonitoring,
    stages: [],
  };
  return {
    ...basePlan,
    ...overrides,
    version: "1.0",
    monitoring: { ...baseMonitoring, ...(overrides.monitoring ?? {}) },
    tradingSession: { ...basePlan.tradingSession, ...(overrides.tradingSession ?? {}) },
    stages: overrides.stages ?? [],
  };
}

// ============================================================
// Strategy identity helpers
// ============================================================

export interface AdjustmentPlanStrategyLike {
  info?: { name?: string; version?: string };
  market?: {
    indices?: string[];
    stocks?: string[];
    expiry?: string[];
    tradingHours?: { start?: string; end?: string };
  };
  riskPolicy?: RiskManagementPolicy;
}

function validSession(session: { start?: string; end?: string } | undefined): { start: string; end: string } | null {
  if (!session) return null;
  const { start, end } = session;
  if (typeof start !== "string" || typeof end !== "string") return null;
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return null;
  if (start >= end) return null;
  return { start, end };
}

export function deriveAdjustmentPlanIdentity(strategy?: AdjustmentPlanStrategyLike): {
  underlying: string;
  expiryType: KavachExpiryType;
  tradingSession: { start: string; end: string };
} {
  const indices = (strategy?.market?.indices ?? []).filter((v) => typeof v === "string" && v.trim());
  const stocks = (strategy?.market?.stocks ?? []).filter((v) => typeof v === "string" && v.trim());
  const underlying = (indices[0] || stocks[0] || "NIFTY").trim();
  const expiry = Array.from(new Set((strategy?.market?.expiry ?? []).filter((e) =>
    typeof e === "string" && (KAVACH_EXPIRY_TYPES as readonly string[]).includes(e),
  )));
  const expiryType: KavachExpiryType = expiry.length === 1 ? (expiry[0] as KavachExpiryType) : "ANY";
  const tradingSession = validSession(strategy?.market?.tradingHours) ?? { start: "09:15", end: "15:30" };
  return { underlying, expiryType, tradingSession };
}

/**
 * Keep the plan's identity fields aligned with the strategy market
 * (underlying / expiry type / trading session) without destroying valid values.
 */
export function syncAdjustmentPlanIdentity(
  plan: KavachAdjustmentPlan,
  strategy?: AdjustmentPlanStrategyLike,
): KavachAdjustmentPlan {
  if (!strategy) return plan;
  const derived = deriveAdjustmentPlanIdentity(strategy);
  const marketNames = [
    ...(strategy.market?.indices ?? []),
    ...(strategy.market?.stocks ?? []),
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());
  const currentUnderlying = typeof plan.underlying === "string" ? plan.underlying.trim() : "";
  const underlying = currentUnderlying && (marketNames.length === 0 || marketNames.includes(currentUnderlying.toLowerCase()))
    ? currentUnderlying
    : derived.underlying;
  const marketExpiry = (strategy.market?.expiry ?? []).filter((e): e is string =>
    typeof e === "string" && (KAVACH_EXPIRY_TYPES as readonly string[]).includes(e),
  );
  const currentExpiry = plan.expiryType;
  const expiryType: KavachExpiryType = (KAVACH_EXPIRY_TYPES as readonly string[]).includes(String(currentExpiry)) &&
    (currentExpiry === "ANY" || marketExpiry.length === 0 || marketExpiry.includes(currentExpiry))
    ? currentExpiry
    : derived.expiryType;
  const strategySession = validSession(strategy.market?.tradingHours);
  const planSession = plan.tradingSession && TIME_RE.test(plan.tradingSession.start ?? "") && TIME_RE.test(plan.tradingSession.end ?? "") && plan.tradingSession.start < plan.tradingSession.end
    ? { start: plan.tradingSession.start, end: plan.tradingSession.end }
    : null;
  const tradingSession = strategySession ?? planSession ?? derived.tradingSession;
  if (
    underlying === plan.underlying &&
    expiryType === plan.expiryType &&
    tradingSession.start === plan.tradingSession?.start &&
    tradingSession.end === plan.tradingSession?.end
  ) {
    return plan;
  }
  return { ...plan, underlying, expiryType, tradingSession };
}

// ============================================================
// Normalization (legacy / partial persisted rows)
// ============================================================

function asRecord(value: unknown): Record<string, any> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function numOr(value: unknown, fallback: number): number {
  const n = numOrNull(value);
  return n === null ? fallback : n;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function normalizeKavachRestrictedRange(value: unknown): KavachRestrictedRange | null {
  const r = asRecord(value);
  if (!r) return null;
  return { lower: numOrNull(r.lower), upper: numOrNull(r.upper) };
}

function normalizeStrikeSelection(raw: unknown, fallback: KavachStrikeSelection = createDefaultStrikeSelection()): KavachStrikeSelection {
  const r = asRecord(raw);
  if (!r) return fallback;
  return {
    method: oneOf(r.method, KAVACH_STRIKE_METHODS, fallback.method),
    value: numOrNull(r.value),
    delta: numOrNull(r.delta),
    distance: numOrNull(r.distance),
  };
}

function normalizeExpirySelection(raw: unknown, fallback: KavachExpirySelection = createDefaultExpirySelection()): KavachExpirySelection {
  const r = asRecord(raw);
  if (!r) return fallback;
  const expiry = typeof r.expiry === "string" && r.expiry.trim() ? r.expiry.trim() : null;
  return {
    mode: oneOf(r.mode, KAVACH_EXPIRY_MODES, fallback.mode),
    expiry,
  };
}

function normalizeTriggerSide<T extends KavachDeltaTrigger | KavachPriceTrigger>(
  raw: unknown,
  defaultDirection: KavachTriggerDirection,
): T {
  const r = asRecord(raw) ?? {};
  return {
    enabled: boolOr(r.enabled, false),
    upperLimit: numOrNull(r.upperLimit),
    lowerLimit: numOrNull(r.lowerLimit),
    restrictedRange: normalizeKavachRestrictedRange(r.restrictedRange),
    direction: oneOf(r.direction, KAVACH_TRIGGER_DIRECTIONS, defaultDirection),
    inclusive: boolOr(r.inclusive, true),
  } as T;
}

function commonTemplateFields(raw: Record<string, any>) {
  const result: Record<string, unknown> = {
    lots: numOr(raw.lots, 1),
    quantityMultiplier: numOr(raw.quantityMultiplier, 1),
    maxQuantity: numOr(raw.maxQuantity, 0),
  };
  const strikeStep = numOrNull(raw.strikeStep);
  if (strikeStep !== null) result.strikeStep = strikeStep;
  return result;
}

function normalizeTemplateParams(type: KavachTemplateType, raw: Record<string, any>): KavachAdjustmentTemplate["params"] {
  const common = commonTemplateFields(raw);
  switch (type) {
    case "STRADDLE_BUY":
      return {
        strikeSelection: normalizeStrikeSelection(raw.strikeSelection, createDefaultStrikeSelection("ATM")),
        expirySelection: normalizeExpirySelection(raw.expirySelection),
        ...common,
      } as KavachStraddleBuyParams;
    case "SYNTHETIC_STRANGLE_BUY":
    case "SYNTHETIC_STRANGLE_SELL": {
      const params: Record<string, unknown> = {
        callStrikeSelection: normalizeStrikeSelection(raw.callStrikeSelection, createDefaultStrikeSelection("OTM")),
        putStrikeSelection: normalizeStrikeSelection(raw.putStrikeSelection, createDefaultStrikeSelection("OTM")),
        expirySelection: normalizeExpirySelection(raw.expirySelection),
        ...common,
      };
      const callLots = numOrNull(raw.callLots);
      const putLots = numOrNull(raw.putLots);
      if (callLots !== null) params.callLots = callLots;
      if (putLots !== null) params.putLots = putLots;
      return params as unknown as KavachSyntheticStrangleParams;
    }
    case "BULL_SPREAD":
    case "BEAR_SPREAD": {
      const params: Record<string, unknown> = {
        longStrikeSelection: normalizeStrikeSelection(raw.longStrikeSelection, createDefaultStrikeSelection("ATM")),
        shortStrikeSelection: normalizeStrikeSelection(raw.shortStrikeSelection, createDefaultStrikeSelection("OTM")),
        expirySelection: normalizeExpirySelection(raw.expirySelection),
        ...common,
      };
      const shortLots = numOrNull(raw.shortLots);
      if (shortLots !== null) params.shortLots = shortLots;
      return params as unknown as KavachSpreadParams;
    }
    case "RATIO_SPREAD_1_1": {
      const rawLegs = Array.isArray(raw.legs) ? raw.legs : [];
      const templateExpiry = raw.expirySelection !== undefined && raw.expirySelection !== null
        ? normalizeExpirySelection(raw.expirySelection)
        : undefined;
      const legs: KavachRatioSpreadLeg[] = rawLegs
        .filter((leg) => leg && typeof leg === "object" && !Array.isArray(leg))
        .map((leg: Record<string, any>, index: number) => {
          const normalizedLeg: any = {
            side: oneOf(leg.side, ["BUY", "SELL"] as const, "BUY"),
            optionType: oneOf(leg.optionType, ["CE", "PE"] as const, "CE"),
            strikeSelection: normalizeStrikeSelection(leg.strikeSelection, createDefaultStrikeSelection("OTM")),
            ratio: numOr(leg.ratio, 1),
          };
          if (leg.expirySelection !== undefined && leg.expirySelection !== null) {
            normalizedLeg.expirySelection = normalizeExpirySelection(leg.expirySelection);
          } else if (!templateExpiry) {
            normalizedLeg.expirySelection = normalizeExpirySelection(null);
          }
          return normalizedLeg as KavachRatioSpreadLeg;
        });
      return {
        legs: legs.length > 0 ? legs : [createDefaultKavachRatioLeg("CE"), createDefaultKavachRatioLeg("PE")],
        ...(templateExpiry ? { expirySelection: templateExpiry } : {}),
        lots: common.lots,
        quantityMultiplier: common.quantityMultiplier,
        maxQuantity: common.maxQuantity,
        ...(common.strikeStep !== undefined ? { strikeStep: common.strikeStep } : {}),
      } as KavachRatioSpreadParams;
    }
  }
}

export function normalizeKavachTemplate(raw: unknown, fallbackType: KavachTemplateType = "STRADDLE_BUY"): KavachAdjustmentTemplate {
  const r = asRecord(raw);
  const type = oneOf(r?.type, KAVACH_TEMPLATE_TYPES, fallbackType);
  const rawParams = asRecord(r?.params) ?? {};
  return { type, params: normalizeTemplateParams(type, rawParams) } as KavachAdjustmentTemplate;
}

function normalizeDependencies(raw: unknown): KavachStageDependencies {
  const r = asRecord(raw) ?? {};
  const base = createDefaultKavachDependencies();
  return {
    requireExistingPosition: boolOr(r.requireExistingPosition, base.requireExistingPosition),
    minAvailableMargin: numOr(r.minAvailableMargin, base.minAvailableMargin),
    maxOpenPositions: numOr(r.maxOpenPositions, base.maxOpenPositions),
    maxCeExposure: numOr(r.maxCeExposure, base.maxCeExposure),
    maxPeExposure: numOr(r.maxPeExposure, base.maxPeExposure),
    minAvailableQuantity: numOr(r.minAvailableQuantity, base.minAvailableQuantity),
    requireExpiryStrikeValid: boolOr(r.requireExpiryStrikeValid, base.requireExpiryStrikeValid),
    requirePreviousStageCompleted: boolOr(r.requirePreviousStageCompleted, base.requirePreviousStageCompleted),
    requireRmsApproval: boolOr(r.requireRmsApproval, base.requireRmsApproval),
    requireNoPendingOrders: boolOr(r.requireNoPendingOrders, base.requireNoPendingOrders),
    minLoss: numOr(r.minLoss, base.minLoss),
    maxLoss: numOr(r.maxLoss, base.maxLoss),
  };
}

function normalizeOrderConstraints(raw: unknown): KavachOrderConstraints {
  const r = asRecord(raw) ?? {};
  const base = createDefaultKavachOrderConstraints();
  return {
    orderType: oneOf(r.orderType, KAVACH_ORDER_TYPES, base.orderType),
    limitPrice: numOrNull(r.limitPrice),
    maxPrice: numOrNull(r.maxPrice),
    minPrice: numOrNull(r.minPrice),
    maxSlippagePercent: numOr(r.maxSlippagePercent, base.maxSlippagePercent),
    priority: oneOf(r.priority, KAVACH_ORDER_PRIORITIES, base.priority),
  };
}

function normalizeRecoveryLimit(raw: unknown) {
  const r = asRecord(raw) ?? {};
  return {
    upperLimit: numOrNull(r.upperLimit),
    lowerLimit: numOrNull(r.lowerLimit),
    restrictedRange: normalizeKavachRestrictedRange(r.restrictedRange),
  };
}

function normalizeRecovery(raw: unknown): KavachStageRecovery {
  const r = asRecord(raw) ?? {};
  const base = createDefaultKavachRecovery();
  const after = asRecord(r.afterCompletion) ?? {};
  return {
    afterCompletion: {
      delta: normalizeRecoveryLimit(after.delta),
      price: normalizeRecoveryLimit(after.price),
    },
    cooldownSeconds: numOr(r.cooldownSeconds, base.cooldownSeconds),
    maxConsecutiveAdjustments: numOr(r.maxConsecutiveAdjustments, base.maxConsecutiveAdjustments),
    completionCriteria: oneOf(r.completionCriteria, KAVACH_COMPLETION_CRITERIA, base.completionCriteria),
    recheckTrigger: boolOr(r.recheckTrigger, base.recheckTrigger),
    recheckAfterSeconds: numOr(r.recheckAfterSeconds, base.recheckAfterSeconds),
    resetConditions: asRecord(r.resetConditions) ? (r.resetConditions as KavachStageRecovery["resetConditions"]) : null,
  };
}

export function normalizeKavachStage(raw: unknown, index = 0): KavachAdjustmentStage {
  const r = asRecord(raw);
  if (!r) return createDefaultKavachStage(index + 1);
  const triggerRaw = asRecord(r.trigger) ?? {};
  const defaultDirection = "ABOVE" as KavachTriggerDirection;
  return {
    stageId: typeof r.stageId === "string" && r.stageId.trim() ? r.stageId.trim() : `stage-${index + 1}`,
    name: typeof r.name === "string" && r.name.trim() ? r.name : `Stage ${index + 1}`,
    priority: numOr(r.priority, index + 1),
    enabled: boolOr(r.enabled, true),
    trigger: {
      combine: oneOf(triggerRaw.combine, KAVACH_TRIGGER_COMBINES, "AND"),
      delta: normalizeTriggerSide<KavachDeltaTrigger>(triggerRaw.delta, defaultDirection),
      price: normalizeTriggerSide<KavachPriceTrigger>(triggerRaw.price, "EITHER"),
      conditions: asRecord(triggerRaw.conditions) ? (triggerRaw.conditions as KavachStageTrigger["conditions"]) : null,
    },
    template: normalizeKavachTemplate(r.template),
    dependencies: normalizeDependencies(r.dependencies),
    orderConstraints: normalizeOrderConstraints(r.orderConstraints),
    recovery: normalizeRecovery(r.recovery),
  };
}

export function normalizeAdjustmentPlan(
  raw: unknown,
  fallbackInput?: KavachAdjustmentPlan,
  strategy?: AdjustmentPlanStrategyLike,
): KavachAdjustmentPlan {
  const fallback = fallbackInput ?? createDefaultAdjustmentPlan();
  const r = asRecord(raw);
  if (!r) {
    if (fallbackInput) return strategy ? syncAdjustmentPlanIdentity(fallbackInput, strategy) : fallbackInput;
    const derived = createDefaultAdjustmentPlan();
    return strategy ? syncAdjustmentPlanIdentity(derived, strategy) : derived;
  }
  const monitoringRaw = asRecord(r.monitoring) ?? {};
  const sessionRaw = asRecord(r.tradingSession) ?? {};
  const stagesRaw = Array.isArray(r.stages) ? r.stages : fallback.stages;
  const plan: KavachAdjustmentPlan = {
    version: "1.0",
    configVersion: Math.max(1, Math.trunc(numOr(r.configVersion, fallback.configVersion))),
    underlying: typeof r.underlying === "string" && r.underlying.trim() ? r.underlying.trim() : fallback.underlying,
    expiryType: oneOf(r.expiryType, KAVACH_EXPIRY_TYPES, fallback.expiryType),
    tradingSession: {
      start: typeof sessionRaw.start === "string" && sessionRaw.start.trim() ? sessionRaw.start : fallback.tradingSession.start,
      end: typeof sessionRaw.end === "string" && sessionRaw.end.trim() ? sessionRaw.end : fallback.tradingSession.end,
    },
    kavachMonitoringEnabled: boolOr(r.kavachMonitoringEnabled, fallback.kavachMonitoringEnabled),
    adjustmentRulesEnabled: boolOr(r.adjustmentRulesEnabled, fallback.adjustmentRulesEnabled),
    monitoring: {
      intervalMs: numOr(monitoringRaw.intervalMs, fallback.monitoring.intervalMs),
      dataSource: "TALKDELTA",
      portfolioName: typeof monitoringRaw.portfolioName === "string" && monitoringRaw.portfolioName.trim()
        ? monitoringRaw.portfolioName.trim()
        : null,
    },
    stages: stagesRaw.map((stage: unknown, index: number) => normalizeKavachStage(stage, index)),
  };
  if (typeof r.configId === "string") plan.configId = r.configId;
  if (typeof r.configHash === "string") plan.configHash = r.configHash;
  return strategy ? syncAdjustmentPlanIdentity(plan, strategy) : plan;
}

// ============================================================
// Validation (identical rules to the schema doc)
// ============================================================

export interface AdjustmentPlanValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkUnknownKeys(obj: Record<string, any>, allowed: readonly string[], path: string, errors: string[]) {
  const set = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (!set.has(key)) errors.push(`${path}: unknown field '${key}'`);
  }
}

export function isIsoDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateNullableNumber(value: unknown, path: string, errors: string[]) {
  if (value === null || value === undefined) return;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    errors.push(`${path} must be a number or null`);
  }
}

function validateKavachRuleGroup(
  group: unknown,
  path: string,
  errors: string[],
  counter: { count: number },
): void {
  if (!isPlainObject(group)) {
    errors.push(`${path} must be a rule group object`);
    return;
  }
  checkUnknownKeys(group, ["id", "operator", "rules", "enabled", "priority", "label"], path, errors);
  if (typeof group.id !== "string" || !group.id.trim()) {
    errors.push(`${path}: id is required`);
  }
  if (!Array.isArray(group.rules) || group.rules.length === 0) {
    errors.push(`${path} is empty`);
    return;
  }
  if (!["AND", "OR", "NOT"].includes(String(group.operator))) {
    errors.push(`${path}: unsupported group operator '${String(group.operator)}'`);
  }
  group.rules.forEach((rule: unknown, index: number) => {
    const childPath = `${path} rule ${index + 1}`;
    if (isPlainObject(rule) && "rules" in rule && !("field" in rule)) {
      validateKavachRuleGroup(rule, `${path} subgroup ${index + 1}`, errors, counter);
    } else {
      counter.count += 1;
      if (!isPlainObject(rule)) {
        errors.push(`${childPath}: rule must be an object`);
        return;
      }
      checkUnknownKeys(rule, ["id", "field", "operator", "value", "category", "label"], childPath, errors);
      validateRuleLeaf(rule, childPath, errors);
    }
  });
}

function validateRestrictedRange(raw: unknown, path: string, errors: string[]) {
  if (raw === null || raw === undefined) return;
  if (!isPlainObject(raw)) {
    errors.push(`${path} must be an object or null`);
    return;
  }
  checkUnknownKeys(raw, ["lower", "upper"], path, errors);
  validateNullableNumber(raw.lower, `${path}.lower`, errors);
  validateNullableNumber(raw.upper, `${path}.upper`, errors);
  if ((raw.lower === null || raw.lower === undefined) && (raw.upper === null || raw.upper === undefined)) {
    errors.push(`${path} must configure lower and/or upper`);
  }
  if (typeof raw.lower === "number" && typeof raw.upper === "number" && raw.lower > raw.upper) {
    errors.push(`${path}: lower cannot exceed upper`);
  }
}

function validateTriggerSide(raw: unknown, path: string, label: string, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path} must be an object`);
    return;
  }
  checkUnknownKeys(raw, ["enabled", "upperLimit", "lowerLimit", "restrictedRange", "direction", "inclusive"], path, errors);
  if (typeof raw.enabled !== "boolean") errors.push(`${path}.enabled must be a boolean`);
  validateNullableNumber(raw.upperLimit, `${path}.upperLimit`, errors);
  validateNullableNumber(raw.lowerLimit, `${path}.lowerLimit`, errors);
  validateRestrictedRange(raw.restrictedRange, `${path}.restrictedRange`, errors);
  if (!KAVACH_TRIGGER_DIRECTIONS.includes(raw.direction)) {
    errors.push(`${path}.direction must be one of ${KAVACH_TRIGGER_DIRECTIONS.join(", ")}`);
  }
  if (typeof raw.inclusive !== "boolean") errors.push(`${path}.inclusive must be a boolean`);
  if (typeof raw.upperLimit === "number" && typeof raw.lowerLimit === "number" && raw.lowerLimit > raw.upperLimit) {
    errors.push(`${path}: lowerLimit cannot exceed upperLimit`);
  }
  if (raw.enabled === true) {
    const hasUpper = typeof raw.upperLimit === "number";
    const hasLower = typeof raw.lowerLimit === "number";
    const hasThreshold = hasUpper || hasLower || raw.restrictedRange !== null && raw.restrictedRange !== undefined;
    if (!hasThreshold) {
      errors.push(`${path}: enabled ${label} trigger requires at least one of upperLimit, lowerLimit or restrictedRange`);
    }
    if (raw.direction === "ABOVE" && !hasUpper) {
      errors.push(`${path}: ABOVE direction requires upperLimit`);
    }
    if (raw.direction === "BELOW" && !hasLower) {
      errors.push(`${path}: BELOW direction requires lowerLimit`);
    }
  }
}

function validateTrigger(raw: unknown, path: string, stageEnabled: boolean, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path}.trigger must be an object`);
    return;
  }
  checkUnknownKeys(raw, ["combine", "delta", "price", "conditions"], `${path}.trigger`, errors);
  if (!KAVACH_TRIGGER_COMBINES.includes(raw.combine)) {
    errors.push(`${path}.trigger.combine must be AND or OR`);
  }
  validateTriggerSide(raw.delta, `${path}.trigger.delta`, "delta", errors);
  validateTriggerSide(raw.price, `${path}.trigger.price`, "price", errors);
  const hasConditions = raw.conditions !== null && raw.conditions !== undefined;
  if (hasConditions) {
    validateKavachRuleGroup(raw.conditions, `${path}.trigger.conditions`, errors, { count: 0 });
  }
  if (stageEnabled) {
    const deltaEnabled = isPlainObject(raw.delta) && raw.delta.enabled === true;
    const priceEnabled = isPlainObject(raw.price) && raw.price.enabled === true;
    if (!deltaEnabled && !priceEnabled && !hasConditions) {
      errors.push(`${path}.trigger: enabled stage requires at least one enabled trigger source (delta, price or conditions)`);
    }
  }
}

function validateStrikeSelection(raw: unknown, path: string, errors: string[], required: boolean) {
  if (raw === undefined || raw === null) {
    if (required) errors.push(`${path} is required`);
    return;
  }
  if (!isPlainObject(raw)) {
    errors.push(`${path} must be an object`);
    return;
  }
  checkUnknownKeys(raw, ["method", "value", "delta", "distance"], path, errors);
  const method = raw.method;
  if (!KAVACH_STRIKE_METHODS.includes(method)) {
    errors.push(`${path}.method must be one of ${KAVACH_STRIKE_METHODS.join(", ")}`);
  }
  validateNullableNumber(raw.value, `${path}.value`, errors);
  validateNullableNumber(raw.delta, `${path}.delta`, errors);
  validateNullableNumber(raw.distance, `${path}.distance`, errors);
  if (typeof raw.value === "number" && raw.value <= 0) errors.push(`${path}.value must be > 0`);
  if (typeof raw.distance === "number" && raw.distance <= 0) errors.push(`${path}.distance must be > 0`);
  if (typeof raw.delta === "number" && !(Math.abs(raw.delta) > 0 && Math.abs(raw.delta) <= 1)) {
    errors.push(`${path}.delta must satisfy 0 < |delta| <= 1`);
  }
  if (method === "FIXED" && !(typeof raw.value === "number" && raw.value > 0)) {
    errors.push(`${path}: FIXED strike selection requires value > 0`);
  }
  if (method === "DELTA" && !(typeof raw.delta === "number" && Math.abs(raw.delta) > 0 && Math.abs(raw.delta) <= 1)) {
    errors.push(`${path}: DELTA strike selection requires delta with 0 < |delta| <= 1`);
  }
  if (method === "STRIKE_DISTANCE" && !(typeof raw.distance === "number" && raw.distance > 0)) {
    errors.push(`${path}: STRIKE_DISTANCE strike selection requires distance > 0`);
  }
}

function validateExpirySelection(raw: unknown, path: string, errors: string[], required: boolean) {
  if (raw === undefined || raw === null) {
    if (required) errors.push(`${path} is required`);
    return;
  }
  if (!isPlainObject(raw)) {
    errors.push(`${path} must be an object`);
    return;
  }
  checkUnknownKeys(raw, ["mode", "expiry"], path, errors);
  if (!KAVACH_EXPIRY_MODES.includes(raw.mode)) {
    errors.push(`${path}.mode must be one of ${KAVACH_EXPIRY_MODES.join(", ")}`);
  }
  if (raw.mode === "EXPLICIT") {
    if (!isIsoDateString(raw.expiry)) {
      errors.push(`${path}.expiry must be YYYY-MM-DD when mode is EXPLICIT`);
    }
  } else if (raw.expiry !== null && raw.expiry !== undefined && !isIsoDateString(raw.expiry)) {
    errors.push(`${path}.expiry must be null or YYYY-MM-DD`);
  }
}

function validateLots(raw: unknown, path: string, errors: string[], required: boolean) {
  if (raw === undefined || raw === null) {
    if (required) errors.push(`${path} must be an integer >= 1`);
    return;
  }
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1) {
    errors.push(`${path} must be an integer >= 1`);
  }
}

function validateOptionalLots(raw: unknown, path: string, errors: string[]) {
  if (raw === undefined || raw === null) return;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1) {
    errors.push(`${path} must be an integer >= 1`);
  }
}

function validateQuantityMultiplier(raw: unknown, path: string, errors: string[]) {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    errors.push(`${path} must be a number > 0`);
  }
}

function validateMaxQuantity(raw: unknown, path: string, errors: string[]) {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
    errors.push(`${path} must be an integer >= 0`);
  }
}

function validateStrikeStep(raw: unknown, path: string, errors: string[]) {
  if (raw === undefined || raw === null) return;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    errors.push(`${path} must be a number > 0`);
  }
}

function checkMaxQuantity(
  paramsPath: string,
  maxQuantity: unknown,
  effectiveUnits: number | null,
  errors: string[],
) {
  if (typeof maxQuantity !== "number" || !Number.isInteger(maxQuantity) || maxQuantity <= 0) return;
  if (effectiveUnits !== null && Number.isFinite(effectiveUnits) && effectiveUnits > maxQuantity) {
    errors.push(`${paramsPath}: effective quantity ${effectiveUnits} exceeds maxQuantity ${maxQuantity}`);
  }
}

function validateTemplate(raw: unknown, path: string, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path}.template must be an object`);
    return;
  }
  checkUnknownKeys(raw, ["type", "params"], `${path}.template`, errors);
  const type = raw.type as KavachTemplateType;
  if (!KAVACH_TEMPLATE_TYPES.includes(type)) {
    errors.push(`${path}.template.type '${String(raw.type)}' is not a supported template type`);
    return;
  }
  if (!isPlainObject(raw.params)) {
    errors.push(`${path}.template.params must be an object`);
    return;
  }
  const params = raw.params;
  const p = `${path}.template.params`;
  const mult = typeof params.quantityMultiplier === "number" && Number.isFinite(params.quantityMultiplier) && params.quantityMultiplier > 0
    ? params.quantityMultiplier
    : null;
  const lotsValue = typeof params.lots === "number" && Number.isInteger(params.lots) && params.lots >= 1 ? params.lots : null;

  if (type === "STRADDLE_BUY") {
    checkUnknownKeys(params, ["strikeSelection", "expirySelection", "lots", "quantityMultiplier", "maxQuantity", "strikeStep"], p, errors);
    validateStrikeSelection(params.strikeSelection, `${p}.strikeSelection`, errors, true);
    validateExpirySelection(params.expirySelection, `${p}.expirySelection`, errors, true);
    validateLots(params.lots, `${p}.lots`, errors, true);
    validateQuantityMultiplier(params.quantityMultiplier, `${p}.quantityMultiplier`, errors);
    validateMaxQuantity(params.maxQuantity, `${p}.maxQuantity`, errors);
    validateStrikeStep(params.strikeStep, `${p}.strikeStep`, errors);
    const total = lotsValue !== null && mult !== null ? lotsValue * mult : null;
    checkMaxQuantity(p, params.maxQuantity, total, errors);
    return;
  }

  if (type === "SYNTHETIC_STRANGLE_BUY" || type === "SYNTHETIC_STRANGLE_SELL") {
    checkUnknownKeys(
      params,
      ["callStrikeSelection", "putStrikeSelection", "expirySelection", "lots", "callLots", "putLots", "quantityMultiplier", "maxQuantity", "strikeStep"],
      p,
      errors,
    );
    validateStrikeSelection(params.callStrikeSelection, `${p}.callStrikeSelection`, errors, true);
    validateStrikeSelection(params.putStrikeSelection, `${p}.putStrikeSelection`, errors, true);
    validateExpirySelection(params.expirySelection, `${p}.expirySelection`, errors, true);
    validateLots(params.lots, `${p}.lots`, errors, true);
    validateOptionalLots(params.callLots, `${p}.callLots`, errors);
    validateOptionalLots(params.putLots, `${p}.putLots`, errors);
    validateQuantityMultiplier(params.quantityMultiplier, `${p}.quantityMultiplier`, errors);
    validateMaxQuantity(params.maxQuantity, `${p}.maxQuantity`, errors);
    validateStrikeStep(params.strikeStep, `${p}.strikeStep`, errors);
    if (lotsValue !== null && mult !== null) {
      const callLots = typeof params.callLots === "number" && Number.isInteger(params.callLots) && params.callLots >= 1 ? params.callLots : lotsValue;
      const putLots = typeof params.putLots === "number" && Number.isInteger(params.putLots) && params.putLots >= 1 ? params.putLots : lotsValue;
      checkMaxQuantity(p, params.maxQuantity, Math.max(callLots, putLots) * mult, errors);
    }
    return;
  }

  if (type === "BULL_SPREAD" || type === "BEAR_SPREAD") {
    checkUnknownKeys(
      params,
      ["longStrikeSelection", "shortStrikeSelection", "expirySelection", "lots", "shortLots", "quantityMultiplier", "maxQuantity", "strikeStep"],
      p,
      errors,
    );
    validateStrikeSelection(params.longStrikeSelection, `${p}.longStrikeSelection`, errors, true);
    validateStrikeSelection(params.shortStrikeSelection, `${p}.shortStrikeSelection`, errors, true);
    validateExpirySelection(params.expirySelection, `${p}.expirySelection`, errors, true);
    validateLots(params.lots, `${p}.lots`, errors, true);
    validateOptionalLots(params.shortLots, `${p}.shortLots`, errors);
    validateQuantityMultiplier(params.quantityMultiplier, `${p}.quantityMultiplier`, errors);
    validateMaxQuantity(params.maxQuantity, `${p}.maxQuantity`, errors);
    validateStrikeStep(params.strikeStep, `${p}.strikeStep`, errors);
    if (
      typeof params.shortLots === "number" && Number.isInteger(params.shortLots) &&
      typeof params.lots === "number" && Number.isInteger(params.lots) &&
      params.shortLots > params.lots
    ) {
      errors.push(`${p}.shortLots cannot exceed lots`);
    }
    if (lotsValue !== null && mult !== null) {
      checkMaxQuantity(p, params.maxQuantity, lotsValue * mult, errors);
    }
    return;
  }

  if (type === "RATIO_SPREAD_1_1") {
    checkUnknownKeys(params, ["legs", "expirySelection", "lots", "quantityMultiplier", "maxQuantity", "strikeStep"], p, errors);
    const hasTemplateExpiry = params.expirySelection !== undefined && params.expirySelection !== null;
    if (hasTemplateExpiry) {
      validateExpirySelection(params.expirySelection, `${p}.expirySelection`, errors, true);
    }
    let maxRatio: number | null = null;
    if (!Array.isArray(params.legs) || params.legs.length < KAVACH_MIN_RATIO_LEGS || params.legs.length > KAVACH_MAX_RATIO_LEGS) {
      errors.push(`${p}.legs must contain between ${KAVACH_MIN_RATIO_LEGS} and ${KAVACH_MAX_RATIO_LEGS} legs`);
    } else {
      let firstRatio: number | null = null;
      let ratioMismatch = false;
      let ratiosValid = true;
      params.legs.forEach((leg: unknown, index: number) => {
        const lp = `${p}.legs[${index}]`;
        if (!isPlainObject(leg)) {
          errors.push(`${lp} must be an object`);
          ratiosValid = false;
          return;
        }
        checkUnknownKeys(leg, ["side", "optionType", "strikeSelection", "expirySelection", "ratio"], lp, errors);
        if (leg.side !== "BUY" && leg.side !== "SELL") errors.push(`${lp}.side must be BUY or SELL`);
        if (leg.optionType !== "CE" && leg.optionType !== "PE") errors.push(`${lp}.optionType must be CE or PE`);
        validateStrikeSelection(leg.strikeSelection, `${lp}.strikeSelection`, errors, true);
        if (leg.expirySelection !== undefined && leg.expirySelection !== null) {
          validateExpirySelection(leg.expirySelection, `${lp}.expirySelection`, errors, true);
        } else if (!hasTemplateExpiry) {
          errors.push(`${lp}.expirySelection is required (or provide template-level expirySelection)`);
        }
        if (typeof leg.ratio !== "number" || !Number.isInteger(leg.ratio) || leg.ratio < 1) {
          errors.push(`${lp}.ratio must be an integer >= 1`);
          ratiosValid = false;
        } else {
          if (firstRatio === null) firstRatio = leg.ratio;
          else if (leg.ratio !== firstRatio) ratioMismatch = true;
          maxRatio = maxRatio === null ? leg.ratio : Math.max(maxRatio, leg.ratio);
        }
      });
      if (ratioMismatch) errors.push(`${p}.legs: all leg ratios must be equal for RATIO_SPREAD_1_1`);
      if (!ratiosValid) maxRatio = null;
    }
    validateLots(params.lots, `${p}.lots`, errors, true);
    validateQuantityMultiplier(params.quantityMultiplier, `${p}.quantityMultiplier`, errors);
    validateMaxQuantity(params.maxQuantity, `${p}.maxQuantity`, errors);
    validateStrikeStep(params.strikeStep, `${p}.strikeStep`, errors);
    if (lotsValue !== null && mult !== null && maxRatio !== null) {
      checkMaxQuantity(p, params.maxQuantity, lotsValue * maxRatio * mult, errors);
    }
  }
}

function validateDependencies(raw: unknown, path: string, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path}.dependencies must be an object`);
    return;
  }
  const boolFields = [
    "requireExistingPosition",
    "requireExpiryStrikeValid",
    "requirePreviousStageCompleted",
    "requireRmsApproval",
    "requireNoPendingOrders",
  ] as const;
  const numFields = [
    "minAvailableMargin",
    "maxOpenPositions",
    "maxCeExposure",
    "maxPeExposure",
    "minAvailableQuantity",
    "minLoss",
    "maxLoss",
  ] as const;
  const p = `${path}.dependencies`;
  checkUnknownKeys(raw, [...boolFields, ...numFields], p, errors);
  for (const field of boolFields) {
    if (typeof raw[field] !== "boolean") errors.push(`${p}.${field} must be a boolean`);
  }
  for (const field of numFields) {
    const value = raw[field];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      errors.push(`${p}.${field} must be a non-negative number`);
    }
  }
  if (typeof raw.maxOpenPositions === "number" && Number.isFinite(raw.maxOpenPositions) && !Number.isInteger(raw.maxOpenPositions)) {
    errors.push(`${p}.maxOpenPositions must be an integer`);
  }
  if (
    typeof raw.minLoss === "number" && typeof raw.maxLoss === "number" &&
    Number.isFinite(raw.minLoss) && Number.isFinite(raw.maxLoss) &&
    raw.maxLoss > 0 && raw.minLoss > raw.maxLoss
  ) {
    errors.push(`${p}: minLoss cannot exceed maxLoss`);
  }
}

function validateOrderConstraints(raw: unknown, path: string, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path}.orderConstraints must be an object`);
    return;
  }
  const p = `${path}.orderConstraints`;
  checkUnknownKeys(raw, ["orderType", "limitPrice", "maxPrice", "minPrice", "maxSlippagePercent", "priority"], p, errors);
  if (!KAVACH_ORDER_TYPES.includes(raw.orderType)) errors.push(`${p}.orderType must be MARKET or LIMIT`);
  validateNullableNumber(raw.limitPrice, `${p}.limitPrice`, errors);
  validateNullableNumber(raw.maxPrice, `${p}.maxPrice`, errors);
  validateNullableNumber(raw.minPrice, `${p}.minPrice`, errors);
  for (const field of ["limitPrice", "maxPrice", "minPrice"] as const) {
    if (typeof raw[field] === "number" && raw[field] <= 0) errors.push(`${p}.${field} must be > 0`);
  }
  if (typeof raw.maxSlippagePercent !== "number" || !Number.isFinite(raw.maxSlippagePercent) || raw.maxSlippagePercent < 0) {
    errors.push(`${p}.maxSlippagePercent must be a non-negative number`);
  }
  if (!KAVACH_ORDER_PRIORITIES.includes(raw.priority)) errors.push(`${p}.priority must be NORMAL or HIGH`);
  if (raw.orderType === "LIMIT" && !(typeof raw.limitPrice === "number" && raw.limitPrice > 0)) {
    errors.push(`${p}: LIMIT order requires limitPrice > 0`);
  }
  if (
    typeof raw.minPrice === "number" && typeof raw.maxPrice === "number" &&
    Number.isFinite(raw.minPrice) && Number.isFinite(raw.maxPrice) && raw.minPrice > raw.maxPrice
  ) {
    errors.push(`${p}: minPrice cannot exceed maxPrice`);
  }
}

function validateRecoveryLimit(raw: unknown, path: string, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path} must be an object`);
    return;
  }
  checkUnknownKeys(raw, ["upperLimit", "lowerLimit", "restrictedRange"], path, errors);
  validateNullableNumber(raw.upperLimit, `${path}.upperLimit`, errors);
  validateNullableNumber(raw.lowerLimit, `${path}.lowerLimit`, errors);
  validateRestrictedRange(raw.restrictedRange, `${path}.restrictedRange`, errors);
  if (
    typeof raw.upperLimit === "number" && typeof raw.lowerLimit === "number" &&
    raw.lowerLimit > raw.upperLimit
  ) {
    errors.push(`${path}: lowerLimit cannot exceed upperLimit`);
  }
}

function validateRecovery(raw: unknown, path: string, errors: string[]) {
  if (!isPlainObject(raw)) {
    errors.push(`${path}.recovery must be an object`);
    return;
  }
  const p = `${path}.recovery`;
  checkUnknownKeys(
    raw,
    ["afterCompletion", "cooldownSeconds", "maxConsecutiveAdjustments", "completionCriteria", "recheckTrigger", "recheckAfterSeconds", "resetConditions"],
    p,
    errors,
  );
  if (!isPlainObject(raw.afterCompletion)) {
    errors.push(`${p}.afterCompletion must be an object`);
  } else {
    checkUnknownKeys(raw.afterCompletion, ["delta", "price"], `${p}.afterCompletion`, errors);
    validateRecoveryLimit(raw.afterCompletion.delta, `${p}.afterCompletion.delta`, errors);
    validateRecoveryLimit(raw.afterCompletion.price, `${p}.afterCompletion.price`, errors);
  }
  if (typeof raw.cooldownSeconds !== "number" || !Number.isFinite(raw.cooldownSeconds) || raw.cooldownSeconds < 0) {
    errors.push(`${p}.cooldownSeconds must be a non-negative number`);
  }
  if (typeof raw.maxConsecutiveAdjustments !== "number" || !Number.isInteger(raw.maxConsecutiveAdjustments) || raw.maxConsecutiveAdjustments < 0) {
    errors.push(`${p}.maxConsecutiveAdjustments must be an integer >= 0`);
  }
  if (!KAVACH_COMPLETION_CRITERIA.includes(raw.completionCriteria)) {
    errors.push(`${p}.completionCriteria must be ALL_ORDERS_FILLED or ANY_FILL`);
  }
  if (typeof raw.recheckTrigger !== "boolean") errors.push(`${p}.recheckTrigger must be a boolean`);
  if (typeof raw.recheckAfterSeconds !== "number" || !Number.isFinite(raw.recheckAfterSeconds) || raw.recheckAfterSeconds < 0) {
    errors.push(`${p}.recheckAfterSeconds must be a non-negative number`);
  }
  if (raw.resetConditions !== null && raw.resetConditions !== undefined) {
    validateKavachRuleGroup(raw.resetConditions, `${p}.resetConditions`, errors, { count: 0 });
  }
}

export interface ValidateAdjustmentPlanOptions {
  /** When false, unknown top-level fields are ignored (defaults to strict). */
  strict?: boolean;
}

/**
 * Validate a Kavach Adjustment Plan against the canonical v1.0 schema and the
 * strategy's riskPolicy consistency rules. Missing/undefined plan is optional
 * and therefore valid (additive optional object on the canonical envelope).
 */
export function validateAdjustmentPlan(
  plan: KavachAdjustmentPlan | null | undefined,
  strategy?: AdjustmentPlanStrategyLike | null,
  riskPolicy?: RiskManagementPolicy | null,
  options: ValidateAdjustmentPlanOptions = {},
): AdjustmentPlanValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (plan === null || plan === undefined) return { valid: true, errors, warnings };
  if (!isPlainObject(plan)) {
    return { valid: false, errors: ["adjustmentPlan must be an object"], warnings };
  }
  const p = plan as unknown as Record<string, any>;
  const strict = options.strict !== false;
  if (strict) {
    checkUnknownKeys(
      p,
      [
        "version", "configVersion", "underlying", "expiryType", "tradingSession",
        "kavachMonitoringEnabled", "adjustmentRulesEnabled", "monitoring", "stages",
        "configId", "configHash",
      ],
      "adjustmentPlan",
      errors,
    );
  }

  if (p.version !== KAVACH_PLAN_VERSION) {
    errors.push(`adjustmentPlan.version must be "${KAVACH_PLAN_VERSION}"`);
  }
  if (typeof p.configVersion !== "number" || !Number.isInteger(p.configVersion) || p.configVersion < 1) {
    errors.push("adjustmentPlan.configVersion must be an integer >= 1");
  }

  const underlyingValid = typeof p.underlying === "string" && p.underlying.trim().length > 0;
  if (!underlyingValid) {
    errors.push("adjustmentPlan.underlying is required");
  } else if (strategy?.market) {
    const marketNames = [
      ...(strategy.market.indices ?? []),
      ...(strategy.market.stocks ?? []),
    ]
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .map((v) => v.trim().toLowerCase());
    if (marketNames.length > 0 && !marketNames.includes(p.underlying.trim().toLowerCase())) {
      errors.push(`adjustmentPlan.underlying '${p.underlying}' must match the strategy market (${marketNames.join(", ")})`);
    }
  }

  if (!KAVACH_EXPIRY_TYPES.includes(p.expiryType)) {
    errors.push(`adjustmentPlan.expiryType must be one of ${KAVACH_EXPIRY_TYPES.join(", ")}`);
  }

  if (!isPlainObject(p.tradingSession)) {
    errors.push("adjustmentPlan.tradingSession must be an object");
  } else {
    checkUnknownKeys(p.tradingSession, ["start", "end"], "adjustmentPlan.tradingSession", errors);
    const { start, end } = p.tradingSession;
    if (typeof start !== "string" || !TIME_RE.test(start)) {
      errors.push("adjustmentPlan.tradingSession.start must use HH:MM (24-hour)");
    }
    if (typeof end !== "string" || !TIME_RE.test(end)) {
      errors.push("adjustmentPlan.tradingSession.end must use HH:MM (24-hour)");
    }
    if (typeof start === "string" && typeof end === "string" && TIME_RE.test(start) && TIME_RE.test(end) && start >= end) {
      errors.push("adjustmentPlan.tradingSession start must be before end");
    }
  }

  if (typeof p.kavachMonitoringEnabled !== "boolean") {
    errors.push("adjustmentPlan.kavachMonitoringEnabled must be a boolean");
  }
  if (typeof p.adjustmentRulesEnabled !== "boolean") {
    errors.push("adjustmentPlan.adjustmentRulesEnabled must be a boolean");
  }

  if (!isPlainObject(p.monitoring)) {
    errors.push("adjustmentPlan.monitoring must be an object");
  } else {
    const m = p.monitoring;
    checkUnknownKeys(m, ["intervalMs", "dataSource", "portfolioName"], "adjustmentPlan.monitoring", errors);
    if (typeof m.intervalMs !== "number" || !Number.isFinite(m.intervalMs) || m.intervalMs < 100) {
      errors.push("adjustmentPlan.monitoring.intervalMs must be a number >= 100");
    }
    if (m.dataSource !== "TALKDELTA") {
      errors.push("adjustmentPlan.monitoring.dataSource must be TALKDELTA");
    }
    if (m.portfolioName !== null && m.portfolioName !== undefined) {
      if (typeof m.portfolioName !== "string" || !m.portfolioName.trim()) {
        errors.push("adjustmentPlan.monitoring.portfolioName must be null or a non-empty string");
      }
    } else if (m.portfolioName === undefined) {
      errors.push("adjustmentPlan.monitoring.portfolioName must be null or a non-empty string");
    }
  }

  const stages = Array.isArray(p.stages) ? p.stages : null;
  if (!stages) {
    errors.push("adjustmentPlan.stages must be an array");
  } else {
    const seenIds = new Map<string, number>();
    const seenPriorities = new Map<number, number>();
    stages.forEach((stage: unknown, index: number) => {
      const path = `Stage ${index + 1}`;
      if (!isPlainObject(stage)) {
        errors.push(`${path} must be an object`);
        return;
      }
      if (strict) {
        checkUnknownKeys(
          stage,
          ["stageId", "name", "priority", "enabled", "trigger", "template", "dependencies", "orderConstraints", "recovery"],
          path,
          errors,
        );
      }
      if (typeof stage.stageId !== "string" || !stage.stageId.trim()) {
        errors.push(`${path}: stageId is required`);
      } else {
        seenIds.set(stage.stageId, (seenIds.get(stage.stageId) ?? 0) + 1);
        if (seenIds.get(stage.stageId) === 2) errors.push(`Duplicate stageId '${stage.stageId}'`);
      }
      if (typeof stage.name !== "string" || !stage.name.trim()) {
        errors.push(`${path}: name is required`);
      }
      if (typeof stage.priority !== "number" || !Number.isInteger(stage.priority) || stage.priority < 1) {
        errors.push(`${path}: priority must be a positive integer >= 1`);
      } else {
        seenPriorities.set(stage.priority, (seenPriorities.get(stage.priority) ?? 0) + 1);
        if (seenPriorities.get(stage.priority) === 2) errors.push(`Duplicate stage priority ${stage.priority}`);
      }
      if (typeof stage.enabled !== "boolean") {
        errors.push(`${path}: enabled must be a boolean`);
      }
      validateTrigger(stage.trigger, path, stage.enabled === true, errors);
      if (stage.template === undefined || stage.template === null) {
        if (stage.enabled === true) errors.push(`${path}.template is required`);
      } else {
        validateTemplate(stage.template, path, errors);
      }
      validateDependencies(stage.dependencies, path, errors);
      validateOrderConstraints(stage.orderConstraints, path, errors);
      validateRecovery(stage.recovery, path, errors);
    });
  }

  const rulesEnabled = p.adjustmentRulesEnabled === true;
  const resolvedPolicy = riskPolicy ?? strategy?.riskPolicy ?? null;
  if (stages) {
    const enabledStages = stages.filter((stage: unknown): stage is Record<string, any> =>
      isPlainObject(stage) && stage.enabled === true,
    );
    if (rulesEnabled) {
      if (enabledStages.length === 0) {
        errors.push("adjustmentRulesEnabled is true but no stage is enabled");
      }
      if (!resolvedPolicy || !resolvedPolicy.adjustment) {
        errors.push("adjustmentRulesEnabled is true but riskPolicy is missing");
      } else {
        const adj = resolvedPolicy.adjustment;
        if (adj.enabled !== true) {
          errors.push("adjustmentRulesEnabled is true but riskPolicy.adjustment.enabled is false");
        }
        const permitted = (Array.isArray(adj.permittedAdjustmentTypes) ? adj.permittedAdjustmentTypes : [])
          .map((type) => String(type).trim().toUpperCase())
          .filter(Boolean);
        for (const stage of enabledStages) {
          const templateType = isPlainObject(stage.template) ? stage.template.type : undefined;
          if (typeof templateType === "string" && KAVACH_TEMPLATE_TYPES.includes(templateType as KavachTemplateType)) {
            if (!permitted.includes(templateType.toUpperCase())) {
              const stageLabel = typeof stage.name === "string" && stage.name.trim() ? stage.name : String(stage.stageId ?? "stage");
              errors.push(
                `Stage '${stageLabel}' template type '${templateType}' is not permitted by riskPolicy.adjustment.permittedAdjustmentTypes`,
              );
            }
          }
        }
        if (!(Number.isInteger(adj.maxAdjustmentCount) && adj.maxAdjustmentCount >= 1)) {
          errors.push("adjustmentRulesEnabled is true but riskPolicy.adjustment.maxAdjustmentCount must be at least 1");
        }
      }
      if (p.kavachMonitoringEnabled !== true) {
        warnings.push("Adjustment rules are enabled while Kavach monitoring is disabled; enabled stages will not trigger");
      }
    } else {
      for (const stage of enabledStages) {
        const label = typeof stage.name === "string" && stage.name.trim()
          ? stage.name
          : typeof stage.stageId === "string" && stage.stageId.trim()
            ? stage.stageId
            : "stage";
        errors.push(`Stage '${label}' is enabled but adjustmentPlan.adjustmentRulesEnabled is false`);
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Convenience helper used by the builder UI: returns true when the plan passes
 * validation with the given strategy/riskPolicy.
 */
export function isAdjustmentPlanValid(
  plan: KavachAdjustmentPlan | null | undefined,
  strategy?: AdjustmentPlanStrategyLike | null,
  riskPolicy?: RiskManagementPolicy | null,
): boolean {
  return validateAdjustmentPlan(plan, strategy, riskPolicy).valid;
}

/** Summary label for a stage template used by previews and docs. */
export function describeKavachTemplate(template: KavachAdjustmentTemplate | null | undefined): string {
  if (!template) return "No template";
  return KAVACH_TEMPLATE_LABELS[template.type] ?? String((template as any).type);
}

/** Human-readable trigger summary for a stage (preview/docs). */
export function describeKavachTrigger(trigger: KavachStageTrigger | null | undefined): string {
  if (!trigger) return "No trigger";
  const parts: string[] = [];
  if (trigger.delta?.enabled) {
    const bounds: string[] = [];
    if (trigger.delta.lowerLimit !== null && trigger.delta.lowerLimit !== undefined) bounds.push(`lower ${trigger.delta.lowerLimit}`);
    if (trigger.delta.upperLimit !== null && trigger.delta.upperLimit !== undefined) bounds.push(`upper ${trigger.delta.upperLimit}`);
    parts.push(`Delta ${trigger.delta.direction}${trigger.delta.inclusive ? " (inclusive)" : " (strict)"}${bounds.length ? ` [${bounds.join(", ")}]` : ""}`);
  }
  if (trigger.price?.enabled) {
    const bounds: string[] = [];
    if (trigger.price.lowerLimit !== null && trigger.price.lowerLimit !== undefined) bounds.push(`lower ${trigger.price.lowerLimit}`);
    if (trigger.price.upperLimit !== null && trigger.price.upperLimit !== undefined) bounds.push(`upper ${trigger.price.upperLimit}`);
    parts.push(`Price ${trigger.price.direction}${trigger.price.inclusive ? " (inclusive)" : " (strict)"}${bounds.length ? ` [${bounds.join(", ")}]` : ""}`);
  }
  if (trigger.conditions) parts.push("Conditions rule group");
  if (parts.length === 0) return "No trigger sources enabled";
  return parts.join(` ${trigger.combine} `);
}
