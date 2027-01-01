/**
 * Risk-aware Strategy Testing safety-configuration tuning (R-08 follow-up).
 *
 * Derives each strategy's individual safety configuration from its own
 * configuration (legs, sizing unit, max lots, portfolio limits, risk profile,
 * riskPolicy stop loss, trading hours) and compares/applies it to the live
 * StrategyTestingSafetyConfig table. Dry-run by default.
 *
 * Run:
 *   node backend/scripts/tune-safety-configs.cjs [--apply] [--evidence <json>]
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
const { deriveDefaultSafetyConfig, computeSafetyCalibration, validateSafetyConfig } = require('../src/modules/strategy-testing/safety-config.ts');

const prisma = new PrismaClient();

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stable(value[key]);
    return out;
  }
  return value;
}
function same(a, b) {
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}
function rowShape(row) {
  if (!row) return null;
  return {
    maxOpenPositions: row.maxOpenPositions,
    maxEntries: row.maxEntries,
    maxOrdersPerDay: row.maxOrdersPerDay,
    maxQuantity: row.maxQuantity,
    maxLossAmount: row.maxLossAmount,
    maxRetries: row.maxRetries,
    cooldownSeconds: row.cooldownSeconds,
    entryWindowStart: row.entryWindowStart,
    entryWindowEnd: row.entryWindowEnd,
    exitDeadline: row.exitDeadline,
    reentryRule: row.reentryRule ?? null,
    duplicateProtection: row.duplicateProtection,
    maxDataAgeSeconds: row.maxDataAgeSeconds,
    maxOrderFrequencyPerMinute: row.maxOrderFrequencyPerMinute,
    circuitBreakerThreshold: row.circuitBreakerThreshold,
  };
}
function diffFields(before, after) {
  const out = {};
  for (const key of Object.keys(after)) {
    if (!same(before?.[key], after[key])) out[key] = { before: before?.[key] ?? null, after: after[key] };
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const evidenceIdx = args.indexOf('--evidence');
  const evidencePath = evidenceIdx >= 0 ? args[evidenceIdx + 1] : null;

  const strategies = await prisma.strategy.findMany({ include: { legs: { orderBy: { legNumber: 'asc' } } }, orderBy: { id: 'asc' } });
  const existingRows = await prisma.strategyTestingSafetyConfig.findMany();
  const existingByStrategy = new Map(existingRows.map((r) => [r.strategyId, r]));
  const [latestRuns, openBugs] = await Promise.all([
    prisma.strategyTestingRun.findMany({ orderBy: { startedAt: 'desc' }, take: 500 }),
    prisma.strategyTestingBug.findMany({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'IN_REVIEW'] } } }),
  ]);
  const latestRunByStrategy = new Map();
  for (const run of latestRuns) if (!latestRunByStrategy.has(run.strategyId)) latestRunByStrategy.set(run.strategyId, run);

  const results = [];
  let changed = 0;
  for (const s of strategies) {
    const existing = existingByStrategy.get(s.id);
    const derived = deriveDefaultSafetyConfig(s, s.legs, s.id);
    const errors = validateSafetyConfig(derived);
    const before = rowShape(existing);
    const after = rowShape({ ...derived, emergencyStopped: existing?.emergencyStopped ?? false });
    const changedFields = diffFields(before, after);
    const isChanged = Object.keys(changedFields).length > 0;
    if (isChanged) changed += 1;

    const run = latestRunByStrategy.get(s.id);
    const open = openBugs.filter((b) => b.strategyId === s.id);
    const calibrationBefore = existing
      ? computeSafetyCalibration(s, s.legs, { ...rowShape(existing), strategyId: s.id, emergencyStopped: Boolean(existing.emergencyStopped) }, {
          loopPreventionPassed: Boolean(run?.safetyResult?.loopPreventionPassed),
          openCriticalBugs: open.filter((b) => b.severity === 'CRITICAL').length,
          emergencyStopped: Boolean(existing.emergencyStopped),
        })
      : null;
    const calibrationAfter = computeSafetyCalibration(s, s.legs, { ...after, strategyId: s.id, emergencyStopped: Boolean(existing?.emergencyStopped) }, {
      loopPreventionPassed: Boolean(run?.safetyResult?.loopPreventionPassed),
      openCriticalBugs: open.filter((b) => b.severity === 'CRITICAL').length,
      emergencyStopped: Boolean(existing?.emergencyStopped),
    });

    if (apply && isChanged) {
      const data = {
        maxOpenPositions: derived.maxOpenPositions,
        maxEntries: derived.maxEntries,
        maxOrdersPerDay: derived.maxOrdersPerDay,
        maxQuantity: derived.maxQuantity,
        maxLossAmount: derived.maxLossAmount,
        maxRetries: derived.maxRetries,
        cooldownSeconds: derived.cooldownSeconds,
        entryWindowStart: derived.entryWindowStart,
        entryWindowEnd: derived.entryWindowEnd,
        exitDeadline: derived.exitDeadline,
        reentryRule: derived.reentryRule,
        duplicateProtection: derived.duplicateProtection,
        maxDataAgeSeconds: derived.maxDataAgeSeconds,
        maxOrderFrequencyPerMinute: derived.maxOrderFrequencyPerMinute,
        circuitBreakerThreshold: derived.circuitBreakerThreshold,
        updatedBy: 'SYSTEM_SAFETY_TUNING',
      };
      if (existing) {
        await prisma.strategyTestingSafetyConfig.update({ where: { strategyId: s.id }, data });
      } else {
        await prisma.strategyTestingSafetyConfig.create({
          data: { strategyId: s.id, ...data, emergencyStopped: false },
        });
      }
      await prisma.auditLog.create({
        data: {
          strategyId: s.id,
          action: 'strategy-testing.safety_config_tuned',
          field: 'strategy-testing',
          newValue: JSON.stringify({ before, after, changedFields }),
          userId: null,
        },
      }).catch(() => undefined);
    }

    results.push({
      strategyId: s.id,
      name: s.name,
      riskProfile: s.riskProfile,
      changed: isChanged,
      changedFields,
      validationErrors: errors,
      calibrationBefore: calibrationBefore ? { score: calibrationBefore.score, points: calibrationBefore.points } : null,
      calibrationAfter: { score: calibrationAfter.score, points: calibrationAfter.points, breakdown: calibrationAfter.breakdown },
      before,
      after,
    });
  }

  const distribution = {};
  for (const r of results) {
    const key = String(r.calibrationAfter.points);
    distribution[key] = (distribution[key] || 0) + 1;
  }
  const summary = {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    mode: apply ? 'APPLIED' : 'DRY_RUN',
    totalStrategies: results.length,
    changedStrategies: changed,
    validationFailures: results.filter((r) => r.validationErrors.length > 0).length,
    calibrationPointsDistribution: distribution,
    results,
  };
  if (evidencePath) {
    const out = path.resolve(ROOT, evidencePath);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }
  console.log(JSON.stringify({
    mode: summary.mode,
    totalStrategies: summary.totalStrategies,
    changedStrategies: summary.changedStrategies,
    validationFailures: summary.validationFailures,
    calibrationPointsDistribution: summary.calibrationPointsDistribution,
    changes: results.filter((r) => r.changed).map((r) => ({
      strategyId: r.strategyId,
      riskProfile: r.riskProfile,
      changedFields: Object.fromEntries(Object.entries(r.changedFields).map(([k, v]) => [k, `${JSON.stringify(v.before)} -> ${JSON.stringify(v.after)}`])),
      calibration: [r.calibrationBefore?.points ?? null, r.calibrationAfter.points],
    })),
  }, null, 2));
}

main().catch(async (err) => {
  console.error(err?.stack || String(err));
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
}).then(async () => {
  await prisma.$disconnect().catch(() => undefined);
});
