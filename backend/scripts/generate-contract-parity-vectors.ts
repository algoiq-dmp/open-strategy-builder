/**
 * Generates shared Strategy Factory <-> Kuber Alpha contract parity vectors.
 * Run from backend: npx ts-node scripts/generate-contract-parity-vectors.ts
 * Output: ../docs/contract-parity/vectors.json (copied to KA tests path by CI/script).
 */
import * as fs from 'fs';
import * as path from 'path';
import { canonicalSnapshotHash } from '../src/modules/strategies/canonical-json';
import {
  createDefaultMasterPolicy,
  createDefaultUserPolicy,
  evaluateRiskGovernance,
  type RiskGovernanceContract,
  type RiskGovernanceEvaluationContext,
} from '../src/modules/risk-governance/contract';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const NOW_ISO = NOW.toISOString();
const SUB = 3600_000;

const canonicalDefinitions = [
  {
    name: 'simple_options_definition',
    definition: {
      strategyId: 'parity-strategy-1',
      strategyName: 'NIFTY Parity Strategy – ₹ Test',
      family: 'CUSTOM',
      legs: [
        { legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', quantity: 1 },
        { legNumber: 2, action: 'BUY', side: 'PE', strikeMethod: 'OTM', quantity: 1 },
      ],
      riskGovernance: { schemaVersion: '1.0', approvalStatus: 'APPROVED' },
    },
  },
  {
    name: 'unicode_and_nested_definition',
    definition: {
      zeta: [3, 2, 1],
      alpha: { nested: { b: true, a: null }, text: 'Greek Δ · Hindi नमस्ते · emoji ✅' },
      strategyVersion: '1.2.3',
      numbers: { percent: 1.25, amount: 100000, zero: 0 },
    },
  },
];

const canonical = canonicalDefinitions.map((entry) => ({
  name: entry.name,
  definition: entry.definition,
  expectedSnapshotHash: canonicalSnapshotHash(entry.definition as Record<string, any>),
}));

function baseContract(overrides: Partial<RiskGovernanceContract> = {}): RiskGovernanceContract {
  return {
    schemaVersion: '1.0',
    riskConfigId: 'RG-PARITY-0001',
    riskConfigVersion: 1,
    ownerUserId: 'user-1',
    clientId: 'CLIENT1',
    standardRiskPercent: 1,
    capitalBasis: 1_000_000,
    standardRiskAmount: 10_000,
    maximumLoss: 10_000,
    maximumCapital: 1_000_000,
    maximumStrategies: 5,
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
    approvedBy: 'approver-1',
    approvedAt: new Date(NOW.getTime() - SUB).toISOString(),
    effectiveDate: new Date(NOW.getTime() - SUB).toISOString(),
    lastUpdatedAt: new Date(NOW.getTime() - SUB).toISOString(),
    ...overrides,
  };
}

const exceptionApproved = {
  standardRiskPercent: 2,
  requestedExceptionRiskPercent: 2,
  maxApprovedExceptionPercent: 2,
  maxExceptionLossAmount: 20_000,
  justification: 'Parity vector approved exception ceiling',
  requestedBy: 'trader-1',
  authorizedApprover: 'approver-1',
  authorizedApproverRole: 'risk_approver',
  approvedAt: new Date(NOW.getTime() - SUB).toISOString(),
  effectiveDate: new Date(NOW.getTime() - 2 * SUB).toISOString(),
  expiryDate: new Date(NOW.getTime() + 24 * SUB).toISOString(),
  status: 'APPROVED' as const,
};

const scenarios: Array<{
  name: string;
  contract: RiskGovernanceContract;
  contextOverrides?: Partial<RiskGovernanceEvaluationContext>;
  kaExceptions?: Array<Record<string, any>>;
}> = [
  { name: 'baseline_go', contract: baseContract() },
  { name: 'standard_risk_exceeds_user_policy_without_exception', contract: baseContract({ standardRiskPercent: 2, standardRiskAmount: 20_000, maximumLoss: 20_000 }) },
  {
    name: 'approved_exception_within_ceiling_go',
    contract: baseContract({
      standardRiskPercent: 2,
      standardRiskAmount: 20_000,
      maximumLoss: 20_000,
      exceptionCeiling: exceptionApproved,
    }),
    kaExceptions: [
      {
        exceptionId: 'KA-EXC-PARITY-1',
        status: 'APPROVED',
        requestedRiskPercent: 2,
        requestedMaxLoss: 20_000,
        effectiveFromUtc: new Date(NOW.getTime() - 2 * SUB).toISOString(),
        expiryDateUtc: new Date(NOW.getTime() + 24 * SUB).toISOString(),
      },
    ],
  },
  {
    name: 'expired_exception_no_go',
    contract: baseContract({
      standardRiskPercent: 2,
      standardRiskAmount: 20_000,
      maximumLoss: 20_000,
      exceptionCeiling: {
        ...exceptionApproved,
        expiryDate: new Date(NOW.getTime() - SUB).toISOString(),
      },
    }),
  },
  {
    name: 'capital_basis_exceeds_maximum_capital_no_go',
    contract: baseContract({ maximumCapital: 500_000 }),
  },
  {
    name: 'aggregate_risk_exceeded_no_go',
    contract: baseContract(),
    contextOverrides: { existingActiveRiskAmount: 195_000 },
  },
  {
    name: 'unapproved_contract_no_go',
    contract: baseContract({ approvalStatus: 'DRAFT', approvedBy: null, approvedAt: null, effectiveDate: null }),
  },
  {
    name: 'maximum_loss_inconsistent_no_go',
    contract: baseContract({ maximumLoss: 20_000 }),
  },
];

const master = createDefaultMasterPolicy(NOW);
const userPolicy = createDefaultUserPolicy('user-1', 'CLIENT1', NOW);
const riskGovernance = scenarios.map((scenario) => {
  const report = evaluateRiskGovernance({
    contract: scenario.contract,
    strategyId: 'parity-strategy-1',
    strategyOwnerId: 'user-1',
    ownerUserExists: true,
    ownerUserActive: true,
    currentMasterPolicy: master,
    masterPolicyVersion: master.version,
    userPolicy,
    existingActiveRiskAmount: 0,
    openPositionsRiskAmount: 0,
    existingAllocatedCapital: 0,
    activeStrategyCount: 0,
    pendingStrategyCount: 0,
    nowUtc: NOW,
    requirePublishedApproval: true,
    ...scenario.contextOverrides,
  });
  return {
    name: scenario.name,
    contract: scenario.contract,
    context: scenario.contextOverrides
      ? {
          existingActiveRiskAmount: scenario.contextOverrides.existingActiveRiskAmount ?? 0,
        }
      : { existingActiveRiskAmount: 0 },
    ...(scenario.kaExceptions ? { kaExceptions: scenario.kaExceptions } : {}),
    expected: {
      decision: report.decision,
      fieldChecksPassed: report.fieldChecksPassed,
      approvalSatisfied: report.approvalSatisfied,
      passedFieldCount: Object.values(report.fields).filter((field) => field.passed).length,
      failedFieldCodes: Object.values(report.fields)
        .filter((field) => !field.passed)
        .map((field) => field.code)
        .sort(),
    },
  };
});

const out = {
  schemaVersion: '1.0',
  generatedAtUtc: NOW_ISO,
  nowUtc: NOW_ISO,
  masterPolicy: master,
  userPolicy,
  canonical,
  riskGovernance,
};

const dir = path.resolve(__dirname, '..', '..', 'docs', 'contract-parity');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'vectors.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(`Wrote ${file} (${canonical.length} canonical, ${riskGovernance.length} risk governance vectors)`);
