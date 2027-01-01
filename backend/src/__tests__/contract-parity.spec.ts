import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { canonicalSnapshotHash } from '../modules/strategies/canonical-json';
import { evaluateRiskGovernance } from '../modules/risk-governance/contract';

interface ParityVectors {
  schemaVersion: string;
  nowUtc: string;
  masterPolicy: Record<string, any>;
  userPolicy: Record<string, any>;
  canonical: Array<{ name: string; definition: Record<string, any>; expectedSnapshotHash: string }>;
  riskGovernance: Array<{
    name: string;
    contract: Record<string, any>;
    context: { existingActiveRiskAmount: number };
    kaExceptions?: Array<{
      exceptionId: string;
      status: string;
      requestedRiskPercent: number;
      requestedMaxLoss: number;
      effectiveFromUtc: string;
      expiryDateUtc: string;
    }>;
    expected: {
      decision: string;
      fieldChecksPassed: boolean;
      approvalSatisfied: boolean;
      passedFieldCount: number;
      failedFieldCodes: string[];
    };
  }>;
}

const vectorsPath = path.resolve(__dirname, '..', '..', '..', 'docs', 'contract-parity', 'vectors.json');
const vectors: ParityVectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

describe('Contract parity vectors (Strategy Factory TS <-> Kuber Alpha C#)', () => {
  it('shared vector file is versioned and contains canonical + risk governance vectors', () => {
    expect(vectors.schemaVersion).toBe('1.0');
    expect(vectors.canonical.length).toBeGreaterThanOrEqual(2);
    expect(vectors.riskGovernance.length).toBeGreaterThanOrEqual(6);
  });

  it.each(vectors.canonical)('canonical snapshot hash matches expected vector: $name', (vector) => {
    expect(canonicalSnapshotHash(vector.definition)).toBe(vector.expectedSnapshotHash);
    expect(vector.expectedSnapshotHash).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it.each(vectors.riskGovernance)('risk governance evaluation matches expected vector: $name', (scenario) => {
    const report = evaluateRiskGovernance({
      contract: scenario.contract as any,
      strategyId: 'parity-strategy-1',
      strategyOwnerId: 'user-1',
      ownerUserExists: true,
      ownerUserActive: true,
      currentMasterPolicy: vectors.masterPolicy as any,
      masterPolicyVersion: vectors.masterPolicy.version,
      userPolicy: vectors.userPolicy as any,
      existingActiveRiskAmount: scenario.context.existingActiveRiskAmount,
      openPositionsRiskAmount: 0,
      existingAllocatedCapital: 0,
      activeStrategyCount: 0,
      pendingStrategyCount: 0,
      nowUtc: new Date(vectors.nowUtc),
      requirePublishedApproval: true,
      ...(scenario.kaExceptions
        ? {
            kaPolicy: {},
            kaApprovedException: scenario.kaExceptions.find((entry) => entry.status === 'APPROVED') ?? null,
          }
        : {}),
    });
    expect({
      decision: report.decision,
      fieldChecksPassed: report.fieldChecksPassed,
      approvalSatisfied: report.approvalSatisfied,
      passedFieldCount: Object.values(report.fields).filter((field) => field.passed).length,
      failedFieldCodes: Object.values(report.fields)
        .filter((field) => !field.passed)
        .map((field) => field.code)
        .sort(),
    }).toEqual(scenario.expected);
  });
});
