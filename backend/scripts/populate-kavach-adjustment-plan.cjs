/**
 * Populate the Kavach adjustmentPlan for all 27 saved Strategy Factory
 * strategies (20 N20 + 5 MST + 2 demo):
 *   1. derive a conservative adjustmentPlan from family/legs/legacy adjustments
 *      and riskPolicy (see derive-kavach-adjustment-plan.cjs). Every strategy
 *      with enabled legacy adjustment rules gets an enabled plan (MST-02..05
 *      included); n20-19-nifty-box-spread has no legacy adjustments and stays
 *      an explicit adjustment-disabled plan (monitoring enabled, stages=[]).
 *   2. for enabled plans add the chosen template type(s) to
 *      riskPolicy.adjustment.permittedAdjustmentTypes (existing entries kept);
 *      newly enabled policies get conservative distinct thresholds/limits
 *      (derived from final stop loss / portfolio limits / legacy delta trigger).
 *   3. write adjustmentPlan (+ updated riskPolicy) into the canonical strategy
 *      source JSON files
 *   4. persist them on the Strategy row in PostgreSQL
 *   5. append/refresh a canonical StrategyVersion snapshot with the plan
 *   6. validate every plan with the shared backend validator and log a JSON
 *      summary (deterministic configId/configHash included)
 *
 * Result expected: 26 enabled + 1 explicitly disabled (n20-19), 0 invalid.
 *
 * Safety: does not change status, legs, templates, instances, orders or
 * activation. Idempotent: content comparison preserves configVersion and does
 * not append duplicate versions when re-run unchanged.
 *
 * Run: node backend/scripts/populate-kavach-adjustment-plan.cjs
 */
const fs = require('fs');
const path = require('path');
const {
  deriveKavachAdjustmentPlan,
  stableJson,
  cloneJson,
} = require('./derive-kavach-adjustment-plan.cjs');
const {
  buildCanonicalSnapshotFromRow,
  isCanonicalSnapshot,
} = require('./strategy-snapshot.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

function loadEnvFile(file, override) {
  const envPath = path.join(BACKEND, file);
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!line || line.trim().startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key) continue;
    if (!override && process.env[key] !== undefined) continue;
    process.env[key] = line.slice(eq + 1).trim().replace(/^"|"$/g, '');
  }
}
loadEnvFile('.env', false);
loadEnvFile('.env.local', true);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

// Load the shared TypeScript validator/normalizer through ts-node.
require(path.join(BACKEND, 'node_modules', 'ts-node')).register({
  transpileOnly: true,
  compilerOptions: { module: 'commonjs', target: 'ES2021', esModuleInterop: true, skipLibCheck: true },
});
const {
  validateAdjustmentPlan,
  withComputedAdjustmentMetadata,
  adjustmentPlanContentEqual,
} = require(path.join(BACKEND, 'src', 'modules', 'strategies', 'adjustment-plan.validation.ts'));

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

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validConfigVersion(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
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

    const derived = deriveKavachAdjustmentPlan(strategy);
    const existing = await prisma.strategy.findUnique({ where: { id: strategyId } });
    const existingPlan = isPlainObject(existing && existing.adjustmentPlan)
      ? existing.adjustmentPlan
      : isPlainObject(strategy.adjustmentPlan)
        ? strategy.adjustmentPlan
        : null;

    const plan = cloneJson(derived.adjustmentPlan);
    if (existingPlan) {
      const existingVersion = validConfigVersion(existingPlan.configVersion) ? existingPlan.configVersion : 0;
      if (adjustmentPlanContentEqual(existingPlan, plan)) {
        if (existingVersion >= 1) plan.configVersion = existingVersion;
      } else if (existingVersion >= 1) {
        plan.configVersion = existingVersion + 1;
      }
    }

    const validation = validateAdjustmentPlan(plan, {
      riskPolicy: derived.riskPolicy,
      underlying: plan.underlying,
      enforceRiskPolicy: true,
    });
    const computed = withComputedAdjustmentMetadata(plan);

    if (!validation.valid) {
      results.push({
        id: strategyId,
        name: info.name || (existing && existing.name) || strategyId,
        file: path.relative(ROOT, file),
        valid: false,
        errors: validation.errors,
      });
      continue;
    }

    // 1) source JSON
    const sourcePolicyChanged = stableJson(strategy.riskPolicy) !== stableJson(derived.riskPolicy);
    const sourcePlanChanged = stableJson(strategy.adjustmentPlan) !== stableJson(plan);
    if (sourcePolicyChanged) strategy.riskPolicy = derived.riskPolicy;
    if (sourcePlanChanged) strategy.adjustmentPlan = plan;
    if (sourcePolicyChanged || sourcePlanChanged) {
      fs.writeFileSync(file, JSON.stringify(strategy, null, 2) + '\n', 'utf8');
    }

    if (!existing) {
      results.push({
        id: strategyId,
        name: info.name || strategyId,
        file: path.relative(ROOT, file),
        valid: true,
        sourceUpdated: sourcePolicyChanged || sourcePlanChanged,
        dbUpdated: false,
        versionAppended: null,
        note: 'strategy row not found in database (source JSON updated only)',
        adjustmentRulesEnabled: plan.adjustmentRulesEnabled,
        stages: plan.stages.length,
        templateTypes: derived.templateTypes,
        configVersion: plan.configVersion,
        configId: computed.configId,
        configHash: computed.configHash,
      });
      continue;
    }

    // 2) database row
    const dbPolicyChanged = stableJson(existing.riskPolicy) !== stableJson(derived.riskPolicy);
    const dbPlanChanged = stableJson(existing.adjustmentPlan) !== stableJson(plan);
    if (dbPolicyChanged || dbPlanChanged) {
      const data = {};
      if (dbPolicyChanged) data.riskPolicy = derived.riskPolicy;
      if (dbPlanChanged) data.adjustmentPlan = plan;
      await prisma.strategy.update({ where: { id: strategyId }, data });
    }

    // 3) canonical version snapshot
    const latest = await prisma.strategyVersion.findFirst({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });
    const latestSnapshot = latest && latest.snapshot && typeof latest.snapshot === 'object' ? latest.snapshot : null;
    const latestIsCanonical = isCanonicalSnapshot(latest && latest.snapshot);
    const latestPlan = latestSnapshot ? latestSnapshot.adjustmentPlan : undefined;
    const latestPolicy = latestSnapshot ? latestSnapshot.riskPolicy : undefined;
    const needsVersion =
      !latest ||
      !latestIsCanonical ||
      stableJson(latestPlan) !== stableJson(plan) ||
      stableJson(latestPolicy) !== stableJson(derived.riskPolicy);
    let versionAppended = null;
    if (needsVersion) {
      const rowWithLegs = await prisma.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      const snapshot = buildCanonicalSnapshotFromRow(
        { ...rowWithLegs, riskPolicy: derived.riskPolicy, adjustmentPlan: plan },
        rowWithLegs.legs,
      );
      const changeNote = plan.adjustmentRulesEnabled
        ? `Kavach adjustmentPlan backfill: conservative plan + template type(s) ${derived.templateTypes.join(', ')} added to riskPolicy permittedAdjustmentTypes`
        : 'Kavach adjustmentPlan backfill: explicit adjustment-disabled plan (stages=[], riskPolicy untouched)';
      if (latest && latest.createdBy === 'kavach-adjustment-plan-populate') {
        await prisma.strategyVersion.update({
          where: { id: latest.id },
          data: { snapshot, changes: changeNote },
        });
        versionAppended = latest.version;
      } else {
        const nextVersion = (latest ? latest.version : 0) + 1;
        await prisma.strategyVersion.create({
          data: {
            strategyId,
            version: nextVersion,
            snapshot,
            changes: changeNote,
            createdBy: 'kavach-adjustment-plan-populate',
          },
        });
        versionAppended = nextVersion;
      }
    }

    results.push({
      id: strategyId,
      name: existing.name || info.name,
      file: path.relative(ROOT, file),
      valid: true,
      sourceUpdated: sourcePolicyChanged || sourcePlanChanged,
      dbUpdated: dbPolicyChanged || dbPlanChanged,
      riskPolicyUpdated: dbPolicyChanged,
      versionAppended,
      adjustmentRulesEnabled: plan.adjustmentRulesEnabled,
      stages: plan.stages.length,
      templateTypes: derived.templateTypes,
      configVersion: plan.configVersion,
      configId: computed.configId,
      configHash: computed.configHash,
    });
  }

  const ids = results.map((r) => r.id);
  const rows = await prisma.strategy.findMany({
    where: { id: { in: ids } },
    select: { id: true, adjustmentPlan: true, riskPolicy: true, status: true },
  });
  const withPlan = rows.filter((r) => r.adjustmentPlan != null).length;
  const active = rows.filter((r) => r.status === 'ACTIVE').length;
  const legacyInstanceTable = await prisma.$queryRawUnsafe(`SELECT to_regclass('public."StrategyInstance"')::text AS reg`);
  const instances = legacyInstanceTable?.[0]?.reg
    ? (await prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM "StrategyInstance" WHERE "baseStrategyId" = ANY($1)`, ids))[0].c
    : 0;
  const invalid = results.filter((r) => !r.valid);
  const enabledPlans = results.filter((r) => r.valid && r.adjustmentRulesEnabled).length;
  const disabledPlans = results.filter((r) => r.valid && !r.adjustmentRulesEnabled).length;

  const summary = {
    totalSourceFiles: files.length,
    dbRowsWithAdjustmentPlan: withPlan,
    activeStrategies: active,
    strategyInstances: instances,
    validPlans: results.filter((r) => r.valid).length,
    invalidPlans: invalid.length,
    enabledPlans,
    disabledPlans,
    sourceUpdated: results.filter((r) => r.sourceUpdated).length,
    dbUpdated: results.filter((r) => r.dbUpdated).length,
    versionsAppended: results.filter((r) => r.versionAppended !== null).length,
    results,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (invalid.length > 0) {
    throw new Error(`Invalid derived adjustmentPlan for ${invalid.length} strategy(ies): ${invalid.map((r) => r.id).join(', ')}`);
  }
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
