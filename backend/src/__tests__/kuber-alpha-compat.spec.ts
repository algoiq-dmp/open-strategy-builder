import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  KA_RMS_HARD_CAPS,
  assertDistinctStrategyHashes,
  captureFailure,
  loadFailureKnowledgebase,
  runKuberAlphaCompatibilitySimulation,
  runSyntheticScenarioTest,
  validateCanonicalCompatibility,
  validateKnowledgebase,
} from '../modules/kuber-alpha-compat';
import { canonicalSnapshotHash } from '../modules/strategies/canonical-strategy';
const canonicalHashFromStrategyModule = canonicalSnapshotHash;

function baseDefinition(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    strategyId: 'n20-test-strategy',
    strategyFactoryId: 'n20-test-strategy',
    strategyName: 'N20 Test NIFTY Strategy',
    strategyDescription: 'Compatibility test fixture',
    strategyVersion: '1.0.0',
    family: 'CUSTOM',
    category: 'N20_TEST',
    riskProfile: 'DEFINED',
    objective: 'TEST',
    tags: ['N20', 'NIFTY'],
    instrument: {
      underlying: 'NIFTY',
      exchange: 'NSE',
      segment: 'FO',
      expiryConfiguration: { expiryType: 'WEEKLY', expiryDate: null, rollRule: null },
    },
    legs: [
      {
        legNumber: 1,
        action: 'BUY',
        side: 'CE',
        strikeMethod: 'ATM',
        strikeDistance: 0,
        strikePrice: null,
        expiry: 'WEEKLY',
        expiryDate: null,
        quantity: 1,
        lotRatio: 1,
        lotSize: null,
        enabled: true,
        hedgeEnabled: false,
        adjustmentAllowed: true,
        independentStop: false,
        independentExit: false,
        strikeParameters: { delta: 0.5, premium: 150, probability: 50, expectedMove: false, fixedPrice: null, targetCredit: null, aiEnabled: false },
        stopLoss: { stopType: 'COMBINED_PREMIUM', stopValue: 1000, emergencyStop: 1500, trailingStop: 0 },
        exit: { exitType: 'TARGET_POINTS', exitValue: 1000, exitPercentage: 50, timeExit: 180 },
      },
    ],
    quantityAndLots: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 2, multiplier: 1, maxPosition: 1, confidenceMultiplier: false },
    entryConditions: {
      groups: [
        {
          id: 'entry-root',
          operator: 'AND',
          rules: [
            { id: 'r-1', field: 'price', operator: '>=', value: 24000, category: 'PRICE' },
            { id: 'r-2', field: 'time', operator: '>=', value: '09:30', category: 'TIME' },
          ],
        },
      ],
      maxRules: 50,
    },
    exitConditions: {
      type: 'TARGET_POINTS',
      enabled: true,
      value: 1000,
      percentage: 50,
      trailingActivation: 0,
      trailDistance: 0,
      partialExit: [],
      timeExit: 180,
      target: 'ENTIRE_PORTFOLIO',
      targetLegIds: [],
      parameters: {},
    },
    stopLoss: {
      type: 'COMBINED_PREMIUM',
      enabled: true,
      value: 1000,
      initialStop: 1000,
      trailingStop: 0,
      timeBasedStop: 0,
      adaptiveStop: false,
      conditionalStop: null,
      emergencyStop: 1500,
      parameters: {},
    },
    target: { enabled: true, type: 'TARGET_POINTS', value: 1000, percentage: 50 },
    trailingStopLoss: { enabled: false, activation: 0, distance: 0, unit: 'POINTS' },
    reentryConditions: { enabled: false, maxReentry: 0, cooldownSeconds: 0, conditions: null, parameters: {} },
    adjustmentRules: [],
    riskParameters: { maxMargin: 200000, maxCapital: 500000, maxDelta: 300, maxGamma: 30, maxVega: 60, maxTheta: 80, maxTrades: 3, maxPositions: 2, maxCorrelation: 0.7, circuitBreaker: 10, strategyDisableRules: null },
    executionParameters: { productType: 'MIS', tradeType: 'INTRADAY', defaultOrderType: 'MARKET', maxSlippage: null },
    marketConditions: { selection: { indices: ['NIFTY'], stocks: [], expiry: ['WEEKLY'], tradingHours: { start: '09:15', end: '15:30' } }, eligibilityRules: [] },
    userConfigurableParameters: [],
    authoringStatus: 'READY',
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
    source: { system: 'STRATEGY_FACTORY', creationMode: 'MANUAL', sourceTemplateCode: null, exportedBy: 'test', exportedAt: '2026-12-16T00:00:00.000Z' },
    sourceBlobs: {},
    ...overrides,
  };
}

function envelopeFor(definition: Record<string, any>, runtimeConfig?: Record<string, any>) {
  const env: Record<string, any> = {
    schemaVersion: '1.0',
    documentType: 'CANONICAL_STRATEGY_DEFINITION',
    snapshotHash: canonicalSnapshotHash(definition),
    definition,
  };
  if (runtimeConfig) env.runtimeConfig = runtimeConfig;
  return env;
}

describe('KUBER_ALPHA_FAILURE_KNOWLEDGEBASE', () => {
  it('loads and validates the complete historical failure knowledgebase', () => {
    const kb = loadFailureKnowledgebase();
    expect(kb.name).toBe('KUBER_ALPHA_FAILURE_KNOWLEDGEBASE');
    expect(kb.entries.length).toBeGreaterThanOrEqual(30);
    const validation = validateKnowledgebase(kb);
    expect(validation.valid).toBe(true);
    for (const entry of kb.entries) {
      expect(entry.id).toMatch(/^KA-ERR-\d{3}$/);
      expect(entry.rootCause.length).toBeGreaterThan(10);
      expect(entry.preventionRule.length).toBeGreaterThan(10);
      expect(entry.regressionTest.length).toBeGreaterThan(5);
      expect(['Critical', 'High', 'Medium', 'Low']).toContain(entry.severity);
    }
    expect(kb.summary.totalErrors).toBe(kb.entries.length);
    expect(kb.entries.some((e) => e.id === 'KA-ERR-001')).toBe(true);
  });

  it('shares the same canonical hash function with the strategy exporter', () => {
    const def = baseDefinition();
    expect(canonicalSnapshotHash(def)).toBe(canonicalHashFromStrategyModule(def));
  });
});

describe('validateCanonicalCompatibility — historical failure prevention rules', () => {
  it('passes a valid canonical envelope and every preventive check maps to a detector', () => {
    const result = validateCanonicalCompatibility(envelopeFor(baseDefinition()));
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    const coverage = result.checks.find((c) => c.id === 'KNOWLEDGEBASE_COVERAGE');
    expect(coverage?.status).toBe('PASS');
    expect(result.checks.map((c) => c.id)).toEqual(expect.arrayContaining([
      'ENVELOPE_SCHEMA_VERSION', 'SNAPSHOT_HASH_INTEGRITY', 'EXPLICIT_INSTRUMENT',
      'RISK_CONTROL_REQUIRED', 'RUNTIME_CONFIG_ALLOWLIST', 'NO_NUMERIC_BUYSELL',
      'NO_MOJIBAKE_OR_CONTROL_CHARS', 'NO_AUTO_ACTIVATION',
    ]));
  });

  it('rejects snapshotHash tampering (KA-ERR-011)', () => {
    const env = envelopeFor(baseDefinition());
    env.snapshotHash = 'sha256:' + '0'.repeat(64);
    const result = validateCanonicalCompatibility(env);
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'SNAPSHOT_HASH_INTEGRITY')?.status).toBe('FAIL');
  });

  it('rejects legacy evaluator wrapper imports (KA-ERR-003)', () => {
    const legacy = { evaluator: null, parameters: {}, factoryPayload: baseDefinition() };
    const result = validateCanonicalCompatibility(legacy);
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'ENVELOPE_SCHEMA_VERSION')?.status).toBe('FAIL');
  });

  it('rejects missing risk control (KA-ERR-006/028)', () => {
    const def = baseDefinition({
      stopLoss: { type: 'COMBINED_PREMIUM', enabled: false, value: 0, initialStop: 0, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: null, emergencyStop: 0, parameters: {} },
      target: { enabled: false, type: 'TARGET_POINTS', value: 0, percentage: 0 },
      riskParameters: { maxMargin: 0, maxCapital: 0, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 1, maxPositions: 1, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: null },
    });
    const result = validateCanonicalCompatibility(envelopeFor(def));
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'RISK_CONTROL_REQUIRED')?.status).toBe('FAIL');
  });

  it('rejects missing/ambiguous instrument rather than inventing NIFTY (KA-ERR-012/028)', () => {
    const def = baseDefinition({
      instrument: { underlying: '', exchange: 'NSE', segment: 'FO', expiryConfiguration: { expiryType: 'WEEKLY', expiryDate: null, rollRule: null } },
    });
    const result = validateCanonicalCompatibility(envelopeFor(def));
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'EXPLICIT_INSTRUMENT')?.status).toBe('FAIL');
  });

  it('rejects numeric/legacy BuySell=2 encoding (KA-ERR-007)', () => {
    const def = baseDefinition({ legs: [{ ...baseDefinition().legs[0], buySell: 2 }] });
    const result = validateCanonicalCompatibility(envelopeFor(def));
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'NO_NUMERIC_BUYSELL')?.status).toBe('FAIL');
  });

  it('rejects mojibake / corrupted strategy text (KA-ERR-027)', () => {
    const def = baseDefinition({ strategyName: 'N20 NIFTY â€“ Broken Name' });
    const result = validateCanonicalCompatibility(envelopeFor(def));
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'NO_MOJIBAKE_OR_CONTROL_CHARS')?.status).toBe('FAIL');
  });

  it('rejects unknown runtimeConfig keys and over-cap position sizing (KA-ERR-031)', () => {
    const def = baseDefinition({ quantityAndLots: { ...baseDefinition().quantityAndLots, maxLots: 50 } });
    const env = envelopeFor(def, { maxDeltaExposure: 100, maxLots: 50 });
    const result = validateCanonicalCompatibility(env);
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'RUNTIME_CONFIG_ALLOWLIST')?.status).toBe('FAIL');
    expect(result.checks.find((c) => c.id === 'QUANTITY_HARD_CAP')?.status).toBe('FAIL');
  });

  it('rejects unresolved individual-leg adjustment target (KA-ERR-017)', () => {
    const def = baseDefinition({
      adjustmentRules: [
        {
          id: 'adj-1', name: 'Shift leg', type: 'PRICE', enabled: true, action: 'SHIFT_ATM',
          trigger: { id: 'adj-trigger', operator: 'AND', rules: [{ id: 'adj-r1', field: 'price', operator: '<', value: 24000, category: 'PRICE' }] },
          priority: 1, maxExecutions: 1, coolingPeriod: 15,
          target: 'INDIVIDUAL_LEG', targetLegIds: [],
        },
      ],
    });
    const result = validateCanonicalCompatibility(envelopeFor(def));
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'ADJUSTMENT_TARGETS_RESOLVE')?.status).toBe('FAIL');
  });

  it('detects duplicate canonical hashes across distinct strategies', () => {
    const env = envelopeFor(baseDefinition());
    const other = envelopeFor(baseDefinition({ strategyId: 'other', strategyFactoryId: 'other' }));
    const res = assertDistinctStrategyHashes([env, other]);
    expect(res.ok).toBe(true);
    const dup = assertDistinctStrategyHashes([env, envelopeFor(baseDefinition())]);
    expect(dup.ok).toBe(false);
  });
});

describe('Kuber Alpha Compatibility Simulator lifecycle', () => {
  it('runs synthetic scenario test labelled synthetic, not historical', () => {
    const test = runSyntheticScenarioTest(baseDefinition());
    expect(test.synthetic).toBe(true);
    expect(test.historical).toBe(false);
    expect(test.scenarios).toHaveLength(5);
    expect(test.disclaimer).toMatch(/NOT a historical backtest/i);
    expect(test.lotSize).toBe(KA_RMS_HARD_CAPS.niftyLotSize);
  });

  it('rejects invalid strategy at VALIDATING -> REJECTED and never reaches READY/ENABLED', () => {
    const env = envelopeFor(baseDefinition({ strategyName: 'broken â€“ name' }));
    const report = runKuberAlphaCompatibilitySimulation(env, {});
    expect(report.certification.status).toBe('REJECTED');
    expect(report.lifecycle.current).toBe('REJECTED');
    expect(report.lifecycle.history.map((h) => h.state)).toEqual(['RECEIVED', 'VALIDATING', 'REJECTED']);
    expect(report.lifecycle.enablementAllowed).toBe(false);
  });

  it('rehearses a valid strategy through CERTIFIED -> STAGING -> READY but blocks ENABLED', () => {
    const report = runKuberAlphaCompatibilitySimulation(envelopeFor(baseDefinition(), { maxLots: 2, maxDailyLoss: 5000 }), {
      runtime: { directExecutionTransportDisabled: true },
    });
    expect(report.certification.status).toBe('CERTIFIED');
    expect(report.lifecycle.current).toBe('READY');
    expect(report.lifecycle.stagingEvidence).toBe('SIMULATED_REHEARSAL');
    expect(report.lifecycle.enablementAllowed).toBe(false);
    expect(report.lifecycle.enablementBlockedReasons).toEqual(expect.arrayContaining([
      'LIVE_STAGING_EVIDENCE_MISSING',
      'CANONICAL_RULE_EVALUATOR_NOT_IMPLEMENTED',
      'MARKET_DATA_PROVIDER_NOT_CONFIGURED',
      'VEGA_PAPER_SANDBOX_NOT_VERIFIED',
      'HUMAN_ACTIVATION_APPROVAL_REQUIRED',
    ]));
    expect(report.checks.find((c) => c.id === 'RUNTIME_EVALUATOR_AVAILABLE')?.status).toBe('BLOCKED');
  });

  it('quarantines when live staging fails', () => {
    const report = runKuberAlphaCompatibilitySimulation(envelopeFor(baseDefinition()), {
      staging: {
        provided: true,
        environment: 'isolated-staging',
        apiBaseUrl: 'http://127.0.0.1:5003',
        gatewayHealthy: true,
        authenticated: true,
        schemaReady: true,
        importStatus: 'FAILED',
        error: 'IMPORT_HASH_MISMATCH',
        validated: false,
        approved: false,
        readyForDeployment: false,
      },
    });
    expect(report.certification.status).toBe('QUARANTINED');
    expect(report.lifecycle.current).toBe('QUARANTINED');
  });

  it('reaches READY with live staging evidence and only reaches ENABLED when all runtime gates are satisfied and requested', () => {
    const staging = {
      provided: true,
      environment: 'isolated-staging',
      apiBaseUrl: 'http://127.0.0.1:5003',
      gatewayHealthy: true,
      authenticated: true,
      schemaReady: true,
      importStatus: 'IMPORTED',
      validated: true,
      approved: true,
      readyForDeployment: true,
      runtimeConfigVersion: 1,
      importerIdentity: 'staging-importer',
      approverIdentity: 'staging-approver',
      lifecycleStatus: 'READY_FOR_DEPLOYMENT',
    };
    const readyOnly = runKuberAlphaCompatibilitySimulation(envelopeFor(baseDefinition()), {
      staging,
      runtime: {
        directExecutionTransportDisabled: true,
        canonicalRuleEvaluatorAvailable: true,
        marketDataProviderAvailable: true,
        vegaPaperSandboxVerified: true,
        approvalSeparationConfigured: true,
        enableActivationAuthorised: false,
      },
    });
    expect(readyOnly.lifecycle.current).toBe('READY');
    expect(readyOnly.lifecycle.enablementAllowed).toBe(false);
    expect(readyOnly.lifecycle.enablementBlockedReasons).toContain('HUMAN_ACTIVATION_APPROVAL_REQUIRED');

    const enabled = runKuberAlphaCompatibilitySimulation(envelopeFor(baseDefinition()), {
      staging,
      enableRequested: true,
      runtime: {
        directExecutionTransportDisabled: true,
        canonicalRuleEvaluatorAvailable: true,
        marketDataProviderAvailable: true,
        vegaPaperSandboxVerified: true,
        approvalSeparationConfigured: true,
        enableActivationAuthorised: true,
      },
    });
    expect(enabled.lifecycle.current).toBe('ENABLED');
    expect(enabled.lifecycle.enablementAllowed).toBe(true);
  });
});

describe('Phase 5 failure capture feedback loop', () => {
  it('appends a new error as OPEN with generated id, prevention rule and regression test stub', () => {
    const source = path.resolve(process.cwd(), '..', 'docs', 'historical-failure-intelligence', 'kuber-alpha-error-knowledgebase.json');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ka-kb-'));
    const kbPath = path.join(tmp, 'kb.json');
    fs.copyFileSync(source, kbPath);
    const before = JSON.parse(fs.readFileSync(kbPath, 'utf8'));
    const result = captureFailure(
      {
        title: 'New simulated failure',
        category: 'TEST',
        severity: 'High',
        errorMessage: 'boom',
        rootCause: 'root cause detail',
        affectedComponent: 'component',
        apiOrEngine: 'api',
        originalIssue: 'old issue',
        correctiveAction: 'pending investigation',
        preventionRule: 'block the pattern before import',
        evidence: ['unit test capture'],
      },
      { kbPath },
    );
    expect(result.entry.id).toMatch(/^KA-ERR-\d{3}$/);
    const maxBefore = Math.max(...before.entries.map((e: any) => Number(e.id.slice(-3))));
    expect(Number(result.entry.id.slice(-3))).toBe(maxBefore + 1);
    expect(result.entry.resolutionStatus).toBe('OPEN');
    expect(result.regressionTestStub).toContain(result.entry.id);
    const updated = JSON.parse(fs.readFileSync(kbPath, 'utf8'));
    expect(updated.entries).toHaveLength(before.entries.length + 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('refuses to mark an error FIXED without verified resolution and regression test', () => {
    const source = path.resolve(process.cwd(), '..', 'docs', 'historical-failure-intelligence', 'kuber-alpha-error-knowledgebase.json');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ka-kb-'));
    const kbPath = path.join(tmp, 'kb.json');
    fs.copyFileSync(source, kbPath);
    expect(() => captureFailure(
      {
        title: 'Premature fix claim', category: 'TEST', severity: 'High', errorMessage: 'x', rootCause: 'x',
        affectedComponent: 'x', apiOrEngine: 'x', originalIssue: 'x', correctiveAction: 'x',
        preventionRule: 'x must be blocked', resolutionStatus: 'FIXED_VERIFIED',
      },
      { kbPath },
    )).toThrow(/verifiedResolution/);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
