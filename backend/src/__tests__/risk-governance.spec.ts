import { describe, it, expect } from 'vitest';
import {
  RISK_GOVERNANCE_FIELDS,
  RiskGovernanceContract,
  RiskGovernanceEvaluationContext,
  computeStandardRiskAmount,
  createDefaultMasterPolicy,
  createDefaultUserPolicy,
  createDefaultExceptionCeiling,
  resolveServerManagedExceptionCeiling,
  evaluateRiskGovernance,
} from '../modules/risk-governance/contract';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const SUB = 3600_000;

function master(version = 1) {
  return { ...createDefaultMasterPolicy(NOW), version, updatedAt: NOW.toISOString() };
}

function userPolicy(overrides: Record<string, any> = {}) {
  return { ...createDefaultUserPolicy('user1', 'CLIENT1', NOW), ...overrides };
}

function contract(overrides: Partial<RiskGovernanceContract> = {}): RiskGovernanceContract {
  return {
    schemaVersion: '1.0',
    riskConfigId: 'RG-TEST-0001',
    riskConfigVersion: 1,
    ownerUserId: 'user1',
    clientId: 'CLIENT1',
    standardRiskPercent: 1,
    capitalBasis: 1_000_000,
    standardRiskAmount: 10_000,
    maximumLoss: 10_000,
    maximumCapital: 1_000_000,
    maximumStrategies: 10,
    aggregateRisk: {
      maxAggregateRiskAmount: 200_000,
      maxAggregateRiskPercent: 2,
      policyReference: 'MASTER:1',
    },
    exceptionCeiling: {
      standardRiskPercent: 1,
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
    },
    policyReference: {
      policyId: 'MASTER',
      policyVersion: 1,
      masterPolicyVersion: 1,
      policyHash: null,
    },
    approvalStatus: 'APPROVED',
    approvedBy: 'approver1',
    approvedAt: new Date(NOW.getTime() - SUB).toISOString(),
    effectiveDate: new Date(NOW.getTime() - SUB).toISOString(),
    lastUpdatedAt: new Date(NOW.getTime() - SUB).toISOString(),
    ...overrides,
  };
}

function context(overrides: Partial<RiskGovernanceEvaluationContext> = {}): RiskGovernanceEvaluationContext {
  return {
    contract: contract(),
    strategyId: 'strategy-1',
    strategyOwnerId: 'user1',
    ownerUserExists: true,
    ownerUserActive: true,
    currentMasterPolicy: master(),
    masterPolicyVersion: 1,
    userPolicy: userPolicy(),
    existingActiveRiskAmount: 0,
    existingAllocatedCapital: 0,
    activeStrategyCount: 0,
    pendingStrategyCount: 0,
    nowUtc: NOW,
    requirePublishedApproval: true,
    ...overrides,
  };
}

function exceptionContract(): RiskGovernanceContract {
  return contract({
    riskConfigId: 'RG-TEST-0002',
    standardRiskPercent: 2,
    standardRiskAmount: 20_000,
    maximumLoss: 20_000,
    exceptionCeiling: {
      standardRiskPercent: 2,
      requestedExceptionRiskPercent: 2,
      maxApprovedExceptionPercent: 2,
      maxExceptionLossAmount: 20_000,
      justification: 'Volatility overlay requires enhanced risk ceiling',
      requestedBy: 'trader1',
      authorizedApprover: 'approver1',
      authorizedApproverRole: 'risk_approver',
      approvedAt: new Date(NOW.getTime() - SUB).toISOString(),
      effectiveDate: new Date(NOW.getTime() - 2 * SUB).toISOString(),
      expiryDate: new Date(NOW.getTime() + 24 * SUB).toISOString(),
      status: 'APPROVED',
    },
  });
}

function hasFailure(report: ReturnType<typeof evaluateRiskGovernance>, code: string) {
  return report.checks.some((c) => !c.passed && c.code === code);
}

describe('Master Risk Governance contract — mandatory test cases 1–15', () => {
  it('baseline: complete valid seven-field contract is GO', () => {
    const report = evaluateRiskGovernance(context());
    expect(report.decision).toBe('GO');
    expect(report.goNoGo).toBe(true);
    expect(report.fieldChecksPassed).toBe(true);
    expect(Object.keys(report.fields).sort()).toEqual([...RISK_GOVERNANCE_FIELDS].sort());
    expect(computeStandardRiskAmount(1_000_000, 1)).toBe(10_000);
  });

  it('Test 01: strategy created without Owner User ID -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ contract: contract({ ownerUserId: '' }) }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'OWNER_USER_ID_MISSING')).toBe(true);
    expect(report.fields.OWNER_USER_ID_CLIENT_ID.passed).toBe(false);
  });

  it('Test 02: strategy created without Client ID -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ contract: contract({ clientId: '' }) }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'CLIENT_ID_MISSING')).toBe(true);
  });

  it('Test 03: missing Standard Risk % -> NO-GO', () => {
    const report = evaluateRiskGovernance(
      context({ contract: contract({ standardRiskPercent: 0, standardRiskAmount: 0 }) }),
    );
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'STANDARD_RISK_PERCENT_MISSING')).toBe(true);
  });

  it('Test 04: Maximum Loss inconsistent with Standard Risk % -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ contract: contract({ maximumLoss: 20_000 }) }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'MAXIMUM_LOSS_INCONSISTENT_WITH_STANDARD_RISK')).toBe(true);
    expect(report.fields.MAXIMUM_LOSS.passed).toBe(false);
  });

  it('Test 05: Aggregate Risk exceeded -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ existingActiveRiskAmount: 195_000 }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'AGGREGATE_RISK_EXCEEDED')).toBe(true);
    expect(report.metrics.aggregateRisk.combinedRisk).toBe(205_000);
    expect(report.fields.AGGREGATE_RISK.passed).toBe(false);
  });

  it('Test 06: Maximum Capital exceeded -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ existingAllocatedCapital: 3_500_000 }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'MAXIMUM_CAPITAL_EXCEEDED')).toBe(true);
    expect(report.metrics.capital.combinedAllocated).toBe(4_500_000);
  });

  it('Test 07: Maximum Strategies exceeded -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ pendingStrategyCount: 10 }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'MAXIMUM_STRATEGIES_EXCEEDED')).toBe(true);
    expect(report.fields.MAXIMUM_STRATEGIES.passed).toBe(false);
  });

  it('Test 08: Exception Ceiling exceeded -> NO-GO', () => {
    const c = exceptionContract();
    c.exceptionCeiling.maxApprovedExceptionPercent = 3;
    const report = evaluateRiskGovernance(context({ contract: c }));
    expect(report.decision).toBe('NO_GO');
    expect(
      hasFailure(report, 'EXCEPTION_CEILING_EXCEEDS_MASTER_CAP') ||
        hasFailure(report, 'EXCEPTION_CEILING_EXCEEDED'),
    ).toBe(true);
    expect(report.fields.EXCEPTION_CEILING.passed).toBe(false);
  });

  it('Test 09: Unauthorized exception approval -> NO-GO', () => {
    const c = exceptionContract();
    c.exceptionCeiling.authorizedApproverRole = 'trader';
    const report = evaluateRiskGovernance(context({ contract: c }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'EXCEPTION_UNAUTHORIZED_APPROVER_ROLE')).toBe(true);
  });

  it('Test 10: Expired exception -> NO-GO', () => {
    const c = exceptionContract();
    c.exceptionCeiling.expiryDate = new Date(NOW.getTime() - SUB).toISOString();
    const report = evaluateRiskGovernance(context({ contract: c }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'EXCEPTION_EXPIRED')).toBe(true);
  });

  it('Test 11: Strategy Factory and Kuber Alpha configuration mismatch -> NO-GO', () => {
    const report = evaluateRiskGovernance(
      context({
        kaPolicy: {
          approvalStatus: 'APPROVED',
          ownerUserId: 'user1',
          clientId: 'CLIENT1',
          maxRiskPercent: 1,
          maxAbsoluteLoss: 20_000,
          allocatedFund: 1_000_000,
        },
      }),
    );
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'KA_POLICY_MISMATCH')).toBe(true);
  });

  it('Test 12: Concurrent strategy activation cannot over-allocate aggregate risk', () => {
    // First proposal passes alone at existing 185k: combined 195k <= 200k.
    const first = evaluateRiskGovernance(context({ existingActiveRiskAmount: 185_000 }));
    expect(first.decision).toBe('GO');
    // A second concurrent proposal sees the first committed; combined 205k > 200k is rejected.
    const second = evaluateRiskGovernance(context({ existingActiveRiskAmount: 195_000 }));
    expect(second.decision).toBe('NO_GO');
    expect(hasFailure(second, 'AGGREGATE_RISK_EXCEEDED')).toBe(true);
  });

  it('Test 13: Strategy configuration updated after approval -> NO-GO until reapproved', () => {
    // Editing resets approvalStatus to DRAFT (maker-checker reapproval required).
    const report = evaluateRiskGovernance(
      context({ contract: contract({ riskConfigVersion: 2, approvalStatus: 'DRAFT', approvedBy: null, approvedAt: null }) }),
    );
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'RISK_GOVERNANCE_NOT_APPROVED')).toBe(true);
  });

  it('Test 14: Client ownership mismatch -> NO-GO', () => {
    const report = evaluateRiskGovernance(context({ userPolicy: userPolicy({ clientId: 'CLIENT2' }) }));
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'CLIENT_OWNERSHIP_MISMATCH')).toBe(true);
  });

  it('Test 15: Master Risk Policy changed after strategy publication -> NO-GO', () => {
    // Contract was published against Master Risk Policy v1; the active policy is now v2.
    const updatedMaster = master(2);
    const report = evaluateRiskGovernance(
      context({ currentMasterPolicy: updatedMaster, masterPolicyVersion: 2 }),
    );
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'MASTER_RISK_POLICY_CHANGED')).toBe(true);
  });

  it('rejects publishing a Kuber Alpha exception as automatic SF authorization', () => {
    const c = exceptionContract();
    const report = evaluateRiskGovernance(
      context({
        contract: c,
        kaPolicy: null,
        kaApprovedException: null,
      }),
    );
    expect(report.decision).toBe('NO_GO');
    expect(hasFailure(report, 'KA_EXCEPTION_NOT_APPROVED')).toBe(true);
  });

  it('rejects client-supplied exception approval state on generic strategy saves', () => {
    const previous = contract({ exceptionCeiling: createDefaultExceptionCeiling(1) });
    const forgedApproval = {
      ...exceptionContract().exceptionCeiling,
      standardRiskPercent: 1,
      requestedExceptionRiskPercent: 1,
    };
    const incoming = contract({ exceptionCeiling: forgedApproval, standardRiskPercent: 1 });
    const resolved = resolveServerManagedExceptionCeiling(previous, incoming, false);
    expect(resolved.status).toBe('NONE');
    expect(resolved.approvedAt).toBeNull();
    expect(resolved.authorizedApprover).toBe('');

    // A genuine request workflow is allowed to set PENDING_APPROVAL.
    const pending = { ...createDefaultExceptionCeiling(1), status: 'PENDING_APPROVAL' as const, requestedBy: 'trader-1' };
    expect(resolveServerManagedExceptionCeiling(previous, { ...incoming, exceptionCeiling: pending }, false).status).toBe('NONE');
    expect(resolveServerManagedExceptionCeiling(previous, { ...incoming, exceptionCeiling: pending }, true).status).toBe('PENDING_APPROVAL');

    // Changing the standard risk resets any prior exception state.
    const changedRisk = contract({ standardRiskPercent: 2, exceptionCeiling: { ...forgedApproval, standardRiskPercent: 2 } });
    const reset = resolveServerManagedExceptionCeiling({ ...previous, exceptionCeiling: forgedApproval, standardRiskPercent: 1 }, changedRisk, false);
    expect(reset.status).toBe('NONE');
    expect(reset.standardRiskPercent).toBe(2);
  });
});
