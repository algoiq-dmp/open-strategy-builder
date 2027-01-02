import { validateAdjustmentPlan } from '../../common/canonical-strategy/adjustment-plan.validation';

/**
 * Backend mirror of the Strategy Builder readiness score (Phase 3, 02 Jan 2027).
 *
 * Spec: docs/READINESS_SCORE_WITH_KAVACH_AND_ADJUSTMENTS_2027-01-02.md
 * Shared vectors: docs/contract-parity/builder-readiness-vectors.json
 *
 * Pure/deterministic and advisory-only. Overview/metrics extraction uses
 * persisted strategy rows only; read-only Kuber Alpha adjustment-trade evidence
 * is NOT fetched server-side (runtime defaults to UNAVAILABLE).
 */

export type BuilderRuntimeEvidenceStatus =
  | 'UNAVAILABLE'
  | 'NOT_EXERCISED'
  | 'ATTENTION'
  | 'FAILED'
  | 'READY';

export type BuilderReadinessBand =
  | 'ready'
  | 'almost_ready'
  | 'in_progress'
  | 'needs_work'
  | 'not_started';

export interface BuilderReadinessCoreFacts {
  hasName: boolean;
  hasFamily: boolean;
  hasMarket: boolean;
  enabledLegCount: number;
  allEnabledLegsValid: boolean;
}

export interface BuilderReadinessRiskFacts {
  hasEntryRules: boolean;
  hasExitRules: boolean;
  hasStopLoss: boolean;
  hasRiskPolicyStop: boolean;
  hasPositionOrPortfolioLimit: boolean;
}

export interface BuilderReadinessKavachFacts {
  planPresent: boolean;
  planValid: boolean;
  monitoringConfigValid: boolean;
  identityValid: boolean;
  hasEnabledStageTrigger: boolean;
  riskPolicyConsistent: boolean;
  adjustmentRulesEnabled: boolean;
  enabledStageCount: number;
}

export interface BuilderReadinessAdjustmentFacts {
  hasEnabledStages: boolean;
  allEnabledStagesHaveTrigger: boolean;
  stageConstraintsValid: boolean;
  legacyAdjustmentsValid: boolean;
  adjustmentLimitsConfigured: boolean;
}

export interface BuilderReadinessRuntimeFacts {
  evidenceStatus: BuilderRuntimeEvidenceStatus;
  bindingValid: boolean;
  successfulExecutionCount: number;
  failedExecutionCount: number;
  pendingExecutionCount: number;
  openFailedAlertCount: number;
  stoppedByStopLoss: boolean;
}

export interface BuilderReadinessOptionsFacts {
  emergencyStopped: boolean;
  openCriticalBugs: number;
  blockedTests: boolean;
  testStatusUnavailable: boolean;
}

export interface BuilderReadinessFacts {
  core: BuilderReadinessCoreFacts;
  risk: BuilderReadinessRiskFacts;
  kavach: BuilderReadinessKavachFacts;
  adjustments: BuilderReadinessAdjustmentFacts;
  runtime: BuilderReadinessRuntimeFacts;
  options: BuilderReadinessOptionsFacts;
}

export interface BuilderReadinessBreakdown {
  core: number;
  risk: number;
  kavach: number;
  adjustments: number;
  runtime: number;
}

export interface BuilderReadinessResult {
  score: number;
  scoreBand: BuilderReadinessBand;
  scoreLabel: string;
  rawScore: number;
  scoreBreakdown: BuilderReadinessBreakdown;
  capped: boolean;
  capReasonCode: string | null;
  runtimeEvidenceStatus: BuilderRuntimeEvidenceStatus;
  blockerCodes: string[];
}

export interface BuilderReadinessExtractionOptions {
  runtime?: BuilderReadinessRuntimeFacts;
  emergencyStopped?: boolean;
  openCriticalBugs?: number;
  blockedTests?: boolean;
  testStatusUnavailable?: boolean;
}

export interface BuilderReadinessEvaluation {
  result: BuilderReadinessResult;
  facts: BuilderReadinessFacts;
}

const VALID_LEG_ACTIONS = new Set(['BUY', 'SELL']);
const VALID_LEG_SIDES = new Set(['CE', 'PE', 'FUT']);
const VALID_STRIKE_METHODS = new Set([
  'ATM', 'ITM', 'OTM', 'DELTA', 'PREMIUM', 'EXPECTED_MOVE', 'PROBABILITY', 'AI', 'FIXED_PRICE', 'TARGET_CREDIT',
]);
const VALID_LEG_EXPIRIES = new Set(['WEEKLY', 'MONTHLY', 'QUARTERLY']);
const VALID_ADJUSTMENT_TYPES = new Set([
  'PRICE', 'DELTA_NEUTRAL', 'GAMMA_NEUTRAL', 'PREMIUM', 'TIME', 'LEG', 'ROLL', 'REHEDGE', 'EXPIRY', 'AI',
]);
const KAVACH_EXPIRY_TYPES = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANY'] as const;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeStatus(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

export function unavailableRuntimeFacts(): BuilderReadinessRuntimeFacts {
  return {
    evidenceStatus: 'UNAVAILABLE',
    bindingValid: false,
    successfulExecutionCount: 0,
    failedExecutionCount: 0,
    pendingExecutionCount: 0,
    openFailedAlertCount: 0,
    stoppedByStopLoss: false,
  };
}

function countActiveRuleLeaves(group: unknown): number {
  if (!isPlainObject(group)) return 0;
  if (group.enabled === false) return 0;
  if (Array.isArray(group.rules)) {
    return group.rules.reduce((sum: number, child: unknown) => sum + countActiveRuleLeaves(child), 0);
  }
  return 1;
}

function isEnabledLegValid(leg: any): boolean {
  if (!isPlainObject(leg)) return false;
  if (!VALID_LEG_ACTIONS.has(normalizeStatus(leg.action))) return false;
  if (!VALID_LEG_SIDES.has(normalizeStatus(leg.side))) return false;
  if (!VALID_STRIKE_METHODS.has(normalizeStatus(leg.strikeMethod))) return false;
  if (!VALID_LEG_EXPIRIES.has(normalizeStatus(leg.expiry))) return false;
  const quantity = finiteNumber(Number(leg.quantity));
  if (quantity === null || quantity <= 0) return false;
  const lotRatio = finiteNumber(Number(leg.lotRatio));
  if (lotRatio === null || lotRatio <= 0) return false;
  const strikeDistance = finiteNumber(Number(leg.strikeDistance));
  if (strikeDistance === null || strikeDistance < 0) return false;
  return true;
}

function marketNamesOf(strategy: any): string[] {
  const marketSelection = isPlainObject(strategy.marketSelection)
    ? strategy.marketSelection
    : isPlainObject(strategy.market)
      ? strategy.market
      : {};
  const indices = Array.isArray(marketSelection.indices) ? marketSelection.indices : [];
  const stocks = Array.isArray(marketSelection.stocks) ? marketSelection.stocks : [];
  return [...indices, ...stocks]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map((value) => value.trim().toLowerCase());
}

function isMonitoringConfigValid(plan: any): boolean {
  if (!isPlainObject(plan)) return false;
  const monitoring = plan.monitoring;
  if (!isPlainObject(monitoring)) return false;
  const intervalMs = finiteNumber(monitoring.intervalMs);
  if (intervalMs === null || intervalMs < 100) return false;
  if (monitoring.dataSource !== 'TALKDELTA') return false;
  const portfolioName = monitoring.portfolioName;
  if (
    portfolioName !== null &&
    !(typeof portfolioName === 'string' && portfolioName.trim().length > 0)
  ) {
    return false;
  }
  const session = plan.tradingSession;
  if (!isPlainObject(session)) return false;
  const start = typeof session.start === 'string' ? session.start : '';
  const end = typeof session.end === 'string' ? session.end : '';
  if (!TIME_RE.test(start) || !TIME_RE.test(end) || start >= end) return false;
  return true;
}

function isKavachIdentityValid(plan: any, marketNames: string[]): boolean {
  if (!isPlainObject(plan)) return false;
  if (plan.version !== '1.0') return false;
  if (!Number.isInteger(plan.configVersion) || plan.configVersion < 1) return false;
  if (!(KAVACH_EXPIRY_TYPES as readonly string[]).includes(plan.expiryType)) return false;
  if (typeof plan.underlying !== 'string' || !plan.underlying.trim()) return false;
  if (marketNames.length > 0 && !marketNames.includes(plan.underlying.trim().toLowerCase())) {
    return false;
  }
  return true;
}

function stageHasActiveTrigger(stage: any): boolean {
  if (!isPlainObject(stage)) return false;
  const trigger = stage.trigger;
  if (!isPlainObject(trigger)) return false;
  const deltaEnabled = isPlainObject(trigger.delta) && trigger.delta.enabled === true;
  const priceEnabled = isPlainObject(trigger.price) && trigger.price.enabled === true;
  const conditions =
    isPlainObject(trigger.conditions) &&
    Array.isArray(trigger.conditions.rules) &&
    trigger.conditions.rules.length > 0;
  return deltaEnabled || priceEnabled || conditions;
}

function stageHasConstraintObjects(stage: any): boolean {
  if (!isPlainObject(stage)) return false;
  return (
    isPlainObject(stage.dependencies) &&
    isPlainObject(stage.orderConstraints) &&
    isPlainObject(stage.recovery)
  );
}

function isKavachRiskPolicyConsistent(plan: any, riskPolicy: any): boolean {
  if (!isPlainObject(plan)) return false;
  if (plan.adjustmentRulesEnabled !== true) return true;
  if (!isPlainObject(riskPolicy) || !isPlainObject(riskPolicy.adjustment)) return false;
  const adjustment = riskPolicy.adjustment;
  if (adjustment.enabled !== true) return false;
  const permitted = (Array.isArray(adjustment.permittedAdjustmentTypes)
    ? adjustment.permittedAdjustmentTypes
    : Array.isArray(adjustment.permittedActionTypes)
      ? adjustment.permittedActionTypes
      : []
  )
    .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item: string) => item.trim().toUpperCase());
  const stages = Array.isArray(plan.stages) ? plan.stages : [];
  const enabledStages = stages.filter((stage: any) => isPlainObject(stage) && stage.enabled === true);
  for (const stage of enabledStages) {
    const type = isPlainObject(stage.template) ? stage.template.type : undefined;
    if (typeof type === 'string' && type.trim()) {
      if (!permitted.includes(type.trim().toUpperCase())) return false;
    }
  }
  return Number.isInteger(adjustment.maxAdjustmentCount) && adjustment.maxAdjustmentCount >= 1;
}

function areLegacyAdjustmentsValid(adjustments: unknown): boolean {
  if (!Array.isArray(adjustments) || adjustments.length === 0) return true;
  const ids = new Set<string>();
  for (const adjustment of adjustments) {
    if (!isPlainObject(adjustment)) return false;
    if (typeof adjustment.id === 'string' && adjustment.id.trim()) {
      if (ids.has(adjustment.id)) return false;
      ids.add(adjustment.id);
    }
  }
  for (const adjustment of adjustments) {
    if (!isPlainObject(adjustment)) return false;
    const type = String(adjustment.type ?? '').trim();
    const action = String(adjustment.action ?? '').trim();
    if (!VALID_ADJUSTMENT_TYPES.has(type) || !action) return false;
    if (typeof adjustment.maxExecutions === 'number' && adjustment.maxExecutions < 0) return false;
    if (typeof adjustment.coolingPeriod === 'number' && adjustment.coolingPeriod < 0) return false;
    if (
      adjustment.actionParameters !== undefined &&
      !isPlainObject(adjustment.actionParameters)
    ) {
      return false;
    }
    if (adjustment.dependencies !== undefined) {
      if (!Array.isArray(adjustment.dependencies) || adjustment.dependencies.some((d: unknown) => typeof d !== 'string')) {
        return false;
      }
      for (const dep of adjustment.dependencies as string[]) {
        if (dep === adjustment.id || !ids.has(dep)) return false;
      }
    }
  }
  return true;
}

function positiveNumber(value: unknown): boolean {
  const num = finiteNumber(Number(value));
  return num !== null && num > 0;
}

/**
 * Extract normalized readiness facts from a persisted Strategy row (including
 * legs relation). Pure; no I/O and no Kuber Alpha calls. Runtime evidence
 * defaults to UNAVAILABLE unless explicitly supplied by a caller.
 */
export function extractBuilderReadinessFacts(
  strategy: any,
  options: BuilderReadinessExtractionOptions = {},
): BuilderReadinessFacts {
  const legs: any[] = Array.isArray(strategy?.legs) ? strategy.legs : [];
  const enabledLegs = legs.filter((leg) => leg && leg.enabled !== false);
  const enabledLegCount = enabledLegs.length;
  const allEnabledLegsValid = enabledLegCount > 0 && enabledLegs.every(isEnabledLegValid);

  const marketSelection = isPlainObject(strategy?.marketSelection)
    ? strategy.marketSelection
    : isPlainObject(strategy?.market)
      ? strategy.market
      : {};
  const marketNames = marketNamesOf(strategy);
  const entryRules = isPlainObject(strategy?.entryRules) ? strategy.entryRules : {};
  const entryGroups = Array.isArray(entryRules.groups) ? entryRules.groups : [];
  const entryLeafCount = entryGroups.reduce((sum: number, group: unknown) => sum + countActiveRuleLeaves(group), 0);
  const exitConfig = isPlainObject(strategy?.exitConfig)
    ? strategy.exitConfig
    : isPlainObject(strategy?.exit)
      ? strategy.exit
      : {};
  const stopLossConfig = isPlainObject(strategy?.stopLossConfig)
    ? strategy.stopLossConfig
    : isPlainObject(strategy?.stopLoss)
      ? strategy.stopLoss
      : {};
  const riskPolicy = isPlainObject(strategy?.riskPolicy) ? strategy.riskPolicy : null;
  const positionSizing = isPlainObject(strategy?.positionSizing)
    ? strategy.positionSizing
    : isPlainObject(strategy?.position)
      ? strategy.position
      : {};
  const portfolioRules = isPlainObject(strategy?.portfolioRules)
    ? strategy.portfolioRules
    : isPlainObject(strategy?.portfolio)
      ? strategy.portfolio
      : {};

  const hasExitRules =
    exitConfig.enabled === true ||
    legs.some((leg) => Boolean(leg?.exitType));
  const hasStopLoss =
    stopLossConfig.enabled === true ||
    riskPolicy?.stopLoss?.enabled === true;
  const hasRiskPolicyStop =
    Boolean(riskPolicy?.stopLoss) &&
    riskPolicy.stopLoss.enabled === true &&
    riskPolicy.stopLoss.exitAllPositions === true;
  const hasPositionOrPortfolioLimit =
    positiveNumber(portfolioRules.maxCapital) ||
    positiveNumber(portfolioRules.maxMargin) ||
    positiveNumber(positionSizing.maxPosition);

  // ---- Kavach / adjustment plan ----
  const plan = isPlainObject(strategy?.adjustmentPlan) ? strategy.adjustmentPlan : null;
  const planPresent = Boolean(plan);
  const adjustmentRulesEnabled = Boolean(plan && plan.adjustmentRulesEnabled === true);
  const stages: any[] = plan && Array.isArray(plan.stages) ? plan.stages : [];
  const enabledStages: any[] = stages.filter((stage: any) => isPlainObject(stage) && stage.enabled === true);
  const enabledStageCount = enabledStages.length;
  const allEnabledStagesHaveTrigger =
    enabledStageCount > 0 && enabledStages.every((stage) => stageHasActiveTrigger(stage));
  const hasEnabledStageTrigger = allEnabledStagesHaveTrigger;
  const riskPolicyConsistent = planPresent
    ? isKavachRiskPolicyConsistent(plan, riskPolicy)
    : false;
  const planUnderlying = plan && typeof plan.underlying === 'string' ? plan.underlying.trim() : '';
  const underlyingContext = marketNames.length > 0
    ? (planUnderlying && marketNames.includes(planUnderlying.toLowerCase())
      ? planUnderlying
      : marketSelection.indices?.[0] ?? marketSelection.stocks?.[0] ?? marketNames[0])
    : null;
  const validation = planPresent
    ? validateAdjustmentPlan(plan, {
        riskPolicy: riskPolicy ?? undefined,
        underlying: underlyingContext,
        enforceRiskPolicy: true,
      })
    : { valid: false };
  const planValid = planPresent && validation.valid && riskPolicyConsistent;
  const monitoringConfigValid = planPresent && isMonitoringConfigValid(plan);
  const identityValid = planPresent && isKavachIdentityValid(plan, marketNames);
  const stageConstraintsValid =
    enabledStageCount > 0 &&
    planValid &&
    enabledStages.every((stage) => stageHasConstraintObjects(stage));
  const adjustment = riskPolicy?.adjustment;
  const adjustmentLimitsConfigured =
    Boolean(adjustment) &&
    adjustment.enabled === true &&
    Number.isInteger(adjustment.maxAdjustmentCount) &&
    adjustment.maxAdjustmentCount >= 1 &&
    typeof adjustment.adjustmentLossThreshold === 'number' &&
    Number.isFinite(adjustment.adjustmentLossThreshold) &&
    adjustment.adjustmentLossThreshold > 0;

  const openCriticalBugsRaw = finiteNumber(Number(options.openCriticalBugs));
  const openCriticalBugs =
    openCriticalBugsRaw !== null && openCriticalBugsRaw > 0
      ? Math.floor(openCriticalBugsRaw)
      : 0;

  const runtime = options.runtime ?? unavailableRuntimeFacts();

  return {
    core: {
      hasName: Boolean(strategy?.name && String(strategy.name).trim()),
      hasFamily: Boolean(strategy?.family && String(strategy.family).trim()),
      hasMarket: marketNames.length > 0,
      enabledLegCount,
      allEnabledLegsValid,
    },
    risk: {
      hasEntryRules: entryLeafCount > 0,
      hasExitRules,
      hasStopLoss,
      hasRiskPolicyStop,
      hasPositionOrPortfolioLimit,
    },
    kavach: {
      planPresent,
      planValid,
      monitoringConfigValid,
      identityValid,
      hasEnabledStageTrigger,
      riskPolicyConsistent,
      adjustmentRulesEnabled,
      enabledStageCount,
    },
    adjustments: {
      hasEnabledStages: enabledStageCount > 0,
      allEnabledStagesHaveTrigger,
      stageConstraintsValid,
      legacyAdjustmentsValid: areLegacyAdjustmentsValid(strategy?.adjustments),
      adjustmentLimitsConfigured,
    },
    runtime: {
      evidenceStatus: runtime.evidenceStatus,
      bindingValid: runtime.bindingValid,
      successfulExecutionCount: runtime.successfulExecutionCount,
      failedExecutionCount: runtime.failedExecutionCount,
      pendingExecutionCount: runtime.pendingExecutionCount,
      openFailedAlertCount: runtime.openFailedAlertCount,
      stoppedByStopLoss: runtime.stoppedByStopLoss,
    },
    options: {
      emergencyStopped: options.emergencyStopped === true,
      openCriticalBugs,
      blockedTests: options.blockedTests === true,
      testStatusUnavailable: options.testStatusUnavailable === true,
    },
  };
}

export function builderReadinessBand(score: number): { band: BuilderReadinessBand; label: string } {
  const normalized = Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
  if (normalized >= 85) return { band: 'ready', label: 'Ready for handoff' };
  if (normalized >= 65) return { band: 'almost_ready', label: 'Almost ready' };
  if (normalized >= 40) return { band: 'in_progress', label: 'In progress' };
  if (normalized > 0) return { band: 'needs_work', label: 'Needs work' };
  return { band: 'not_started', label: 'Not started' };
}

/**
 * Compute the Strategy Builder readiness score from normalized facts.
 * Frozen by docs/contract-parity/builder-readiness-vectors.json.
 */
export function computeBuilderReadinessScore(facts: BuilderReadinessFacts): BuilderReadinessResult {
  const coreFacts = facts.core;
  const core =
    (coreFacts.hasName ? 3 : 0) +
    (coreFacts.hasFamily ? 3 : 0) +
    (coreFacts.hasMarket ? 4 : 0) +
    (coreFacts.enabledLegCount > 0 ? 6 : 0) +
    (coreFacts.enabledLegCount > 0 && coreFacts.allEnabledLegsValid ? 4 : 0);

  const riskFacts = facts.risk;
  const risk =
    (riskFacts.hasEntryRules ? 4 : 0) +
    (riskFacts.hasExitRules ? 4 : 0) +
    (riskFacts.hasStopLoss ? 4 : 0) +
    (riskFacts.hasRiskPolicyStop ? 4 : 0) +
    (riskFacts.hasPositionOrPortfolioLimit ? 4 : 0);

  const kavachFacts = facts.kavach;
  let kavach = 0;
  if (kavachFacts.planPresent && kavachFacts.planValid) {
    kavach =
      2 +
      6 +
      (kavachFacts.monitoringConfigValid ? 4 : 0) +
      (kavachFacts.identityValid ? 3 : 0) +
      (kavachFacts.hasEnabledStageTrigger && kavachFacts.enabledStageCount > 0 ? 5 : 0) +
      (kavachFacts.riskPolicyConsistent ? 5 : 0);
  }

  const adjustmentFacts = facts.adjustments;
  const adjustments =
    (adjustmentFacts.hasEnabledStages ? 4 : 0) +
    (adjustmentFacts.hasEnabledStages && adjustmentFacts.allEnabledStagesHaveTrigger ? 4 : 0) +
    (adjustmentFacts.hasEnabledStages && adjustmentFacts.stageConstraintsValid ? 4 : 0) +
    (adjustmentFacts.legacyAdjustmentsValid ? 4 : 0) +
    (adjustmentFacts.adjustmentLimitsConfigured ? 4 : 0);

  const runtimeFacts = facts.runtime;
  let runtime = 0;
  if (runtimeFacts.evidenceStatus === 'READY' && runtimeFacts.bindingValid) {
    runtime += 5;
    if (
      runtimeFacts.successfulExecutionCount >= 1 &&
      runtimeFacts.failedExecutionCount === 0 &&
      runtimeFacts.pendingExecutionCount === 0 &&
      runtimeFacts.openFailedAlertCount === 0
    ) {
      runtime += 10;
    }
  }

  const rawScore = core + risk + kavach + adjustments + runtime;

  const blockerCodes: string[] = [];
  if (!coreFacts.hasName) blockerCodes.push('CORE_NAME_MISSING');
  if (!coreFacts.hasFamily) blockerCodes.push('CORE_FAMILY_MISSING');
  if (!coreFacts.hasMarket) blockerCodes.push('CORE_MARKET_MISSING');
  if (coreFacts.enabledLegCount <= 0) blockerCodes.push('CORE_LEGS_MISSING');
  else if (!coreFacts.allEnabledLegsValid) blockerCodes.push('CORE_LEGS_INVALID');

  if (!riskFacts.hasEntryRules) blockerCodes.push('RISK_ENTRY_RULES_MISSING');
  if (!riskFacts.hasExitRules) blockerCodes.push('RISK_EXIT_MISSING');
  if (!riskFacts.hasStopLoss) blockerCodes.push('RISK_STOP_LOSS_MISSING');
  if (!riskFacts.hasRiskPolicyStop) blockerCodes.push('RISK_POLICY_STOP_MISSING');
  if (!riskFacts.hasPositionOrPortfolioLimit) blockerCodes.push('RISK_LIMITS_MISSING');

  if (!kavachFacts.planPresent) {
    blockerCodes.push('KAVACH_PLAN_MISSING');
  } else if (!kavachFacts.planValid) {
    blockerCodes.push('KAVACH_PLAN_INVALID');
  } else {
    if (!kavachFacts.monitoringConfigValid) blockerCodes.push('KAVACH_MONITORING_INVALID');
    if (!kavachFacts.identityValid) blockerCodes.push('KAVACH_IDENTITY_INVALID');
    if (
      kavachFacts.adjustmentRulesEnabled &&
      (!kavachFacts.hasEnabledStageTrigger || kavachFacts.enabledStageCount <= 0)
    ) {
      blockerCodes.push('KAVACH_STAGE_TRIGGER_MISSING');
    }
    if (!kavachFacts.riskPolicyConsistent) blockerCodes.push('KAVACH_RISK_POLICY_MISMATCH');
    if (!kavachFacts.adjustmentRulesEnabled) blockerCodes.push('KAVACH_RULES_DISABLED');
  }

  if (kavachFacts.adjustmentRulesEnabled && !adjustmentFacts.hasEnabledStages) {
    blockerCodes.push('ADJUSTMENT_STAGES_MISSING');
  }
  if (adjustmentFacts.hasEnabledStages && !adjustmentFacts.allEnabledStagesHaveTrigger) {
    blockerCodes.push('ADJUSTMENT_TRIGGER_MISSING');
  }
  if (adjustmentFacts.hasEnabledStages && !adjustmentFacts.stageConstraintsValid) {
    blockerCodes.push('ADJUSTMENT_CONSTRAINTS_INVALID');
  }
  if (!adjustmentFacts.legacyAdjustmentsValid) blockerCodes.push('ADJUSTMENT_LEGACY_INVALID');
  if (kavachFacts.adjustmentRulesEnabled && !adjustmentFacts.adjustmentLimitsConfigured) {
    blockerCodes.push('ADJUSTMENT_LIMITS_MISSING');
  }

  const runtimeStatus = runtimeFacts.evidenceStatus;
  if (runtimeStatus === 'UNAVAILABLE') blockerCodes.push('RUNTIME_EVIDENCE_UNAVAILABLE');
  else if (runtimeStatus === 'NOT_EXERCISED') blockerCodes.push('RUNTIME_NOT_EXERCISED');
  else if (runtimeStatus === 'ATTENTION') blockerCodes.push('RUNTIME_ATTENTION');
  else if (runtimeStatus === 'FAILED') blockerCodes.push('RUNTIME_FAILED');
  else if (runtimeStatus === 'READY' && !runtimeFacts.bindingValid) {
    blockerCodes.push('RUNTIME_BINDING_INVALID');
  }

  const optionFacts = facts.options;
  if (optionFacts.emergencyStopped) blockerCodes.push('CAP_EMERGENCY_STOP');
  if (optionFacts.openCriticalBugs > 0) blockerCodes.push('CAP_OPEN_CRITICAL_BUGS');
  if (optionFacts.blockedTests) blockerCodes.push('CAP_TESTS_BLOCKED');
  if (optionFacts.testStatusUnavailable) blockerCodes.push('CAP_TEST_STATUS_UNAVAILABLE');

  const caps: Array<{ cap: number; code: string }> = [];
  const addCap = (condition: boolean, cap: number, code: string) => {
    if (condition) caps.push({ cap, code });
  };
  addCap(optionFacts.emergencyStopped, 20, 'CAP_EMERGENCY_STOP');
  addCap(kavachFacts.planPresent && !kavachFacts.planValid, 40, 'CAP_KAVACH_PLAN_INVALID');
  addCap(optionFacts.blockedTests, 40, 'CAP_TESTS_BLOCKED');
  addCap(
    kavachFacts.adjustmentRulesEnabled &&
      (!adjustmentFacts.hasEnabledStages || !adjustmentFacts.allEnabledStagesHaveTrigger),
    50,
    'CAP_ADJUSTMENT_CONFIG_INCOMPLETE',
  );
  addCap(optionFacts.openCriticalBugs > 0, 50, 'CAP_OPEN_CRITICAL_BUGS');
  addCap(runtimeStatus === 'FAILED', 60, 'CAP_RUNTIME_EVIDENCE_FAILED');
  addCap(optionFacts.testStatusUnavailable, 60, 'CAP_TEST_STATUS_UNAVAILABLE');
  addCap(!kavachFacts.planPresent, 70, 'CAP_KAVACH_PLAN_MISSING');
  addCap(runtimeStatus === 'READY' && !runtimeFacts.bindingValid, 70, 'CAP_RUNTIME_BINDING_INVALID');
  addCap(runtimeStatus === 'ATTENTION', 75, 'CAP_RUNTIME_EVIDENCE_ATTENTION');
  addCap(
    runtimeStatus === 'UNAVAILABLE' || runtimeStatus === 'NOT_EXERCISED',
    80,
    'CAP_RUNTIME_EVIDENCE_UNVERIFIED',
  );

  let cap = 100;
  let capCode: string | null = null;
  for (const entry of caps) {
    if (entry.cap < cap) {
      cap = entry.cap;
      capCode = entry.code;
    }
  }

  const capped = rawScore > cap;
  const score = round1(Math.max(0, Math.min(100, Math.min(rawScore, cap))));
  const band = builderReadinessBand(score);

  return {
    score,
    scoreBand: band.band,
    scoreLabel: band.label,
    rawScore,
    scoreBreakdown: { core, risk, kavach, adjustments, runtime },
    capped,
    capReasonCode: capped ? capCode : null,
    runtimeEvidenceStatus: runtimeStatus,
    blockerCodes,
  };
}

/** Extract and score from persisted strategy row (config-only; runtime defaults UNAVAILABLE). */
export function evaluateBuilderReadiness(
  strategy: any,
  options: BuilderReadinessExtractionOptions = {},
): BuilderReadinessEvaluation {
  const facts = extractBuilderReadinessFacts(strategy, options);
  const result = computeBuilderReadinessScore(facts);
  return { result, facts };
}
