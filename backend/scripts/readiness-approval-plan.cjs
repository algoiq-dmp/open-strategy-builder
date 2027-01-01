/**
 * Read-only Sprint 5 readiness/approval plan generator.
 *
 * Prints the current blockers, next required governance steps, and projected
 * readiness score after authorized approvals for every strategy. Never mutates
 * state and never records sign-offs/approvals.
 *
 * Run: node backend/scripts/readiness-approval-plan.cjs [--evidence <json>]
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

require(path.join(BACKEND, 'node_modules', 'ts-node')).register({
  transpileOnly: true,
  compilerOptions: { module: 'commonjs', target: 'es2020', esModuleInterop: true },
});
require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: path.join(BACKEND, '.env') });
require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: path.join(BACKEND, '.env.local'), override: true });

const { PrismaClient } = require(path.join(BACKEND, 'node_modules', '@prisma/client'));
const { StrategyTestingService } = require('../src/modules/strategy-testing/strategy-testing.service.ts');
const { isDailyCheckBlockingApproval } = require('../src/modules/strategy-testing/daily-checklist.ts');

function latestPer(items, key = 'strategyId') {
  const map = new Map();
  for (const item of items) if (!map.has(item[key])) map.set(item[key], item);
  return map;
}

async function main() {
  const args = process.argv.slice(2);
  const evidenceIdx = args.indexOf('--evidence');
  const evidencePath = evidenceIdx >= 0 ? args[evidenceIdx + 1] : null;
  const prisma = new PrismaClient();
  try {
    const service = new StrategyTestingService(prisma);
    const overview = await service.getOverview();
    const [outbox, links, dailyChecks, approvals] = await Promise.all([
      prisma.strategySyncOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
      prisma.strategyImportLink.findMany({ orderBy: { updatedAt: 'desc' }, take: 500 }),
      prisma.strategyDailyHealthCheck.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 }),
      prisma.strategyReleaseApproval.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
    ]);
    const outboxBy = latestPer(outbox);
    const linksBy = latestPer(links);
    const dailyBy = latestPer(dailyChecks);
    const approvalBy = latestPer(approvals);

    const results = overview.strategies.map((t) => {
      const out = outboxBy.get(t.strategyId);
      const link = linksBy.get(t.strategyId);
      const outStatus = String(out?.status || '').toUpperCase();
      const linkStatus = String(link?.lastImportStatus || '').toUpperCase();
      const syncState = (linkStatus === 'IMPORTED' || linkStatus === 'DUPLICATE' || outStatus === 'SENT')
        ? 'SYNCED'
        : (outStatus === 'DEAD_LETTER' || linkStatus === 'REJECTED')
          ? 'REJECTED'
          : (outStatus === 'FAILED' || linkStatus === 'FAILED')
            ? 'RETRYING'
            : (outStatus === 'PENDING' || outStatus === 'PROCESSING' || linkStatus === 'PENDING')
              ? 'QUEUED'
              : 'NOT_QUEUED';
      const testsApproved = t.releaseStatus === 'PAPER_APPROVED' || t.releaseStatus === 'LIVE_APPROVED';
      const testsPoints = testsApproved ? 35 : t.releaseStatus === 'TESTING' ? 10 : 0;
      const healthPoints = Math.round((Number(t.healthScore) || 0) / 100 * 20);
      const safetyEligible = !t.emergencyStopped && (t.openCriticalBugs ?? 0) === 0 && t.loopPreventionPassed;
      const safetyPoints = safetyEligible && t.safetyCalibration && Number.isFinite(t.safetyCalibration.score)
        ? Math.round((t.safetyCalibration.score / 100) * 15 * 10) / 10
        : safetyEligible ? 15 : 0;
      const syncPoints = syncState === 'SYNCED' ? 20 : syncState === 'QUEUED' ? 10 : 0;
      const linkPresent = Boolean(link && (link.kuberAlphaStrategyId || linkStatus === 'IMPORTED' || linkStatus === 'DUPLICATE'));
      const linkPoints = linkPresent ? 10 : 0;
      const rawScore = testsPoints + healthPoints + safetyPoints + syncPoints + linkPoints;
      let cap = 100;
      if (t.emergencyStopped) cap = Math.min(cap, 20);
      else if (t.releaseStatus === 'BLOCKED' || t.criticalSafetyOverride) cap = Math.min(cap, 40);
      if ((t.openCriticalBugs ?? 0) > 0) cap = Math.min(cap, 50);
      if (syncState === 'REJECTED') cap = Math.min(cap, 50);
      const displayedScore = Math.round(Math.max(0, Math.min(cap, rawScore)) * 10) / 10;
      const projectedApprovedScore = Math.round((35 + 20 + safetyPoints + syncPoints + linkPoints) * 10) / 10;

      const daily = dailyBy.get(t.strategyId);
      const failedDailyItems = daily && Array.isArray(daily.items)
        ? daily.items.filter((item) => item && item.passed === false).map((item) => item.key)
        : [];
      const blockers = Array.isArray(t.blockers) ? t.blockers : [];
      const steps = [];
      if (!daily) steps.push('RUN_MORNING_CHECK_WITH_FRESH_LIVE_DATA');
      else if (failedDailyItems.some((key) => key !== 'approval_status_verified')) {
        steps.push('RUN_MORNING_CHECK_WITH_FRESH_LIVE_DATA');
      }
      if (blockers.some((b) => /Developer sign-off missing/i.test(b))) steps.push('DEVELOPER_SIGN_OFF');
      if (blockers.some((b) => /Independent QA approval missing/i.test(b))) steps.push('INDEPENDENT_QA_APPROVE');
      if (blockers.some((b) => /Paper.*validation.*not yet recorded|PAPER_APPROVED required|Release status is/i.test(b))) steps.push('PAPER_APPROVE');
      if (!testsApproved) {
        if (!steps.includes('PAPER_APPROVE')) steps.push('PAPER_APPROVE');
      }
      if (daily && daily.status !== 'PASSED' && !isDailyCheckBlockingApproval(daily)) {
        steps.push('RERUN_MORNING_CHECK_AFTER_PAPER_APPROVAL');
      }
      if (testsApproved && daily?.status === 'PASSED') {
        steps.push(t.releaseStatus === 'PAPER_APPROVED' ? 'CONTROLLED_LIVE_APPROVAL_OR_ACTIVATION_GATE' : 'VERIFY_READINESS');
      }
      if (syncState !== 'SYNCED') steps.push('REMEDIATE_SYNC');

      const approval = approvalBy.get(t.strategyId);
      return {
        strategyId: t.strategyId,
        name: t.name,
        version: t.version,
        releaseStatus: t.releaseStatus,
        latestApprovalStatus: approval?.releaseStatus ?? null,
        developerSignoffBy: approval?.developerSignoffBy ?? null,
        qaApprovedBy: approval?.qaApprovedBy ?? null,
        paperTradingVerifiedBy: approval?.paperTradingVerifiedBy ?? null,
        healthScore: t.healthScore,
        rawHealthScore: t.rawHealthScore,
        safetyPoints,
        safetyCalibrationPct: t.safetyCalibration?.score ?? null,
        syncState,
        testsPoints,
        healthPoints,
        syncPoints,
        linkPoints,
        rawScore,
        displayedScore,
        capped: rawScore > cap,
        cap,
        projectedApprovedScore,
        dailyCheck: daily ? { checkDate: daily.checkDate, status: daily.status, passedCount: daily.passedCount, totalCount: daily.totalCount, failedItems: failedDailyItems } : null,
        blockers,
        nextSteps: [...new Set(steps)],
      };
    });

    const distribution = {};
    for (const r of results) {
      const key = String(r.projectedApprovedScore);
      distribution[key] = (distribution[key] || 0) + 1;
    }
    const nextStepCounts = {};
    for (const r of results) {
      for (const s of r.nextSteps) nextStepCounts[s] = (nextStepCounts[s] || 0) + 1;
    }
    const summary = {
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      mode: 'READ_ONLY_APPROVAL_PLAN',
      note: 'No mutation: this script never records sign-offs or approvals. Steps must be executed by authorized role holders with fresh market data.',
      totals: overview.totals,
      displayedScoreDistribution: results.reduce((a, r) => { const k = String(r.displayedScore); a[k] = (a[k] || 0) + 1; return a; }, {}),
      rawScoreRange: [Math.min(...results.map((r) => r.rawScore)), Math.max(...results.map((r) => r.rawScore))],
      safetyRange: [Math.min(...results.map((r) => r.safetyPoints)), Math.max(...results.map((r) => r.safetyPoints))],
      projectedAverageAfterApprovals: Math.round((results.reduce((a, r) => a + r.projectedApprovedScore, 0) / results.length) * 10) / 10,
      projectedRangeAfterApprovals: [Math.min(...results.map((r) => r.projectedApprovedScore)), Math.max(...results.map((r) => r.projectedApprovedScore))],
      projectedDistribution: distribution,
      nextStepCounts,
      results,
    };
    if (evidencePath) {
      const out = path.resolve(ROOT, evidencePath);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify({
      generatedAt: summary.generatedAt,
      mode: summary.mode,
      totals: summary.totals,
      displayedScoreDistribution: summary.displayedScoreDistribution,
      rawScoreRange: summary.rawScoreRange,
      safetyRange: summary.safetyRange,
      projectedAverageAfterApprovals: summary.projectedAverageAfterApprovals,
      projectedRangeAfterApprovals: summary.projectedRangeAfterApprovals,
      projectedDistribution: summary.projectedDistribution,
      nextStepCounts: summary.nextStepCounts,
      sample: results[0],
    }, null, 2));
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
