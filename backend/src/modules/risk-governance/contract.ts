/**
 * Master Risk Governance — shared versioned contract (v1.0).
 *
 * This file is the Strategy Factory reference implementation of the seven mandatory
 * governance fields. Kuber Alpha has a mirrored validator
 * (KuberAlpha.Engine/ControlPlane/RiskGovernance/StrategyRiskGovernanceContract.cs).
 * Both applications MUST keep field names, identifiers, validation rules and
 * policy versions identical. Do not create independent risk definitions.
 */

export const RISK_GOVERNANCE_SCHEMA_VERSION = '1.0';
export const RISK_GOVERNANCE_CONTRACT_DOCUMENT_TYPE = 'MASTER_RISK_GOVERNANCE_STRATEGY_CONFIG';

export const RISK_GOVERNANCE_FIELDS = [
  'OWNER_USER_ID_CLIENT_ID',
  'STANDARD_RISK_PERCENT',
  'MAXIMUM_LOSS',
  'AGGREGATE_RISK',
  'MAXIMUM_CAPITAL',
  'MAXIMUM_STRATEGIES',
  'EXCEPTION_CEILING',
] as const;

export type RiskGovernanceFieldCode = (typeof RISK_GOVERNANCE_FIELDS)[number];

export const RISK_GOVERNANCE_STATUSES = [
  'DRAFT',
  'RISK_CONFIGURATION_PENDING',
  'RISK_VALIDATION_FAILED',
  'APPROVED',
  'READY_FOR_KUBER_ALPHA',
] as const;

export type RiskGovernanceStatus = (typeof RISK_GOVERNANCE_STATUSES)[number];

export const APPROVAL_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const;
export type RiskGovernanceApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const EXCEPTION_STATUSES = ['NONE', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED'] as const;
export type RiskGovernanceExceptionStatus = (typeof EXCEPTION_STATUSES)[number];

export const AUTHORIZED_APPROVER_ROLES = ['risk_approver', 'risk_admin', 'approver', 'admin', 'super_admin'] as const;

export interface RiskGovernanceAggregateRiskConfig {
  maxAggregateRiskAmount: number;
  maxAggregateRiskPercent: number;
  policyReference: string;
}

export interface RiskGovernanceExceptionCeiling {
  standardRiskPercent: number;
  requestedExceptionRiskPercent: number;
  maxApprovedExceptionPercent: number;
  maxExceptionLossAmount: number;
  justification: string;
  requestedBy?: string;
  authorizedApprover: string;
  authorizedApproverRole: string;
  approvedAt: string | null;
  effectiveDate: string | null;
  expiryDate: string | null;
  status: RiskGovernanceExceptionStatus;
}

export interface RiskGovernancePolicyReference {
  policyId: string;
  policyVersion: number;
  masterPolicyVersion: number;
  policyHash?: string | null;
}

export interface RiskGovernanceContract {
  schemaVersion: string;
  riskConfigId: string;
  riskConfigVersion: number;
  ownerUserId: string;
  clientId: string;
  standardRiskPercent: number;
  capitalBasis: number;
  standardRiskAmount: number;
  maximumLoss: number;
  maximumCapital: number;
  maximumStrategies: number;
  aggregateRisk: RiskGovernanceAggregateRiskConfig;
  exceptionCeiling: RiskGovernanceExceptionCeiling;
  policyReference: RiskGovernancePolicyReference;
  approvalStatus: RiskGovernanceApprovalStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  effectiveDate: string | null;
  lastUpdatedAt: string;
  // Sprint 6: persisted last-editor identity (on the strategy's riskGovernance JSON row),
  // used for maker-checker even if the audit write is best-effort/unavailable.
  lastEditedBy?: string | null;
  lastEditedByRole?: string | null;
  lastEditedAt?: string | null;
}

export interface MasterRiskPolicyDocument {
  policyId: string;
  policyType: 'MASTER';
  version: number;
  active: boolean;
  totalFundCapital: number;
  maxPortfolioLossAmount: number;
  maxPortfolioLossPercent: number;
  globalDailyLossLimitAmount: number;
  globalDailyLossLimitPercent: number;
  maxPortfolioExposureAmount: number;
  maxExposurePercentOfFund: number;
  maxMarginUtilizationPercent: number;
  maxRiskPercentPerStrategy: number;
  maxStrategyLossAmountCap: number;
  updatedBy?: string;
  updatedAt?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface UserRiskPolicyDocument {
  policyId: string;
  policyType: 'USER';
  ownerUserId: string;
  clientId: string;
  displayName?: string;
  version: number;
  active: boolean;
  maxRiskPercentPerStrategy: number;
  maxStrategyLossAmount: number;
  maxAggregateRiskAmount: number;
  maxCapitalAllocated: number;
  maxStrategies: number;
  canRequestExceptions: boolean;
  maxExceptionRiskPercent: number;
  maxExceptionLossAmount: number;
  updatedBy?: string;
  updatedAt?: string;
  reason?: string;
  [key: string]: unknown;
}

export type RiskGovernancePolicyDocument = MasterRiskPolicyDocument | UserRiskPolicyDocument;

export interface RiskGovernanceCheck {
  field: RiskGovernanceFieldCode | 'POLICY_REFERENCE' | 'APPROVAL_STATUS';
  code: string;
  label: string;
  passed: boolean;
  message: string;
  expected?: string;
  actual?: string;
}

export interface RiskGovernanceMetrics {
  standardRiskPercent: number;
  capitalBasis: number;
  calculatedStandardRiskAmount: number;
  maximumLoss: number;
  effectiveRiskPercent: number;
  effectiveMaxLoss: number;
  aggregateRisk: {
    existingActiveRisk: number;
    openPositionsRisk: number;
    proposedRisk: number;
    combinedRisk: number;
    maxAllowedAmount: number;
    limitPercent: number;
    utilizationPercent: number;
    remainingCapacity: number;
  };
  capital: {
    alreadyAllocated: number;
    proposedAllocated: number;
    combinedAllocated: number;
    maxAllowed: number;
    available: number;
    utilizationPercent: number;
  };
  strategies: {
    activeCount: number;
    pendingActivationCount: number;
    proposedCount: number;
    combinedCount: number;
    maxAllowed: number;
    remainingCapacity: number;
  };
  exception: {
    required: boolean;
    approved: boolean;
    status: string;
    effectiveRiskPercent: number;
    effectiveMaxLoss: number;
  };
}

export interface RiskGovernanceGoNoGoReport {
  schemaVersion: string;
  strategyId: string | null;
  evaluatedAt: string;
  decision: 'GO' | 'NO_GO';
  goNoGo: boolean;
  fieldChecksPassed: boolean;
  approvalSatisfied: boolean;
  governanceStatus: RiskGovernanceStatus;
  riskConfigId: string | null;
  riskConfigVersion: number;
  checks: RiskGovernanceCheck[];
  fields: Record<RiskGovernanceFieldCode, { passed: boolean; message: string; code: string }>;
  reasons: string[];
  metrics: RiskGovernanceMetrics;
  policyReference: RiskGovernancePolicyReference | null;
  masterPolicyVersion: number;
}

export interface RiskGovernanceEvaluationContext {
  contract: RiskGovernanceContract | null | undefined;
  strategyId?: string | null;
  strategyOwnerId?: string | null;
  ownerUserExists?: boolean;
  ownerUserActive?: boolean;
  currentMasterPolicy: MasterRiskPolicyDocument;
  masterPolicyVersion?: number;
  masterPolicyHash?: string | null;
  userPolicy: UserRiskPolicyDocument | null | undefined;
  existingActiveRiskAmount?: number;
  openPositionsRiskAmount?: number;
  existingAllocatedCapital?: number;
  activeStrategyCount?: number;
  pendingStrategyCount?: number;
  nowUtc?: Date;
  requirePublishedApproval?: boolean;
  /** KA only: existing KA strategy policy values to detect cross-application mismatch. */
  kaPolicy?: {
    approvalStatus?: string | null;
    maxRiskPercent?: number | null;
    maxAbsoluteLoss?: number | null;
    allocatedFund?: number | null;
    ownerUserId?: string | null;
    clientId?: string | null;
  } | null;
  /** KA only: whether a valid KA-approved exception covers the requested exception. */
  kaApprovedException?: {
    exceptionId?: string | null;
    status?: string | null;
    requestedRiskPercent?: number | null;
    requestedMaxLoss?: number | null;
    expiryDateUtc?: string | null;
    effectiveFromUtc?: string | null;
  } | null;
  /** KA only: previous intake evaluated master policy version / config version for change detection. */
  lastEvaluatedMasterPolicyVersion?: number | null;
  previousEvaluatedRiskConfigId?: string | null;
  previousEvaluatedRiskConfigVersion?: number | null;
  kaPolicyApproved?: boolean;
}

export class RiskGovernanceError extends Error {
  code: string;
  field?: string;
  details?: unknown;
  constructor(code: string, message: string, field?: string, details?: unknown) {
    super(message);
    this.name = 'RiskGovernanceError';
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeStandardRiskAmount(capitalBasis: number, standardRiskPercent: number): number {
  if (!Number.isFinite(capitalBasis) || !Number.isFinite(standardRiskPercent)) return 0;
  if (capitalBasis <= 0 || standardRiskPercent <= 0) return 0;
  return round2((capitalBasis * standardRiskPercent) / 100);
}

export function createDefaultMasterPolicy(now = new Date()): MasterRiskPolicyDocument {
  return {
    policyId: 'MASTER',
    policyType: 'MASTER',
    version: 1,
    active: true,
    totalFundCapital: 10_000_000,
    maxPortfolioLossAmount: 200_000,
    maxPortfolioLossPercent: 2,
    globalDailyLossLimitAmount: 200_000,
    globalDailyLossLimitPercent: 2,
    maxPortfolioExposureAmount: 5_000_000,
    maxExposurePercentOfFund: 50,
    maxMarginUtilizationPercent: 80,
    maxRiskPercentPerStrategy: 2,
    maxStrategyLossAmountCap: 200_000,
    updatedBy: 'system',
    updatedAt: now.toISOString(),
    reason: 'Platform bootstrap default — configure actual fund capital and limits before live use.',
  };
}

export function createDefaultUserPolicy(ownerUserId = '*', clientId = '', now = new Date()): UserRiskPolicyDocument {
  return {
    policyId: ownerUserId === '*' ? 'USER-DEFAULT' : `USER-${ownerUserId}${clientId ? `-${clientId}` : ''}`,
    policyType: 'USER',
    ownerUserId,
    clientId,
    displayName: 'Default client policy (1% standard / 2% with approved exception)',
    version: 1,
    active: true,
    maxRiskPercentPerStrategy: 1,
    maxStrategyLossAmount: 100_000,
    maxAggregateRiskAmount: 400_000,
    maxCapitalAllocated: 4_000_000,
    maxStrategies: 10,
    canRequestExceptions: true,
    maxExceptionRiskPercent: 2,
    maxExceptionLossAmount: 200_000,
    updatedBy: 'system',
    updatedAt: now.toISOString(),
    reason: 'Platform bootstrap default user policy',
  };
}

export function createDefaultExceptionCeiling(standardRiskPercent: number): RiskGovernanceExceptionCeiling {
  return {
    standardRiskPercent,
    requestedExceptionRiskPercent: 0,
    maxApprovedExceptionPercent: 0,
    maxExceptionLossAmount: 0,
    justification: '',
    requestedBy: '',
    authorizedApprover: '',
    authorizedApproverRole: '',
    approvedAt: null,
    effectiveDate: null,
    expiryDate: null,
    status: 'NONE',
  };
}

function finite(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function nonEmpty(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Normalises raw JSON into a complete contract object without inventing mandatory values. */
export function normalizeRiskGovernanceContract(raw: unknown, fallbackStandardRiskPercent = 0): RiskGovernanceContract | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, any>;
  const aggregateRaw = r.aggregateRisk && typeof r.aggregateRisk === 'object' ? r.aggregateRisk : {};
  const exceptionRaw = r.exceptionCeiling && typeof r.exceptionCeiling === 'object' ? r.exceptionCeiling : {};
  const refRaw = r.policyReference && typeof r.policyReference === 'object' ? r.policyReference : {};
  return {
    schemaVersion: nonEmpty(r.schemaVersion) || RISK_GOVERNANCE_SCHEMA_VERSION,
    riskConfigId: nonEmpty(r.riskConfigId),
    riskConfigVersion: Math.max(0, Math.trunc(finite(r.riskConfigVersion, 0))),
    ownerUserId: nonEmpty(r.ownerUserId),
    clientId: nonEmpty(r.clientId),
    standardRiskPercent: finite(r.standardRiskPercent, fallbackStandardRiskPercent),
    capitalBasis: finite(r.capitalBasis, 0),
    standardRiskAmount: finite(r.standardRiskAmount, 0),
    maximumLoss: finite(r.maximumLoss, 0),
    maximumCapital: finite(r.maximumCapital, 0),
    maximumStrategies: Math.trunc(finite(r.maximumStrategies, 0)),
    aggregateRisk: {
      maxAggregateRiskAmount: finite(aggregateRaw.maxAggregateRiskAmount, 0),
      maxAggregateRiskPercent: finite(aggregateRaw.maxAggregateRiskPercent, 0),
      policyReference: nonEmpty(aggregateRaw.policyReference),
    },
    exceptionCeiling: {
      standardRiskPercent: finite(exceptionRaw.standardRiskPercent, finite(r.standardRiskPercent, 0)),
      requestedExceptionRiskPercent: finite(exceptionRaw.requestedExceptionRiskPercent, 0),
      maxApprovedExceptionPercent: finite(exceptionRaw.maxApprovedExceptionPercent, 0),
      maxExceptionLossAmount: finite(exceptionRaw.maxExceptionLossAmount, 0),
      justification: nonEmpty(exceptionRaw.justification),
      requestedBy: nonEmpty(exceptionRaw.requestedBy),
      authorizedApprover: nonEmpty(exceptionRaw.authorizedApprover),
      authorizedApproverRole: nonEmpty(exceptionRaw.authorizedApproverRole),
      approvedAt: isoOrNull(exceptionRaw.approvedAt),
      effectiveDate: isoOrNull(exceptionRaw.effectiveDate),
      expiryDate: isoOrNull(exceptionRaw.expiryDate),
      status: (EXCEPTION_STATUSES as readonly string[]).includes(String(exceptionRaw.status || '').toUpperCase())
        ? (String(exceptionRaw.status).toUpperCase() as RiskGovernanceExceptionStatus)
        : 'NONE',
    },
    policyReference: {
      policyId: nonEmpty(refRaw.policyId),
      policyVersion: Math.trunc(finite(refRaw.policyVersion, 0)),
      masterPolicyVersion: Math.trunc(finite(refRaw.masterPolicyVersion, finite(refRaw.policyVersion, 0))),
      policyHash: nonEmpty(refRaw.policyHash) || null,
    },
    approvalStatus: (APPROVAL_STATUSES as readonly string[]).includes(String(r.approvalStatus || '').toUpperCase())
      ? (String(r.approvalStatus).toUpperCase() as RiskGovernanceApprovalStatus)
      : 'DRAFT',
    approvedBy: nonEmpty(r.approvedBy) || null,
    approvedAt: isoOrNull(r.approvedAt),
    effectiveDate: isoOrNull(r.effectiveDate),
    lastUpdatedAt: isoOrNull(r.lastUpdatedAt) || new Date().toISOString(),
    lastEditedBy: nonEmpty(r.lastEditedBy) || null,
    lastEditedByRole: nonEmpty(r.lastEditedByRole) || null,
    lastEditedAt: isoOrNull(r.lastEditedAt),
  };
}

/**
 * Exception approval state is server-managed: requestException() and
 * decideException() are the only workflows allowed to transition it. Generic
 * strategy saves must not be able to fabricate an APPROVED exception.
 */
export function resolveServerManagedExceptionCeiling(
  previous: Pick<RiskGovernanceContract, 'ownerUserId' | 'clientId' | 'standardRiskPercent' | 'exceptionCeiling'> | null | undefined,
  incoming: Pick<RiskGovernanceContract, 'ownerUserId' | 'clientId' | 'standardRiskPercent' | 'exceptionCeiling'>,
  allowExceptionTransition = false,
): RiskGovernanceExceptionCeiling {
  if (allowExceptionTransition) return incoming.exceptionCeiling;
  const prev = previous?.exceptionCeiling;
  if (prev) {
    const ownerChanged = (previous?.ownerUserId || '').trim() !== (incoming.ownerUserId || '').trim();
    const clientChanged = (previous?.clientId || '').trim() !== (incoming.clientId || '').trim();
    const standardRiskChanged =
      Math.abs(Number(previous?.standardRiskPercent || 0) - Number(incoming.standardRiskPercent || 0)) > 0.0001;
    if (!ownerChanged && !clientChanged && !standardRiskChanged) {
      return { ...prev, standardRiskPercent: incoming.standardRiskPercent };
    }
  }
  return createDefaultExceptionCeiling(incoming.standardRiskPercent);
}

const TOLERANCE_PERCENT = 0.0001;
const TOLERANCE_AMOUNT = 0.01;

/**
 * Pure seven-field + policy + approval GO/NO-GO evaluator.
 * Every check returns an exact field-level message so operators can correct the issue.
 */
export function evaluateRiskGovernance(ctx: RiskGovernanceEvaluationContext): RiskGovernanceGoNoGoReport {
  const now = ctx.nowUtc ?? new Date();
  const master = ctx.currentMasterPolicy;
  const masterVersion = ctx.masterPolicyVersion ?? master.version;
  const user = ctx.userPolicy ?? null;
  const contract = ctx.contract ?? null;
  const checks: RiskGovernanceCheck[] = [];

  const add = (
    field: RiskGovernanceCheck['field'],
    code: string,
    label: string,
    passed: boolean,
    message: string,
    expected?: string,
    actual?: string,
  ) => {
    checks.push({ field, code, label, passed, message, expected, actual });
    return passed;
  };

  const emptyMetrics: RiskGovernanceMetrics = {
    standardRiskPercent: 0,
    capitalBasis: 0,
    calculatedStandardRiskAmount: 0,
    maximumLoss: 0,
    effectiveRiskPercent: 0,
    effectiveMaxLoss: 0,
    aggregateRisk: {
      existingActiveRisk: round2(ctx.existingActiveRiskAmount ?? 0),
      openPositionsRisk: round2(ctx.openPositionsRiskAmount ?? 0),
      proposedRisk: 0,
      combinedRisk: round2((ctx.existingActiveRiskAmount ?? 0) + (ctx.openPositionsRiskAmount ?? 0)),
      maxAllowedAmount: 0,
      limitPercent: 0,
      utilizationPercent: 0,
      remainingCapacity: 0,
    },
    capital: {
      alreadyAllocated: round2(ctx.existingAllocatedCapital ?? 0),
      proposedAllocated: 0,
      combinedAllocated: round2(ctx.existingAllocatedCapital ?? 0),
      maxAllowed: 0,
      available: 0,
      utilizationPercent: 0,
    },
    strategies: {
      activeCount: Math.max(0, Math.trunc(ctx.activeStrategyCount ?? 0)),
      pendingActivationCount: Math.max(0, Math.trunc(ctx.pendingStrategyCount ?? 0)),
      proposedCount: 1,
      combinedCount: Math.max(0, Math.trunc(ctx.activeStrategyCount ?? 0)) + Math.max(0, Math.trunc(ctx.pendingStrategyCount ?? 0)) + 1,
      maxAllowed: 0,
      remainingCapacity: 0,
    },
    exception: { required: false, approved: false, status: 'NONE', effectiveRiskPercent: 0, effectiveMaxLoss: 0 },
  };

  if (!contract) {
    for (const field of RISK_GOVERNANCE_FIELDS) {
      add(field, 'RISK_GOVERNANCE_FIELD_MISSING', fieldLabels[field], false, `Mandatory risk governance field '${fieldLabels[field]}' is missing.`);
    }
    add('POLICY_REFERENCE', 'RISK_GOVERNANCE_MISSING', 'Policy reference', false, 'Strategy has no published Master Risk Governance contract (definition.riskGovernance is missing).');
    add('APPROVAL_STATUS', 'RISK_GOVERNANCE_NOT_APPROVED', 'Approval status', false, 'Strategy risk configuration has not been approved.');
    return buildReport(ctx, contract, false, checks, emptyMetrics, masterVersion);
  }

  const ownerUserId = nonEmpty(contract.ownerUserId);
  const clientId = nonEmpty(contract.clientId);
  const ownerUser = ctx.ownerUserExists !== false && (ctx.ownerUserActive ?? true);
  const ownerMatches = !ctx.strategyOwnerId || ctx.strategyOwnerId === ownerUserId;
  const userMatches =
    !!user &&
    (user.ownerUserId === '*' || user.ownerUserId.toLowerCase() === ownerUserId.toLowerCase()) &&
    (!user.clientId || user.clientId.toLowerCase() === clientId.toLowerCase());
  const userPolicyMessage = !user
    ? 'No user/client risk policy applies to the strategy owner.'
    : !userMatches
      ? `User/client risk policy ${user.policyId} belongs to owner '${user.ownerUserId}' client '${user.clientId || '-'}', which does not match the strategy owner/client.`
      : ownerMatches
        ? ownerUser
          ? `Owner '${ownerUserId}' / client '${clientId}' authorized and mapped to the strategy.`
          : `Owner user '${ownerUserId}' is missing or inactive.`
        : `Strategy ownership mismatch: strategy owner '${ctx.strategyOwnerId}' does not match governance owner '${ownerUserId}'.`;
  const ownerPassed = !!ownerUserId && !!clientId && ownerUser && ownerMatches && !!user && userMatches;
  add(
    'OWNER_USER_ID_CLIENT_ID',
    ownerPassed ? 'OWNER_CLIENT_VALID' : !ownerUserId ? 'OWNER_USER_ID_MISSING' : !clientId ? 'CLIENT_ID_MISSING' : !ownerUser ? 'OWNER_USER_INVALID' : !ownerMatches ? 'STRATEGY_OWNER_MISMATCH' : 'CLIENT_OWNERSHIP_MISMATCH',
    'Owner User ID / Client ID',
    ownerPassed,
    ownerPassed ? userPolicyMessage : `${ownerUserId ? '' : 'Owner User ID is missing. '}${clientId ? '' : 'Client ID is missing. '}${userPolicyMessage}`.trim(),
    `authorized owner + client mapped to policy${user ? ` (${user.policyId})` : ''}`,
    `${ownerUserId || '-'} / ${clientId || '-'}`,
  );

  const standardRiskPercent = finite(contract.standardRiskPercent, 0);
  const capitalBasis = finite(contract.capitalBasis, 0);
  const calculatedRiskAmount = computeStandardRiskAmount(capitalBasis, standardRiskPercent);
  const maxLoss = finite(contract.maximumLoss, 0);
  const maxCapital = finite(contract.maximumCapital, 0);
  const maxStrategies = Math.trunc(finite(contract.maximumStrategies, 0));

  const exception = contract.exceptionCeiling;
  const exceptionConfigured = exception.status !== 'NONE';
  const exceptionNeededBase =
    standardRiskPercent > (user?.maxRiskPercentPerStrategy ?? 0) + TOLERANCE_PERCENT ||
    maxLoss > (user?.maxStrategyLossAmount ?? 0) + TOLERANCE_AMOUNT;
  const exceptionNeeded = exceptionNeededBase;
  const exceptionDateNow = now.getTime();
  const exceptionExpiry = exception.expiryDate ? new Date(exception.expiryDate).getTime() : NaN;
  const exceptionEffective = exception.effectiveDate ? new Date(exception.effectiveDate).getTime() : NaN;
  const exceptionTimedOut = Number.isFinite(exceptionExpiry) && exceptionExpiry < exceptionDateNow;
  const exceptionApproved =
    exception.status === 'APPROVED' &&
    !!exception.approvedAt &&
    !!exception.authorizedApprover &&
    !exceptionTimedOut &&
    (!Number.isFinite(exceptionEffective) || exceptionEffective <= exceptionDateNow + 1000);

  // ---- field 2: standard risk % ----
  const riskAmountMatches = Math.abs(finite(contract.standardRiskAmount, 0) - calculatedRiskAmount) <= TOLERANCE_AMOUNT;
  const standardWithin = standardRiskPercent > 0 && standardRiskPercent <= master.maxRiskPercentPerStrategy + TOLERANCE_PERCENT;
  const standardUserAllowed = !!user && standardRiskPercent <= user.maxRiskPercentPerStrategy + TOLERANCE_PERCENT;
  const standardViaException = exceptionNeeded && exceptionApproved && standardRiskPercent <= exception.maxApprovedExceptionPercent + TOLERANCE_PERCENT;
  let standardPassed = true;
  let standardCode = 'STANDARD_RISK_VALID';
  let standardMsg = `Standard risk ${standardRiskPercent}% of capital basis ₹${capitalBasis.toLocaleString('en-IN')} = ₹${calculatedRiskAmount.toLocaleString('en-IN')}, within policy.`;
  if (!(standardRiskPercent > 0)) {
    standardPassed = false; standardCode = 'STANDARD_RISK_PERCENT_MISSING'; standardMsg = 'Standard Risk % is missing or not positive.';
  } else if (!(capitalBasis > 0)) {
    standardPassed = false; standardCode = 'CAPITAL_ALLOCATION_BASIS_MISSING'; standardMsg = 'Capital allocation basis must be positive to calculate monetary risk.';
  } else if (!standardWithin) {
    standardPassed = false; standardCode = 'STANDARD_RISK_EXCEEDS_MASTER_CAP'; standardMsg = `Standard risk ${standardRiskPercent}% exceeds the absolute Master Risk Policy cap of ${master.maxRiskPercentPerStrategy}%.`;
  } else if (!riskAmountMatches) {
    standardPassed = false; standardCode = 'STANDARD_RISK_AMOUNT_MISMATCH'; standardMsg = `standardRiskAmount ₹${finite(contract.standardRiskAmount, 0)} does not equal calculated risk ₹${calculatedRiskAmount} (${standardRiskPercent}% × ₹${capitalBasis}).`;
  } else if (!standardUserAllowed && !standardViaException) {
    standardPassed = false; standardCode = 'STANDARD_RISK_EXCEEDS_USER_POLICY'; standardMsg = `Standard risk ${standardRiskPercent}% exceeds user/client standard limit ${user?.maxRiskPercentPerStrategy ?? 0}%; an approved exception within the exception ceiling is required.`;
  }
  add('STANDARD_RISK_PERCENT', standardCode, 'Standard Risk %', standardPassed, standardMsg, `<= ${Math.min(master.maxRiskPercentPerStrategy, user?.maxRiskPercentPerStrategy ?? master.maxRiskPercentPerStrategy)}% (or approved exception)`, `${standardRiskPercent}% / ₹${calculatedRiskAmount}`);

  // ---- exception ceiling validation (evaluated before max loss so effective limit is known) ----
  let exceptionPassed = true;
  let exceptionCode = 'EXCEPTION_CEILING_VALID';
  const exceptionMessages: string[] = [];
  const allowedRoles = new Set(AUTHORIZED_APPROVER_ROLES.map((r) => r.toLowerCase()));
  if (exceptionConfigured) {
    if (Math.abs(exception.standardRiskPercent - standardRiskPercent) > TOLERANCE_PERCENT) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_STANDARD_RISK_MISMATCH'; exceptionMessages.push(`Exception standard risk ${exception.standardRiskPercent}% does not match strategy standard risk ${standardRiskPercent}%.`);
    }
    if (exception.requestedExceptionRiskPercent > 0 && exception.maxApprovedExceptionPercent + TOLERANCE_PERCENT < exception.requestedExceptionRiskPercent) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_CEILING_EXCEEDED'; exceptionMessages.push(`Requested exception risk ${exception.requestedExceptionRiskPercent}% exceeds maximum approved exception percentage ${exception.maxApprovedExceptionPercent}%.`);
    }
    if (exception.status === 'PENDING_APPROVAL') {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_PENDING_APPROVAL'; exceptionMessages.push('Exception ceiling is PENDING_APPROVAL; an authorized approver must approve it before it can be used.');
    } else if (exception.status === 'REJECTED' || exception.status === 'REVOKED' || exception.status === 'EXPIRED') {
      exceptionPassed = false; exceptionCode = `EXCEPTION_${exception.status}`; exceptionMessages.push(`Exception ceiling status is ${exception.status}; an approved, effective exception is required.`);
    }
    if (exception.status === 'APPROVED' && !exception.approvedAt) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_APPROVAL_TIMESTAMP_MISSING'; exceptionMessages.push('Approved exception is missing the approval timestamp.');
    }
    if (exception.status === 'APPROVED' && exceptionTimedOut) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_EXPIRED'; exceptionMessages.push(`Exception ceiling expired on ${exception.expiryDate}.`);
    }
    if (exception.status === 'APPROVED' && Number.isFinite(exceptionEffective) && exceptionEffective > exceptionDateNow + 1000) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_NOT_YET_EFFECTIVE'; exceptionMessages.push(`Exception ceiling is not effective until ${exception.effectiveDate}.`);
    }
    if (exception.status === 'APPROVED' && (!exception.effectiveDate || !exception.expiryDate || !(exceptionExpiry > exceptionEffective))) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_EFFECTIVE_WINDOW_INVALID'; exceptionMessages.push('Exception effective date and expiry date must be present and expiry must be after effective date.');
    }
    if (exception.justification.trim().length < 5) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_JUSTIFICATION_REQUIRED'; exceptionMessages.push('Exception justification is required (minimum 5 characters).');
    }
    if (!exception.authorizedApprover) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_APPROVER_REQUIRED'; exceptionMessages.push('Authorized approver is required for an exception ceiling.');
    } else if (ownerUserId && exception.authorizedApprover.toLowerCase() === ownerUserId.toLowerCase()) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_UNAUTHORIZED_APPROVER'; exceptionMessages.push('Exception cannot be approved by the strategy owner (maker-checker violation).');
    }
    if (!allowedRoles.has(exception.authorizedApproverRole.toLowerCase())) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_UNAUTHORIZED_APPROVER_ROLE'; exceptionMessages.push(`Approver role '${exception.authorizedApproverRole || '-'}' is not an authorized exception approver role (${AUTHORIZED_APPROVER_ROLES.join(', ')}).`);
    }
    if (exception.maxApprovedExceptionPercent > master.maxRiskPercentPerStrategy + TOLERANCE_PERCENT) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_CEILING_EXCEEDS_MASTER_CAP'; exceptionMessages.push(`Maximum approved exception ${exception.maxApprovedExceptionPercent}% exceeds absolute Master Risk Policy cap ${master.maxRiskPercentPerStrategy}%.`);
    }
    if (user && exception.maxApprovedExceptionPercent > user.maxExceptionRiskPercent + TOLERANCE_PERCENT) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_CEILING_EXCEEDED'; exceptionMessages.push(`Maximum approved exception ${exception.maxApprovedExceptionPercent}% exceeds user exception ceiling ${user.maxExceptionRiskPercent}%.`);
    }
    if (exception.maxExceptionLossAmount > master.maxStrategyLossAmountCap + TOLERANCE_AMOUNT) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_CEILING_EXCEEDS_MASTER_CAP'; exceptionMessages.push(`Maximum exception loss ₹${exception.maxExceptionLossAmount} exceeds absolute Master Risk Policy loss cap ₹${master.maxStrategyLossAmountCap}.`);
    }
    if (user && exception.maxExceptionLossAmount > user.maxExceptionLossAmount + TOLERANCE_AMOUNT) {
      exceptionPassed = false; exceptionCode = 'EXCEPTION_LOSS_CEILING_EXCEEDED'; exceptionMessages.push(`Maximum exception loss ₹${exception.maxExceptionLossAmount} exceeds user exception loss ceiling ₹${user.maxExceptionLossAmount}.`);
    }
    if (!user?.canRequestExceptions && exceptionNeeded) {
      exceptionPassed = false; exceptionCode = 'EXCEPTIONS_NOT_ALLOWED'; exceptionMessages.push('User/client policy does not permit exception requests.');
    }
    if (exceptionNeeded) {
      if (exception.status !== 'APPROVED' || !exceptionApproved) {
        exceptionPassed = false;
        if (exceptionCode === 'EXCEPTION_CEILING_VALID') exceptionCode = exceptionTimedOut ? 'EXCEPTION_EXPIRED' : 'EXCEPTION_NOT_APPROVED';
        if (exceptionMessages.length === 0) exceptionMessages.push('Requested standard risk/loss exceeds the standard policy; an approved, effective exception ceiling is required.');
      } else {
        if (standardRiskPercent > exception.maxApprovedExceptionPercent + TOLERANCE_PERCENT) {
          exceptionPassed = false; exceptionCode = 'EXCEPTION_CEILING_EXCEEDED'; exceptionMessages.push(`Standard risk ${standardRiskPercent}% exceeds approved exception ceiling ${exception.maxApprovedExceptionPercent}%.`);
        }
        if (maxLoss > exception.maxExceptionLossAmount + TOLERANCE_AMOUNT) {
          exceptionPassed = false; exceptionCode = 'EXCEPTION_LOSS_CEILING_EXCEEDED'; exceptionMessages.push(`Maximum loss ₹${maxLoss} exceeds approved exception loss ceiling ₹${exception.maxExceptionLossAmount}.`);
        }
      }
    }
  } else if (exceptionNeeded) {
    exceptionPassed = false; exceptionCode = 'EXCEPTION_CEILING_REQUIRED'; exceptionMessages.push('Standard risk or maximum loss exceeds standard user/client policy; an approved exception ceiling is required.');
  }

  // KA: SF exception approval never automatically authorizes risk in Kuber Alpha.
  const kaPolicy = ctx.kaPolicy ?? null;
  if (ctx.kaPolicy !== undefined && exceptionNeeded) {
    const kaExc = ctx.kaApprovedException;
    const kaNow = exceptionDateNow;
    const kaEffective = kaExc?.effectiveFromUtc ? new Date(kaExc.effectiveFromUtc).getTime() : NaN;
    const kaExpiry = kaExc?.expiryDateUtc ? new Date(kaExc.expiryDateUtc).getTime() : NaN;
    const kaValid =
      !!kaExc &&
      String(kaExc.status || '').toUpperCase() === 'APPROVED' &&
      (kaExc.requestedRiskPercent ?? 0) + TOLERANCE_PERCENT >= standardRiskPercent &&
      (kaExc.requestedMaxLoss ?? 0) + TOLERANCE_AMOUNT >= maxLoss &&
      (!Number.isFinite(kaExpiry) || kaExpiry >= kaNow) &&
      (!Number.isFinite(kaEffective) || kaEffective <= kaNow + 1000);
    if (!kaValid) {
      exceptionPassed = false;
      if (exceptionCode === 'EXCEPTION_CEILING_VALID') exceptionCode = 'KA_EXCEPTION_NOT_APPROVED';
      exceptionMessages.push('Kuber Alpha has no approved, effective exception for this risk level; Strategy Factory exception approval is not sufficient (independent maker-checker approval is required in Kuber Alpha).');
    }
  }

  // ---- KA policy mismatch check for fields 1/2/3/5 ----
  const kaMismatches: string[] = [];
  if (kaPolicy) {
    if (kaPolicy.ownerUserId && ownerUserId && kaPolicy.ownerUserId.toLowerCase() !== ownerUserId.toLowerCase()) {
      kaMismatches.push(`KA policy owner '${kaPolicy.ownerUserId}' differs from published owner '${ownerUserId}'.`);
    }
    if (kaPolicy.clientId && clientId && kaPolicy.clientId.toLowerCase() !== clientId.toLowerCase()) {
      kaMismatches.push(`KA policy client '${kaPolicy.clientId}' differs from published client '${clientId}'.`);
    }
  }
  if (kaMismatches.length > 0) {
    // Ownership mismatch is field 1 failure.
    const last = checks.find((c) => c.field === 'OWNER_USER_ID_CLIENT_ID');
    if (last) {
      last.passed = false;
      last.code = 'KA_POLICY_OWNER_CLIENT_MISMATCH';
      last.message = `${last.message} ${kaMismatches.join(' ')}`.trim();
    }
  }

  if (exceptionConfigured) {
    add(
      'EXCEPTION_CEILING',
      exceptionPassed ? 'EXCEPTION_CEILING_VALID' : exceptionCode,
      'Exception Ceiling',
      exceptionPassed,
      exceptionPassed
        ? `Exception ceiling ${exception.status} is valid (${exception.maxApprovedExceptionPercent}% / ₹${exception.maxExceptionLossAmount}); ceiling is a maximum approval boundary, not automatic permission to trade.`
        : exceptionMessages.join(' '),
      `<= user ceiling ${user?.maxExceptionRiskPercent ?? 0}% / ₹${user?.maxExceptionLossAmount ?? 0}, authorized approver, effective window`,
      `${exception.status} ${exception.maxApprovedExceptionPercent}% / ₹${exception.maxExceptionLossAmount}`,
    );
  } else if (exceptionPassed) {
    add(
      'EXCEPTION_CEILING',
      'EXCEPTION_CEILING_NOT_REQUIRED',
      'Exception Ceiling',
      true,
      'No exception ceiling used; standard risk and maximum loss are within the applicable policy.',
    );
  } else {
    add('EXCEPTION_CEILING', exceptionCode, 'Exception Ceiling', false, exceptionMessages.join(' '), 'approved exception within ceiling', 'NONE');
  }

  // effective limits for metrics
  const effectiveRiskPercent = exceptionApproved && exceptionNeeded ? Math.max(standardRiskPercent, exception.maxApprovedExceptionPercent) : standardRiskPercent;
  const effectiveMaxLoss = exceptionApproved && exceptionNeeded ? Math.max(maxLoss, exception.maxExceptionLossAmount) : maxLoss;

  // ---- field 3: maximum loss ----
  const standardRiskAmountCapped = calculatedRiskAmount;
  let lossPassed = true;
  let lossCode = 'MAXIMUM_LOSS_VALID';
  let lossMsg = `Maximum loss ₹${maxLoss} is consistent with standard risk ₹${standardRiskAmountCapped} and within policy.`;
  if (!(maxLoss > 0)) {
    lossPassed = false; lossCode = 'MAXIMUM_LOSS_INVALID'; lossMsg = 'Maximum Loss must be a positive absolute INR value.';
  } else if (maxLoss > standardRiskAmountCapped + TOLERANCE_AMOUNT) {
    lossPassed = false; lossCode = 'MAXIMUM_LOSS_INCONSISTENT_WITH_STANDARD_RISK'; lossMsg = `Maximum loss ₹${maxLoss} exceeds standard risk amount ₹${standardRiskAmountCapped} derived from ${standardRiskPercent}% of ₹${capitalBasis}; maximum loss is inconsistent with Standard Risk %.`;
  } else if (maxLoss > master.maxStrategyLossAmountCap + TOLERANCE_AMOUNT) {
    lossPassed = false; lossCode = 'MAXIMUM_LOSS_EXCEEDS_MASTER_CAP'; lossMsg = `Maximum loss ₹${maxLoss} exceeds absolute Master Risk Policy cap ₹${master.maxStrategyLossAmountCap}.`;
  } else if (user && maxLoss > user.maxStrategyLossAmount + TOLERANCE_AMOUNT && !(exceptionApproved && exceptionNeeded && maxLoss <= exception.maxExceptionLossAmount + TOLERANCE_AMOUNT)) {
    lossPassed = false; lossCode = 'MAXIMUM_LOSS_EXCEEDS_USER_POLICY'; lossMsg = `Maximum loss ₹${maxLoss} exceeds user/client loss limit ₹${user.maxStrategyLossAmount}; an approved exception ceiling is required.`;
  } else if (kaPolicy?.maxAbsoluteLoss != null && Math.abs(kaPolicy.maxAbsoluteLoss - maxLoss) > TOLERANCE_AMOUNT) {
    lossPassed = false; lossCode = 'KA_POLICY_MISMATCH'; lossMsg = `Kuber Alpha strategy policy max loss ₹${kaPolicy.maxAbsoluteLoss} differs from published maximum loss ₹${maxLoss}; synchronize policy values before activation.`;
  }
  add('MAXIMUM_LOSS', lossCode, 'Maximum Loss', lossPassed, lossMsg, `> 0, <= standard risk ₹${standardRiskAmountCapped}, <= strictest policy cap`, `₹${maxLoss}`);

  // KA mismatch for standard risk % and max capital
  const standardCheck = checks.find((c) => c.field === 'STANDARD_RISK_PERCENT');
  if (standardCheck && kaPolicy?.maxRiskPercent != null && Math.abs(kaPolicy.maxRiskPercent - standardRiskPercent) > TOLERANCE_PERCENT) {
    standardCheck.passed = false;
    standardCheck.code = 'KA_POLICY_MISMATCH';
    standardCheck.message = `${standardCheck.message} Kuber Alpha strategy policy risk ${kaPolicy.maxRiskPercent}% differs from published ${standardRiskPercent}%.`;
  }

  // ---- field 4: aggregate risk ----
  const existingActive = Math.max(0, ctx.existingActiveRiskAmount ?? 0);
  const openRisk = Math.max(0, ctx.openPositionsRiskAmount ?? 0);
  const proposedRisk = maxLoss > 0 ? maxLoss : 0;
  const combinedRisk = round2(existingActive + openRisk + proposedRisk);
  const userAggCap = user?.maxAggregateRiskAmount ?? 0;
  const masterLossCap = master.maxPortfolioLossAmount;
  const masterLossPctCap = master.maxPortfolioLossPercent;
  const publishedAggAmount = finite(contract.aggregateRisk?.maxAggregateRiskAmount, 0);
  const publishedAggPercent = finite(contract.aggregateRisk?.maxAggregateRiskPercent, 0);
  const maxAllowedAmount = Math.min(
    ...[publishedAggAmount, userAggCap, masterLossCap].filter((n) => n > 0 && Number.isFinite(n)),
  );
  const limitPercent = Math.min(
    ...[publishedAggPercent, masterLossPctCap].filter((n) => n > 0 && Number.isFinite(n)),
  );
  const totalFund = master.totalFundCapital > 0 ? master.totalFundCapital : 0;
  const aggregatePercent = totalFund > 0 ? (combinedRisk / totalFund) * 100 : 0;
  const aggregateUtilization = maxAllowedAmount > 0 ? (combinedRisk / maxAllowedAmount) * 100 : 0;
  let aggregatePassed = true;
  let aggregateCode = 'AGGREGATE_RISK_WITHIN_LIMIT';
  let aggregateMsg = `Aggregate risk: existing ₹${round2(existingActive)} + open positions ₹${round2(openRisk)} + proposed ₹${round2(proposedRisk)} = ₹${combinedRisk}; cap ₹${maxAllowedAmount} (${limitPercent}% of fund).`;
  if (!(publishedAggAmount > 0) || !(publishedAggPercent > 0)) {
    aggregatePassed = false; aggregateCode = 'AGGREGATE_RISK_CONFIGURATION_MISSING'; aggregateMsg = 'Aggregate risk configuration (max aggregate risk amount and percent) is required.';
  } else if (user && publishedAggAmount > user.maxAggregateRiskAmount + TOLERANCE_AMOUNT) {
    aggregatePassed = false; aggregateCode = 'AGGREGATE_RISK_CONFIG_EXCEEDS_USER_POLICY'; aggregateMsg = `Published aggregate risk cap ₹${publishedAggAmount} exceeds user aggregate limit ₹${user.maxAggregateRiskAmount}.`;
  } else if (publishedAggAmount > master.maxPortfolioLossAmount + TOLERANCE_AMOUNT) {
    aggregatePassed = false; aggregateCode = 'AGGREGATE_RISK_CONFIG_EXCEEDS_MASTER_CAP'; aggregateMsg = `Published aggregate risk cap ₹${publishedAggAmount} exceeds Master portfolio loss cap ₹${master.maxPortfolioLossAmount}.`;
  } else if (publishedAggPercent > master.maxPortfolioLossPercent + TOLERANCE_PERCENT) {
    aggregatePassed = false; aggregateCode = 'AGGREGATE_RISK_PERCENT_EXCEEDS_MASTER_CAP'; aggregateMsg = `Published aggregate risk percent ${publishedAggPercent}% exceeds Master portfolio loss percent ${master.maxPortfolioLossPercent}%.`;
  } else if (combinedRisk > maxAllowedAmount + TOLERANCE_AMOUNT) {
    aggregatePassed = false; aggregateCode = 'AGGREGATE_RISK_EXCEEDED'; aggregateMsg = `Aggregate risk ₹${combinedRisk} exceeds approved aggregate limit ₹${maxAllowedAmount} (existing ₹${round2(existingActive)} + open positions ₹${round2(openRisk)} + proposed ₹${round2(proposedRisk)}; remaining capacity ₹${Math.max(0, round2(maxAllowedAmount - combinedRisk))}).`;
  } else if (limitPercent > 0 && aggregatePercent > limitPercent + TOLERANCE_PERCENT) {
    aggregatePassed = false; aggregateCode = 'AGGREGATE_RISK_PERCENT_EXCEEDED'; aggregateMsg = `Aggregate risk ${aggregatePercent.toFixed(3)}% of fund capital exceeds approved aggregate percent ${limitPercent}%.`;
  }
  add('AGGREGATE_RISK', aggregateCode, 'Aggregate Risk', aggregatePassed, aggregateMsg, `<= ₹${maxAllowedAmount} / ${limitPercent}%`, `₹${combinedRisk} (${aggregateUtilization.toFixed(2)}%)`);

  // ---- field 5: maximum capital ----
  const allocatedAlready = Math.max(0, ctx.existingAllocatedCapital ?? 0);
  const capitalLimit = user?.maxCapitalAllocated ?? 0;
  const capitalCombined = round2(allocatedAlready + maxCapital);
  const capitalUtilization = capitalLimit > 0 ? (capitalCombined / capitalLimit) * 100 : 0;
  let capitalPassed = true;
  let capitalCode = 'MAXIMUM_CAPITAL_VALID';
  let capitalMsg = `Maximum capital ₹${maxCapital}: already allocated ₹${round2(allocatedAlready)} + proposed ₹${maxCapital} = ₹${capitalCombined} within user capital limit ₹${capitalLimit}.`;
  if (!(maxCapital > 0)) {
    capitalPassed = false; capitalCode = 'MAXIMUM_CAPITAL_INVALID'; capitalMsg = 'Maximum Capital must be a positive amount.';
  } else if (capitalBasis > maxCapital + TOLERANCE_AMOUNT) {
    capitalPassed = false; capitalCode = 'CAPITAL_BASIS_EXCEEDS_MAXIMUM_CAPITAL'; capitalMsg = `Capital allocation basis ₹${capitalBasis} exceeds approved maximum capital ₹${maxCapital}.`;
  } else if (user && maxCapital > user.maxCapitalAllocated + TOLERANCE_AMOUNT) {
    capitalPassed = false; capitalCode = 'MAXIMUM_CAPITAL_EXCEEDS_USER_POLICY'; capitalMsg = `Maximum capital ₹${maxCapital} exceeds user/client approved allocation ₹${user.maxCapitalAllocated}.`;
  } else if (user && capitalCombined > user.maxCapitalAllocated + TOLERANCE_AMOUNT) {
    capitalPassed = false; capitalCode = 'MAXIMUM_CAPITAL_EXCEEDED'; capitalMsg = `Capital allocation would reach ₹${capitalCombined} (already allocated ₹${round2(allocatedAlready)} + proposed ₹${maxCapital}), exceeding user/client capital limit ₹${user.maxCapitalAllocated}.`;
  } else if (kaPolicy?.allocatedFund != null && Math.abs(kaPolicy.allocatedFund - maxCapital) > TOLERANCE_AMOUNT) {
    capitalPassed = false; capitalCode = 'KA_POLICY_MISMATCH'; capitalMsg = `Kuber Alpha strategy policy allocated capital ₹${kaPolicy.allocatedFund} differs from published maximum capital ₹${maxCapital}; synchronize policy values before activation.`;
  }
  add('MAXIMUM_CAPITAL', capitalCode, 'Maximum Capital', capitalPassed, capitalMsg, `<= ₹${capitalLimit} (${capitalUtilization.toFixed(2)}% utilized)`, `₹${maxCapital}`);

  // ---- field 6: maximum strategies ----
  const activeCount = Math.max(0, Math.trunc(ctx.activeStrategyCount ?? 0));
  const pendingCount = Math.max(0, Math.trunc(ctx.pendingStrategyCount ?? 0));
  const combinedStrategies = activeCount + pendingCount + 1;
  const strategyLimit = Math.min(...[maxStrategies, user?.maxStrategies ?? 0].filter((n) => n > 0 && Number.isFinite(n)));
  let strategiesPassed = true;
  let strategiesCode = 'MAXIMUM_STRATEGIES_VALID';
  let strategiesMsg = `Active strategies ${activeCount} + pending activation ${pendingCount} + proposed 1 = ${combinedStrategies} within limit ${strategyLimit}.`;
  if (!(maxStrategies >= 1)) {
    strategiesPassed = false; strategiesCode = 'MAXIMUM_STRATEGIES_MISSING'; strategiesMsg = 'Maximum Strategies must be an integer >= 1.';
  } else if (user && maxStrategies > user.maxStrategies) {
    strategiesPassed = false; strategiesCode = 'MAXIMUM_STRATEGIES_EXCEEDS_USER_POLICY'; strategiesMsg = `Configured maximum strategies ${maxStrategies} exceeds user/client permitted strategy count ${user.maxStrategies}.`;
  } else if (combinedStrategies > strategyLimit) {
    strategiesPassed = false; strategiesCode = 'MAXIMUM_STRATEGIES_EXCEEDED'; strategiesMsg = `Active strategies ${activeCount} + pending activation ${pendingCount} + proposed 1 = ${combinedStrategies}, exceeding permitted limit ${strategyLimit}.`;
  }
  add('MAXIMUM_STRATEGIES', strategiesCode, 'Maximum Strategies', strategiesPassed, strategiesMsg, `<= ${strategyLimit}`, `${combinedStrategies}`);

  // ---- policy reference / master policy changed ----
  const ref = contract.policyReference;
  const refHash = ref?.policyHash || '';
  const masterHash = ctx.masterPolicyHash || '';
  const refValid =
    !!ref &&
    ref.policyId === master.policyId &&
    ref.policyVersion > 0 &&
    ref.policyVersion === masterVersion &&
    ref.masterPolicyVersion === masterVersion &&
    (!refHash || !masterHash || refHash === masterHash);
  add(
    'POLICY_REFERENCE',
    refValid ? 'POLICY_REFERENCE_VALID' : 'MASTER_RISK_POLICY_CHANGED',
    'Policy reference / Master Risk Policy version',
    refValid,
    refValid
      ? `Policy reference matches active Master Risk Policy ${master.policyId} v${masterVersion}.`
      : `Master Risk Policy changed after strategy publication or policy reference is invalid (published ${ref?.policyId || '-'} v${ref?.policyVersion ?? 0}/${ref?.masterPolicyVersion ?? 0}, current ${master.policyId} v${masterVersion}). Revalidate and reapprove the strategy.`,
    `${master.policyId} v${masterVersion}${masterHash ? ` (${masterHash.slice(0, 18)}…)` : ''}`,
    `${ref?.policyId || '-'} v${ref?.policyVersion ?? 0}`,
  );

  // ---- approval status ----
  const approvalOk =
    contract.approvalStatus === 'APPROVED' &&
    !!contract.approvedBy &&
    !!contract.approvedAt;
  const requireApproval = ctx.requirePublishedApproval !== false;
  add(
    'APPROVAL_STATUS',
    approvalOk ? 'APPROVAL_STATUS_VALID' : 'RISK_GOVERNANCE_NOT_APPROVED',
    'Approval status',
    approvalOk,
    approvalOk
      ? `Risk configuration ${contract.riskConfigId || '-'} v${contract.riskConfigVersion} approved by ${contract.approvedBy}.`
      : `Strategy risk configuration is ${contract.approvalStatus}; authorized Strategy Factory approval is required before it can be marked ready for Kuber Alpha.`,
    'APPROVED with approver and timestamp',
    contract.approvalStatus,
  );

  // KA-only cross-version checks
  if (ctx.lastEvaluatedMasterPolicyVersion != null && ctx.lastEvaluatedMasterPolicyVersion !== masterVersion) {
    const policyCheck = checks.find((c) => c.field === 'POLICY_REFERENCE');
    if (policyCheck) {
      policyCheck.passed = false;
      policyCheck.code = 'MASTER_RISK_POLICY_CHANGED';
      policyCheck.message = `Kuber Alpha Master Risk Policy moved from v${ctx.lastEvaluatedMasterPolicyVersion} to v${masterVersion} after strategy publication/evaluation; revalidation is required.`;
    }
  }
  if (
    ctx.kaPolicyApproved &&
    ctx.previousEvaluatedRiskConfigId &&
    (ctx.previousEvaluatedRiskConfigId !== contract.riskConfigId ||
      (ctx.previousEvaluatedRiskConfigVersion ?? 0) !== contract.riskConfigVersion)
  ) {
    const approvalCheck = checks.find((c) => c.field === 'APPROVAL_STATUS');
    if (approvalCheck) {
      approvalCheck.passed = false;
      approvalCheck.code = 'CONFIGURATION_CHANGED_AFTER_APPROVAL';
      approvalCheck.message = `Risk configuration changed from ${ctx.previousEvaluatedRiskConfigId} v${ctx.previousEvaluatedRiskConfigVersion} to ${contract.riskConfigId} v${contract.riskConfigVersion} after approval; revalidation/reapproval is required.`;
    }
  }

  const metrics: RiskGovernanceMetrics = {
    standardRiskPercent,
    capitalBasis,
    calculatedStandardRiskAmount: calculatedRiskAmount,
    maximumLoss: maxLoss,
    effectiveRiskPercent,
    effectiveMaxLoss,
    aggregateRisk: {
      existingActiveRisk: round2(existingActive),
      openPositionsRisk: round2(openRisk),
      proposedRisk: round2(proposedRisk),
      combinedRisk,
      maxAllowedAmount: round2(maxAllowedAmount),
      limitPercent,
      utilizationPercent: round2(aggregateUtilization),
      remainingCapacity: Math.max(0, round2(maxAllowedAmount - combinedRisk)),
    },
    capital: {
      alreadyAllocated: round2(allocatedAlready),
      proposedAllocated: round2(maxCapital),
      combinedAllocated: capitalCombined,
      maxAllowed: round2(capitalLimit),
      available: Math.max(0, round2(capitalLimit - capitalCombined)),
      utilizationPercent: round2(capitalUtilization),
    },
    strategies: {
      activeCount,
      pendingActivationCount: pendingCount,
      proposedCount: 1,
      combinedCount: combinedStrategies,
      maxAllowed: strategyLimit,
      remainingCapacity: Math.max(0, strategyLimit - combinedStrategies),
    },
    exception: {
      required: exceptionNeeded,
      approved: exceptionApproved,
      status: exception.status,
      effectiveRiskPercent,
      effectiveMaxLoss,
    },
  };

  return buildReport(ctx, contract, requireApproval, checks, metrics, masterVersion);
}

const fieldLabels: Record<RiskGovernanceFieldCode, string> = {
  OWNER_USER_ID_CLIENT_ID: 'Owner User ID / Client ID',
  STANDARD_RISK_PERCENT: 'Standard Risk %',
  MAXIMUM_LOSS: 'Maximum Loss',
  AGGREGATE_RISK: 'Aggregate Risk',
  MAXIMUM_CAPITAL: 'Maximum Capital',
  MAXIMUM_STRATEGIES: 'Maximum Strategies',
  EXCEPTION_CEILING: 'Exception Ceiling',
};

function buildReport(
  ctx: RiskGovernanceEvaluationContext,
  contract: RiskGovernanceContract | null,
  requireApproval: boolean,
  checks: RiskGovernanceCheck[],
  metrics: RiskGovernanceMetrics,
  masterPolicyVersion: number,
): RiskGovernanceGoNoGoReport {
  const fields = {} as Record<RiskGovernanceFieldCode, { passed: boolean; message: string; code: string }>;
  for (const field of RISK_GOVERNANCE_FIELDS) {
    const check = checks.find((c) => c.field === field);
    fields[field] = check
      ? { passed: check.passed, message: check.message, code: check.code }
      : { passed: false, message: `${fieldLabels[field]} has not been evaluated.`, code: 'NOT_EVALUATED' };
  }
  const fieldChecksPassed = RISK_GOVERNANCE_FIELDS.every((f) => fields[f].passed);
  const policyPassed = checks.filter((c) => c.field === 'POLICY_REFERENCE').every((c) => c.passed);
  const approvalCheck = checks.find((c) => c.field === 'APPROVAL_STATUS');
  const approvalSatisfied = approvalCheck?.passed === true;
  const nonApprovalPassed = checks.filter((c) => c.field !== 'APPROVAL_STATUS').every((c) => c.passed) && fieldChecksPassed && policyPassed;
  const decision: 'GO' | 'NO_GO' = requireApproval
    ? nonApprovalPassed && approvalSatisfied
      ? 'GO'
      : 'NO_GO'
    : nonApprovalPassed
      ? 'GO'
      : 'NO_GO';
  const reasons = checks
    .filter((c) => !c.passed && (requireApproval || c.field !== 'APPROVAL_STATUS'))
    .map((c) => `${c.field}: ${c.message}`);
  const governanceStatus: RiskGovernanceStatus = decision === 'GO'
    ? approvalSatisfied
      ? 'APPROVED'
      : 'RISK_CONFIGURATION_PENDING'
    : !contract || (!fieldChecksPassed && checks.some((c) => c.code === 'RISK_GOVERNANCE_FIELD_MISSING'))
      ? 'RISK_CONFIGURATION_PENDING'
      : fieldChecksPassed
        ? 'RISK_CONFIGURATION_PENDING'
        : 'RISK_VALIDATION_FAILED';
  return {
    schemaVersion: RISK_GOVERNANCE_SCHEMA_VERSION,
    strategyId: ctx.strategyId ?? null,
    evaluatedAt: (ctx.nowUtc ?? new Date()).toISOString(),
    decision,
    goNoGo: decision === 'GO',
    fieldChecksPassed,
    approvalSatisfied,
    governanceStatus,
    riskConfigId: contract?.riskConfigId || null,
    riskConfigVersion: contract?.riskConfigVersion ?? 0,
    checks,
    fields,
    reasons,
    metrics,
    policyReference: contract?.policyReference ?? null,
    masterPolicyVersion,
  };
}

const STATUS_LABELS: Record<RiskGovernanceStatus, string> = {
  DRAFT: 'Draft',
  RISK_CONFIGURATION_PENDING: 'Risk configuration pending',
  RISK_VALIDATION_FAILED: 'Risk validation failed',
  APPROVED: 'Approved',
  READY_FOR_KUBER_ALPHA: 'Ready for Kuber Alpha',
};

export function riskGovernanceStatusLabel(status: string | null | undefined): string {
  const key = String(status || '').toUpperCase() as RiskGovernanceStatus;
  return STATUS_LABELS[key] || 'Risk configuration pending';
}
