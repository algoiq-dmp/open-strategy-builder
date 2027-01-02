/**
 * Read-only Sprint 7 risk-budget calibration advisory.
 *
 * The readiness safety calibration gives 35% weight to risk-budget headroom:
 * full points at maxLossAmount / maxCapital <= 0.10%, linearly down to 0 at
 * >= 1.00%. This script reports the current gap, the target max-loss/capital
 * values needed for full headroom, and projected post-approval readiness.
 * It NEVER modifies strategies, riskPolicy, capital limits or safety configs.
 *
 * Run: node backend/scripts/risk-budget-calibration.cjs [--evidence <json>]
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
const { computeSafetyCalibration } = require('../src/modules/strategy-testing/safety-config.ts');

function round1(n) { return Math.round(n * 10) / 10; }
function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

async function main() {
  const args = process.argv.slice(2);
  const evidenceIdx = args.indexOf('--evidence');
  const evidencePath = evidenceIdx >= 0 ? args[evidenceIdx + 1] : null;
  const prisma = new PrismaClient();
  try {
    const [strategies, safetyRows, runs, outbox, links] = await Promise.all([
      prisma.strategy.findMany({ include: { legs: { orderBy: { legNumber: 'asc' } } }, orderBy: { id: 'asc' } }),
      prisma.strategyTestingSafetyConfig.findMany(),
      prisma.strategyTestingRun.findMany({ orderBy: { startedAt: 'desc' }, take: 2000 }),
      prisma.strategySyncOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 }),
      prisma.strategyImportLink.findMany({ orderBy: { updatedAt: 'desc' }, take: 2000 }),
    ]);
    const safetyBy = new Map(safetyRows.map((r) => [r.strategyId, r]));
    const runBy = new Map();
    for (const run of runs) if (!runBy.has(run.strategyId)) runBy.set(run.strategyId, run);
    const outboxBy = new Map();
    for (const row of outbox) if (!outboxBy.has(row.strategyId)) outboxBy.set(row.strategyId, row);
    const linkBy = new Map();
    for (const link of links) if (!linkBy.has(link.strategyId)) linkBy.set(link.strategyId, link);

    const results = strategies.map((s) => {
      const portfolio = s.portfolioRules || {};
      const riskPolicy = s.riskPolicy || {};
      const row = safetyBy.get(s.id);
      const safety = row ? {
        strategyId: s.id,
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
      } : null;
      const maxCapital = Math.abs(Number(portfolio.maxCapital) || 0);
      const maxLoss = Math.abs(Number(riskPolicy?.stopLoss?.maxLossAmount ?? safety?.maxLossAmount ?? 0));
      const ratioPct = maxCapital > 0 && maxLoss > 0 ? (maxLoss / maxCapital) * 100 : null;
      const riskBudgetPct = ratioPct == null ? 0 : clamp(1 - (ratioPct - 0.1) / 0.9, 0, 1) * 100;
      const calibration = safety
        ? computeSafetyCalibration(s, s.legs, safety, {
            loopPreventionPassed: Boolean(runBy.get(s.id)?.safetyResult?.loopPreventionPassed),
            openCriticalBugs: 0,
            emergencyStopped: Boolean(safety.emergencyStopped),
          })
        : null;
      const safetyPoints = calibration ? round1((calibration.score / 100) * 15) : 0;
      const targetMaxLossForFullHeadroom = maxCapital * 0.001;
      const requiredCapitalForFullHeadroom = maxLoss / 0.001;
      const outRow = outboxBy.get(s.id);
      const linkRow = linkBy.get(s.id);
      const outStatus = String(outRow?.status || '').toUpperCase();
      const linkStatus = String(linkRow?.lastImportStatus || '').toUpperCase();
      const syncState = (linkStatus === 'IMPORTED' || linkStatus === 'DUPLICATE' || outStatus === 'SENT')
        ? 'SYNCED'
        : (outStatus === 'DEAD_LETTER' || linkStatus === 'REJECTED')
          ? 'REJECTED'
          : (outStatus === 'FAILED' || linkStatus === 'FAILED')
            ? 'RETRYING'
            : (outStatus === 'PENDING' || outStatus === 'PROCESSING' || linkStatus === 'PENDING')
              ? 'QUEUED'
              : 'NOT_QUEUED';
      const syncPoints = syncState === 'SYNCED' ? 20 : syncState === 'QUEUED' ? 10 : 0;
      const linkPoints = linkRow && (linkRow.kuberAlphaStrategyId || linkStatus === 'IMPORTED' || linkStatus === 'DUPLICATE') ? 10 : 0;
      // Approved state: tests 35 + health 20 + safety + sync + link.
      const projectedIfFullHeadroom = round1(55 + 15 + syncPoints + linkPoints);
      return {
        strategyId: s.id,
        name: s.name,
        riskProfile: s.riskProfile,
        currentMaxLoss: maxLoss,
        maxCapital,
        riskPctOfCapital: ratioPct == null ? null : Math.round(ratioPct * 1000) / 1000,
        riskBudgetPct: Math.round(riskBudgetPct * 10) / 10,
        safetyCalibrationPct: calibration?.score ?? null,
        safetyPoints,
        syncState,
        syncPoints,
        linkPoints,
        projectedApprovedScoreNow: round1(55 + safetyPoints + syncPoints + linkPoints),
        fullHeadroomTarget: {
          targetMaxLossAt0_10PctCapital: round1(targetMaxLossForFullHeadroom * 100) / 100,
          maxLossReductionNeeded: maxLoss > targetMaxLossForFullHeadroom ? Math.round((1 - targetMaxLossForFullHeadroom / maxLoss) * 1000) / 10 : 0,
          requiredCapitalAtCurrentMaxLoss: Math.round(requiredCapitalForFullHeadroom),
          capitalIncreaseMultiple: maxCapital > 0 ? Math.round((requiredCapitalForFullHeadroom / maxCapital) * 100) / 100 : null,
        },
        projectedApprovedScoreIfFullHeadroom: projectedIfFullHeadroom,
        safetyUpside: round1(15 - safetyPoints),
        requires: 'owner/risk approval with backtest or approved-venue evidence; changes riskPolicy/capital, bump version, re-sync, re-test and re-approve',
      };
    });

    const belowFull = results.filter((r) => r.safetyPoints < 15);
    const advice = {
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      mode: 'READ_ONLY_RISK_BUDGET_ADVISORY',
      note: 'This advisory makes NO changes. Reducing max loss or increasing capital is a domain risk-policy decision requiring evidence and invalidation/re-approval/re-sync; do not apply to improve a score alone.',
      summary: {
        strategies: results.length,
        safetyAt15: results.filter((r) => r.safetyPoints >= 15).length,
        belowFullHeadroom: belowFull.length,
        currentSafetyRange: [Math.min(...results.map((r) => r.safetyPoints)), Math.max(...results.map((r) => r.safetyPoints))],
        projectedApprovedAverageNow: round1(results.reduce((a, r) => a + r.projectedApprovedScoreNow, 0) / results.length),
        projectedApprovedAverageIfFullHeadroom: round1(results.reduce((a, r) => a + r.projectedApprovedScoreIfFullHeadroom, 0) / results.length),
        projectedRangeIfFullHeadroom: [Math.min(...results.map((r) => r.projectedApprovedScoreIfFullHeadroom)), Math.max(...results.map((r) => r.projectedApprovedScoreIfFullHeadroom))],
        topGaps: [...belowFull].sort((a, b) => a.safetyPoints - b.safetyPoints).slice(0, 8).map((r) => ({
          strategyId: r.strategyId,
          riskPctOfCapital: r.riskPctOfCapital,
          safetyPoints: r.safetyPoints,
          projectedApprovedScoreNow: r.projectedApprovedScoreNow,
          safetyUpside: r.safetyUpside,
          targetMaxLossAt0_10PctCapital: r.fullHeadroomTarget.targetMaxLossAt0_10PctCapital,
          requiredCapitalAtCurrentMaxLoss: r.fullHeadroomTarget.requiredCapitalAtCurrentMaxLoss,
        })),
      },
      results,
    };
    if (evidencePath) {
      const out = path.resolve(ROOT, evidencePath);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(advice, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify(advice.summary, null, 2));
    console.log('below full headroom:', belowFull.length, 'safety range', advice.summary.currentSafetyRange);
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
