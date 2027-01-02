import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as os from 'os';
import { StrategyTestingService } from '../modules/strategy-testing/strategy-testing.service';
import { StrategySafetyEngine } from '../modules/strategy-testing/safety-engine';
import { DEFAULT_MARKET_CLOCK_MS, runStrategyTestSuite } from '../modules/strategy-testing/testing-engine';
import { deriveDefaultSafetyConfig } from '../modules/strategy-testing/safety-config';

/**
 * Strategy Quality & Safety Testing Framework integration tests against real
 * PostgreSQL. Verifies persistence, reports repository (PDF/MD/Test_Cases.json
 * + logs), approval workflow (dev/QA/paper/live), daily morning check fail-closed,
 * bug retest-before-resolve, emergency stop and master control overview.
 */

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;
process.env.STRATEGY_TESTING_AUTO_REGRESSION = 'true';
process.env.STRATEGY_TESTING_FORCE_AUTO = 'true';
const REPORT_DIR = path.join(os.tmpdir(), `strategy-testing-it-${Date.now().toString(36)}`);
process.env.STRATEGY_TEST_REPORTS_DIR = REPORT_DIR;

const RUN = `stf_${Date.now().toString(36)}`;
const BASE = DEFAULT_MARKET_CLOCK_MS;

function strategyData(name: string) {
  return {
    name,
    description: 'Framework integration strategy',
    family: 'IRON_CONDOR',
    category: 'INTRADAY',
    riskProfile: 'MEDIUM',
    objective: 'INCOME',
    status: 'DRAFT',
    tags: ['TESTING'],
    marketSelection: { indices: ['NIFTY'], stocks: [], expiry: ['WEEKLY'], tradingHours: { start: '09:15', end: '15:30' } },
    entryRules: {
      groups: [{
        id: 'g1', operator: 'AND', enabled: true,
        rules: [
          { id: 'r1', field: 'price', operator: '>=', value: 24500, category: 'PRICE' },
          { id: 'r2', field: 'rsi', operator: '<=', value: 60, category: 'INDICATOR' },
          { id: 'r3', field: 'time', operator: 'BETWEEN', value: '09:30|14:30', category: 'TIME' },
        ],
      }],
      maxRules: 20,
    },
    exitConfig: { type: 'TARGET_POINTS', enabled: true, value: 1000, percentage: 50, timeExit: 120, parameters: {} },
    stopLossConfig: { type: 'COMBINED_PREMIUM', enabled: true, value: 800, initialStop: 800 },
    riskPolicy: { stopLoss: { enabled: true, pnlThreshold: -800, maxLossAmount: 800, exitAllPositions: true }, adjustment: { enabled: false } },
    adjustmentPlan: { enabled: false, configVersion: 1 },
    positionSizing: { unit: 'LOTS', value: 1, minLots: 1, maxLots: 2, maxPosition: 1 },
    portfolioRules: { maxPositions: 1, maxCapital: 100000 },
    legs: {
      create: [
        { legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1, expiry: 'WEEKLY', quantity: 1, enabled: true },
        { legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1, expiry: 'WEEKLY', quantity: 1, enabled: true },
        { legNumber: 3, action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'WEEKLY', quantity: 1, enabled: true },
        { legNumber: 4, action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'WEEKLY', quantity: 1, enabled: true },
      ],
    },
  };
}

suite('Strategy Quality & Safety Testing Framework (real PostgreSQL)', () => {
  let prisma: PrismaClient;
  let service: StrategyTestingService;
  let devId = '';
  let qaId = '';
  let adminId = '';
  let opsId = '';
  let strategyId = '';
  let badStrategyId = '';
  let mainRunId = '';
  const allGoodOverrides = (nowMs = Date.now()) => ({
    strategyConfigLoaded: true,
    strategyIdVersionVerified: true,
    marketDataConnected: true,
    marketDataTimestampMs: nowMs - 500,
    brokerApiConnected: true,
    kuberAlphaConnected: true,
    vegaProcessorConnected: true,
    openPositionsReconciled: true,
    pendingOrdersReconciled: true,
    previousDayChecked: true,
    quantityLotValidated: true,
    riskLimitsLoaded: true,
    entryExitConditionsValidated: true,
    duplicateProtectionActive: true,
    loopPreventionSelfTestPassed: true,
    tradingTimeRestrictionsValidated: true,
    emergencyStopOperational: true,
    logsAndAlertsOperational: true,
    unresolvedCriticalBugs: 0,
    approvalStatusVerified: true,
    approvalDetail: 'PAPER_APPROVED',
    nowMs,
  });

  beforeAll(async () => {
    prisma = new PrismaClient();
    service = new StrategyTestingService(prisma as any);
    const mkUser = async (label: string, role: string) => prisma.user.create({
      data: { email: `${label}-${RUN}@test.local`, name: `Testing ${label}`, password: 'x', role },
    });
    devId = (await mkUser('dev', 'trader')).id;
    qaId = (await mkUser('qa', 'analyst')).id;
    adminId = (await mkUser('admin', 'admin')).id;
    opsId = (await mkUser('ops', 'trader')).id;
    const st = await prisma.strategy.create({ data: strategyData(`${RUN} Testing Iron Condor`), include: { legs: true } });
    strategyId = st.id;
    const bad = await prisma.strategy.create({
      data: {
        name: `${RUN} Broken Strategy`,
        description: 'Broken strategy for bug workflow',
        family: 'CUSTOM',
        status: 'DRAFT',
        tags: ['TESTING'],
        marketSelection: { indices: ['NIFTY'], stocks: [], expiry: ['WEEKLY'] },
        entryRules: { groups: [], maxRules: 20 },
        exitConfig: {},
        stopLossConfig: {},
        positionSizing: { unit: 'LOTS', value: 1 },
        portfolioRules: { maxPositions: 1 },
        legs: { create: [{ legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY', quantity: 1, enabled: true }] },
      },
      include: { legs: true },
    });
    badStrategyId = bad.id;
  }, 60000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.strategy.deleteMany({ where: { id: { in: [strategyId, badStrategyId].filter(Boolean) } } });
    await prisma.auditLog.deleteMany({ where: { action: { startsWith: 'strategy-testing.' }, newValue: { contains: RUN } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: [devId, qaId, adminId, opsId].filter(Boolean) } } });
    await fs.rm(REPORT_DIR, { recursive: true, force: true }).catch(() => undefined);
    await prisma.$disconnect();
  }, 60000);

  it('auto-provisions individual safety config, validates updates and rejects invalid config', async () => {
    const cfg = await service.getSafetyConfig(strategyId);
    expect(cfg.strategyId).toBe(strategyId);
    expect(cfg.duplicateProtection).toBe(true);
    expect(cfg.maxOpenPositions).toBeGreaterThanOrEqual(1);
    await expect(service.updateSafetyConfig(strategyId, { duplicateProtection: false }, { userId: devId, role: 'trader' }))
      .rejects.toMatchObject({ status: 400 });
    await expect(service.updateSafetyConfig(strategyId, { maxOrdersPerDay: 0 }, { userId: devId, role: 'trader' }))
      .rejects.toMatchObject({ status: 400 });
    const updated = await service.updateSafetyConfig(strategyId, { maxOrdersPerDay: 8, maxEntries: 2, cooldownSeconds: 45 }, { userId: devId, role: 'trader', email: `dev-${RUN}@test.local` });
    expect(updated.safetyConfig.maxOrdersPerDay).toBe(8);
    expect(updated.safetyConfig.maxEntries).toBe(2);
    expect(updated.safetyConfig.cooldownSeconds).toBe(45);
    // safety config change auto-triggers affected safety regression
    const regressionRun = updated.regressionRun as any;
    expect(regressionRun).toBeTruthy();
    expect(regressionRun.scope).toBe('AFFECTED');
    expect(regressionRun.trigger).toBe('CHANGE_REGRESSION');
    expect(regressionRun.totalTests).toBeGreaterThanOrEqual(50);
    // Partial/regression runs must go to Regression_Testing, never pollute First_Time_Testing.
    const folder = `STR-${strategyId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
    await expect(fs.access(path.join(REPORT_DIR, folder, 'Testing', 'Regression_Testing', 'Strategy_Test_Report.pdf'))).resolves.toBeUndefined();
    await expect(fs.access(path.join(REPORT_DIR, folder, 'Testing', 'Regression_Testing', 'Strategy_Test_Report.md'))).resolves.toBeUndefined();
    await expect(fs.access(path.join(REPORT_DIR, folder, 'Testing', 'First_Time_Testing', 'Strategy_Test_Report.pdf'))).rejects.toBeTruthy();
  }, 60000);

  it('One-Click Test All executes six stages, persists cases, generates immutable PDF/MD reports and logs', async () => {
    const result = await service.runStrategyTests(strategyId, { scope: 'ALL', trigger: 'ONE_CLICK_TEST_ALL', userId: devId, actorEmail: `dev-${RUN}@test.local` });
    mainRunId = result.summary.runId;
    expect(result.summary.totalTests).toBeGreaterThanOrEqual(76);
    expect(result.summary.failedTests).toBe(0);
    expect(result.summary.criticalFailures).toBe(0);
    expect(result.summary.healthScore).toBe(100);
    expect(result.summary.releaseStatus).toBe('TESTING');
    const run = await prisma.strategyTestingRun.findUnique({ where: { id: mainRunId }, include: { testCases: true, reports: true } });
    expect(run).toBeTruthy();
    expect(run!.testCases.length).toBe(result.summary.totalTests);
    expect(run!.testCases.every((c) => c.developer === 'AI Developer')).toBe(true);
    expect(run!.testCases.every((c) => c.expectedBehavior && c.actualBehavior && c.scenario && c.initialState && c.inputData)).toBe(true);
    expect(run!.reports.map((r) => r.format).sort()).toEqual(['MD', 'PDF']);
    const folder = `STR-${strategyId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
    const baseDir = path.join(REPORT_DIR, folder);
    for (const rel of [
      'Testing/First_Time_Testing/Strategy_Test_Report.pdf',
      'Testing/First_Time_Testing/Strategy_Test_Report.md',
      'Testing/First_Time_Testing/Test_Cases.json',
      'Testing/First_Time_Testing/Screenshots/README.txt',
      'Testing/First_Time_Testing/Screenshots/screenshots.json',
      'Testing/Daily_Testing',
      'Testing/Regression_Testing',
      'Testing/Scenario_Testing',
      'Testing/Bug_Reports',
      'Version_History',
    ]) {
      await expect(fs.access(path.join(baseDir, rel))).resolves.toBeUndefined();
    }
    const pdfBuf = await fs.readFile(path.join(baseDir, 'Testing/First_Time_Testing/Strategy_Test_Report.pdf'));
    expect(pdfBuf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const md = await fs.readFile(path.join(baseDir, 'Testing/First_Time_Testing/Strategy_Test_Report.md'), 'utf8');
    expect(md).toContain('## 1. Strategy Name and Strategy ID');
    expect(md).toContain('## 10. Loop Prevention Test Results');
    expect(md).toContain('## 24. Testing Date and Report Version');
    const logsDir = path.join(baseDir, 'Testing/First_Time_Testing/Test_Execution_Logs');
    const logs = await fs.readdir(logsDir);
    expect(logs.some((f) => f.endsWith('.log'))).toBe(true);
    const dashboard = await service.getStrategyDashboard(strategyId);
    expect(dashboard.latestRun?.id).toBe(mainRunId);
    expect(dashboard.latestRun?.healthScore).toBe(100);
    expect(dashboard.latestRun?.moduleSummary.length).toBe(6);
    expect(dashboard.releaseStatus).toBe('TESTING');
  }, 120000);

  it('approval workflow requires developer sign-off, independent QA, paper verification and daily checklist for LIVE', async () => {
    // Sprint 4 onboarding regression: a daily check whose only failure is the
    // self-referential approval_status_verified item must not deadlock PAPER
    // approval, and re-running it after PAPER approval must clear the health override.
    const approvalOnlyFail = await service.runMorningCheck(strategyId, {
      userId: devId,
      overrides: {
        ...allGoodOverrides(),
        approvalStatusVerified: false,
        approvalDetail: 'No release approval record for current strategy configuration',
      },
    });
    expect(approvalOnlyFail.status).toBe('FAILED');
    expect(approvalOnlyFail.passedCount).toBe(19);
    expect(approvalOnlyFail.criticalFailedCount).toBe(1);
    expect(approvalOnlyFail.items.find((i: any) => i.key === 'approval_status_verified')?.passed).toBe(false);

    // QA cannot approve before developer sign-off
    await expect(service.approvalAction(strategyId, 'QA_APPROVE', { userId: qaId, email: `qa-${RUN}@test.local`, role: 'analyst' }))
      .rejects.toMatchObject({ status: 409 });

    const dev = await service.approvalAction(strategyId, 'DEVELOPER_SIGN_OFF', { userId: devId, email: `dev-${RUN}@test.local`, role: 'trader' }, 'Tests reviewed');
    expect(dev.releaseStatus).toBe('TESTING');
    expect(dev.approval.developerSignoffBy).toBe(`dev-${RUN}@test.local`);
    expect(dev.approval.developerSignoffAt).toBeTruthy();

    // Same person cannot be independent QA (even with analyst role)
    await expect(service.approvalAction(strategyId, 'QA_APPROVE', { userId: devId, email: `dev-${RUN}@test.local`, role: 'analyst' }))
      .rejects.toMatchObject({ status: 409 });

    const qa = await service.approvalAction(strategyId, 'QA_APPROVE', { userId: qaId, email: `qa-${RUN}@test.local`, role: 'analyst' }, 'Independent QA passed');
    expect(qa.approval.qaApprovedBy).toBe(`qa-${RUN}@test.local`);
    expect(qa.releaseStatus).toBe('PAPER_APPROVED');

    // LIVE before paper validation must be refused
    await expect(service.approvalAction(strategyId, 'LIVE_APPROVE', { userId: adminId, email: `admin-${RUN}@test.local`, role: 'admin' }))
      .rejects.toMatchObject({ status: 409 });

    const paper = await service.approvalAction(strategyId, 'PAPER_APPROVE', { userId: opsId, email: `ops-${RUN}@test.local`, role: 'trader' }, 'Paper trading validated');
    expect(paper.releaseStatus).toBe('PAPER_APPROVED');
    expect(paper.approval.paperTradingVerifiedBy).toBe(`ops-${RUN}@test.local`);
    const paperGate = await service.getReleaseGate(strategyId, 'PAPER');
    expect(paperGate.allowed).toBe(true);
    const liveGateBefore = await service.getReleaseGate(strategyId, 'LIVE');
    expect(liveGateBefore.allowed).toBe(false);
    const reports = await service.listReports(strategyId);
    const mdReports = reports.filter((r) => r.format === 'MD');
    expect(mdReports.some((r) => r.version >= 2)).toBe(true);
    const v2 = mdReports.sort((a, b) => b.version - a.version)[0];
    const mdV2 = await fs.readFile(v2.path, 'utf8');
    expect(mdV2).toContain('PAPER_APPROVED');
    // v1 immutable report still exists (never overwritten)
    const firstMd = reports.find((r) => r.format === 'MD' && r.version === 1)!;
    await expect(fs.access(firstMd.path)).resolves.toBeUndefined();

    // LIVE requires passing daily morning checklist; before that it must be refused
    await expect(service.approvalAction(strategyId, 'LIVE_APPROVE', { userId: adminId, email: `admin-${RUN}@test.local`, role: 'admin' }))
      .rejects.toMatchObject({ status: 409 });

    const morning = await service.runMorningCheck(strategyId, { userId: devId, overrides: allGoodOverrides() });
    expect(morning.totalCount).toBe(20);
    expect(morning.status).toBe('PASSED');
    expect(morning.activationAllowed).toBe(true);
    expect(morning.passedCount).toBe(20);
    const afterDailyPass = await service.getStrategyDashboard(strategyId);
    expect(afterDailyPass.releaseStatus).toBe('PAPER_APPROVED');
    expect(afterDailyPass.currentHealthOverride).toBe(false);
    expect(afterDailyPass.currentHealthScore).toBe(100);

    const live = await service.approvalAction(strategyId, 'LIVE_APPROVE', { userId: adminId, email: `admin-${RUN}@test.local`, role: 'admin' }, 'Release approved');
    expect(live.releaseStatus).toBe('LIVE_APPROVED');
    expect(live.approval.releaseApprovedBy).toBe(`admin-${RUN}@test.local`);
    const dash = await service.getStrategyDashboard(strategyId);
    expect(dash.releaseStatus).toBe('LIVE_APPROVED');
    expect(dash.approval?.releaseApprovedAt).toBeTruthy();
    const liveGate = await service.getReleaseGate(strategyId, 'LIVE');
    expect(liveGate.allowed).toBe(true);
    const activationGate = await service.getReleaseGate(strategyId, 'ACTIVATION');
    expect(activationGate.allowed).toBe(true);

    const pdfReport = (await service.listReports(strategyId)).find((r) => r.format === 'PDF')!;
    const file = await service.getReportFile(pdfReport.id);
    expect(file.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  }, 120000);

  it('daily morning check fails closed on stale/disconnected data or unresolved critical bugs and blocks release', async () => {
    const probes = {
      ...allGoodOverrides(),
      marketDataConnected: false,
      marketDataTimestampMs: Date.now() - 60_000,
      unresolvedCriticalBugs: 1,
      emergencyStopOperational: false,
    };
    const outcome = await service.runMorningCheck(strategyId, { userId: devId, overrides: probes });
    expect(outcome.status).toBe('FAILED');
    expect(outcome.activationAllowed).toBe(false);
    expect(outcome.criticalFailedCount).toBeGreaterThan(0);
    const failedItems = outcome.items.filter((i: any) => !i.passed);
    expect(failedItems.every((i: any) => i.errorLog && i.correctiveAction && i.responsibleRole)).toBe(true);
    const dash = await service.getStrategyDashboard(strategyId);
    expect(dash.releaseStatus).toBe('BLOCKED');
    expect(dash.dailyCheck?.status).toBe('FAILED');
    expect(dash.latestRun?.healthScore).toBe(100);
    expect(dash.currentHealthOverride).toBe(true);
    expect(dash.currentHealthScore).toBeLessThanOrEqual(69);
    const liveGateAfterFail = await service.getReleaseGate(strategyId, 'LIVE');
    expect(liveGateAfterFail.allowed).toBe(false);
    const activationGateAfterFail = await service.getReleaseGate(strategyId, 'ACTIVATION');
    expect(activationGateAfterFail.allowed).toBe(false);
    expect(activationGateAfterFail.blockers.join(' ')).toMatch(/Daily morning health check|PAPER_APPROVED|LIVE_APPROVED|Release status/i);
    const history = await service.getDailyChecks(strategyId);
    expect(history.length).toBeGreaterThanOrEqual(2);
  }, 60000);

  it('emergency stop freezes strategy, sets BLOCKED and reset clears emergency flag', async () => {
    const stop = await service.emergencyStop(strategyId, 'Integration emergency test', { userId: adminId, role: 'admin', email: `admin-${RUN}@test.local` });
    expect(stop.emergencyStopped).toBe(true);
    expect(stop.releaseStatus).toBe('BLOCKED');
    let dash = await service.getStrategyDashboard(strategyId);
    expect(dash.safetyConfig.emergencyStopped).toBe(true);
    expect(dash.releaseStatus).toBe('BLOCKED');
    const reset = await service.emergencyReset(strategyId, { userId: adminId, role: 'admin' });
    expect(reset.emergencyStopped).toBe(false);
    dash = await service.getStrategyDashboard(strategyId);
    expect(dash.safetyConfig.emergencyStopped).toBe(false);
  }, 60000);

  it('broken strategy produces BLOCKED status, auto-logged bugs, and bug cannot resolve until retest passes', async () => {
    const run = await service.runStrategyTests(badStrategyId, { scope: 'ALL', trigger: 'ONE_CLICK_TEST_ALL', userId: devId });
    expect(run.summary.failedTests).toBeGreaterThan(0);
    expect(run.summary.criticalFailures).toBeGreaterThan(0);
    expect(run.summary.healthScore).toBeLessThan(70);
    expect(run.summary.releaseStatus).toBe('BLOCKED');
    const bugs = await service.listBugs(badStrategyId);
    expect(bugs.length).toBeGreaterThan(0);
    const criticalBug = bugs.find((b) => b.severity === 'CRITICAL' && b.testCaseId)!;
    expect(criticalBug).toBeTruthy();
    expect(criticalBug.status).toBe('OPEN');
    // Retest still failing -> bug remains OPEN and error 409
    await expect(service.resolveBug(criticalBug.id, 'Attempt before fix', { userId: devId, role: 'trader' }))
      .rejects.toMatchObject({ status: 409 });
    const stillOpen = await prisma.strategyTestingBug.findUnique({ where: { id: criticalBug.id } });
    expect(stillOpen?.status).toBe('OPEN');
    expect(stillOpen?.resolutionNotes ?? '').toMatch(/Retest failed/i);

    // Fix the strategy configuration and mark the broken entry bug test case as target; resolve retests whole suite.
    const fixedEntryRules = strategyData(`${RUN} Broken Strategy`).entryRules;
    await prisma.strategy.update({ where: { id: badStrategyId }, data: { entryRules: fixedEntryRules, exitConfig: { type: 'TARGET_POINTS', enabled: true, value: 1000, percentage: 50, timeExit: 120, parameters: {} }, stopLossConfig: { type: 'COMBINED_PREMIUM', enabled: true, value: 800, initialStop: 800 }, riskPolicy: { stopLoss: { enabled: true, pnlThreshold: -800, maxLossAmount: 800, exitAllPositions: true }, adjustment: { enabled: false } }, positionSizing: { unit: 'LOTS', value: 1 }, portfolioRules: { maxPositions: 1 } } });
    // Also add missing legs so configuration tests pass (4-leg skeleton made consistent).
    await prisma.strategyLeg.deleteMany({ where: { strategyId: badStrategyId } });
    await prisma.strategyLeg.createMany({
      data: [
        { strategyId: badStrategyId, legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', expiry: 'WEEKLY', quantity: 1, enabled: true },
      ],
    });
    // Use a bug whose test case will pass after the fix (entry rule test FUNC-001 if present; pick a functional/config bug)
    const configBug = bugs.find((b) => b.testCaseId === 'FUNC-001') ?? bugs.find((b) => b.testCaseId === 'CFG-005') ?? criticalBug;
    // If chosen bug test id is not FUNC-001, at least ensure strategy suite passes after fix:
    const fixedRun = await service.runStrategyTests(badStrategyId, { scope: 'ALL', trigger: 'MANUAL', userId: devId });
    expect(fixedRun.summary.failedTests).toBe(0);
    const resolved = await service.resolveBug(configBug.id, 'Fixed and regression tested', { userId: devId, role: 'trader' });
    expect(resolved.bug.status).toBe('RESOLVED');
    expect(resolved.bug.resolvedInRunId).toBeTruthy();
    expect(resolved.bug.resolvedAt).toBeTruthy();
    const resolvedBug = resolved.bug;
    expect(resolvedBug.status).toBe('RESOLVED');
  }, 120000);

  it('master control overview aggregates strategies, failed, loop detection, reports and approvals; Test All runs with bounded concurrency', async () => {
    const overview = await service.getOverview();
    expect(overview.totals.strategies).toBeGreaterThanOrEqual(2);
    expect(overview.strategies.find((s) => s.strategyId === strategyId)).toBeTruthy();
    expect(overview.strategies.find((s) => s.strategyId === strategyId)!.latestReports.length).toBeGreaterThan(0);
    expect(overview.totals.failedStrategies).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(overview.loopDetection)).toBe(true);
    expect(overview.masterControl.loopAnomalies).toBeDefined();
    expect(overview.masterControl.reports.length).toBeGreaterThan(0);
    const testAll = await service.runAllStrategies({ strategyIds: [strategyId], concurrency: 2, trigger: 'TEST_ALL_STRATEGIES', userId: devId });
    expect(testAll.total).toBe(1);
    expect(testAll.succeeded).toBe(1);
    expect(testAll.concurrency).toBe(2);
    const dashboard = await service.getStrategyDashboard(strategyId);
    // A fresh full run after prior approvals creates/updates approval row; release status reflects gates (signoffs may persist for same config hash).
    expect(dashboard.runs.length).toBeGreaterThanOrEqual(3);
    expect(dashboard.latestRun?.trigger).toBe('TEST_ALL_STRATEGIES');
    // Automatic regression helper: safety change maps to affected safety suite
    const auto = await service.afterStrategyChange(badStrategyId, ['safetyConfig'], { userId: devId });
    expect(auto?.summary?.scope).toBe('AFFECTED');
    expect(auto?.summary?.trigger).toBe('CHANGE_REGRESSION');
  }, 120000);
});
