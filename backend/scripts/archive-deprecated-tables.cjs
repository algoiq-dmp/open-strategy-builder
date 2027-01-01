/**
 * Archive Stage 2 deprecated Strategy Factory tables before physical drop.
 *
 * Reads every row from the deprecated tables, writes one JSON file per table
 * plus a manifest with row counts and SHA-256 checksums. Read-only: does not
 * modify or drop tables.
 *
 * Run:
 *   node backend/scripts/archive-deprecated-tables.cjs --out backups/stage2-deprecated-tables-20261222
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

function loadEnv() {
  if (process.env.DATABASE_URL) return;
  for (const file of ['.env.local', '.env']) {
    const p = path.join(BACKEND, file);
    if (!fs.existsSync(p)) continue;
    const line = fs.readFileSync(p, 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
    if (line) {
      process.env.DATABASE_URL = line.slice('DATABASE_URL='.length).trim().replace(/^['"]|['"]$/g, '');
      return;
    }
  }
}
loadEnv();
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

const { PrismaClient } = require(path.join(BACKEND, 'node_modules', '@prisma', 'client'));
const prisma = new PrismaClient();

// AlertEvent is intentionally NOT in this list: it is still written by the
// strategy-testing paging hook (ruleId null). AlertRule is dropped, and the
// AlertEvent FK constraint is removed by the drop migration while AlertEvent
// is retained.
const DEPRECATED_TABLES = [
  'StrategyInstance',
  'StrategyInstanceLeg',
  'StrategyExecutionEvent',
  'ExecutionSequence',
  'ExternalSignalRecord',
  'ExternalTradeReferenceMapping',
  'StrategyIdSequence',
  'KuberAlphaStrategyLink',
  'KuberAlphaRelayRun',
  'KuberAlphaRelayLease',
  'Report',
  'AlertRule',
  'WatchlistItem',
  'JournalEntryRecord',
  'WebhookQuotaWindow',
  'TradeJournalEntry',
  'EntryRule',
];

function stableStringify(value) {
  return JSON.stringify(
    value,
    (_key, val) => {
      if (typeof val === 'bigint') return val.toString();
      if (val && typeof val === 'object' && typeof val.toFixed === 'function' && val.constructor?.name?.includes('Decimal')) {
        return val.toString();
      }
      return val;
    },
    2,
  );
}

function arg(name) {
  const idx = process.argv.indexOf(name);
  if (idx >= 0) return process.argv[idx + 1];
  const prefixed = process.argv.find((a) => a.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : undefined;
}

async function main() {
  const outDir = path.resolve(ROOT, arg('--out') || 'backups/stage2-deprecated-tables-20261222');
  fs.mkdirSync(outDir, { recursive: true });
  const manifest = {
    schemaVersion: '1.0',
    createdAt: new Date().toISOString(),
    databaseUrlHost: (() => {
      try { const u = new URL(process.env.DATABASE_URL); return `${u.hostname}:${u.port}/${u.pathname.replace(/^\//, '')}`; } catch { return 'configured'; }
    })(),
    note: 'Archive of Stage 2 deprecated Strategy Factory tables taken before physical DROP TABLE. AlertEvent retained and excluded (used by strategy-testing paging alerts).',
    tables: [],
  };

  for (const table of DEPRECATED_TABLES) {
    const reg = await prisma.$queryRawUnsafe(`SELECT to_regclass($1)::text AS reg`, `public."${table}"`);
    const exists = Boolean(reg?.[0]?.reg);
    if (!exists) {
      manifest.tables.push({ table, exists: false, rowCount: 0, file: null, sha256: null });
      console.log(`${table}: absent (already dropped)`);
      continue;
    }
    const rows = await prisma.$queryRawUnsafe(`SELECT * FROM "${table}"`);
    const content = stableStringify(rows) + '\n';
    const fileName = `${table}.json`;
    const filePath = path.join(outDir, fileName);
    fs.writeFileSync(filePath, content, 'utf8');
    const sha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
    manifest.tables.push({ table, exists: true, rowCount: rows.length, file: fileName, bytes: Buffer.byteLength(content), sha256 });
    console.log(`${table}: archived ${rows.length} row(s) -> ${fileName} (${bytesLabel(content.length)})`);
  }
  const manifestPath = path.join(outDir, 'archive-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`manifest: ${path.relative(ROOT, manifestPath)}`);
  console.log(JSON.stringify({ outDir: path.relative(ROOT, outDir), tables: manifest.tables.length, nonEmptyTables: manifest.tables.filter((t) => t.rowCount > 0).map((t) => `${t.table}=${t.rowCount}`) }));
}

function bytesLabel(n) {
  return `${n} bytes`;
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
