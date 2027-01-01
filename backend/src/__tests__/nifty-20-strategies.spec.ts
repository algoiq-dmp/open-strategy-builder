import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import {
  loadFailureKnowledgebase,
  runKuberAlphaCompatibilitySimulation,
  validateCanonicalCompatibility,
} from '../modules/kuber-alpha-compat';

const DOCS = path.resolve(__dirname, '..', '..', '..', 'docs', 'historical-failure-intelligence');
const CANONICAL = path.join(DOCS, 'canonical');
const REPORTS = path.join(DOCS, 'reports');
const STAGING_FILE = path.join(DOCS, 'staging', 'nifty-20-staging-evidence.json');
const RUNTIME_EVIDENCE_FILE = path.join(DOCS, 'staging', 'canonical-runtime-staging-evidence.json');
const VEGA_EVIDENCE_FILE = path.join(DOCS, 'staging', 'vega-paper-sandbox-evidence.json');
const MARKET_DATA_EVIDENCE_FILE = path.join(DOCS, 'staging', 'talkoptions-marketdata-evidence.json');
const APPROVAL_FILE = path.join(DOCS, 'approvals', 'staging-paper-activation-approval.json');
const marketDataEvidence = fs.existsSync(MARKET_DATA_EVIDENCE_FILE) ? JSON.parse(fs.readFileSync(MARKET_DATA_EVIDENCE_FILE, 'utf8')) : null;
const MANIFEST_FILE = path.join(DOCS, 'nifty-20-manifest.json');
const REPORT_SUMMARY_FILE = path.join(REPORTS, 'summary.json');
const CORE_NIFTY_FIXTURES = [
  MANIFEST_FILE,
  STAGING_FILE,
  RUNTIME_EVIDENCE_FILE,
  VEGA_EVIDENCE_FILE,
  APPROVAL_FILE,
  REPORT_SUMMARY_FILE,
];
const missingCoreNiftyFixtures = CORE_NIFTY_FIXTURES.filter((file) => !fs.existsSync(file));

interface StrategySpec { id: string; file: string; name: string; family: string; legs: number; adjustments: number; entryRules: number; }
interface StagingEntry { id: string; import: any; validate: any; approve: any; deploy: any; runtimeConfig?: any; lifecycle?: any; snapshotHash: string; version: string; }
interface CertificationSummary { strategies: any[]; totals: any; staging: any; commonEnablementBlockers: string[]; runtimeReadiness?: any; }

const manifest: { count: number; strategies: StrategySpec[] } = missingCoreNiftyFixtures.length === 0
  ? JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'))
  : { count: 0, strategies: [] };
const missingCanonicalFixtures = missingCoreNiftyFixtures.length === 0
  ? manifest.strategies
      .map((s) => path.join(CANONICAL, `${s.id}.canonical.json`))
      .filter((file) => !fs.existsSync(file))
  : [];
const hasNiftyFixtures = missingCoreNiftyFixtures.length === 0 && missingCanonicalFixtures.length === 0;
if (!hasNiftyFixtures) {
  // NIFTY-20 evidence/canonical fixtures are untracked local artifacts in this repo.
  // Skip this local-evidence suite clearly in a clean checkout rather than failing.
  const missing = [...missingCoreNiftyFixtures, ...missingCanonicalFixtures]
    .map((file) => path.relative(DOCS, file))
    .slice(0, 8);
  console.warn(
    `[fixture] skipping NIFTY-20 manifest/evidence tests: missing local untracked fixture(s) (${missing.join(', ')}${missing.length === 8 ? ', …' : ''}).`,
  );
}
const runtimeEvidence = missingCoreNiftyFixtures.length === 0
  ? JSON.parse(fs.readFileSync(RUNTIME_EVIDENCE_FILE, 'utf8'))
  : { summary: {} };
const vegaEvidence = missingCoreNiftyFixtures.length === 0
  ? JSON.parse(fs.readFileSync(VEGA_EVIDENCE_FILE, 'utf8'))
  : { summary: {} };
const activationApproval = missingCoreNiftyFixtures.length === 0
  ? JSON.parse(fs.readFileSync(APPROVAL_FILE, 'utf8'))
  : {};
const staging = missingCoreNiftyFixtures.length === 0
  ? JSON.parse(fs.readFileSync(STAGING_FILE, 'utf8'))
  : { strategies: [], identities: {} };
const stagingById = new Map<string, StagingEntry>((staging.strategies as StagingEntry[]).map((s) => [s.id, s]));
const reportSummary: CertificationSummary = missingCoreNiftyFixtures.length === 0
  ? JSON.parse(fs.readFileSync(REPORT_SUMMARY_FILE, 'utf8'))
  : { strategies: [], totals: {}, staging: {}, commonEnablementBlockers: [] };
const reportById = new Map<string, any>(reportSummary.strategies.map((s) => [s.id, s]));
const envelopeById = new Map<string, any>(hasNiftyFixtures ? manifest.strategies.map((s) => {
  const file = path.join(CANONICAL, `${s.id}.canonical.json`);
  return [s.id, JSON.parse(fs.readFileSync(file, 'utf8'))];
}) : []);

function stagingContext(id: string) {
  const st = stagingById.get(id)!;
  const env = envelopeById.get(id)!;
  const events: any[] = st.lifecycle?.events ?? [];
  const targets = events.map((e) => String(e.to ?? '').toUpperCase());
  return {
    generatedAt: '2026-12-16T00:00:00.000Z',
    operator: 'nifty-20-spec',
    scope: 'STAGING_PAPER',
    enableRequested: false,
    activationApproval,
    staging: {
      provided: true,
      environment: 'isolated-staging (scratch DB kuberalpha_staging @ 127.0.0.1:5003)',
      apiBaseUrl: staging.apiBaseUrl,
      gatewayHealthy: true,
      authenticated: true,
      schemaReady: true,
      importStatus: String(st.import?.rawCode || st.import?.code).toUpperCase() === 'IMPORTED' ? 'IMPORTED' : 'ALREADY_IMPORTED',
      definitionHash: st.import?.definitionHash,
      snapshotHash: env.snapshotHash,
      lifecycleStatus: st.lifecycle?.lifecycleStatus,
      validated: Boolean(st.validate?.success && targets.includes('VALIDATED')),
      approved: Boolean(st.approve?.success && targets.includes('APPROVED')),
      readyForDeployment: st.lifecycle?.lifecycleStatus === 'READY_FOR_DEPLOYMENT',
      runtimeConfigVersion: st.runtimeConfig?.configVersion ?? null,
      importerIdentity: st.lifecycle?.importedBy,
      approverIdentity: st.lifecycle?.approvedBy,
      lifecycleEvents: events.map((e) => `${e.from ?? 'START'}->${e.to} (${e.reason})`),
    },
    runtime: {
      canonicalRuleEvaluatorAvailable: runtimeEvidence.summary?.passed === true,
      marketDataProviderAvailable: marketDataEvidence?.passed === true,
      vegaHttpAdapterVerified: vegaEvidence.summary?.passed === true,
      vegaPaperSandboxVerified: vegaEvidence.summary?.passed === true,
      rmsAvailable: vegaEvidence.summary?.passed === true,
      approvalSeparationConfigured: true,
      stagingProvisioned: true,
      directExecutionTransportDisabled: true,
      enableActivationAuthorised: false,
    },
  } as any;
}

const niftyTwentySuite = hasNiftyFixtures ? describe : describe.skip;
niftyTwentySuite('NIFTY 20 strategies — manifest & individual suites', () => {
  it('contains exactly 20 NIFTY strategies with unique ids and hashes', () => {
    expect(manifest.count).toBe(20);
    expect(manifest.strategies).toHaveLength(20);
    expect(new Set(manifest.strategies.map((s) => s.id)).size).toBe(20);
    const hashes = [...envelopeById.values()].map((e) => e.snapshotHash);
    expect(new Set(hashes).size).toBe(20);
    for (const spec of manifest.strategies) {
      expect(spec.id).toMatch(/^n20-(0[1-9]|1[0-9]|20)-/);
      const env = envelopeById.get(spec.id)!;
      expect(env.definition.strategyId).toBe(spec.id);
      expect(env.definition.instrument.underlying).toBe('NIFTY');
      expect(env.definition.legs).toHaveLength(spec.legs);
      expect(env.definition.adjustmentRules).toHaveLength(spec.adjustments);
    }
  });

  for (const spec of manifest.strategies) {
    it(`${spec.id} — ${spec.name}`, () => {
      const env = envelopeById.get(spec.id)!;
      const st = stagingById.get(spec.id);
      expect(st).toBeTruthy();
      expect(env.definition.family).toBe(spec.family);

      // 1. Canonical schema + historical failure prevention checks
      const compat = validateCanonicalCompatibility(env);
      expect(compat.errors).toEqual([]);
      expect(compat.ok).toBe(true);
      expect(env.snapshotHash).toMatch(/^sha256:[a-f0-9]{64}$/);

      // 2. Risk controls mandatory for every strategy
      expect(env.definition.stopLoss.enabled).toBe(true);
      expect(env.definition.stopLoss.value).toBeGreaterThan(0);
      expect(env.definition.exitConditions.enabled).toBe(true);
      expect(env.definition.exitConditions.value).toBeGreaterThan(0);
      expect(env.definition.entryConditions.groups.length).toBeGreaterThan(0);
      expect(env.definition.riskParameters.maxCapital).toBeGreaterThan(0);

      // 3. Staging acceptance lifecycle evidence (real isolated Kuber Alpha staging)
      expect(st!.import.success).toBe(true);
      expect(st!.validate.success).toBe(true);
      expect(st!.approve.success).toBe(true);
      expect(st!.deploy.success).toBe(true);
      expect(st!.lifecycle?.lifecycleStatus).toBe('READY_FOR_DEPLOYMENT');
      expect(st!.lifecycle?.approvalStatus).toBe('APPROVED');
      expect(st!.lifecycle?.importedBy).toBeTruthy();
      expect(st!.lifecycle?.approvedBy).toBeTruthy();
      expect(st!.lifecycle?.importedBy).not.toBe(st!.lifecycle?.approvedBy);
      expect(st!.runtimeConfig?.configVersion).toBeGreaterThanOrEqual(1);
      const targets = (st!.lifecycle?.events ?? []).map((e: any) => String(e.to).toUpperCase());
      expect(targets).toEqual(expect.arrayContaining(['IMPORTED', 'VALIDATED', 'APPROVED', 'READY_FOR_DEPLOYMENT']));
      expect(targets).not.toContain('ACTIVE');
      expect(st!.snapshotHash).toBe(env.snapshotHash);

      // 4. Pre-deployment certification report + re-run of simulator must match
      const report = JSON.parse(fs.readFileSync(path.join(REPORTS, `${spec.id}.certification.json`), 'utf8'));
      expect(report.certification.status).toBe('CERTIFIED');
      expect(report.lifecycle.current).toBe('READY');
      expect(report.lifecycle.stagingEvidence).toBe('LIVE_STAGING');
      expect(report.certification.failed).toBe(0);
      expect(report.snapshotHash).toBe(env.snapshotHash);
      const expectedBlockers = marketDataEvidence?.passed === true ? [] : ['MARKET_DATA_PROVIDER_NOT_CONFIGURED'];
      expect(report.lifecycle.enablementAllowed).toBe(false);
      expect(report.lifecycle.enablementBlockedReasons).toEqual(expectedBlockers);
      expect(report.checks.find((c: any) => c.id === 'RUNTIME_EVALUATOR_AVAILABLE')?.status).toBe('PASS');
      expect(report.checks.find((c: any) => c.id === 'STAGING_PROVISIONED')?.status).toBe('PASS');
      expect(report.checks.find((c: any) => c.id === 'RUNTIME_INITIALIZATION')?.status).toBe('PASS');
      expect(report.checks.find((c: any) => c.id === 'APPROVAL_SEPARATION')?.status).toBe('PASS');
      expect(report.checks.find((c: any) => c.id === 'HUMAN_ACTIVATION_APPROVAL')?.status).toBe('PASS');
      expect(report.checks.find((c: any) => c.id === 'KAVACH_RMS_INTEGRATION_TEST')?.status).toBe('PASS');
      expect(report.checks.find((c: any) => c.id === 'VEGA_PROCESSOR_CONTRACT_TEST')?.status).toBe('PASS');
      expect(report.evidenceRefs.canonicalRuntime.passed).toBe(true);
      expect(report.evidenceRefs.vegaPaperSandbox.passed).toBe(true);
      expect(report.evidenceRefs.activationApproval.scope).toBe('STAGING_PAPER');

      const fresh = runKuberAlphaCompatibilitySimulation(env, stagingContext(spec.id), { knowledgebase: loadFailureKnowledgebase() });
      expect(fresh.certification.status).toBe('CERTIFIED');
      expect(fresh.lifecycle.current).toBe('READY');
      expect(fresh.certification.failed).toBe(0);
      expect(fresh.lifecycle.enablementBlockedReasons).toEqual(report.lifecycle.enablementBlockedReasons);
      expect(fresh.snapshotHash).toBe(report.snapshotHash);

      // 5. Synthetic scenario / backtest + adjustment / entry-exit checks
      expect(report.syntheticScenarioTest.synthetic).toBe(true);
      expect(report.syntheticScenarioTest.historical).toBe(false);
      expect(report.syntheticScenarioTest.scenarios).toHaveLength(5);
      expect(typeof report.syntheticScenarioTest.worstCaseLoss).toBe('number');
      expect(fresh.checks.find((c: any) => c.id === 'ENTRY_EXIT_SIMULATION')?.status).toBe('SIMULATED_PASS');
      expect(fresh.checks.find((c: any) => c.id === 'ADJUSTMENT_RULE_SIMULATION')?.status).toBe('SIMULATED_PASS');
      expect(fresh.checks.find((c: any) => c.id === 'KAVACH_RMS_INTEGRATION_TEST')?.status).toBe('PASS');
      expect(fresh.checks.find((c: any) => c.id === 'VEGA_PROCESSOR_CONTRACT_TEST')?.status).toBe('PASS');
      expect(fresh.checks.find((c: any) => c.id === 'FAILURE_RECOVERY_SIMULATION')?.status).toBe('SIMULATED_PASS');

      // 6. Report summary cross-check
      const summary = reportById.get(spec.id)!;
      expect(summary.snapshotHash).toBe(env.snapshotHash);
      expect(summary.certificationStatus).toBe('CERTIFIED');
      expect(summary.lifecycle).toBe('READY');
      expect(summary.stagingLifecycleStatus).toBe('READY_FOR_DEPLOYMENT');
      expect(summary.stagingReadyForDeployment).toBe(true);
    });
  }

  it('aggregate: 20 certified / 0 rejected / 0 quarantined / 0 enabled / 0 active in staging', () => {
    expect(reportSummary.totals).toMatchObject({
      strategies: 20,
      certified: 20,
      rejected: 0,
      quarantined: 0,
      lifecycleReady: 20,
      enabled: 0,
      stagingReadyForDeployment: 20,
      failedChecks: 0,
    });
    expect(staging.readyForDeployment).toBe(20);
    expect(staging.active).toBe(0);
    expect(staging.identities.importer).not.toBe(staging.identities.approver);
    expect(reportSummary.commonEnablementBlockers).toEqual(marketDataEvidence?.passed === true ? [] : ['MARKET_DATA_PROVIDER_NOT_CONFIGURED']);
    expect(reportSummary.runtimeReadiness.canonicalRuleEvaluatorAvailable).toBe(true);
    expect(reportSummary.runtimeReadiness.vegaPaperSandboxVerified).toBe(true);
    expect(reportSummary.runtimeReadiness.marketDataProviderAvailable).toBe(marketDataEvidence?.passed === true);
    expect(reportSummary.runtimeReadiness.activationApprovalScope).toBe('STAGING_PAPER');
    expect(runtimeEvidence.summary).toMatchObject({ strategies: 20, activated: 20, runtimeProcessed: 20, stopped: 20, passed: true });
    expect(vegaEvidence.summary).toMatchObject({ passed: true, orderFilled: true, cancelTerminal: true });
  });

  it('historical failure knowledgebase covers training rules used by all 20 certifications', () => {
    const kb = loadFailureKnowledgebase();
    expect(kb.entries.length).toBeGreaterThanOrEqual(35);
    expect(kb.entries.find((e) => e.id === 'KA-ERR-001')?.resolutionStatus).toBe('FIXED_VERIFIED');
    expect(kb.entries.find((e) => e.id === 'KA-ERR-035')?.resolutionStatus).toBe('FIXED_VERIFIED');
    expect(kb.entries.find((e) => e.id === 'KA-ERR-011')?.resolutionStatus).toBe('FIXED_VERIFIED');
    expect(kb.entries.find((e) => e.id === 'KA-ERR-022')?.resolutionStatus).toBe('FIXED_VERIFIED');
    expect(kb.entries.find((e) => e.id === 'KA-ERR-032')?.resolutionStatus).toBe('FIXED_VERIFIED');
    for (const entry of kb.entries) {
      if (entry.preventionRule) expect(entry.preventionRule.length).toBeGreaterThan(10);
    }
  });
});
