/**
 * Populate D-U11 riskPolicy for all 27 saved Strategy Factory strategies
 * (20 N20 + 5 MST + 2 demo):
 *   1. derive riskPolicy from existing stop loss / target / capital limits /
 *      adjustments (see derive-risk-policy.cjs)
 *   2. write it into the canonical strategy source JSON files
 *   3. persist it on the Strategy row in PostgreSQL
 *   4. append a StrategyVersion snapshot when the latest snapshot does not
 *      already carry the same riskPolicy
 *
 * Safety: does not change status, legs, templates, instances, orders or
 * activation. Idempotent: safe to run more than once.
 *
 * Run: node backend/scripts/populate-strategy-risk-policy.cjs
 */
const fs = require('fs');
const path = require('path');
const { deriveRiskPolicyFromStrategy } = require('./derive-risk-policy.cjs');
const {
  buildCanonicalSnapshotFromRow,
  isCanonicalSnapshot,
} = require('./strategy-snapshot.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

function loadEnv() {
  if (process.env.DATABASE_URL) return;
  const envPath = path.join(BACKEND, '.env');
  if (!fs.existsSync(envPath)) return;
  const line = fs.readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  if (!line) return;
  process.env.DATABASE_URL = line.slice('DATABASE_URL='.length).trim().replace(/^"|"$/g, '');
}
loadEnv();
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const { PrismaClient } = require(path.join(BACKEND, 'node_modules', '@prisma', 'client'));
const prisma = new PrismaClient();

const SOURCE_DIRS = [
  path.join(ROOT, 'docs', 'historical-failure-intelligence', 'strategies'), // n20-*.strategy.json
  path.join(ROOT, 'docs', 'master-testing', 'strategies'),                   // mst-*.strategy.json
  path.join(BACKEND, 'prisma', 'demo-strategies'),                           // demo-*.strategy.json
];

function collectSourceFiles() {
  const files = [];
  for (const dir of SOURCE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.strategy.json')).sort()) {
      files.push(path.join(dir, file));
    }
  }
  return files;
}

function canonicalizeForCompare(value) {
  if (Array.isArray(value)) return value.map(canonicalizeForCompare);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalizeForCompare(value[key]);
    return out;
  }
  return value;
}

function stableJson(value) {
  if (value === undefined) return 'undefined';
  return JSON.stringify(canonicalizeForCompare(value));
}

async function main() {
  const files = collectSourceFiles();
  if (files.length !== 27) {
    throw new Error(`Expected 27 strategy source files, found ${files.length}`);
  }
  const results = [];

  for (const file of files) {
    const strategy = JSON.parse(fs.readFileSync(file, 'utf8'));
    const info = strategy.info || {};
    const strategyId = strategy.id;
    if (!strategyId) throw new Error(`Missing strategy id in ${file}`);

    const derived = deriveRiskPolicyFromStrategy(strategy);
    const sourceChanged = stableJson(strategy.riskPolicy) !== stableJson(derived);
    if (sourceChanged) {
      strategy.riskPolicy = derived;
      fs.writeFileSync(file, JSON.stringify(strategy, null, 2) + '\n', 'utf8');
    }

    const existing = await prisma.strategy.findUnique({ where: { id: strategyId } });
    if (!existing) {
      results.push({
        id: strategyId,
        file: path.relative(ROOT, file),
        sourceUpdated: sourceChanged,
        dbUpdated: false,
        versionAppended: null,
        note: 'strategy row not found in database (source JSON updated only)',
      });
      continue;
    }

    const dbChanged = stableJson(existing.riskPolicy) !== stableJson(derived);
    if (dbChanged) {
      await prisma.strategy.update({
        where: { id: strategyId },
        data: { riskPolicy: derived },
      });
    }

    const latest = await prisma.strategyVersion.findFirst({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });
    const latestPolicy = latest?.snapshot && typeof latest.snapshot === 'object'
      ? latest.snapshot.riskPolicy
      : undefined;
    const latestIsCanonical = isCanonicalSnapshot(latest?.snapshot);
    const needsVersion = !latest || !latestIsCanonical || stableJson(latestPolicy) !== stableJson(derived);
    let versionAppended = null;
    if (needsVersion) {
      const rowWithLegs = await prisma.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      const snapshot = buildCanonicalSnapshotFromRow(
        { ...rowWithLegs, riskPolicy: derived },
        rowWithLegs.legs,
      );
      if (latest && latest.createdBy === 'risk-policy-populate') {
        await prisma.strategyVersion.update({
          where: { id: latest.id },
          data: { snapshot },
        });
        versionAppended = latest.version;
      } else {
        const nextVersion = (latest?.version || 0) + 1;
        await prisma.strategyVersion.create({
          data: {
            strategyId,
            version: nextVersion,
            snapshot,
            changes: 'D-U11: derived strategy-specific riskPolicy from existing stop loss, target, capital limits and adjustments',
            createdBy: 'risk-policy-populate',
          },
        });
        versionAppended = nextVersion;
      }
    }

    results.push({
      id: strategyId,
      file: path.relative(ROOT, file),
      sourceUpdated: sourceChanged,
      dbUpdated: dbChanged,
      versionAppended,
      finalStopLoss: {
        enabled: derived.stopLoss.enabled,
        maxLossAmount: derived.stopLoss.maxLossAmount,
        maxLossPercent: derived.stopLoss.maxLossPercent,
        pnlThreshold: derived.stopLoss.pnlThreshold,
      },
      adjustment: {
        enabled: derived.adjustment.enabled,
        permittedAdjustmentTypes: derived.adjustment.permittedAdjustmentTypes,
        maxAdjustmentCount: derived.adjustment.maxAdjustmentCount,
        adjustmentLossThreshold: derived.adjustment.adjustmentLossThreshold,
        maxDeltaExposure: derived.adjustment.maxDeltaExposure,
        maxNotional: derived.adjustment.maxExposureAfterAdjustment.maxNotional,
      },
      strategyName: existing.name || info.name,
    });
  }

  const ids = results.map((r) => r.id);
  const rows = await prisma.strategy.findMany({
    where: { id: { in: ids } },
    select: { id: true, riskPolicy: true, status: true },
  });
  const withPolicy = rows.filter((r) => r.riskPolicy != null).length;
  const active = rows.filter((r) => r.status === 'ACTIVE').length;
  const legacyInstanceTable = await prisma.$queryRawUnsafe(`SELECT to_regclass('public."StrategyInstance"')::text AS reg`);
  const instances = legacyInstanceTable?.[0]?.reg
    ? (await prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM "StrategyInstance" WHERE "baseStrategyId" = ANY($1)`, ids))[0].c
    : 0;

  console.log(JSON.stringify({
    totalSourceFiles: files.length,
    dbRowsWithRiskPolicy: withPolicy,
    activeStrategies: active,
    strategyInstances: instances,
    sourceUpdated: results.filter((r) => r.sourceUpdated).length,
    dbUpdated: results.filter((r) => r.dbUpdated).length,
    versionsAppended: results.filter((r) => r.versionAppended !== null).length,
    results,
  }, null, 2));
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
