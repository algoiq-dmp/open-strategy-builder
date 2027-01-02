import type {
  EntryCategory,
  EntryRules,
  ExitConfig,
  ExitType,
  KavachAdjustmentPlan,
  OptionLeg,
  RiskManagementPolicy,
  RuleGroup,
  RuleNode,
  StopLossConfig,
  Strategy,
  StrikeConfig,
  StrikeType,
} from "@/types";
import { createDefaultRiskPolicy, createDefaultStrategy } from "@/lib/strategy-defaults";
import {
  createDefaultAdjustmentPlan,
  deriveAdjustmentPlanIdentity,
  normalizeAdjustmentPlan,
} from "@/lib/kavach-adjustment";

/**
 * Payload accepted by the backend `CreateStrategyDto` / `UpdateStrategyDto`.
 *
 * The builder keeps a nested domain model (`info`, `market`, `strike`, …) while
 * the API stores flat columns plus JSON blobs. This adapter is the single
 * place that translates between the two, and it deliberately strips
 * read-only fields (`id`, `createdAt`, `updatedAt`, numeric `version`) because
 * the global ValidationPipe runs with `forbidNonWhitelisted: true`.
 */
export interface StrategyPayload {
  name: string;
  description?: string;
  family?: string;
  owner?: string;
  riskProfile?: string;
  objective?: string;
  notes?: string;
  tags?: string[];
  marketSelection?: Record<string, unknown>;
  eligibility?: unknown[];
  entryRules?: Record<string, unknown>;
  strikeConfig?: Record<string, unknown>;
  hedgeConfig?: Record<string, unknown>;
  positionSizing?: Record<string, unknown>;
  adjustments?: unknown[];
  stopLossConfig?: Record<string, unknown>;
  riskPolicy?: Record<string, unknown>;
  riskGovernance?: Record<string, unknown>;
  adjustmentPlan?: Record<string, unknown>;
  exitConfig?: Record<string, unknown>;
  portfolioRules?: Record<string, unknown>;
  journalConfig?: Record<string, unknown>;
  legRelationship?: Record<string, unknown>;
  widthConfig?: Record<string, unknown>;
  packagePath?: string;
  packageVersion?: number;
  status?: string;
  legs?: Record<string, unknown>[];
}

/**
 * Server-managed leg fields that must not be sent. The leg `id` IS sent: it is
 * the stable client-generated UUID that targeting fields (`targetLegIds`,
 * `primaryLegId`, `referenceLegId`) point at, so preserving it across save and
 * reload keeps cross-leg references valid (BUG-04 fix).
 */
const READ_ONLY_LEG_FIELDS = ["strategyId", "createdAt", "updatedAt", "_meta"] as const;

function stripMeta<T extends Record<string, unknown>>(value: T): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...value };
  for (const field of READ_ONLY_LEG_FIELDS) delete payload[field];
  for (const key of Object.keys(payload)) {
    if (key.startsWith("_")) delete payload[key];
  }
  return payload;
}

function toLegPayload(leg: OptionLeg): Record<string, unknown> {
  return stripMeta(leg as unknown as Record<string, unknown>);
}

export function toStrategyPayload(strategy: Strategy, options: { includeStatus?: boolean } = {}): StrategyPayload {
  const payload: StrategyPayload = {
    name: strategy.info.name,
    description: strategy.info.description,
    family: strategy.info.family,
    owner: strategy.info.owner || undefined,
    riskProfile: strategy.info.riskProfile,
    objective: strategy.info.objective || undefined,
    notes: strategy.info.notes || undefined,
    tags: strategy.tags ?? strategy.info.tags ?? [],
    marketSelection: strategy.market as unknown as Record<string, unknown>,
    eligibility: strategy.eligibility,
    entryRules: strategy.entryRules as unknown as Record<string, unknown>,
    strikeConfig: strategy.strike as unknown as Record<string, unknown>,
    hedgeConfig: strategy.hedge as unknown as Record<string, unknown>,
    positionSizing: strategy.position as unknown as Record<string, unknown>,
    adjustments: strategy.adjustments.map((adjustment) =>
      stripMeta(adjustment as unknown as Record<string, unknown>),
    ),
    stopLossConfig: strategy.stopLoss as unknown as Record<string, unknown>,
    ...(strategy.riskPolicy ? { riskPolicy: strategy.riskPolicy as unknown as Record<string, unknown> } : {}),
    ...(strategy.riskGovernance ? { riskGovernance: strategy.riskGovernance as unknown as Record<string, unknown> } : {}),
    ...(strategy.adjustmentPlan
      ? (() => {
          // configId/configHash are computed by the backend exporter and are
          // never authored by the client; strip stale values before sending.
          const normalized = normalizeAdjustmentPlan(strategy.adjustmentPlan, undefined, strategy);
          const { configId: _configId, configHash: _configHash, ...cleanPlan } = normalized;
          return { adjustmentPlan: cleanPlan as unknown as Record<string, unknown> };
        })()
      : {}),
    exitConfig: strategy.exit as unknown as Record<string, unknown>,
    portfolioRules: strategy.portfolio as unknown as Record<string, unknown>,
    journalConfig: strategy.journal as unknown as Record<string, unknown>,
    legRelationship: strategy.legRelationship as unknown as Record<string, unknown>,
    widthConfig: strategy.widthConfig as unknown as Record<string, unknown>,
    legs: strategy.legs.map(toLegPayload),
  };

  if (options.includeStatus) payload.status = strategy.status;
  if (strategy.packagePath) payload.packagePath = strategy.packagePath;
  if (typeof strategy.packageVersion === "number") payload.packageVersion = strategy.packageVersion;

  return payload;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

// ---------------------------------------------------------------------------
// Legacy row compatibility
//
// Older seeded rows (e.g. demo-short-straddle) stored a pre-canonical shape:
// flat `{ rules: [{ field: "IV", operator: "ABOVE" }] }` entry rules, a
// `strikeConfig.method` key, obsolete stop/exit type names and legacy risk
// profile aliases. Normalise those shapes on load so the builder can open and
// validate them without crashing — the canonical values are what get saved.
// ---------------------------------------------------------------------------

const LEGACY_RISK_PROFILE_ALIASES: Record<string, Strategy["info"]["riskProfile"]> = {
  MODERATE: "MEDIUM",
  CONSERVATIVE: "LOW",
  AGGRESSIVE: "HIGH",
};

const LEGACY_RULE_FIELDS: Record<string, { category: EntryCategory; field: string }> = {
  IV: { category: "VOLATILITY", field: "iv" },
  IV_PERCENTILE: { category: "PREMIUM", field: "iv_percentile" },
  HV: { category: "VOLATILITY", field: "hv" },
  ATR: { category: "VOLATILITY", field: "atr" },
  RSI: { category: "INDICATOR", field: "rsi" },
  EMA: { category: "INDICATOR", field: "ema" },
  SMA: { category: "INDICATOR", field: "sma" },
  MACD: { category: "INDICATOR", field: "macd" },
  PRICE: { category: "PRICE", field: "price" },
  SPOT: { category: "PRICE", field: "price" },
  LTP: { category: "PRICE", field: "price" },
  DAYS_TO_EXPIRY: { category: "TIME", field: "days_to_expiry" },
  DTE: { category: "TIME", field: "days_to_expiry" },
  TIME: { category: "TIME", field: "time" },
};

const LEGACY_RULE_OPERATORS: Record<string, string> = {
  ABOVE: ">",
  BELOW: "<",
  ABOVE_EQUAL: ">=",
  BELOW_EQUAL: "<=",
  GREATER_THAN: ">",
  LESS_THAN: "<",
  EQUALS: "==",
  EQUAL: "==",
  NOT_EQUAL: "!=",
};

function normalizeLegacyRule(item: unknown, id: string, index: number): RuleNode | null {
  const record = asRecord(item);
  if (!record) return null;
  const rawField = String(record.field ?? "").trim().toUpperCase().replace(/\s+/g, "_");
  const mapped = LEGACY_RULE_FIELDS[rawField];
  if (!mapped) return null;
  let operator = String(record.operator ?? "").trim().toUpperCase();
  operator = LEGACY_RULE_OPERATORS[operator] ?? operator;
  let value = record.value;
  if (operator === "BETWEEN" && typeof value === "string" && value.includes(",")) {
    value = value.split(",").map((part) => part.trim()).join("|");
  }
  const label =
    typeof record.label === "string" && record.label.trim()
      ? record.label
      : `${mapped.field} ${operator} ${String(value ?? "")}`.trim();
  return {
    id: typeof record.id === "string" && record.id.trim() ? record.id : `${id}-legacy-r${index + 1}`,
    category: mapped.category,
    field: mapped.field,
    operator,
    value: value as RuleNode["value"],
    label,
  };
}

function normalizeEntryRules(raw: Record<string, unknown> | null, fallback: EntryRules, strategyId: string): EntryRules {
  if (!raw) return fallback;
  if (Array.isArray(raw.groups)) {
    return { ...fallback, ...raw, groups: raw.groups } as EntryRules;
  }
  if (Array.isArray(raw.rules)) {
    const converted = raw.rules
      .map((item, index) => normalizeLegacyRule(item, strategyId, index))
      .filter((rule): rule is RuleNode => rule !== null);
    const groups =
      converted.length > 0
        ? [
            {
              id: `${strategyId}-legacy-entry-root`,
              operator: "AND" as const,
              rules: converted,
              enabled: true,
              priority: 1,
              label: "Entry conditions (migrated)",
            },
          ]
        : fallback.groups;
    const maxRules = typeof raw.maxRules === "number" ? raw.maxRules : fallback.maxRules;
    return { groups, maxRules };
  }
  return { ...fallback, ...raw } as EntryRules;
}

function normalizeStrike(raw: Record<string, unknown> | null, fallback: StrikeConfig): StrikeConfig {
  if (!raw) return fallback;
  const { method, ...rest } = raw;
  const typeCandidate =
    typeof rest.type === "string" && rest.type.trim()
      ? rest.type
      : typeof method === "string" && method.trim()
        ? method
        : fallback.type;
  return { ...fallback, ...rest, type: typeCandidate as StrikeType };
}

const LEGACY_STOP_TYPES: Record<string, StopLossConfig["type"]> = {
  PERCENTAGE: "COMBINED_PREMIUM",
  FIXED: "COMBINED_PREMIUM",
  FIXED_POINTS: "COMBINED_PREMIUM",
  TARGET: "COMBINED_PREMIUM",
};

function normalizeStopLoss(raw: Record<string, unknown> | null, fallback: StopLossConfig): StopLossConfig {
  if (!raw) return fallback;
  const { unit, ...rest } = raw;
  const rawType = typeof rest.type === "string" ? rest.type.trim().toUpperCase() : "";
  const type = (LEGACY_STOP_TYPES[rawType] ?? rest.type ?? fallback.type) as StopLossConfig["type"];
  const numericValue = Number(rest.value);
  const value = Number.isFinite(numericValue) ? numericValue : fallback.value;
  const enabled = typeof rest.enabled === "boolean" ? rest.enabled : value > 0;
  const initialStop =
    typeof rest.initialStop === "number" && Number.isFinite(rest.initialStop)
      ? rest.initialStop
      : rest.initialStop === 0 && value === 0
        ? 0
        : value;
  const emergencyStop =
    typeof rest.emergencyStop === "number" && Number.isFinite(rest.emergencyStop)
      ? rest.emergencyStop
      : value > 0
        ? Math.round(value * 1.5)
        : fallback.emergencyStop;
  return { ...fallback, ...rest, type, value, enabled, initialStop, emergencyStop } as StopLossConfig;
}

function normalizeExit(raw: Record<string, unknown> | null, fallback: ExitConfig): ExitConfig {
  if (!raw) return fallback;
  const { unit, ...rest } = raw;
  let rawType = typeof rest.type === "string" ? rest.type.trim().toUpperCase() : "";
  if (rawType === "TARGET") {
    rawType =
      typeof unit === "string" && unit.trim().toUpperCase() === "PERCENT"
        ? "TARGET_PERCENT"
        : "TARGET_POINTS";
  }
  const type = (rawType || fallback.type) as ExitType;
  const numericValue = Number(rest.value);
  const value = Number.isFinite(numericValue) ? numericValue : fallback.value;
  const enabled = typeof rest.enabled === "boolean" ? rest.enabled : value > 0;
  return { ...fallback, ...rest, type, value, enabled } as ExitConfig;
}

function finiteOrDefault(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function asRuleGroupOrNull(value: unknown): RuleGroup | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as RuleGroup) : null;
}

export function normalizeRiskPolicy(raw: Record<string, unknown> | null, fallback: RiskManagementPolicy): RiskManagementPolicy {
  const base = fallback ?? createDefaultRiskPolicy();
  if (!raw) return base;
  const stopRaw = asRecord(raw.stopLoss) ?? {};
  const adjRaw = asRecord(raw.adjustment) ?? {};
  const rangeRaw = asRecord(adjRaw.permittedLossRange) ?? {};
  const afterRaw = asRecord(adjRaw.maxExposureAfterAdjustment) ?? {};
  const failure = String(stopRaw.exitFailurePolicy ?? base.stopLoss.exitFailurePolicy).toUpperCase();
  const safeExit = String(stopRaw.safeExitPolicy ?? base.stopLoss.safeExitPolicy).toUpperCase();
  const permittedTypes = Array.isArray(adjRaw.permittedAdjustmentTypes)
    ? adjRaw.permittedAdjustmentTypes.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
    : base.adjustment.permittedAdjustmentTypes;

  return {
    version: "1.0",
    stopLoss: {
      enabled: typeof stopRaw.enabled === "boolean" ? stopRaw.enabled : base.stopLoss.enabled,
      maxLossAmount: finiteOrDefault(stopRaw.maxLossAmount, base.stopLoss.maxLossAmount),
      maxLossPercent: finiteOrDefault(stopRaw.maxLossPercent, base.stopLoss.maxLossPercent),
      pnlThreshold: finiteOrDefault(stopRaw.pnlThreshold, base.stopLoss.pnlThreshold),
      triggerConditions: asRuleGroupOrNull(stopRaw.triggerConditions),
      priority: "FINAL",
      exitAllPositions: true,
      requireExitConfirmation:
        typeof stopRaw.requireExitConfirmation === "boolean" ? stopRaw.requireExitConfirmation : base.stopLoss.requireExitConfirmation,
      exitConfirmationTimeoutSeconds: Math.max(
        0,
        Math.round(finiteOrDefault(stopRaw.exitConfirmationTimeoutSeconds, base.stopLoss.exitConfirmationTimeoutSeconds)),
      ),
      exitFailurePolicy: (["RETRY_RECONCILE", "MANUAL_INTERVENTION", "FAIL_CLOSED"].includes(failure)
        ? failure
        : base.stopLoss.exitFailurePolicy) as RiskManagementPolicy["stopLoss"]["exitFailurePolicy"],
      safeExitPolicy: (["CANCEL_PENDING_ADJUSTMENT_ORDERS", "WAIT_AND_RECONCILE"].includes(safeExit)
        ? safeExit
        : base.stopLoss.safeExitPolicy) as RiskManagementPolicy["stopLoss"]["safeExitPolicy"],
    },
    adjustment: {
      enabled: typeof adjRaw.enabled === "boolean" ? adjRaw.enabled : base.adjustment.enabled,
      permittedAdjustmentTypes: permittedTypes,
      activationConditions: asRuleGroupOrNull(adjRaw.activationConditions),
      prohibitedConditions: asRuleGroupOrNull(adjRaw.prohibitedConditions),
      adjustmentLossThreshold: finiteOrDefault(adjRaw.adjustmentLossThreshold, base.adjustment.adjustmentLossThreshold),
      permittedLossRange: {
        minLoss: finiteOrDefault(rangeRaw.minLoss, base.adjustment.permittedLossRange.minLoss),
        maxLoss: finiteOrDefault(rangeRaw.maxLoss, base.adjustment.permittedLossRange.maxLoss),
      },
      maxAdjustmentCount: Math.max(0, Math.round(finiteOrDefault(adjRaw.maxAdjustmentCount, base.adjustment.maxAdjustmentCount))),
      deltaAdjustmentThreshold: finiteOrDefault(adjRaw.deltaAdjustmentThreshold, base.adjustment.deltaAdjustmentThreshold),
      maxDeltaExposure: finiteOrDefault(adjRaw.maxDeltaExposure, base.adjustment.maxDeltaExposure),
      maxExposureAfterAdjustment: {
        maxDeltaExposure: finiteOrDefault(afterRaw.maxDeltaExposure, base.adjustment.maxExposureAfterAdjustment.maxDeltaExposure),
        maxNotional: finiteOrDefault(afterRaw.maxNotional, base.adjustment.maxExposureAfterAdjustment.maxNotional),
      },
      postAdjustmentRiskValidation:
        typeof adjRaw.postAdjustmentRiskValidation === "boolean"
          ? adjRaw.postAdjustmentRiskValidation
          : base.adjustment.postAdjustmentRiskValidation,
    },
  };
}

/**
 * Convert an API row (`/strategies/:id`) into the builder's nested model.
 *
 * Every section falls back to the blank defaults so a legacy or partially
 * populated row can still be opened and edited instead of crashing a step.
 */
function parseVersionNumber(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.trunc(raw);
  if (typeof raw === "string") {
    const match = raw.trim().match(/^v?(\d+)/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > 0) return Math.trunc(n);
    }
  }
  return fallback;
}

export function toDomainStrategy(row: Record<string, any>): Strategy {
  const base = createDefaultStrategy();
  const info = row ?? {};
  const strategyId = info.id ?? base.id;
  const rawRiskProfile = info.riskProfile ?? base.info.riskProfile;
  const riskProfile =
    (LEGACY_RISK_PROFILE_ALIASES[String(rawRiskProfile)] ?? rawRiskProfile) as Strategy["info"]["riskProfile"];
  const infoVersion =
    typeof info.version === "string" && info.version.trim()
      ? info.version
      : typeof info.version === "number" && Number.isFinite(info.version)
        ? String(info.version)
        : base.info.version;
  const version = parseVersionNumber(info.version, base.version);
  const market = { ...base.market, ...(asRecord(info.marketSelection) ?? {}) } as Strategy["market"];
  const riskPolicy = normalizeRiskPolicy(
    asRecord(info.riskPolicy) ?? asRecord(asRecord(info.stopLossConfig)?.riskPolicy),
    base.riskPolicy ?? createDefaultRiskPolicy(),
  );
  const planFallback = createDefaultAdjustmentPlan(deriveAdjustmentPlanIdentity({ market }));
  const adjustmentPlan: KavachAdjustmentPlan = normalizeAdjustmentPlan(
    asRecord(info.adjustmentPlan) ?? asRecord(asRecord(info.stopLossConfig)?.adjustmentPlan),
    planFallback,
    { market },
  );

  return {
    ...base,
    id: strategyId,
    info: {
      ...base.info,
      name: info.name ?? base.info.name,
      description: info.description ?? base.info.description,
      family: info.family ?? base.info.family,
      version: infoVersion,
      owner: info.owner ?? base.info.owner,
      tags: Array.isArray(info.tags) ? info.tags : base.info.tags,
      riskProfile,
      objective: info.objective ?? base.info.objective,
      notes: info.notes ?? base.info.notes,
    },
    market,
    eligibility: Array.isArray(info.eligibility) ? info.eligibility : base.eligibility,
    legs: Array.isArray(info.legs) ? info.legs.map(toDomainLeg) : base.legs,
    entryRules: normalizeEntryRules(asRecord(info.entryRules), base.entryRules, strategyId),
    strike: normalizeStrike(asRecord(info.strikeConfig), base.strike),
    hedge: { ...base.hedge, ...(asRecord(info.hedgeConfig) ?? {}) },
    position: { ...base.position, ...(asRecord(info.positionSizing) ?? {}) },
    adjustments: Array.isArray(info.adjustments) ? info.adjustments : base.adjustments,
    stopLoss: normalizeStopLoss(asRecord(info.stopLossConfig), base.stopLoss),
    riskPolicy,
    riskGovernance: asRecord(info.riskGovernance)
      ? (info.riskGovernance as unknown as Strategy["riskGovernance"])
      : undefined,
    riskGovernanceStatus: typeof info.riskGovernanceStatus === "string" ? info.riskGovernanceStatus : undefined,
    riskConfigId: typeof info.riskConfigId === "string" ? info.riskConfigId : null,
    riskConfigVersion: typeof info.riskConfigVersion === "number" ? info.riskConfigVersion : undefined,
    riskGovernanceReport: asRecord(info.riskGovernanceReport)
      ? (info.riskGovernanceReport as unknown as Strategy["riskGovernanceReport"])
      : null,
    kuberAlphaRiskValidation: asRecord(info.kuberAlphaRiskValidation)
      ? (info.kuberAlphaRiskValidation as Record<string, unknown>)
      : null,
    kuberAlphaRiskValidatedAt:
      typeof info.kuberAlphaRiskValidatedAt === "string" ? info.kuberAlphaRiskValidatedAt : null,
    adjustmentPlan,
    exit: normalizeExit(asRecord(info.exitConfig), base.exit),
    portfolio: { ...base.portfolio, ...(asRecord(info.portfolioRules) ?? {}) },
    journal: { ...base.journal, ...(asRecord(info.journalConfig) ?? {}) },
    legRelationship: { ...base.legRelationship, ...(asRecord(info.legRelationship) ?? {}) },
    widthConfig: { ...base.widthConfig, ...(asRecord(info.widthConfig) ?? {}) },
    status: info.status ?? base.status,
    createdAt: info.createdAt ?? base.createdAt,
    updatedAt: info.updatedAt ?? base.updatedAt,
    version,
    tags: Array.isArray(info.tags) ? info.tags : base.tags,
    packagePath: info.packagePath ?? base.packagePath,
    packageVersion: info.packageVersion ?? base.packageVersion,
  };
}

function toDomainLeg(leg: Record<string, any>, index: number): OptionLeg {
  const clean = leg && typeof leg === "object" && !Array.isArray(leg) ? leg : {};
  return {
    id: clean.id ?? `leg-${index + 1}`,
    legNumber: clean.legNumber ?? index + 1,
    action: clean.action ?? "BUY",
    side: clean.side ?? "CE",
    strikeMethod: clean.strikeMethod ?? "ATM",
    strikeDistance: clean.strikeDistance ?? 0,
    expiry: clean.expiry ?? "WEEKLY",
    quantity: clean.quantity ?? 1,
    lotRatio: clean.lotRatio ?? 1,
    hedgeEnabled: clean.hedgeEnabled ?? false,
    adjustmentAllowed: clean.adjustmentAllowed ?? true,
    independentStop: clean.independentStop ?? false,
    independentExit: clean.independentExit ?? false,
    enabled: clean.enabled ?? true,
    delta: clean.delta ?? undefined,
    premium: clean.premium ?? undefined,
    probability: clean.probability ?? undefined,
    expectedMove: clean.expectedMove ?? undefined,
    aiEnabled: clean.aiEnabled ?? undefined,
    fixedPrice: clean.fixedPrice ?? undefined,
    targetCredit: clean.targetCredit ?? undefined,
    exitType: clean.exitType ?? undefined,
    exitValue: clean.exitValue ?? undefined,
    exitPercentage: clean.exitPercentage ?? undefined,
    timeExit: clean.timeExit ?? undefined,
    stopType: clean.stopType ?? undefined,
    stopValue: clean.stopValue ?? undefined,
    emergencyStop: clean.emergencyStop ?? undefined,
    trailingStop: clean.trailingStop ?? undefined,
  };
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function deepMergeDefaults<T>(defaults: T, override: unknown): T {
  if (Array.isArray(defaults)) {
    return (Array.isArray(override) ? override : defaults) as T;
  }
  if (isPlainObject(defaults)) {
    const source = isPlainObject(override) ? override : {};
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(defaults)) {
      result[key] = deepMergeDefaults((defaults as Record<string, unknown>)[key], source[key]);
    }
    for (const key of Object.keys(source)) {
      if (!(key in result) && source[key] !== undefined) result[key] = source[key];
    }
    return result as T;
  }
  return (override === undefined || override === null ? defaults : override) as T;
}

/**
 * Normalize a builder-domain strategy (for example an older persisted draft or
 * a partially-loaded row) by deep-merging it over the current defaults. Arrays
 * and explicit primitive values are preserved; missing nested fields, legacy
 * risk profiles and partial risk policies are repaired.
 */
export function normalizeDomainStrategy(raw: unknown): Strategy {
  const base = createDefaultStrategy();
  if (!isPlainObject(raw)) return base;

  // API row shape (flat columns + JSON blobs) -> domain first.
  if (!isPlainObject(raw.info)) {
    if ("name" in raw || "marketSelection" in raw || "strikeConfig" in raw) {
      return toDomainStrategy(raw);
    }
    return base;
  }

  const merged = deepMergeDefaults(base, raw) as Strategy;
  const rawRiskProfile = merged.info?.riskProfile;
  merged.info = {
    ...merged.info,
    riskProfile:
      (LEGACY_RISK_PROFILE_ALIASES[String(rawRiskProfile)] ?? rawRiskProfile) as Strategy["info"]["riskProfile"],
    tags: Array.isArray(merged.info?.tags) ? merged.info.tags : base.info.tags,
    version: typeof merged.info?.version === "string" && merged.info.version.trim()
      ? merged.info.version
      : typeof (merged.info as any)?.version === "number"
        ? String((merged.info as any).version)
        : base.info.version,
  };
  merged.version = parseVersionNumber(
    typeof raw.version === "number" ? raw.version : merged.info.version,
    base.version,
  );
  merged.tags = Array.isArray(merged.tags) ? merged.tags : base.tags;
  merged.legs = (Array.isArray(merged.legs) ? merged.legs : []).map(toDomainLeg);
  merged.eligibility = Array.isArray(merged.eligibility) ? merged.eligibility : [];
  merged.adjustments = Array.isArray(merged.adjustments) ? merged.adjustments : [];
  merged.entryRules = {
    ...base.entryRules,
    ...(isPlainObject(merged.entryRules) ? merged.entryRules : {}),
    groups: Array.isArray((merged.entryRules as any)?.groups) ? (merged.entryRules as any).groups : [],
  };
  merged.riskPolicy = normalizeRiskPolicy(
    isPlainObject(merged.riskPolicy) ? (merged.riskPolicy as unknown as Record<string, unknown>) : null,
    base.riskPolicy ?? createDefaultRiskPolicy(),
  );
  merged.market = {
    ...base.market,
    ...(isPlainObject(merged.market) ? merged.market : {}),
    indices: Array.isArray(merged.market?.indices) ? merged.market.indices : base.market.indices,
    stocks: Array.isArray(merged.market?.stocks) ? merged.market.stocks : base.market.stocks,
    expiry: Array.isArray(merged.market?.expiry) ? merged.market.expiry : base.market.expiry,
    customSessions: Array.isArray(merged.market?.customSessions)
      ? merged.market.customSessions
      : base.market.customSessions,
    tradingHours: {
      ...base.market.tradingHours,
      ...(isPlainObject(merged.market?.tradingHours) ? merged.market.tradingHours : {}),
    },
  };
  merged.journal = {
    ...base.journal,
    ...(isPlainObject(merged.journal) ? merged.journal : {}),
    customFields: Array.isArray(merged.journal?.customFields)
      ? merged.journal.customFields
      : base.journal.customFields,
  };
  const rawAdjustmentPlan = isPlainObject((raw as Record<string, unknown>).adjustmentPlan)
    ? ((raw as Record<string, unknown>).adjustmentPlan as Record<string, unknown>)
    : null;
  merged.adjustmentPlan = normalizeAdjustmentPlan(
    rawAdjustmentPlan,
    createDefaultAdjustmentPlan(deriveAdjustmentPlanIdentity({ market: merged.market })),
    { market: merged.market },
  );
  merged.legRelationship = {
    ...base.legRelationship,
    ...(isPlainObject(merged.legRelationship) ? merged.legRelationship : {}),
    targetLegIds: Array.isArray(merged.legRelationship?.targetLegIds)
      ? merged.legRelationship.targetLegIds
      : base.legRelationship.targetLegIds,
  };
  merged.widthConfig = {
    ...base.widthConfig,
    ...(isPlainObject(merged.widthConfig) ? merged.widthConfig : {}),
  };
  merged.strike = {
    ...base.strike,
    ...(isPlainObject(merged.strike) ? merged.strike : {}),
    targetLegIds: Array.isArray(merged.strike?.targetLegIds)
      ? merged.strike.targetLegIds
      : base.strike.targetLegIds,
    parameters: isPlainObject(merged.strike?.parameters) ? merged.strike.parameters : base.strike.parameters,
  };
  merged.hedge = {
    ...base.hedge,
    ...(isPlainObject(merged.hedge) ? merged.hedge : {}),
    targetLegIds: Array.isArray(merged.hedge?.targetLegIds)
      ? merged.hedge.targetLegIds
      : base.hedge.targetLegIds,
    rehedgeRules: Array.isArray(merged.hedge?.rehedgeRules)
      ? merged.hedge.rehedgeRules
      : base.hedge.rehedgeRules,
    parameters: isPlainObject(merged.hedge?.parameters) ? merged.hedge.parameters : base.hedge.parameters,
  };
  merged.exit = {
    ...base.exit,
    ...(isPlainObject(merged.exit) ? merged.exit : {}),
    targetLegIds: Array.isArray(merged.exit?.targetLegIds)
      ? merged.exit.targetLegIds
      : base.exit.targetLegIds,
    partialExit: Array.isArray(merged.exit?.partialExit)
      ? merged.exit.partialExit
      : base.exit.partialExit,
    parameters: isPlainObject(merged.exit?.parameters) ? merged.exit.parameters : base.exit.parameters,
  };
  merged.stopLoss = {
    ...base.stopLoss,
    ...(isPlainObject(merged.stopLoss) ? merged.stopLoss : {}),
    conditionalStop: {
      ...base.stopLoss.conditionalStop,
      ...(isPlainObject(merged.stopLoss?.conditionalStop) ? merged.stopLoss.conditionalStop : {}),
      rules: Array.isArray((merged.stopLoss?.conditionalStop as any)?.rules)
        ? (merged.stopLoss?.conditionalStop as any).rules
        : base.stopLoss.conditionalStop.rules,
    },
    parameters: isPlainObject(merged.stopLoss?.parameters)
      ? merged.stopLoss.parameters
      : base.stopLoss.parameters,
  };
  merged.portfolio = {
    ...base.portfolio,
    ...(isPlainObject(merged.portfolio) ? merged.portfolio : {}),
    strategyDisableRules: {
      ...base.portfolio.strategyDisableRules,
      ...(isPlainObject(merged.portfolio?.strategyDisableRules) ? merged.portfolio.strategyDisableRules : {}),
      rules: Array.isArray((merged.portfolio?.strategyDisableRules as any)?.rules)
        ? (merged.portfolio?.strategyDisableRules as any).rules
        : base.portfolio.strategyDisableRules.rules,
    },
  };
  merged.status = merged.status || base.status;
  merged.createdAt = merged.createdAt || base.createdAt;
  merged.updatedAt = merged.updatedAt || base.updatedAt;
  return merged;
}
