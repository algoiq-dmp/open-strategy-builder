import type {
  SafetyCalibrationComponent,
  SafetyCalibrationResult,
  SafetyConfigData,
} from './strategy-testing.types';

function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function posInt(value: unknown, fallback: number): number {
  const n = Math.floor(num(value, fallback));
  return n > 0 ? n : fallback;
}

function nonNegInt(value: unknown, fallback: number): number {
  const n = Math.floor(num(value, fallback));
  return n >= 0 ? n : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function asTime(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) return value.trim();
  return fallback;
}

/**
 * Derives an individual safety configuration from the strategy's own
 * configuration. Values are conservative starting points; the operator can
 * edit them per strategy via PUT /strategy-testing/strategies/:id/safety-config.
 */
export function deriveDefaultSafetyConfig(
  strategy: Record<string, any>,
  legs: Array<Record<string, any>>,
  strategyId?: string,
): SafetyConfigData {
  const positionSizing = (strategy?.positionSizing ?? {}) as Record<string, any>;
  const portfolio = (strategy?.portfolioRules ?? {}) as Record<string, any>;
  const riskPolicy = (strategy?.riskPolicy ?? {}) as Record<string, any>;
  const stopLoss = (strategy?.stopLossConfig ?? {}) as Record<string, any>;
  const marketSelection = (strategy?.marketSelection ?? {}) as Record<string, any>;
  const tradingHours = (marketSelection?.tradingHours ?? {}) as Record<string, any>;
  const reentry = (strategy?.reentryConditions ?? strategy?.reentry ?? {}) as Record<string, any>;

  const enabledLegs = (legs ?? []).filter((l) => l?.enabled !== false);
  const enabledLegCount = Math.max(1, enabledLegs.length);
  const totalLegLots = Math.max(
    1,
    enabledLegs.reduce((sum, l) => sum + Math.max(1, posInt(l?.quantity, 1)), 0),
  );
  const maxOpenPositions = posInt(
    portfolio.maxPositions ?? positionSizing.maxPosition ?? strategy?.positionSizing?.maxPositions,
    1,
  );
  const maxEntries = posInt(
    reentry?.maxReentry != null ? num(reentry.maxReentry, 0) + 1 : undefined,
    Math.max(1, maxOpenPositions),
  );
  const maxLots = posInt(positionSizing.maxLots ?? positionSizing.maxPosition, 1);
  const sizingUnit = String(positionSizing.unit || 'LOTS').trim().toUpperCase();
  const perSignalLots = sizingUnit === 'LOTS' ? posInt(positionSizing.value, 1) : 1;
  // Maximum permitted order quantity is capacity across all enabled legs:
  // max lots x total leg lots (x per-signal lots only for LOTS-sized strategies).
  // Non-LOTS sizing values are capital/risk/margin percentages, not lot counts.
  const maxQuantity = Math.max(1, maxLots * totalLegLots * perSignalLots);
  const maxLossAmount = Math.abs(
    num(
      riskPolicy?.stopLoss?.maxLossAmount ??
        riskPolicy?.stopLoss?.maxLoss ??
        stopLoss?.initialStop ??
        stopLoss?.value ??
        portfolio?.maxLoss ??
        stopLoss?.maxLoss,
      0,
    ),
  );
  // Cover one entry and one exit order per leg for every permitted entry cycle.
  const maxOrdersPerDay = clamp(maxEntries * enabledLegCount * 2, 2, 50);
  // Sprint 3 conservative safety baseline: use the strict control profile for all
  // risk tiers (120s cooldown, no automatic retries, breaker at 2, 5s stale-data
  // bound, max 2 orders/min). Relaxing any value requires operator review.
  const tierControls = {
    cooldownSeconds: 120,
    maxRetries: 0,
    circuitBreakerThreshold: 2,
    maxDataAgeSeconds: 5,
    frequency: 2,
  };
  const entryStart = asTime(tradingHours?.start, '09:20');
  const rawEntryEnd = asTime(tradingHours?.end, '15:00');
  const exitDeadline = asTime(marketSelection?.exitDeadline ?? portfolio?.exitDeadline, '15:15');
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  // Entries must stop at least 15 minutes before the mandatory exit deadline.
  const exitMin = toMin(exitDeadline);
  const rawEndMin = toMin(rawEntryEnd);
  let entryEnd = rawEntryEnd;
  if (rawEndMin >= exitMin) entryEnd = fromMin(Math.max(toMin(entryStart) + 1, exitMin - 15));
  if (toMin(entryEnd) > exitMin) entryEnd = exitDeadline;

  return {
    strategyId,
    maxOpenPositions,
    maxEntries,
    maxOrdersPerDay,
    maxQuantity,
    maxLossAmount,
    maxRetries: tierControls.maxRetries,
    cooldownSeconds: tierControls.cooldownSeconds,
    entryWindowStart: entryStart,
    entryWindowEnd: entryEnd,
    exitDeadline,
    reentryRule: {
      enabled: reentry?.enabled === true || maxEntries > 1,
      maxReentries: Math.max(0, maxEntries - 1),
      requiresCooldown: true,
    },
    duplicateProtection: true,
    maxDataAgeSeconds: tierControls.maxDataAgeSeconds,
    maxOrderFrequencyPerMinute: Math.max(1, Math.min(tierControls.frequency, maxOrdersPerDay)),
    circuitBreakerThreshold: tierControls.circuitBreakerThreshold,
    emergencyStopped: false,
  };
}

export type SafetyRiskTier = 'HIGH' | 'MEDIUM' | 'LOW';

export function riskTierFor(riskProfile: unknown): SafetyRiskTier {
  const normalized = String(riskProfile ?? '').trim().toUpperCase();
  if (normalized === 'HIGH') return 'HIGH';
  if (normalized === 'MEDIUM') return 'MEDIUM';
  return 'LOW';
}

function expectedStrategyCapacity(strategy: Record<string, any>, legs: Array<Record<string, any>>): {
  enabledLegCount: number;
  totalLegLots: number;
  maxLots: number;
  expectedMaxQuantity: number;
  requiredOrderQuantity: number;
  requiredOrdersPerCycle: number;
} {
  const pos = (strategy?.positionSizing ?? {}) as Record<string, any>;
  const portfolio = (strategy?.portfolioRules ?? {}) as Record<string, any>;
  const enabledLegs = (legs ?? []).filter((l) => l?.enabled !== false);
  const enabledLegCount = Math.max(1, enabledLegs.length);
  const totalLegLots = Math.max(
    1,
    enabledLegs.reduce((sum, l) => sum + Math.max(1, posInt(l?.quantity, 1)), 0),
  );
  const maxLots = posInt(pos.maxLots ?? pos.maxPosition, 1);
  const unit = String(pos.unit || 'LOTS').trim().toUpperCase();
  const perSignalLots = unit === 'LOTS' ? posInt(pos.value, 1) : 1;
  const expectedMaxQuantity = Math.max(1, maxLots * totalLegLots * perSignalLots);
  const sizing = Math.max(1, Math.floor(Number(pos.value) || 1));
  const requiredOrderQuantity = Math.max(1, Math.min(totalLegLots, sizing));
  const maxPositions = posInt(portfolio.maxPositions ?? pos.maxPosition, 1);
  const maxEntries = posInt(
    strategy?.reentryConditions?.maxReentry != null
      ? num(strategy.reentryConditions.maxReentry, 0) + 1
      : undefined,
    Math.max(1, maxPositions),
  );
  return {
    enabledLegCount,
    totalLegLots,
    maxLots,
    expectedMaxQuantity,
    requiredOrderQuantity,
    requiredOrdersPerCycle: maxEntries * enabledLegCount * 2,
  };
}

/**
 * Risk-aware individual safety calibration score (0-100, mapped to 0-15
 * readiness safety points). Advisory only: it distinguishes strategies by
 * actual safety configuration content while all release gates remain
 * fail-closed.
 *
 * Weights: protective controls 10, risk-budget headroom 35, control strength 35,
 * quantity calibration 10, order capacity 10.
 */
export function computeSafetyCalibration(
  strategy: Record<string, any>,
  legs: Array<Record<string, any>>,
  safety: SafetyConfigData,
  opts: { loopPreventionPassed?: boolean; openCriticalBugs?: number; emergencyStopped?: boolean } = {},
): SafetyCalibrationResult {
  const portfolio = (strategy?.portfolioRules ?? {}) as Record<string, any>;
  const capacity = expectedStrategyCapacity(strategy, legs);
  const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

  const protectiveOk =
    opts.loopPreventionPassed === true &&
    (opts.openCriticalBugs ?? 0) === 0 &&
    opts.emergencyStopped !== true &&
    safety.duplicateProtection === true &&
    !safety.emergencyStopped;
  const protectivePercent = protectiveOk ? 100 : 0;

  const maxCapital = Math.abs(num(portfolio.maxCapital, 0));
  const maxLoss = Math.abs(num(safety.maxLossAmount, 0));
  const riskPctOfCapital = maxCapital > 0 && maxLoss > 0 ? (maxLoss / maxCapital) * 100 : null;
  // Full headroom at <= 0.10% of capital, zero at >= 1.00% of capital.
  const riskBudgetPercent =
    riskPctOfCapital == null ? 0 : clamp01(1 - (riskPctOfCapital - 0.1) / 0.9) * 100;

  const cooldownScore = clamp01(num(safety.cooldownSeconds, 0) / 120);
  const retriesScore = safety.maxRetries <= 0 ? 1 : safety.maxRetries === 1 ? 0.6 : 0.2;
  const breakerScore =
    safety.circuitBreakerThreshold <= 2 ? 1 : safety.circuitBreakerThreshold <= 3 ? 0.7 : safety.circuitBreakerThreshold <= 4 ? 0.4 : 0.2;
  const dataAgeScore =
    safety.maxDataAgeSeconds <= 5 ? 1 : safety.maxDataAgeSeconds <= 10 ? 0.6 : safety.maxDataAgeSeconds <= 15 ? 0.4 : 0.2;
  const frequencyScore =
    safety.maxOrderFrequencyPerMinute <= 2
      ? 1
      : safety.maxOrderFrequencyPerMinute <= 3
        ? 0.75
        : safety.maxOrderFrequencyPerMinute <= 4
          ? 0.5
          : safety.maxOrderFrequencyPerMinute <= 5
            ? 0.3
            : 0.2;
  const controlStrengthPercent =
    ((cooldownScore + retriesScore + breakerScore + dataAgeScore + frequencyScore) / 5) * 100;

  let quantityCalibrationPercent = 0;
  if (safety.maxQuantity >= capacity.requiredOrderQuantity) {
    if (safety.maxQuantity === capacity.expectedMaxQuantity) quantityCalibrationPercent = 100;
    else if (safety.maxQuantity <= Math.ceil(capacity.expectedMaxQuantity * 1.25)) quantityCalibrationPercent = 70;
    else if (safety.maxQuantity <= capacity.expectedMaxQuantity * 2) quantityCalibrationPercent = 40;
    else quantityCalibrationPercent = 20;
  }

  const orderCapacityPercent =
    safety.maxOrdersPerDay >= capacity.requiredOrdersPerCycle
      ? 100
      : safety.maxOrdersPerDay >= Math.ceil(capacity.requiredOrdersPerCycle / 2)
        ? 60
        : safety.maxOrdersPerDay >= 1
          ? 20
          : 0;

  const definitions: Array<{
    key: SafetyCalibrationComponent['key'];
    label: string;
    weight: number;
    percent: number;
  }> = [
    { key: 'protectiveControls', label: 'Protective controls and loop prevention', weight: 10, percent: protectivePercent },
    { key: 'riskBudget', label: 'Risk-budget headroom vs portfolio capital', weight: 35, percent: riskBudgetPercent },
    { key: 'controlStrength', label: 'Risk-scaled control strictness', weight: 35, percent: controlStrengthPercent },
    { key: 'quantityCalibration', label: 'Quantity cap calibrated to strategy capacity', weight: 10, percent: quantityCalibrationPercent },
    { key: 'orderCapacity', label: 'Daily order cap covers entry + exit legs', weight: 10, percent: orderCapacityPercent },
  ];
  const breakdown = definitions.map((d) => ({
    ...d,
    percent: Math.round(d.percent * 10) / 10,
    earned: Math.round(((d.percent / 100) * d.weight) * 100) / 100,
  }));
  const score = Math.round(breakdown.reduce((sum, b) => sum + b.earned, 0) * 10) / 10;
  return {
    score,
    points: Math.max(0, Math.min(15, Math.round((score / 100) * 15))),
    breakdown,
  };
}

export function normalizeSafetyConfig(
  raw: Partial<SafetyConfigData> | Record<string, any> | null | undefined,
  fallback: SafetyConfigData,
  strategyId?: string,
): SafetyConfigData {
  const input = (raw ?? {}) as Record<string, any>;
  // Explicit invalid values from API callers are preserved as-is so
  // validateSafetyConfig rejects them instead of silently coercing to defaults.
  const providedPos = (value: unknown, fb: number): number =>
    value === undefined ? fb : Math.floor(Number(value));
  const providedNonNeg = (value: unknown, fb: number): number =>
    value === undefined ? fb : Math.floor(Number(value));
  return {
    strategyId: strategyId ?? fallback.strategyId,
    maxOpenPositions: providedPos(input.maxOpenPositions, fallback.maxOpenPositions),
    maxEntries: providedPos(input.maxEntries, fallback.maxEntries),
    maxOrdersPerDay: providedPos(input.maxOrdersPerDay, fallback.maxOrdersPerDay),
    maxQuantity: providedPos(input.maxQuantity, fallback.maxQuantity),
    maxLossAmount: input.maxLossAmount === undefined ? fallback.maxLossAmount : Math.abs(Number(input.maxLossAmount)),
    maxRetries: providedNonNeg(input.maxRetries, fallback.maxRetries),
    cooldownSeconds: providedNonNeg(input.cooldownSeconds, fallback.cooldownSeconds),
    entryWindowStart: asTime(input.entryWindowStart ?? fallback.entryWindowStart, fallback.entryWindowStart),
    entryWindowEnd: asTime(input.entryWindowEnd ?? fallback.entryWindowEnd, fallback.entryWindowEnd),
    exitDeadline: asTime(input.exitDeadline ?? fallback.exitDeadline, fallback.exitDeadline),
    reentryRule:
      input.reentryRule !== undefined
        ? (input.reentryRule && typeof input.reentryRule === 'object' && !Array.isArray(input.reentryRule)
            ? input.reentryRule
            : null)
        : fallback.reentryRule,
    duplicateProtection:
      typeof input.duplicateProtection === 'boolean' ? input.duplicateProtection : fallback.duplicateProtection,
    maxDataAgeSeconds: providedPos(input.maxDataAgeSeconds, fallback.maxDataAgeSeconds),
    maxOrderFrequencyPerMinute: providedPos(
      input.maxOrderFrequencyPerMinute,
      fallback.maxOrderFrequencyPerMinute,
    ),
    circuitBreakerThreshold: providedPos(
      input.circuitBreakerThreshold,
      fallback.circuitBreakerThreshold,
    ),
    // Emergency-stop state is owned by the dedicated emergency-stop/reset
    // endpoints; generic safety configuration updates must never clear or set it.
    emergencyStopped: Boolean(fallback.emergencyStopped),
    emergencyReason: fallback.emergencyReason ?? null,
    emergencyBy: fallback.emergencyBy ?? null,
    emergencyAt: fallback.emergencyAt ?? null,
    updatedBy: input.updatedBy ?? fallback.updatedBy ?? null,
  };
}

export function validateSafetyConfig(config: SafetyConfigData): string[] {
  const errors: string[] = [];
  const positive = ['maxOpenPositions', 'maxEntries', 'maxOrdersPerDay', 'maxQuantity', 'maxDataAgeSeconds', 'maxOrderFrequencyPerMinute', 'circuitBreakerThreshold'] as const;
  for (const key of positive) {
    if (!Number.isFinite(Number(config[key])) || Number(config[key]) <= 0) errors.push(`${key} must be > 0`);
  }
  if (!Number.isFinite(config.maxRetries) || config.maxRetries < 0) errors.push('maxRetries must be >= 0');
  if (!Number.isFinite(config.cooldownSeconds) || config.cooldownSeconds < 0) errors.push('cooldownSeconds must be >= 0');
  if (!Number.isFinite(config.maxLossAmount) || config.maxLossAmount < 0) errors.push('maxLossAmount must be >= 0');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(config.entryWindowStart)) errors.push('entryWindowStart must be HH:MM');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(config.entryWindowEnd)) errors.push('entryWindowEnd must be HH:MM');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(config.exitDeadline)) errors.push('exitDeadline must be HH:MM');
  if (config.entryWindowStart >= config.entryWindowEnd) errors.push('entry window start must be before end');
  if (config.exitDeadline < config.entryWindowEnd) errors.push('exitDeadline must not be before entryWindowEnd');
  if (config.duplicateProtection !== true) errors.push('duplicateProtection must be enabled');
  return errors;
}
