/**
 * Read-only Strategy Factory readiness verification gate (Sprint 8).
 *
 * Verifies live API health, Prometheus readiness metrics, per-strategy testing
 * health, latest reports/screenshots, sync state and safety boundary (0 ACTIVE).
 * Never mutates data, records approvals or sends orders.
 *
 * Run: node backend/scripts/verify-readiness.cjs [--evidence <json>]
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: path.join(BACKEND, '.env') });
require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: path.join(BACKEND, '.env.local'), override: true });
const { PrismaClient } = require(path.join(BACKEND, 'node_modules', '@prisma/client'));

// Current-config hash calculation uses the compiled backend testing engine so the
// verifier cannot drift from the deployed implementation. Build exists after deploy.
let testingHashDeps = null;
let testingHashError = null;
try {
  const engine = require(path.join(BACKEND, 'dist', 'modules', 'strategy-testing', 'testing-engine.js'));
  const safetyConfig = require(path.join(BACKEND, 'dist', 'modules', 'strategy-testing', 'safety-config.js'));
  if (typeof engine.computeStrategyTestingHash !== 'function') throw new Error('computeStrategyTestingHash missing from dist build');
  if (typeof safetyConfig.deriveDefaultSafetyConfig !== 'function') throw new Error('deriveDefaultSafetyConfig missing from dist build');
  testingHashDeps = {
    computeStrategyTestingHash: engine.computeStrategyTestingHash,
    deriveDefaultSafetyConfig: safetyConfig.deriveDefaultSafetyConfig,
  };
} catch (err) {
  testingHashError = err?.message || String(err);
}

function safetyDataFromRow(row, strategyId) {
  return {
    strategyId,
    maxOpenPositions: Number(row.maxOpenPositions),
    maxEntries: Number(row.maxEntries),
    maxOrdersPerDay: Number(row.maxOrdersPerDay),
    maxQuantity: Number(row.maxQuantity),
    maxLossAmount: Number(row.maxLossAmount),
    maxRetries: Number(row.maxRetries),
    cooldownSeconds: Number(row.cooldownSeconds),
    entryWindowStart: row.entryWindowStart,
    entryWindowEnd: row.entryWindowEnd,
    exitDeadline: row.exitDeadline,
    reentryRule: row.reentryRule ?? null,
    duplicateProtection: Boolean(row.duplicateProtection),
    maxDataAgeSeconds: Number(row.maxDataAgeSeconds),
    maxOrderFrequencyPerMinute: Number(row.maxOrderFrequencyPerMinute),
    circuitBreakerThreshold: Number(row.circuitBreakerThreshold),
    emergencyStopped: Boolean(row.emergencyStopped),
  };
}

const API = String(process.env.API_URL || 'http://localhost:8031').replace(/\/+$/, '');

function parseMetric(text, name) {
  const m = new RegExp(`^${name}\\s+([-0-9.eE]+)\\s*$`, 'm').exec(text);
  return m ? Number(m[1]) : null;
}

async function main() {
  const args = process.argv.slice(2);
  const expectApproved = args.includes('--expect-approved');
  const evidenceIdx = args.indexOf('--evidence');
  const evidencePath = evidenceIdx >= 0 ? args[evidenceIdx + 1] : null;
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });
  const prisma = new PrismaClient();

  try {
    // 1. Public live API checks
    let healthStatus = 0, readyStatus = 0, metricsStatus = 0, metricsText = '';
    try { healthStatus = (await fetch(`${API}/api/health`)).status; } catch { /* recorded below */ }
    try { readyStatus = (await fetch(`${API}/api/health/ready`)).status; } catch { /* recorded below */ }
    try {
      const res = await fetch(`${API}/api/monitoring/metrics/prometheus`);
      metricsStatus = res.status;
      metricsText = await res.text();
    } catch { /* recorded below */ }
    add('api_health_200', healthStatus === 200, `GET /api/health -> ${healthStatus}`);
    add('api_ready_200', readyStatus === 200, `GET /api/health/ready -> ${readyStatus}`);
    add('prometheus_metrics_200', metricsStatus === 200, `GET /api/monitoring/metrics/prometheus -> ${metricsStatus}`);

    const readinessAverage = parseMetric(metricsText, 'kuber_strategy_readiness_average');
    const readinessMin = parseMetric(metricsText, 'kuber_strategy_readiness_min');
    const readinessMax = parseMetric(metricsText, 'kuber_strategy_readiness_max');
    const readinessCapped = parseMetric(metricsText, 'kuber_strategy_readiness_capped_strategies');
    const readinessSynced = parseMetric(metricsText, 'kuber_strategy_readiness_synced_strategies');
    const readinessApproved = parseMetric(metricsText, 'kuber_strategy_readiness_approved_strategies');
    add(
      'readiness_metrics_present',
      [readinessAverage, readinessMin, readinessMax, readinessCapped, readinessSynced, readinessApproved].every((v) => v !== null && Number.isFinite(v)),
      JSON.stringify({ readinessAverage, readinessMin, readinessMax, readinessCapped, readinessSynced, readinessApproved }),
    );
    add(
      'readiness_metrics_in_range',
      readinessAverage !== null && readinessAverage >= 0 && readinessAverage <= 100 && readinessMin !== null && readinessMax !== null && readinessMin <= readinessMax,
      `average=${readinessAverage}, min=${readinessMin}, max=${readinessMax}`,
    );

    // 2. Database/testing/sync state
    const strategies = await prisma.strategy.findMany({ include: { legs: { orderBy: { legNumber: 'asc' } } } });
    const active = strategies.filter((s) => String(s.status).toUpperCase() === 'ACTIVE');
    add('strategy_count_27', strategies.length === 27, `strategies=${strategies.length}`);
    add('no_active_strategies', active.length === 0, `ACTIVE=${active.length}`);

    const [runs, reports, outbox, links, openCriticalBugs, approvals, dailyChecks, safetyRows] = await Promise.all([
      prisma.strategyTestingRun.findMany({ orderBy: { startedAt: 'desc' }, take: 3000 }),
      prisma.strategyTestReport.findMany({ orderBy: { generatedAt: 'desc' }, take: 3000 }),
      prisma.strategySyncOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 3000 }),
      prisma.strategyImportLink.findMany({ orderBy: { updatedAt: 'desc' }, take: 3000 }),
      prisma.strategyTestingBug.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'IN_REVIEW'] }, severity: { in: ['CRITICAL', 'HIGH'] } } }),
      prisma.strategyReleaseApproval.findMany({ orderBy: { createdAt: 'desc' }, take: 3000 }),
      prisma.strategyDailyHealthCheck.findMany({ orderBy: { createdAt: 'desc' }, take: 3000 }),
      prisma.strategyTestingSafetyConfig.findMany({ take: 3000 }),
    ]);
    const latestApprovalBy = new Map();
    for (const a of approvals) if (!latestApprovalBy.has(a.strategyId)) latestApprovalBy.set(a.strategyId, a);
    const latestDailyBy = new Map();
    for (const d of dailyChecks) if (!latestDailyBy.has(d.strategyId)) latestDailyBy.set(d.strategyId, d);
    const latestRunBy = new Map();
    for (const run of runs) if (!latestRunBy.has(run.strategyId)) latestRunBy.set(run.strategyId, run);
    const latestOutboxBy = new Map();
    for (const row of outbox) if (!latestOutboxBy.has(row.strategyId)) latestOutboxBy.set(row.strategyId, row);
    const latestLinkBy = new Map();
    for (const link of links) if (!latestLinkBy.has(link.strategyId)) latestLinkBy.set(link.strategyId, link);
    const latestReportBy = new Map();
    for (const report of reports) if (!latestReportBy.has(report.strategyId)) latestReportBy.set(report.strategyId, report);

    const failingRuns = [];
    const badReports = [];
    let screenshotsOk = 0;
    for (const s of strategies) {
      const run = latestRunBy.get(s.id);
      if (!run || run.failedTests > 0 || run.criticalFailures > 0 || run.pendingTests > 0 || run.totalTests < 76) {
        failingRuns.push({ strategyId: s.id, runId: run?.id ?? null, failed: run?.failedTests ?? null, critical: run?.criticalFailures ?? null, pending: run?.pendingTests ?? null, total: run?.totalTests ?? null });
      }
      const report = latestReportBy.get(s.id);
      if (!report) { badReports.push({ strategyId: s.id, issue: 'no report' }); continue; }
      const manifestPath = path.join(path.dirname(report.path), 'Screenshots', 'screenshots.json');
      if (!fs.existsSync(manifestPath)) { badReports.push({ strategyId: s.id, version: report.version, issue: 'no screenshot manifest' }); continue; }
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const captured = (manifest.screenshots || []).filter((x) => x.status === 'CAPTURED').length;
        const failed = (manifest.screenshots || []).filter((x) => x.status === 'FAILED').length;
        const skipped = (manifest.screenshots || []).filter((x) => x.status === 'SKIPPED').length;
        const files = (manifest.screenshots || []).filter((x) => x.status === 'CAPTURED').map((x) => path.join(path.dirname(report.path), 'Screenshots', x.fileName)).filter((f) => fs.existsSync(f) && fs.statSync(f).size > 0);
        if (captured === 4 && failed === 0 && skipped === 0 && files.length === 4) screenshotsOk++;
        else badReports.push({ strategyId: s.id, version: report.version, captured, failed, skipped });
      } catch (err) {
        badReports.push({ strategyId: s.id, version: report.version, issue: `bad manifest: ${err.message}` });
      }
    }
    add('all_strategies_76_pass_no_failures', failingRuns.length === 0, JSON.stringify({ failing: failingRuns }));
    add('open_critical_high_bugs_zero', openCriticalBugs === 0, `openCriticalHighBugs=${openCriticalBugs}`);
    add('latest_reports_screenshot_4_of_4', badReports.length === 0 && screenshotsOk === strategies.length, JSON.stringify({ screenshotsOk, badReports }));

    // 2b. Current-config-hash consistency: latest test run and a release-approval row
    // must correspond to the hash of the strategy/legs/safety currently deployed.
    // Prevents a green baseline while all runs/approvals are stale after a hash change.
    const safetyByStrategy = new Map(safetyRows.map((row) => [row.strategyId, row]));
    const approvalKeys = new Set(approvals.map((a) => `${a.strategyId}|${a.configHash}`));
    const hashMismatches = [];
    let currentHashApprovals = 0;
    if (testingHashDeps) {
      for (const s of strategies) {
        const safetyRow = safetyByStrategy.get(s.id);
        const safety = safetyRow
          ? safetyDataFromRow(safetyRow, s.id)
          : testingHashDeps.deriveDefaultSafetyConfig(s, s.legs || [], s.id);
        const currentHash = testingHashDeps.computeStrategyTestingHash(s, s.legs || [], safety);
        const run = latestRunBy.get(s.id);
        if (!run || run.configHash !== currentHash) {
          hashMismatches.push({
            strategyId: s.id,
            reason: !run ? 'NO_RUN' : 'CONFIG_HASH_MISMATCH',
            latestRunHash: run?.configHash ? String(run.configHash).slice(0, 12) : null,
            currentHash: currentHash.slice(0, 12),
          });
        }
        if (approvalKeys.has(`${s.id}|${currentHash}`)) currentHashApprovals++;
      }
    }
    add(
      'latest_test_runs_match_current_hash',
      Boolean(testingHashDeps) && hashMismatches.length === 0,
      testingHashDeps
        ? JSON.stringify({ matched: strategies.length - hashMismatches.length, total: strategies.length, mismatches: hashMismatches.slice(0, 10) })
        : `testing hash engine unavailable: ${testingHashError}`,
    );
    add(
      'current_config_hash_approval_rows_present',
      Boolean(testingHashDeps) && currentHashApprovals === strategies.length,
      testingHashDeps
        ? JSON.stringify({ withCurrentHashRow: currentHashApprovals, total: strategies.length })
        : `testing hash engine unavailable: ${testingHashError}`,
    );

    const latestOutboxStatuses = {};
    for (const row of latestOutboxBy.values()) latestOutboxStatuses[row.status] = (latestOutboxStatuses[row.status] || 0) + 1;
    const linkStatuses = {};
    for (const link of latestLinkBy.values()) linkStatuses[link.lastImportStatus] = (linkStatuses[link.lastImportStatus] || 0) + 1;
    add('latest_outbox_all_sent', latestOutboxBy.size === strategies.length && Object.keys(latestOutboxStatuses).length === 1 && latestOutboxStatuses.SENT === strategies.length, JSON.stringify(latestOutboxStatuses));
    add('links_all_imported', latestLinkBy.size === strategies.length && (linkStatuses.IMPORTED || 0) === strategies.length, JSON.stringify(linkStatuses));

    // 3. Optional post-approval verification mode (run after fresh daily check
    // and authorized PAPER/controlled-LIVE approvals; never records approvals).
    if (expectApproved) {
      const notApproved = [];
      const dailyNotPassed = [];
      for (const s of strategies) {
        const approval = latestApprovalBy.get(s.id);
        const rel = String(approval?.releaseStatus || '').toUpperCase();
        if (rel !== 'PAPER_APPROVED' && rel !== 'LIVE_APPROVED') {
          notApproved.push({ strategyId: s.id, status: approval?.releaseStatus ?? null });
        }
        const daily = latestDailyBy.get(s.id);
        if (String(daily?.status || '').toUpperCase() !== 'PASSED') {
          dailyNotPassed.push({ strategyId: s.id, checkDate: daily?.checkDate ?? null, status: daily?.status ?? null });
        }
      }
      add('expect_approved:all_strategies_paper_or_live_approved', notApproved.length === 0, JSON.stringify({ notApproved }));
      add('expect_approved:all_latest_daily_checks_passed', dailyNotPassed.length === 0, JSON.stringify({ dailyNotPassed }));
      add('expect_approved:readiness_approved_metric_all', readinessApproved === strategies.length, `readinessApproved=${readinessApproved}, strategies=${strategies.length}`);
      add('expect_approved:no_capped_scores', readinessCapped === 0, `capped=${readinessCapped}`);
      add('expect_approved:readiness_average_ge_95', readinessAverage !== null && readinessAverage >= 95, `average=${readinessAverage}`);
    }

    // 4. Readiness summary checks (capped/BLOCKED state is reported, not failed; approvals are governance-gated)
    const summary = {
      generatedAt: new Date().toISOString(),
      api: API,
      mode: expectApproved ? 'EXPECT_APPROVED' : 'BASELINE_VERIFY',
      strategies: strategies.length,
      activeStrategies: active.length,
      latestOutboxStatuses,
      linkStatuses,
      screenshotsOk,
      hashConsistency: {
        matchedLatestRuns: strategies.length - hashMismatches.length,
        currentHashApprovalRows: currentHashApprovals,
        mismatches: hashMismatches,
      },
      readiness: { average: readinessAverage, min: readinessMin, max: readinessMax, capped: readinessCapped, synced: readinessSynced, approved: readinessApproved },
      checks,
      passed: checks.every((c) => c.pass),
    };
    if (evidencePath) {
      const out = path.resolve(ROOT, evidencePath);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.passed) process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
