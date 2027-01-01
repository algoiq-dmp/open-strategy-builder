import { describe, it, expect } from 'vitest';
import {
  computeStandardRiskAmount,
  createDefaultExceptionCeiling,
  createDefaultMasterPolicy,
  createDefaultUserPolicy,
  evaluateRiskGovernance,
  normalizeRiskGovernanceContract,
  type RiskGovernanceContract,
  type RiskGovernanceEvaluationContext,
  type RiskGovernanceGoNoGoReport,
} from '../modules/risk-governance/contract';

const NOW = new Date('2026-12-21T04:00:00.000Z');
const FUTURE = '2026-12-31T23:59:59.000Z';
const PAST = '2026-12-20T00:00:00.000Z';

function baseContract(overrides: Partial<RiskGovernanceContract> = {}): RiskGovernanceContract {
  const master = createDefaultMasterPolicy(NOW);
  const standardRiskPercent = 1;
  const capitalBasis = 1_000_000;
  const standardRiskAmount = computeStandardRiskAmount(capitalBasis, standardRiskPercent);
  const contract: RiskGovernanceContract = {
    schemaVersion: '1.0',
    riskConfigId: 'RG-TEST-0001',
    riskConfigVersion: 1,
    ownerUserId: 'user1',
    clientId: 'CLIENT1',
    standardRiskPercent,
    capitalBasis,
    standardRiskAmount,
    maximumLoss: standardRiskAmount,
    maximumCapital: 1_000_000,
    maximumStrategies: 10,
    aggregateRisk: {
      // The published aggregate cap may not exceed the strictest approved budget (master portfolio loss cap 200,000).
      maxAggregateRiskAmount: Math.min(400_000, master.maxPortfolioLossAmount),
      maxAggregateRiskPercent: master.maxPortfolioLossPercent,
      policyReference: `${master.policyId}:${master.version}`,
    },
    exceptionCeiling: createDefaultExceptionCeiling(standardRiskPercent),
    policyReference: {
      policyId: master.policyId,
      policyVersion: master.version,
      masterPolicyVersion: master.version,
      policyHash: null,
    },
    approvalStatus: 'APPROVED',
    approvedBy: 'approver1',
    approvedAt: NOW.toISOString(),
    effectiveDate: NOW.toISOString(),
    lastUpdatedAt: NOW.toISOString(),
  };
  return { ...contract, ...overrides };
}

function baseContext(): RiskGovernanceEvaluationContext {
  const master = createDefaultMasterPolicy(NOW);
  return {
    contract: baseContract(),
    strategyId: 'strategy-1',
    strategyOwnerId: 'user1',
    ownerUserExists: true,
    ownerUserActive: true,
    currentMasterPolicy: master,
    masterPolicyVersion: master.version,
    masterPolicyHash: null,
    userPolicy: createDefaultUserPolicy('user1', 'CLIENT1', NOW),
    existingActiveRiskAmount: 0,
    openPositionsRiskAmount: 0,
    existingAllocatedCapital: 0,
    activeStrategyCount: 0,
    pendingStrategyCount: 0,
    nowUtc: NOW,
    requirePublishedApproval: true,
  };
}

function check(report: RiskGovernanceGoNoGoReport, field: string) {
  return report.checks.find((c) => c.field === field);
}

function withExceptionCeiling(overrides: Partial<RiskGovernanceContract['exceptionCeiling']>): RiskGovernanceContract {
  // Standard risk 1.5% exceeds the default user policy 1% → requires an approved exception within the ceiling.
  const capitalBasis = 1_000_000;
  const standardRiskPercent = 1.5;
  const standardRiskAmount = computeStandardRiskAmount(capitalBasis, standardRiskPercent);
  return baseContract({
    standardRiskPercent,
    capitalBasis,
    standardRiskAmount,
    maximumLoss: standardRiskAmount,
    maximumCapital: 1_000_000,
    exceptionCeiling: {
      standardRiskPercent,
      requestedExceptionRiskPercent: 1.5,
      maxApprovedExceptionPercent: 1.8,
      maxExceptionLossAmount: 100_000,
      justification: 'Approved volatility exception for backtested strategy',
      requestedBy: 'user1',
      authorizedApprover: 'approver1',
      authorizedApproverRole: 'risk_approver',
      approvedAt: NOW.toISOString(),
      effectiveDate: NOW.toISOString(),
      expiryDate: FUTURE,
      status: 'APPROVED',
      ...overrides,
    },
  });
}

describe('Master Risk Governance contract — seven mandatory fields (GO / NO-GO)', () => {
  it('baseline: complete valid seven-field configuration is GO', () => {
    const report = evaluateRiskGovernance(baseContext());
    expect(report.decision).toBe('GO');
    expect(report.goNoGo).toBe(true);
    expect(report.fieldChecksPassed).toBe(true);
    expect(report.approvalSatisfied).toBe(true);
    expect(report.reasons).toEqual([]);
    expect(Object.keys(report.fields)).toHaveLength(7);
    expect(report.metrics.calculatedStandardRiskAmount).toBe(10_000);
  });

  it('1. strategy without Owner User ID → NO_GO with OWNER_USER_ID_MISSING', () => {
    const ctx = baseContext();
    ctx.contract = baseContract({ ownerUserId: '' });
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'OWNER_USER_ID_CLIENT_ID')?.code).toBe('OWNER_USER_ID_MISSING');
    expect(report.fields.OWNER_USER_ID_CLIENT_ID.passed).toBe(false);
  });

  it('2. strategy without Client ID → NO_GO with CLIENT_ID_MISSING', () => {
    const ctx = baseContext();
    ctx.contract = baseContract({ clientId: '' });
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'OWNER_USER_ID_CLIENT_ID')?.code).toBe('CLIENT_ID_MISSING');
  });

  it('3. missing Standard Risk % → NO_GO with STANDARD_RISK_PERCENT_MISSING', () => {
    const ctx = baseContext();
    ctx.contract = baseContract({ standardRiskPercent: 0, standardRiskAmount: 0, maximumLoss: 0 });
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'STANDARD_RISK_PERCENT')?.code).toBe('STANDARD_RISK_PERCENT_MISSING');
  });

  it('4. maximum loss inconsistent with Standard Risk % → NO_GO with MAXIMUM_LOSS_INCONSISTENT_WITH_STANDARD_RISK', () => {
    const ctx = baseContext();
    // Standard risk 1% of 1,000,000 = 10,000; declaring 25,000 maximum loss is inconsistent.
    ctx.contract = baseContract({ maximumLoss: 25_000 });
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'MAXIMUM_LOSS')?.code).toBe('MAXIMUM_LOSS_INCONSISTENT_WITH_STANDARD_RISK');
  });

  it('5. aggregate risk exceeded (existing + open positions + proposed) → NO_GO with AGGREGATE_RISK_EXCEEDED', () => {
    const ctx = baseContext();
    ctx.existingActiveRiskAmount = 185_000;
    ctx.openPositionsRiskAmount = 10_000;
    // 185,000 + 10,000 open positions + 10,000 proposed = 205,000 > 200,000 aggregate limit.
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'AGGREGATE_RISK')?.code).toBe('AGGREGATE_RISK_EXCEEDED');
    expect(report.metrics.aggregateRisk.combinedRisk).toBe(205_000);
    expect(report.metrics.aggregateRisk.remainingCapacity).toBe(0);
  });

  it('6. maximum capital exceeded (already allocated + proposed > user capital limit) → NO_GO with MAXIMUM_CAPITAL_EXCEEDED', () => {
    const ctx = baseContext();
    ctx.existingAllocatedCapital = 3_500_000;
    // 3,500,000 + 1,000,000 = 4,500,000 > 4,000,000 user max capital.
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'MAXIMUM_CAPITAL')?.code).toBe('MAXIMUM_CAPITAL_EXCEEDED');
    expect(report.metrics.capital.combinedAllocated).toBe(4_500_000);
    expect(report.metrics.capital.utilizationPercent).toBeGreaterThan(100);
  });

  it('7. maximum strategies exceeded → NO_GO with MAXIMUM_STRATEGIES_EXCEEDED', () => {
    const ctx = baseContext();
    ctx.activeStrategyCount = 9;
    ctx.pendingStrategyCount = 1; // +1 proposed = 11 > 10
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'MAXIMUM_STRATEGIES')?.code).toBe('MAXIMUM_STRATEGIES_EXCEEDED');
    expect(report.metrics.strategies.combinedCount).toBe(11);
    expect(report.metrics.strategies.remainingCapacity).toBe(0);
  });

  it('8. exception ceiling exceeded → NO_GO with EXCEPTION_CEILING_EXCEEDED', () => {
    const ctx = baseContext();
    ctx.contract = withExceptionCeiling({ requestedExceptionRiskPercent: 2.0, maxApprovedExceptionPercent: 1.8 });
    // 2.0% requested exceeds the 1.8% maximum approved exception boundary (even though 2.0% <= master cap).
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'EXCEPTION_CEILING')?.code).toBe('EXCEPTION_CEILING_EXCEEDED');
  });

  it('9. unauthorized exception approval (owner self-approval / wrong role) → NO_GO with EXCEPTION_UNAUTHORIZED_APPROVER', () => {
    const ctx = baseContext();
    ctx.contract = withExceptionCeiling({ authorizedApprover: 'user1', authorizedApproverRole: 'trader' });
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'EXCEPTION_CEILING')?.code).toMatch(/EXCEPTION_UNAUTHORIZED_APPROVER/);
    expect(check(report, 'EXCEPTION_CEILING')?.passed).toBe(false);
  });

  it('10. expired exception → NO_GO with EXCEPTION_EXPIRED', () => {
    const ctx = baseContext();
    ctx.contract = withExceptionCeiling({ effectiveDate: '2026-12-01T00:00:00.000Z', expiryDate: PAST });
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'EXCEPTION_CEILING')?.code).toBe('EXCEPTION_EXPIRED');
    expect(report.fields.EXCEPTION_CEILING.passed).toBe(false);
  });

  it('10b. valid approved exception within ceiling allows risk above standard policy → GO', () => {
    const ctx = baseContext();
    ctx.contract = withExceptionCeiling({});
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('GO');
    expect(report.fields.EXCEPTION_CEILING.passed).toBe(true);
    expect(report.metrics.exception.required).toBe(true);
    expect(report.metrics.exception.approved).toBe(true);
  });

  it('11. Strategy Factory and Kuber Alpha configuration mismatch → NO_GO with KA_POLICY_MISMATCH', () => {
    const ctx = baseContext();
    ctx.kaPolicy = {
      approvalStatus: 'APPROVED',
      maxRiskPercent: 1.5, // Kuber Alpha policy differs from the published 1%
      maxAbsoluteLoss: 10_000,
      allocatedFund: 1_000_000,
      ownerUserId: 'user1',
      clientId: 'CLIENT1',
    };
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'STANDARD_RISK_PERCENT')?.code).toBe('KA_POLICY_MISMATCH');
  });

  it('12. concurrent/pending strategy activation counts are enforced (pending + proposed included)', () => {
    const ctx = baseContext();
    ctx.activeStrategyCount = 5;
    ctx.pendingStrategyCount = 5; // 5 active + 5 pending + 1 proposed = 11 > 10
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'MAXIMUM_STRATEGIES')?.code).toBe('MAXIMUM_STRATEGIES_EXCEEDED');
    expect(report.metrics.strategies.pendingActivationCount).toBe(5);
    expect(report.metrics.strategies.proposedCount).toBe(1);
  });

  it('13. configuration updated after approval → NO_GO with CONFIGURATION_CHANGED_AFTER_APPROVAL', () => {
    const ctx = baseContext();
    ctx.kaPolicyApproved = true;
    ctx.previousEvaluatedRiskConfigId = 'RG-TEST-0001';
    ctx.previousEvaluatedRiskConfigVersion = 1;
    ctx.contract = baseContract({ riskConfigVersion: 2 }); // changed after approval
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'APPROVAL_STATUS')?.code).toBe('CONFIGURATION_CHANGED_AFTER_APPROVAL');
  });

  it('14. client ownership mismatch (user policy belongs to another client) → NO_GO with CLIENT_OWNERSHIP_MISMATCH', () => {
    const ctx = baseContext();
    ctx.userPolicy = createDefaultUserPolicy('user1', 'CLIENT-OTHER', NOW);
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'OWNER_USER_ID_CLIENT_ID')?.code).toBe('CLIENT_OWNERSHIP_MISMATCH');
  });

  it('15. Master Risk Policy changed after publication → NO_GO with MASTER_RISK_POLICY_CHANGED', () => {
    const ctx = baseContext();
    const masterV2 = { ...createDefaultMasterPolicy(NOW), version: 2 };
    ctx.currentMasterPolicy = masterV2;
    ctx.masterPolicyVersion = 2;
    // Published contract still references MASTER v1.
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(check(report, 'POLICY_REFERENCE')?.code).toBe('MASTER_RISK_POLICY_CHANGED');
    expect(report.masterPolicyVersion).toBe(2);
  });

  it('missing contract reports all seven fields missing and NO_GO', () => {
    const ctx = baseContext();
    ctx.contract = null;
    const report = evaluateRiskGovernance(ctx);
    expect(report.decision).toBe('NO_GO');
    expect(report.governanceStatus).toBe('RISK_CONFIGURATION_PENDING');
    for (const field of Object.keys(report.fields)) {
      expect(report.fields[field as keyof typeof report.fields].passed).toBe(false);
    }
    expect(report.checks.filter((c) => c.code === 'RISK_GOVERNANCE_FIELD_MISSING')).toHaveLength(7);
  });

  it('normalizes raw JSON without inventing mandatory values', () => {
    const normalized = normalizeRiskGovernanceContract({ ownerUserId: ' user1 ', clientId: 'CLIENT1', standardRiskPercent: '1' });
    expect(normalized).not.toBeNull();
    expect(normalized!.ownerUserId).toBe('user1');
    expect(normalized!.standardRiskPercent).toBe(1);
    expect(normalized!.maximumLoss).toBe(0);
    expect(normalized!.approvalStatus).toBe('DRAFT');
    expect(normalizeRiskGovernanceContract(null)).toBeNull();
  });
});
