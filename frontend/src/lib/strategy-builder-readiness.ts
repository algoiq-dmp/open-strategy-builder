import type {
  KavachAdjustmentPlan,
  RiskManagementPolicy,
  Strategy,
} from "@/types";
import { KAVACH_EXPIRY_TYPES, validateAdjustmentPlan } from "@/lib/kavach-adjustment";
import { TIME_RE } from "@/lib/rule-vocabulary";
import type { KavachAdjustmentStatusResponse } from "@/api/strategies";

/**
 * Strategy Builder readiness score (Phase 1, 02 Jan 2027).
 *
 * Spec: docs/READINESS_SCORE_WITH_KAVACH_AND_ADJUSTMENTS_2027-01-02.md
 * Shared vectors: docs/contract-parity/builder-readiness-vectors.json
 *
 * Pure, deterministic, advisory-only scoring for core configuration, Kavach
 * parameters, adjustment plan/actions and read-only adjustment-trade evidence.
 * It never approves/activates a strategy or places orders. Runtime evidence is
 * read-only Kuber Alpha data; unavailable/not-exercised states are never
 * fabricated as success and cap the score below "ready".
 */

export type BuilderRuntimeEvidenceStatus =
  | "UNAVAILABLE"
  | "NOT_EXERCISED"
  | "ATTENTION"
  | "FAILED"
  | "READY";

export type BuilderReadinessBand =
  | "ready"
  | "almost_ready"
  | "in_progress"
  | "needs_work"
  | "not_started";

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

export interface BuilderRuntimeEvidenceResult {
  facts: BuilderReadinessRuntimeFacts;
  sourceAvailable: boolean;
  reason: string | null;
  executionCount: number;
  alertCount: number;
  pendingAlertCount: number;
}

export interface BuilderReadinessExtractionOptions {
  runtimeStatus?: KavachAdjustmentStatusResponse | null;
  strategyVersion?: string;
  planConfigHash?: string | null;
  emergencyStopped?: boolean;
  openCriticalBugs?: number;
  blockedTests?: boolean;
  testStatusUnavailable?: boolean;
}

export interface BuilderReadinessEvaluation {
  result: BuilderReadinessResult;
  facts: BuilderReadinessFacts;
  runtimeEvidence: BuilderRuntimeEvidenceResult;
}

export const RUNTIME_SUCCESS_STATUSES: ReadonlySet<string> = new Set([
  "COMPLETED",
  "SUCCESS",
  "SUCCEEDED",
  "EXECUTED",
]);

export const RUNTIME_FAILURE_STATUSES: ReadonlySet<string> = new Set([
  "FAILED",
  "REJECTED",
  "PARTIAL",
  "PARTIAL_FILLED",
  "CANCELLED",
  "UNKNOWN",
]);

export const RUNTIME_PENDING_STATUSES: ReadonlySet<string> = new Set([
  "PENDING",
  "PROCESSING",
  "EXECUTING",
  "REQUESTED",
  "SENT",
  "ACCEPTED",
]);

export const RUNTIME_NEUTRAL_STATUSES: ReadonlySet<string> = new Set([
  "STOPPED_BY_STOP_LOSS",
  "SKIPPED",
  "NOT_REQUIRED",
]);

export const ALERT_FAILURE_STATUSES: ReadonlySet<string> = new Set([
  "FAILED",
  "REJECTED",
  "DEAD_LETTER",
  "ERROR",
]);

export const ALERT_PENDING_STATUSES: ReadonlySet<string> = new Set([
  "PENDING",
  "PROCESSING",
  "RECEIVED",
  "ACCEPTED",
  "SENT",
]);

const BINDING_BAD_STATUSES: ReadonlySet<string> = new Set([
  "DISABLED",
  "STOPPED_BY_STOP_LOSS",
  "FAILED",
  "REJECTED",
  "INACTIVE",
]);

const BINDING_GOOD_STATUSES: ReadonlySet<string> = new Set([
  "ACTIVE",
  "SYNCED",
  "READY",
  "EFFECTIVE",
  "ENABLED",
]);

const VALID_LEG_ACTIONS = new Set(["BUY", "SELL"]);
const VALID_LEG_SIDES = new Set(["CE", "PE", "FUT"]);
const VALID_STRIKE_METHODS = new Set([
  "ATM", "ITM", "OTM", "DELTA", "PREMIUM", "EXPECTED_MOVE", "PROBABILITY", "AI", "FIXED_PRICE", "TARGET_CREDIT",
]);
const VALID_LEG_EXPIRIES = new Set(["WEEKLY", "MONTHLY", "QUARTERLY"]);
const VALID_ADJUSTMENT_TYPES = new Set([
  "PRICE", "DELTA_NEUTRAL", "GAMMA_NEUTRAL", "PREMIUM", "TIME", "LEG", "ROLL", "REHEDGE", "EXPIRY", "AI",
]);

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeStatus(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

function unavailableRuntimeResult(reason: string): BuilderRuntimeEvidenceResult {
  return {
    facts: {
      evidenceStatus: "UNAVAILABLE",
      bindingValid: false,
      successfulExecutionCount: 0,
      failedExecutionCount: 0,
      pendingExecutionCount: 0,
      openFailedAlertCount: 0,
      stoppedByStopLoss: false,
    },
    sourceAvailable: false,
    reason,
    executionCount: 0,
    alertCount: 0,
    pendingAlertCount: 0,
  };
}

function isBindingValid(
  status: KavachAdjustmentStatusResponse,
  options: { strategyVersion?: string; planConfigHash?: string | null },
): boolean {
  const bindings = Array.isArray(status.bindings) ? status.bindings : [];
  const binding: any = (status.binding as any) ?? bindings[0] ?? null;
  if (!isPlainObject(binding)) return false;

  const effective = normalizeStatus(binding.effectiveStatus);
  const sync = normalizeStatus(binding.syncStatus);
  const statusLabel = effective || sync;
  if (!statusLabel) return false;
  if (BINDING_BAD_STATUSES.has(statusLabel) || !BINDING_GOOD_STATUSES.has(statusLabel)) return false;
  if (binding.lastError) return false;

  const expectedVersion = options.strategyVersion ? options.strategyVersion.trim() : "";
  if (expectedVersion) {
    const boundVersion = String(binding.strategyVersion ?? "").trim();
    if (!boundVersion || boundVersion !== expectedVersion) return false;
  }

  const expectedHash = options.planConfigHash ? String(options.planConfigHash).trim() : "";
  const boundHash = binding.configHash ? String(binding.configHash).trim() : "";
  if (expectedHash && boundHash && expectedHash !== boundHash) return false;

  const configs = Array.isArray(status.configs) ? status.configs : [];
  if (configs.length > 0) {
    const matching = configs.find((config: any) =>
      (binding.configId && config?.configId === binding.configId) ||
      (boundHash && config?.configHash === boundHash),
    );
    if (matching) {
      const configStatus = normalizeStatus((matching as any).effectiveStatus);
      if (configStatus && (BINDING_BAD_STATUSES.has(configStatus) || !BINDING_GOOD_STATUSES.has(configStatus))) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Classify read-only Kuber Alpha Kavach adjustment-status evidence into runtime
 * facts. Never throws and never fabricates trades; unavailable payloads return
 * UNAVAILABLE with zero counts.
 */
export function classifyKavachAdjustmentEvidence(
  status: KavachAdjustmentStatusResponse | null | undefined,
  options: { strategyVersion?: string; planConfigHash?: string | null } = {},
): BuilderRuntimeEvidenceResult {
  if (!status || typeof status !== "object" || (status as any).available === false) {
    const reason =
      status && typeof status === "object"
        ? String((status as any).reason ?? "KUBER_ALPHA_KAVACH_STATUS_UNAVAILABLE")
        : "KUBER_ALPHA_KAVACH_STATUS_NOT_FETCHED";
    return unavailableRuntimeResult(reason);
  }

  const executions = Array.isArray(status.executions) ? status.executions : [];
  const alerts = Array.isArray(status.alerts) ? status.alerts : [];
  let successfulExecutionCount = 0;
  let failedExecutionCount = 0;
  let pendingExecutionCount = 0;
  let openFailedAlertCount = 0;
  let pendingAlertCount = 0;
  let stoppedByStopLoss = false;

  for (const execution of executions) {
    const raw = execution as any;
    const executionStatus = normalizeStatus(raw?.status);
    const partialFill = raw?.partialFill === true;
    if (executionStatus === "STOPPED_BY_STOP_LOSS") stoppedByStopLoss = true;
    if (RUNTIME_FAILURE_STATUSES.has(executionStatus) || (partialFill && !RUNTIME_SUCCESS_STATUSES.has(executionStatus))) {
      failedExecutionCount += 1;
    } else if (RUNTIME_SUCCESS_STATUSES.has(executionStatus)) {
      successfulExecutionCount += 1;
    } else if (RUNTIME_PENDING_STATUSES.has(executionStatus) || !executionStatus) {
      pendingExecutionCount += 1;
    }
    // Neutral statuses (STOPPED_BY_STOP_LOSS/SKIPPED/NOT_REQUIRED) are informational only.
  }

  for (const alert of alerts) {
    const raw = alert as any;
    const alertStatus = normalizeStatus(raw?.processingStatus ?? raw?.status);
    if (ALERT_FAILURE_STATUSES.has(alertStatus)) openFailedAlertCount += 1;
    else if (ALERT_PENDING_STATUSES.has(alertStatus)) pendingAlertCount += 1;
  }

  const bindingRaw: any = (status.binding as any) ?? (Array.isArray(status.bindings) ? status.bindings[0] : null);
  if (bindingRaw?.stoppedByStopLoss === true) stoppedByStopLoss = true;
  const configs = Array.isArray(status.configs) ? status.configs : [];
  for (const config of configs) {
    const raw = config as any;
    if (raw?.stoppedByStopLoss === true) stoppedByStopLoss = true;
    if (normalizeStatus(raw?.effectiveStatus) === "STOPPED_BY_STOP_LOSS") stoppedByStopLoss = true;
  }

  const bindingValid = isBindingValid(status, options);

  let evidenceStatus: BuilderRuntimeEvidenceStatus;
  if (failedExecutionCount > 0 || openFailedAlertCount > 0) {
    evidenceStatus = "FAILED";
  } else if (
    executions.length === 0 &&
    pendingExecutionCount === 0 &&
    pendingAlertCount === 0 &&
    bindingValid
  ) {
    evidenceStatus = "NOT_EXERCISED";
  } else if (
    pendingExecutionCount > 0 ||
    pendingAlertCount > 0 ||
    !bindingValid ||
    successfulExecutionCount === 0
  ) {
    evidenceStatus = "ATTENTION";
  } else {
    evidenceStatus = "READY";
  }

  return {
    facts: {
      evidenceStatus,
      bindingValid,
      successfulExecutionCount,
      failedExecutionCount,
      pendingExecutionCount,
      openFailedAlertCount,
      stoppedByStopLoss,
    },
    sourceAvailable: true,
    reason: null,
    executionCount: executions.length,
    alertCount: alerts.length,
    pendingAlertCount,
  };
}

// ============================================================
// Strategy -> BuilderReadinessFacts extraction
// ============================================================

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
  const action = normalizeStatus(leg.action);
  const side = normalizeStatus(leg.side);
  const strikeMethod = normalizeStatus(leg.strikeMethod);
  const expiry = normalizeStatus(leg.expiry);
  if (!VALID_LEG_ACTIONS.has(action)) return false;
  if (!VALID_LEG_SIDES.has(side)) return false;
  if (!VALID_STRIKE_METHODS.has(strikeMethod)) return false;
  if (!VALID_LEG_EXPIRIES.has(expiry)) return false;
  const quantity = finiteNumber(leg.quantity);
  if (quantity === null || quantity <= 0) return false;
  const lotRatio = finiteNumber(leg.lotRatio);
  if (lotRatio === null || lotRatio <= 0) return false;
  const strikeDistance = finiteNumber(leg.strikeDistance);
  if (strikeDistance === null || strikeDistance < 0) return false;
  return true;
}

function strategyMarketNames(strategy: Strategy): string[] {
  const indices = Array.isArray(strategy.market?.indices) ? strategy.market.indices : [];
  const stocks = Array.isArray(strategy.market?.stocks) ? strategy.market.stocks : [];
  return [...indices, ...stocks]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim().toLowerCase());
}

function isMonitoringConfigValid(plan: any): boolean {
  if (!isPlainObject(plan)) return false;
  const monitoring = plan.monitoring;
  if (!isPlainObject(monitoring)) return false;
  const intervalMs = finiteNumber(monitoring.intervalMs);
  if (intervalMs === null || intervalMs < 100) return false;
  if (monitoring.dataSource !== "TALKDELTA") return false;
  const portfolioName = monitoring.portfolioName;
  if (
    portfolioName !== null &&
    !(typeof portfolioName === "string" && portfolioName.trim().length > 0)
  ) {
    return false;
  }
  const session = plan.tradingSession;
  if (!isPlainObject(session)) return false;
  const start = typeof session.start === "string" ? session.start : "";
  const end = typeof session.end === "string" ? session.end : "";
  if (!TIME_RE.test(start) || !TIME_RE.test(end) || start >= end) return false;
  return true;
}

function isKavachIdentityValid(plan: any, strategy: Strategy): boolean {
  if (!isPlainObject(plan)) return false;
  if (plan.version !== "1.0") return false;
  if (!Number.isInteger(plan.configVersion) || plan.configVersion < 1) return false;
  if (!KAVACH_EXPIRY_TYPES.includes(plan.expiryType)) return false;
  if (typeof plan.underlying !== "string" || !plan.underlying.trim()) return false;
  const marketNames = strategyMarketNames(strategy);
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

function isKavachRiskPolicyConsistent(plan: any, riskPolicy: RiskManagementPolicy | undefined | null): boolean {
  if (!isPlainObject(plan)) return false;
  if (plan.adjustmentRulesEnabled !== true) {
    // Disabled plans do not require an enabled adjustment policy; enabled-stage
    // consistency with the disabled flag is part of canonical plan validation.
    return true;
  }
  if (!riskPolicy || !isPlainObject(riskPolicy.adjustment)) return false;
  const adjustment = riskPolicy.adjustment;
  if (adjustment.enabled !== true) return false;
  const permitted = (Array.isArray(adjustment.permittedAdjustmentTypes)
    ? adjustment.permittedAdjustmentTypes
    : []
  )
    .map((type) => String(type).trim().toUpperCase())
    .filter(Boolean);
  const stages = Array.isArray(plan.stages) ? plan.stages : [];
  const enabledStages = stages.filter((stage: any) => isPlainObject(stage) && stage.enabled === true);
  for (const stage of enabledStages) {
    const type = isPlainObject(stage.template) ? stage.template.type : undefined;
    if (typeof type === "string" && type.trim()) {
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
    if (typeof adjustment.id === "string" && adjustment.id.trim()) {
      if (ids.has(adjustment.id)) return false;
      ids.add(adjustment.id);
    }
  }
  for (const adjustment of adjustments) {
    if (!isPlainObject(adjustment)) return false;
    const type = String(adjustment.type ?? "").trim();
    const action = String(adjustment.action ?? "").trim();
    if (!VALID_ADJUSTMENT_TYPES.has(type) || !action) return false;
    if (typeof adjustment.maxExecutions === "number" && adjustment.maxExecutions < 0) return false;
    if (typeof adjustment.coolingPeriod === "number" && adjustment.coolingPeriod < 0) return false;
    if (
      adjustment.actionParameters !== undefined &&
      !isPlainObject(adjustment.actionParameters)
    ) {
      return false;
    }
    if (adjustment.dependencies !== undefined) {
      if (!Array.isArray(adjustment.dependencies) || adjustment.dependencies.some((d: unknown) => typeof d !== "string")) {
        return false;
      }
      for (const dep of adjustment.dependencies as string[]) {
        if (dep === adjustment.id || !ids.has(dep)) return false;
      }
    }
  }
  return true;
}

function extractKavachAndAdjustmentFacts(strategy: Strategy): {
  kavach: BuilderReadinessKavachFacts;
  adjustments: BuilderReadinessAdjustmentFacts;
} {
  const plan = strategy.adjustmentPlan as KavachAdjustmentPlan | undefined | null;
  const planPresent = isPlainObject(plan);
  const planValidation = planPresent
    ? validateAdjustmentPlan(plan, strategy, strategy.riskPolicy ?? null)
    : { valid: false, errors: ["missing"], warnings: [] };
  const planValid = planPresent && planValidation.valid;
  const adjustmentRulesEnabled = planPresent && (plan as any).adjustmentRulesEnabled === true;
  const stages = planPresent && Array.isArray((plan as any).stages) ? (plan as any).stages : [];
  const enabledStages: any[] = stages.filter((stage: any) => isPlainObject(stage) && stage.enabled === true);
  const enabledStageCount = enabledStages.length;
  const allEnabledStagesHaveTrigger =
    enabledStageCount > 0 && enabledStages.every((stage) => stageHasActiveTrigger(stage));
  const hasEnabledStageTrigger = allEnabledStagesHaveTrigger;
  const stageConstraintsValid =
    enabledStageCount > 0 &&
    planValid &&
    enabledStages.every((stage) => stageHasConstraintObjects(stage));
  const riskPolicyConsistent = isKavachRiskPolicyConsistent(plan, strategy.riskPolicy ?? null);
  const adjustment = strategy.riskPolicy?.adjustment;
  const adjustmentLimitsConfigured =
    Boolean(adjustment) &&
    adjustment?.enabled === true &&
    Number.isInteger(adjustment?.maxAdjustmentCount) &&
    (adjustment?.maxAdjustmentCount ?? 0) >= 1 &&
    typeof adjustment?.adjustmentLossThreshold === "number" &&
    Number.isFinite(adjustment.adjustmentLossThreshold) &&
    adjustment.adjustmentLossThreshold > 0;

  return {
    kavach: {
      planPresent,
      planValid,
      monitoringConfigValid: planPresent && isMonitoringConfigValid(plan),
      identityValid: planPresent && isKavachIdentityValid(plan, strategy),
      hasEnabledStageTrigger,
      riskPolicyConsistent,
      adjustmentRulesEnabled,
      enabledStageCount,
    },
    adjustments: {
      hasEnabledStages: enabledStageCount > 0,
      allEnabledStagesHaveTrigger,
      stageConstraintsValid,
      legacyAdjustmentsValid: areLegacyAdjustmentsValid(strategy.adjustments),
      adjustmentLimitsConfigured,
    },
  };
}

function positiveNumber(value: unknown): boolean {
  const num = finiteNumber(value);
  return num !== null && num > 0;
}

/**
 * Extract normalized readiness facts from a Strategy plus optional runtime
 * evidence/options. Pure; does not mutate the strategy or perform I/O.
 */
export function extractBuilderReadinessFacts(
  strategy: Strategy,
  options: BuilderReadinessExtractionOptions = {},
): BuilderReadinessFacts {
  const legs = Array.isArray(strategy.legs) ? strategy.legs : [];
  const enabledLegs = legs.filter((leg) => leg && (leg as any).enabled !== false);
  const enabledLegCount = enabledLegs.length;
  const allEnabledLegsValid = enabledLegCount > 0 && enabledLegs.every(isEnabledLegValid);

  const entryGroups = strategy.entryRules?.groups ?? [];
  const entryLeafCount = Array.isArray(entryGroups)
    ? entryGroups.reduce((sum, group) => sum + countActiveRuleLeaves(group), 0)
    : 0;
  const hasExitRules =
    Boolean(strategy.exit?.enabled) ||
    legs.some((leg) => Boolean((leg as any)?.exitType));
  const hasStopLoss =
    Boolean(strategy.stopLoss?.enabled) ||
    Boolean(strategy.riskPolicy?.stopLoss?.enabled);
  const riskPolicyStop = strategy.riskPolicy?.stopLoss;
  const hasRiskPolicyStop =
    Boolean(riskPolicyStop) &&
    riskPolicyStop?.enabled === true &&
    riskPolicyStop?.exitAllPositions === true;
  const hasPositionOrPortfolioLimit =
    positiveNumber(strategy.portfolio?.maxCapital) ||
    positiveNumber(strategy.portfolio?.maxMargin) ||
    positiveNumber(strategy.position?.maxPosition);

  const marketNames = strategyMarketNames(strategy);
  const hasName = Boolean(strategy.info?.name && strategy.info.name.trim());
  const hasFamily = Boolean(strategy.info?.family && String(strategy.info.family).trim());

  const { kavach, adjustments } = extractKavachAndAdjustmentFacts(strategy);

  const strategyVersion =
    options.strategyVersion ?? (strategy.info?.version ? String(strategy.info.version) : "");
  const planConfigHash =
    options.planConfigHash !== undefined
      ? options.planConfigHash
      : strategy.adjustmentPlan?.configHash ?? null;
  const runtimeEvidence = classifyKavachAdjustmentEvidence(options.runtimeStatus ?? null, {
    strategyVersion,
    planConfigHash,
  });

  const openCriticalBugsRaw = finiteNumber(options.openCriticalBugs);
  const openCriticalBugs =
    openCriticalBugsRaw !== null && openCriticalBugsRaw > 0
      ? Math.floor(openCriticalBugsRaw)
      : 0;

  return {
    core: {
      hasName,
      hasFamily,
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
    kavach,
    adjustments,
    runtime: runtimeEvidence.facts,
    options: {
      emergencyStopped: options.emergencyStopped === true,
      openCriticalBugs,
      blockedTests: options.blockedTests === true,
      testStatusUnavailable: options.testStatusUnavailable === true,
    },
  };
}

// ============================================================
// Pure scoring (shared conformance vectors)
// ============================================================

export interface BuilderBlockerAction {
  code: string;
  message: string;
  /** Wizard step to open when actionable (1-10); null for informational/cap blockers. */
  step: number | null;
}

const BLOCKER_ACTIONS: Record<string, { message: string; step: number | null }> = {
  CORE_NAME_MISSING: { message: "Add a strategy name (Step 1)", step: 1 },
  CORE_FAMILY_MISSING: { message: "Choose a strategy family (Step 1)", step: 1 },
  CORE_MARKET_MISSING: { message: "Select a market or underlying (Step 1)", step: 1 },
  CORE_LEGS_MISSING: { message: "Add at least one enabled leg (Step 2)", step: 2 },
  CORE_LEGS_INVALID: { message: "Fix invalid enabled leg fields (Step 2)", step: 2 },
  RISK_ENTRY_RULES_MISSING: { message: "Configure entry rules (Step 3)", step: 3 },
  RISK_EXIT_MISSING: { message: "Configure exit rules (Step 8)", step: 8 },
  RISK_STOP_LOSS_MISSING: { message: "Enable a stop loss (Step 7)", step: 7 },
  RISK_POLICY_STOP_MISSING: { message: "Enable the final riskPolicy stop loss with exit-all (Step 7)", step: 7 },
  RISK_LIMITS_MISSING: { message: "Set max capital/margin or max position (Step 7)", step: 7 },
  KAVACH_PLAN_MISSING: { message: "Configure the Kavach adjustment plan (Step 7 → Kavach)", step: 7 },
  KAVACH_PLAN_INVALID: { message: "Fix Kavach adjustment plan validation errors (Step 7 → Kavach)", step: 7 },
  KAVACH_MONITORING_INVALID: { message: "Fix Kavach monitoring/session config (Step 7 → Kavach)", step: 7 },
  KAVACH_IDENTITY_INVALID: { message: "Align Kavach underlying/expiry identity with the strategy market (Step 7 → Kavach)", step: 7 },
  KAVACH_STAGE_TRIGGER_MISSING: { message: "Add an enabled Kavach stage with a delta, price or rule trigger (Step 7 → Kavach)", step: 7 },
  KAVACH_RISK_POLICY_MISMATCH: { message: "Align Kavach templates and max count with riskPolicy (Step 7)", step: 7 },
  KAVACH_RULES_DISABLED: { message: "Kavach adjustment rules are disabled; enable them if adjustments are intended (Step 7 → Kavach)", step: 7 },
  ADJUSTMENT_STAGES_MISSING: { message: "Add at least one enabled Kavach adjustment stage (Step 7 → Kavach)", step: 7 },
  ADJUSTMENT_TRIGGER_MISSING: { message: "Enable a trigger on every enabled Kavach stage (Step 7 → Kavach)", step: 7 },
  ADJUSTMENT_CONSTRAINTS_INVALID: { message: "Fix stage dependencies, order constraints or recovery (Step 7 → Kavach)", step: 7 },
  ADJUSTMENT_LEGACY_INVALID: { message: "Fix legacy adjustment templates (Step 6)", step: 6 },
  ADJUSTMENT_LIMITS_MISSING: { message: "Configure riskPolicy adjustment limits and threshold (Step 7)", step: 7 },
  RUNTIME_EVIDENCE_UNAVAILABLE: { message: "Kuber Alpha adjustment-trade evidence unavailable (read-only)", step: null },
  RUNTIME_NOT_EXERCISED: { message: "No adjustment trades observed yet (Kuber Alpha read-only)", step: null },
  RUNTIME_ATTENTION: { message: "Adjustment trades need attention: pending execution/alert or stale binding", step: null },
  RUNTIME_FAILED: { message: "Adjustment trade evidence shows a failed/rejected execution or alert", step: null },
  RUNTIME_BINDING_INVALID: { message: "Kavach binding is invalid or stale for this strategy version", step: null },
  CAP_EMERGENCY_STOP: { message: "Emergency stop is active", step: null },
  CAP_OPEN_CRITICAL_BUGS: { message: "Open critical testing bugs", step: null },
  CAP_TESTS_BLOCKED: { message: "Test release is blocked", step: null },
  CAP_TEST_STATUS_UNAVAILABLE: { message: "Test status unavailable", step: null },
};

export function builderBlockerAction(code: string): BuilderBlockerAction {
  const known = BLOCKER_ACTIONS[code];
  if (known) return { code, ...known };
  return {
    code,
    message: code.replace(/^CAP_/, "").replace(/_/g, " ").toLowerCase(),
    step: null,
  };
}

const CAP_REASON_LABELS: Record<string, string> = {
  CAP_EMERGENCY_STOP: "Emergency stop active",
  CAP_KAVACH_PLAN_INVALID: "Kavach adjustment plan invalid",
  CAP_TESTS_BLOCKED: "Tests blocked",
  CAP_ADJUSTMENT_CONFIG_INCOMPLETE: "Adjustment configuration incomplete",
  CAP_OPEN_CRITICAL_BUGS: "Open critical bugs",
  CAP_RUNTIME_EVIDENCE_FAILED: "Adjustment trade evidence failed",
  CAP_TEST_STATUS_UNAVAILABLE: "Test status unavailable",
  CAP_KAVACH_PLAN_MISSING: "Kavach adjustment plan missing",
  CAP_RUNTIME_BINDING_INVALID: "Kavach binding invalid",
  CAP_RUNTIME_EVIDENCE_ATTENTION: "Adjustment trade evidence needs attention",
  CAP_RUNTIME_EVIDENCE_UNVERIFIED: "Kuber Alpha adjustment-trade evidence unverified",
};

export function builderCapReasonLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  return CAP_REASON_LABELS[code] ?? code.replace(/^CAP_/, "").replace(/_/g, " ").toLowerCase();
}

export function builderRuntimeEvidenceLabel(status: BuilderRuntimeEvidenceStatus): string {
  switch (status) {
    case "READY":
      return "Adjustment trades verified";
    case "NOT_EXERCISED":
      return "No adjustment trades yet";
    case "ATTENTION":
      return "Adjustment trades need attention";
    case "FAILED":
      return "Adjustment trade evidence failed";
    default:
      return "Adjustment trade evidence unavailable";
  }
}

export function builderReadinessBand(score: number): { band: BuilderReadinessBand; label: string } {
  const normalized = Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
  if (normalized >= 85) return { band: "ready", label: "Ready for handoff" };
  if (normalized >= 65) return { band: "almost_ready", label: "Almost ready" };
  if (normalized >= 40) return { band: "in_progress", label: "In progress" };
  if (normalized > 0) return { band: "needs_work", label: "Needs work" };
  return { band: "not_started", label: "Not started" };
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
  if (runtimeFacts.evidenceStatus === "READY" && runtimeFacts.bindingValid) {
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
  if (!coreFacts.hasName) blockerCodes.push("CORE_NAME_MISSING");
  if (!coreFacts.hasFamily) blockerCodes.push("CORE_FAMILY_MISSING");
  if (!coreFacts.hasMarket) blockerCodes.push("CORE_MARKET_MISSING");
  if (coreFacts.enabledLegCount <= 0) blockerCodes.push("CORE_LEGS_MISSING");
  else if (!coreFacts.allEnabledLegsValid) blockerCodes.push("CORE_LEGS_INVALID");

  if (!riskFacts.hasEntryRules) blockerCodes.push("RISK_ENTRY_RULES_MISSING");
  if (!riskFacts.hasExitRules) blockerCodes.push("RISK_EXIT_MISSING");
  if (!riskFacts.hasStopLoss) blockerCodes.push("RISK_STOP_LOSS_MISSING");
  if (!riskFacts.hasRiskPolicyStop) blockerCodes.push("RISK_POLICY_STOP_MISSING");
  if (!riskFacts.hasPositionOrPortfolioLimit) blockerCodes.push("RISK_LIMITS_MISSING");

  if (!kavachFacts.planPresent) {
    blockerCodes.push("KAVACH_PLAN_MISSING");
  } else if (!kavachFacts.planValid) {
    blockerCodes.push("KAVACH_PLAN_INVALID");
  } else {
    if (!kavachFacts.monitoringConfigValid) blockerCodes.push("KAVACH_MONITORING_INVALID");
    if (!kavachFacts.identityValid) blockerCodes.push("KAVACH_IDENTITY_INVALID");
    if (
      kavachFacts.adjustmentRulesEnabled &&
      (!kavachFacts.hasEnabledStageTrigger || kavachFacts.enabledStageCount <= 0)
    ) {
      blockerCodes.push("KAVACH_STAGE_TRIGGER_MISSING");
    }
    if (!kavachFacts.riskPolicyConsistent) blockerCodes.push("KAVACH_RISK_POLICY_MISMATCH");
    if (!kavachFacts.adjustmentRulesEnabled) blockerCodes.push("KAVACH_RULES_DISABLED");
  }

  if (kavachFacts.adjustmentRulesEnabled && !adjustmentFacts.hasEnabledStages) {
    blockerCodes.push("ADJUSTMENT_STAGES_MISSING");
  }
  if (adjustmentFacts.hasEnabledStages && !adjustmentFacts.allEnabledStagesHaveTrigger) {
    blockerCodes.push("ADJUSTMENT_TRIGGER_MISSING");
  }
  if (adjustmentFacts.hasEnabledStages && !adjustmentFacts.stageConstraintsValid) {
    blockerCodes.push("ADJUSTMENT_CONSTRAINTS_INVALID");
  }
  if (!adjustmentFacts.legacyAdjustmentsValid) blockerCodes.push("ADJUSTMENT_LEGACY_INVALID");
  if (kavachFacts.adjustmentRulesEnabled && !adjustmentFacts.adjustmentLimitsConfigured) {
    blockerCodes.push("ADJUSTMENT_LIMITS_MISSING");
  }

  const runtimeStatus = runtimeFacts.evidenceStatus;
  if (runtimeStatus === "UNAVAILABLE") blockerCodes.push("RUNTIME_EVIDENCE_UNAVAILABLE");
  else if (runtimeStatus === "NOT_EXERCISED") blockerCodes.push("RUNTIME_NOT_EXERCISED");
  else if (runtimeStatus === "ATTENTION") blockerCodes.push("RUNTIME_ATTENTION");
  else if (runtimeStatus === "FAILED") blockerCodes.push("RUNTIME_FAILED");
  else if (runtimeStatus === "READY" && !runtimeFacts.bindingValid) {
    blockerCodes.push("RUNTIME_BINDING_INVALID");
  }

  const optionFacts = facts.options;
  if (optionFacts.emergencyStopped) blockerCodes.push("CAP_EMERGENCY_STOP");
  if (optionFacts.openCriticalBugs > 0) blockerCodes.push("CAP_OPEN_CRITICAL_BUGS");
  if (optionFacts.blockedTests) blockerCodes.push("CAP_TESTS_BLOCKED");
  if (optionFacts.testStatusUnavailable) blockerCodes.push("CAP_TEST_STATUS_UNAVAILABLE");

  // Lowest cap wins; equal caps keep this priority order.
  const caps: Array<{ cap: number; code: string }> = [];
  const addCap = (condition: boolean, cap: number, code: string) => {
    if (condition) caps.push({ cap, code });
  };
  addCap(optionFacts.emergencyStopped, 20, "CAP_EMERGENCY_STOP");
  addCap(kavachFacts.planPresent && !kavachFacts.planValid, 40, "CAP_KAVACH_PLAN_INVALID");
  addCap(optionFacts.blockedTests, 40, "CAP_TESTS_BLOCKED");
  addCap(
    kavachFacts.adjustmentRulesEnabled &&
      (!adjustmentFacts.hasEnabledStages || !adjustmentFacts.allEnabledStagesHaveTrigger),
    50,
    "CAP_ADJUSTMENT_CONFIG_INCOMPLETE",
  );
  addCap(optionFacts.openCriticalBugs > 0, 50, "CAP_OPEN_CRITICAL_BUGS");
  addCap(runtimeStatus === "FAILED", 60, "CAP_RUNTIME_EVIDENCE_FAILED");
  addCap(optionFacts.testStatusUnavailable, 60, "CAP_TEST_STATUS_UNAVAILABLE");
  addCap(!kavachFacts.planPresent, 70, "CAP_KAVACH_PLAN_MISSING");
  addCap(runtimeStatus === "READY" && !runtimeFacts.bindingValid, 70, "CAP_RUNTIME_BINDING_INVALID");
  addCap(runtimeStatus === "ATTENTION", 75, "CAP_RUNTIME_EVIDENCE_ATTENTION");
  addCap(
    runtimeStatus === "UNAVAILABLE" || runtimeStatus === "NOT_EXERCISED",
    80,
    "CAP_RUNTIME_EVIDENCE_UNVERIFIED",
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

/**
 * Extract facts and compute Builder readiness for a strategy. Pure; no I/O and
 * no external calls (pass runtimeStatus from the read-only Kavach proxy).
 */
export function evaluateBuilderReadiness(
  strategy: Strategy,
  options: BuilderReadinessExtractionOptions = {},
): BuilderReadinessEvaluation {
  const runtimeEvidence = classifyKavachAdjustmentEvidence(options.runtimeStatus ?? null, {
    strategyVersion:
      options.strategyVersion ?? (strategy.info?.version ? String(strategy.info.version) : ""),
    planConfigHash:
      options.planConfigHash !== undefined
        ? options.planConfigHash
        : strategy.adjustmentPlan?.configHash ?? null,
  });
  const facts = extractBuilderReadinessFacts(strategy, options);
  const result = computeBuilderReadinessScore(facts);
  return { result, facts, runtimeEvidence };
}
