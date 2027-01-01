/**
 * Bump canonical strategy versions for strategies whose adjustmentPlan changed
 * during Kavach Adjustment Rules backfill, so the new canonical definition can
 * be imported as a new immutable Kuber Alpha version (existing same-version
 * definitions with different content are rejected as STRATEGY_VERSION_CONFLICT).
 *
 * Default mode (no arguments): idempotent 1.0.0 -> 1.0.1 for all 27 strategies
 * (first backfill).
 *
 * Targeted mode:
 *   node backend/scripts/bump-kavach-strategy-versions.cjs \
 *     --ids=mst-02-nifty-bull-call-spread,mst-03-nifty-bear-put-spread,... \
 *     --to=1.0.2
 * bumps only the listed strategies whose current version's next patch equals
 * `--to` (e.g. 1.0.1 -> 1.0.2). Re-running after the bump is a no-op.
 *
 * Appends a canonical StrategyVersion snapshot (`buildCanonicalSnapshotFromRow`)
 * with createdBy `kavach-adjustment-backfill`.
 */
const fs = require('fs');
const path = require('path');
const {
  buildCanonicalSnapshotFromRow,
} = require('./strategy-snapshot.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');
function loadEnv() {
  if (process.env.DATABASE_URL) return;
  const envPath = path.join(BACKEND, '.env');
  if (!fs.existsSync(envPath)) return;
  const line = fs.readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  if (line) process.env.DATABASE_URL = line.slice('DATABASE_URL='.length).trim().replace(/^"|"$/g, '');
}
loadEnv();
const { PrismaClient } = require(path.join(BACKEND, 'node_modules', '@prisma', 'client'));
const prisma = new PrismaClient();

const SOURCE_DIRS = [
  path.join(ROOT, 'docs', 'historical-failure-intelligence', 'strategies'),
  path.join(ROOT, 'docs', 'master-testing', 'strategies'),
  path.join(BACKEND, 'prisma', 'demo-strategies'),
];

function nextVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
  if (!m) return null;
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

function parseArgs(argv) {
  const args = { ids: null, to: null };
  for (const raw of argv) {
    if (raw.startsWith('--ids=')) {
      args.ids = raw
        .slice('--ids='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (raw.startsWith('--to=')) {
      args.to = raw.slice('--to='.length).trim();
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const files = [];
  for (const dir of SOURCE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.strategy.json')).sort()) {
      files.push(path.join(dir, f));
    }
  }
  if (files.length !== 27) throw new Error(`Expected 27 source files, found ${files.length}`);
  const results = [];
  for (const file of files) {
    const strategy = JSON.parse(fs.readFileSync(file, 'utf8'));
    const id = strategy.id;
    const eligible = !args.ids || args.ids.includes(id);
    if (!strategy.info) strategy.info = {};
    const before = strategy.info.version || '1.0.0';
    const after = nextVersion(before);
    const sourceTarget = args.ids
      ? args.to
        ? after === args.to
        : true
      : before === '1.0.0';
    let sourceUpdated = false;
    let sourceVersion = before;
    if (eligible && sourceTarget && after) {
      strategy.info.version = after;
      if (typeof strategy.version === 'string' && strategy.version === before) strategy.version = after;
      fs.writeFileSync(file, JSON.stringify(strategy, null, 2) + '\n', 'utf8');
      sourceUpdated = true;
      sourceVersion = after;
    } else if (eligible && args.to && before === args.to) {
      sourceVersion = before;
    }
    const row = await prisma.strategy.findUnique({ where: { id }, include: { legs: { orderBy: { legNumber: 'asc' } } } });
    if (!row) { results.push({ id, sourceUpdated, dbUpdated: false, note: 'row not found' }); continue; }
    let dbUpdated = false;
    let versionAppended = null;
    const dbBefore = row.version || '1.0.0';
    const dbAfter = nextVersion(dbBefore);
    const dbTarget = args.ids
      ? args.to
        ? dbAfter === args.to
        : true
      : dbBefore === '1.0.0';
    if (eligible && dbTarget && dbAfter) {
      const updated = await prisma.strategy.update({ where: { id }, data: { version: dbAfter }, include: { legs: { orderBy: { legNumber: 'asc' } } } });
      dbUpdated = true;
      const latest = await prisma.strategyVersion.findFirst({ where: { strategyId: id }, orderBy: { version: 'desc' } });
      const snapshot = buildCanonicalSnapshotFromRow(updated, updated.legs);
      const nextSnapshotVersion = (latest?.version || 0) + 1;
      await prisma.strategyVersion.create({
        data: {
          strategyId: id,
          version: nextSnapshotVersion,
          snapshot,
          changes: args.to
            ? `Kavach adjustment plan backfill: canonical strategy version bumped ${dbBefore} -> ${dbAfter} (changes synced) for immutable Kuber Alpha import`
            : `Kavach adjustment plan backfill: canonical strategy version bumped 1.0.0 -> 1.0.1 for immutable Kuber Alpha import`,
          createdBy: 'kavach-adjustment-backfill',
        },
      });
      versionAppended = nextSnapshotVersion;
    }
    const finalVersion = row.version === args.to || sourceVersion === args.to ? args.to : (dbUpdated ? dbAfter : row.version);
    results.push({ id, sourceUpdated, dbUpdated, versionAppended, version: dbUpdated ? dbAfter : finalVersion });
  }
  console.log(JSON.stringify({
    total: results.length,
    sourceUpdated: results.filter((r) => r.sourceUpdated).length,
    dbUpdated: results.filter((r) => r.dbUpdated).length,
    versionsAppended: results.filter((r) => r.versionAppended !== null).length,
    versions: results.map((r) => ({ id: r.id, version: r.version })),
  }, null, 2));
  if (args.ids) {
    const missing = args.ids.filter((id) => !results.some((r) => r.id === id));
    if (missing.length > 0) throw new Error(`Requested strategy ids not found in source files: ${missing.join(', ')}`);
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
