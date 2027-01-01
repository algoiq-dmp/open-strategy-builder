import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
// @ts-ignore - plain CommonJS helper script without a declaration file
import { deriveRiskPolicyFromStrategy, SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS } from '../../scripts/derive-risk-policy.cjs';
import { deriveDefaultSafetyConfig, validateSafetyConfig } from '../modules/strategy-testing/safety-config';

const ROOT = path.resolve(__dirname, '..', '..', '..');

function loadSources(): Array<{ file: string; source: any }> {
  const dirs = [
    path.join(ROOT, 'docs', 'historical-failure-intelligence', 'strategies'),
    path.join(ROOT, 'docs', 'master-testing', 'strategies'),
    path.join(ROOT, 'backend', 'prisma', 'demo-strategies'),
  ];
  const out: Array<{ file: string; source: any }> = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.strategy.json')).sort()) {
      out.push({ file: path.join(dir, file), source: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) });
    }
  }
  return out;
}

function normalize(source: any) {
  return {
    ...source,
    stopLossConfig: source.stopLossConfig ?? source.stopLoss ?? {},
    portfolioRules: source.portfolioRules ?? source.portfolio ?? {},
    positionSizing: source.positionSizing ?? source.position ?? {},
    marketSelection: source.marketSelection ?? source.market ?? {},
  };
}

const calibrationSources = loadSources();
const hasAllCalibrationFixtures = calibrationSources.length === 27;
if (!hasAllCalibrationFixtures) {
  // Local strategy fixtures under docs/historical-failure-intelligence/strategies and
  // docs/master-testing/strategies are untracked working-tree artifacts; skip clearly
  // in a clean checkout instead of failing on absent local evidence.
  console.warn(
    `[fixture] skipping R-08 riskPolicy/safety calibration suite: expected 27 local strategy fixtures, found ${calibrationSources.length} (untracked docs fixtures absent).`,
  );
}
const calibrationSuite = hasAllCalibrationFixtures ? describe : describe.skip;

calibrationSuite('R-08 riskPolicy + safety-config calibration invariants (27 saved strategies)', () => {
  const sources = calibrationSources;

  it('covers all 27 saved strategies', () => {
    expect(sources).toHaveLength(27);
  });

  it('every stored riskPolicy is calibrated and satisfies stop-loss/adjustment invariants', () => {
    for (const { source } of sources) {
      const policy = deriveRiskPolicyFromStrategy(source);
      expect(source.riskPolicy, `${source.id} has stored riskPolicy`).toBeTruthy();
      expect(source.riskPolicy).toEqual(policy);
      expect(policy.stopLoss.enabled).toBe(true);
      expect(policy.stopLoss.maxLossAmount).toBeGreaterThan(0);
      expect(policy.stopLoss.pnlThreshold).toBe(-policy.stopLoss.maxLossAmount);
      expect(policy.stopLoss.exitAllPositions).toBe(true);
      expect(policy.stopLoss.maxLossPercent).toBeGreaterThanOrEqual(0);
      expect(policy.stopLoss.maxLossPercent).toBeLessThanOrEqual(100);
      const plan = source.adjustmentPlan && source.adjustmentPlan.adjustmentRulesEnabled !== false
        ? source.adjustmentPlan
        : null;
      const planTypes = new Set(
        (plan && Array.isArray(plan.stages) ? plan.stages : [])
          .filter((stage: any) => stage && stage.enabled !== false && stage.template?.type)
          .map((stage: any) => String(stage.template.type).trim().toUpperCase()),
      );
      if (policy.adjustment.enabled) {
        expect(policy.adjustment.permittedAdjustmentTypes.length).toBeGreaterThan(0);
        for (const type of policy.adjustment.permittedAdjustmentTypes) {
          expect(SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS.has(type) || planTypes.has(String(type).toUpperCase())).toBe(true);
        }
        for (const type of planTypes) {
          expect(policy.adjustment.permittedAdjustmentTypes).toContain(type);
        }
        expect(policy.adjustment.maxAdjustmentCount).toBeGreaterThanOrEqual(1);
        expect(policy.adjustment.adjustmentLossThreshold).toBeGreaterThan(0);
        expect(policy.adjustment.adjustmentLossThreshold).toBeLessThan(policy.stopLoss.maxLossAmount);
        expect(policy.adjustment.permittedLossRange.maxLoss).toBe(policy.adjustment.adjustmentLossThreshold);
      } else {
        expect(policy.adjustment.adjustmentLossThreshold).toBe(0);
      }
    }
  });

  it('derived per-strategy safety configuration validates and aligns with max loss', () => {
    for (const { source } of sources) {
      const policy = deriveRiskPolicyFromStrategy(source);
      const legs = Array.isArray(source.legs) ? source.legs : [];
      const safety = deriveDefaultSafetyConfig(normalize(source), legs, source.id);
      expect(validateSafetyConfig(safety), `${source.id}: ${validateSafetyConfig(safety).join(', ')}`).toEqual([]);
      expect(safety.maxLossAmount).toBe(policy.stopLoss.maxLossAmount);
      expect(safety.entryWindowStart < safety.entryWindowEnd).toBe(true);
      expect(safety.exitDeadline >= safety.entryWindowEnd).toBe(true);
      expect(safety.duplicateProtection).toBe(true);
    }
  });
});
