#!/usr/bin/env node
/**
 * Read-only repository inventory for Strategy Factory technical audit.
 * Emits JSON inventories under docs/technical-audit-2027/inventory/.
 * Does not mutate application data, call approval endpoints or print secrets.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs', 'technical-audit-2027', 'inventory');
fs.mkdirSync(OUT, { recursive: true });

function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function writeJson(name, value) { fs.writeFileSync(path.join(OUT, name), JSON.stringify(value, null, 2) + '\n', 'utf8'); }
function walkFiles(dir, filter = () => true, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, filter, acc);
    else if (filter(full)) acc.push(full);
  }
  return acc;
}
function rel(full) { return path.relative(ROOT, full).replace(/\\/g, '/'); }
function git(cmd) {
  try { return execSync(`git ${cmd}`, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return null; }
}

const now = new Date().toISOString();

// --- Repository snapshot ---
const keyFiles = [
  'backend/package.json', 'frontend/package.json',
  'backend/prisma/schema.prisma', 'backend/tsconfig.json', 'frontend/tsconfig.json',
  'backend/.env.example', 'frontend/.env.example',
  'docs/READINESS_IMPROVEMENT_SPRINT_PLAN_2026-12-31.md',
  'docs/READINESS_PLAN_VS_ACTUAL_AUDIT_2026-12-31.md',
  'docs/STRATEGY_FACTORY_MASTER_ARCHITECTURE.md',
];
const crypto = require('crypto');
const hashes = {};
for (const relPath of keyFiles) {
  try { hashes[relPath] = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, relPath))).digest('hex'); } catch { hashes[relPath] = null; }
}
const gitStatusShort = git('status --short') || '';
const repository = {
  generatedAt: now,
  projectRoot: ROOT,
  nodeVersion: process.version,
  platform: process.platform,
  gitBranch: git('rev-parse --abbrev-ref HEAD'),
  gitHead: git('rev-parse HEAD'),
  gitStatusCount: gitStatusShort ? gitStatusShort.split(/\r?\n/).length : 0,
  gitStatusSample: gitStatusShort.split(/\r?\n/).slice(0, 30),
  keyFileSha256: hashes,
  backendPackage: JSON.parse(read('backend/package.json')),
  frontendPackage: JSON.parse(read('frontend/package.json')),
};
writeJson('repository-inventory.json', repository);

// --- Backend modules ---
const modulesDir = path.join(ROOT, 'backend', 'src', 'modules');
const moduleDirs = fs.readdirSync(modulesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const backendModules = [];
for (const name of moduleDirs) {
  const dir = path.join(modulesDir, name);
  const files = walkFiles(dir, (f) => f.endsWith('.ts')).map(rel);
  const imports = new Set();
  for (const f of files) {
    const fullFile = path.join(ROOT, f);
    const src = fs.readFileSync(fullFile, 'utf8');
    for (const m of src.matchAll(/from\s+['"](\.\.?\/[^'"]+)['"]/g)) {
      const resolved = path.resolve(path.dirname(fullFile), m[1]);
      const relFromModules = path.relative(modulesDir, resolved).replace(/\\/g, '/');
      if (relFromModules && !relFromModules.startsWith('..')) {
        const target = relFromModules.split('/')[0];
        if (target && target !== name) imports.add(target);
      }
    }
  }
  backendModules.push({
    name,
    path: rel(dir),
    typescriptFiles: files.length,
    controllers: files.filter((f) => f.endsWith('.controller.ts')),
    services: files.filter((f) => f.endsWith('.service.ts')),
    modules: files.filter((f) => f.endsWith('.module.ts')),
    dtoFiles: files.filter((f) => /\.dto\.ts$|dto\//.test(f)),
    workersOrSchedulers: files.filter((f) => /scheduler|worker|relay|poller|runner|background/i.test(f)),
    testFilesReferencingModule: walkFiles(path.join(ROOT, 'backend', 'src', '__tests__'), (f) => f.endsWith('.spec.ts'))
      .filter((f) => fs.readFileSync(f, 'utf8').includes(`modules/${name}`))
      .map(rel)
      .sort(),
    importsModules: [...imports].sort(),
  });
}
writeJson('backend-modules.json', { generatedAt: now, count: backendModules.length, modules: backendModules });

// --- API route inventory ---
const controllerFiles = walkFiles(path.join(ROOT, 'backend', 'src', 'modules'), (f) => f.endsWith('.controller.ts')).sort();
const routes = [];
for (const file of controllerFiles) {
  const src = fs.readFileSync(file, 'utf8');
  const prefix = (src.match(/@Controller\(['"]([^'"]*)['"]\)/) || [])[1] || '';
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const rm = lines[i].match(/@(Get|Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
    if (!rm) continue;
    // Gather preceding decorators up to prior handler (max 12 lines)
    let contextStart = i;
    for (let j = i - 1; j >= Math.max(0, i - 12); j--) {
      if (/@(Get|Post|Put|Patch|Delete)\(/.test(lines[j])) break;
      contextStart = j;
    }
    const context = lines.slice(contextStart, Math.min(lines.length, i + 8)).join('\n');
    const rolesMatch = context.match(/@Roles\(([^)]*)\)/);
    const roles = rolesMatch ? rolesMatch[1].split(',').map((r) => r.trim().replace(/['"]/g, '')).filter(Boolean) : [];
    const publicFlag = /@Public\(\)/.test(context);
    const guard = /AuthGuard\('jwt'\)/.test(context) || /@UseGuards\([^)]*AuthGuard/.test(context) || /@Roles\(/.test(context);
    // Handler signature after route line
    let sig = '';
    for (let k = i + 1; k < Math.min(lines.length, i + 6); k++) {
      if (/^\s*(async\s+)?\w+\s*\(/.test(lines[k])) { sig = lines[k].trim(); break; }
    }
    const bodyParam = context.match(/@Body\([^)]*\)\s*(?:@\w+\([^)]*\)\s*)*\w+\s*:\s*([A-Za-z0-9_<>,\s]+)/);
    const routePath = rm[2] || '';
    const fullPath = `/api/${prefix}/${routePath}`.replace(/\/+/g, '/').replace(/\/$/, '');
    routes.push({
      method: rm[1].toUpperCase(),
      path: fullPath,
      controller: rel(file),
      roles,
      public: publicFlag,
      authGuardDeclared: guard,
      bodyType: bodyParam ? bodyParam[1].split(/[),]/)[0].trim() : null,
      handlerSignature: sig,
    });
  }
}
writeJson('api-routes.json', {
  generatedAt: now,
  controllerCount: controllerFiles.length,
  routeCount: routes.length,
  byMethod: routes.reduce((a, r) => { a[r.method] = (a[r.method] || 0) + 1; return a; }, {}),
  routes: routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)),
});

// --- Prisma schema / migrations ---
const schemaText = read('backend/prisma/schema.prisma');
const modelBlocks = [...schemaText.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
const models = modelBlocks.map((m) => {
  const body = m[2];
  const fields = [...body.matchAll(/^\s*(\w+)\s+(\S+)/gm)].map((f) => ({ name: f[1], type: f[2] })).filter((f) => !['@@', '///'].includes(f.name));
  const attrs = [...body.matchAll(/^\s*(@@.*)$/gm)].map((a) => a[1].trim());
  return { name: m[1], fieldCount: fields.length, fields, attributes: attrs };
});
const enums = [...schemaText.matchAll(/^enum\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map((m) => ({
  name: m[1],
  values: m[2].split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('//') && !s.startsWith('@@')),
}));
const migrationDirs = fs.existsSync(path.join(ROOT, 'backend/prisma/migrations'))
  ? fs.readdirSync(path.join(ROOT, 'backend/prisma/migrations'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  : [];
const migrations = migrationDirs.map((name) => {
  const sqlPath = path.join(ROOT, 'backend/prisma/migrations', name, 'migration.sql');
  const sql = fs.existsSync(sqlPath) ? fs.readFileSync(sqlPath, 'utf8') : '';
  return {
    name,
    sqlBytes: Buffer.byteLength(sql, 'utf8'),
    statements: (sql.match(/;/g) || []).length,
    statementPreview: sql.split(/\r?\n/).filter((l) => /^\s*(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE)\b/i.test(l)).slice(0, 8).map((l) => l.trim().slice(0, 140)),
  };
});
writeJson('database-schema.json', {
  generatedAt: now,
  modelCount: models.length,
  enumCount: enums.length,
  migrationCount: migrations.length,
  models: models.sort((a, b) => a.name.localeCompare(b.name)),
  enums,
  migrations,
});

// --- Frontend routes/pages ---
const appDir = path.join(ROOT, 'frontend', 'src', 'app');
const pageFiles = walkFiles(appDir, (f) => f.endsWith('page.tsx')).sort();
const pages = pageFiles.map((file) => {
  const relFromApp = path.relative(appDir, path.dirname(file)).replace(/\\/g, '/');
  const route = '/' + (relFromApp === '.' ? '' : relFromApp.replace(/\[([^\]]+)\]/g, ':$1'));
  const dir = path.dirname(file);
  return {
    route: route.replace(/\/+$/, '') || '/',
    folder: relFromApp,
    file: rel(file),
    hasLayout: fs.existsSync(path.join(dir, 'layout.tsx')),
    hasLoading: fs.existsSync(path.join(dir, 'loading.tsx')),
    hasError: fs.existsSync(path.join(dir, 'error.tsx')),
    bytes: fs.statSync(file).size,
  };
});
const apiClientFiles = walkFiles(path.join(ROOT, 'frontend', 'src', 'api'), (f) => f.endsWith('.ts')).map(rel).sort();
const componentFiles = walkFiles(path.join(ROOT, 'frontend', 'src', 'components'), (f) => /\.(tsx|ts)$/.test(f)).map(rel).sort();
writeJson('frontend-routes.json', {
  generatedAt: now,
  pageCount: pages.length,
  pages: pages.sort((a, b) => a.route.localeCompare(b.route)),
  apiClientFileCount: apiClientFiles.length,
  apiClientFiles,
  componentFileCount: componentFiles.length,
});

// --- Tests inventory ---
const backendTests = walkFiles(path.join(ROOT, 'backend', 'src', '__tests__'), (f) => f.endsWith('.spec.ts')).map(rel).sort();
const frontendTests = walkFiles(path.join(ROOT, 'frontend', 'src', '__tests__'), (f) => /\.(test|spec)\.(ts|tsx)$/.test(f)).map(rel).sort();
const e2eTests = walkFiles(path.join(ROOT, 'frontend', 'e2e'), (f) => f.endsWith('.spec.ts')).map(rel).sort();
writeJson('tests-inventory.json', {
  generatedAt: now,
  backendSpecCount: backendTests.length,
  backendIntegrationSpecs: backendTests.filter((f) => f.includes('.integration.')),
  backendUnitSpecs: backendTests.filter((f) => !f.includes('.integration.')),
  frontendTestCount: frontendTests.length,
  frontendTests,
  e2eTestCount: e2eTests.length,
  e2eTests,
  lastRecordedResults: {
    source: 'docs/SPRINT12_FULL_REGRESSION_EVIDENCE_2026-12-31.md + docs/READINESS_PLAN_VS_ACTUAL_AUDIT_2026-12-31.md',
    backendUnit: '57 files passed / 11 integration skipped; 665 passed / 63 skipped (after audit fixes)',
    frontendUnit: '50 files passed; 459 passed',
    scratchIntegration: '11 suites / 63 tests passed (last run Sprint 12)',
  },
});

// --- Config/env keys (names only) and scripts ---
const envExample = read('backend/.env.example');
const envKeys = [...new Set([...envExample.matchAll(/^([A-Z0-9_]+)=/gm)].map((m) => m[1]))].sort();
writeJson('configuration-inventory.json', {
  generatedAt: now,
  backendEnvExampleKeys: envKeys,
  backendScripts: JSON.parse(read('backend/package.json')).scripts,
  frontendScripts: JSON.parse(read('frontend/package.json')).scripts,
  externalIntegrationFiles: {
    kuberAlpha: ['backend/src/modules/strategy-sync/', 'backend/src/modules/kuber-alpha-compat/', 'backend/src/modules/risk-governance/'],
    marketData: ['backend/src/modules/market-data/', 'backend/src/modules/reference-data/'],
    externalSources: ['backend/src/modules/external-source/'],
    aiLlm: ['backend/src/modules/llm/', 'backend/src/modules/ai-strategy/'],
    testingFramework: ['backend/src/modules/strategy-testing/'],
    connectivity: ['backend/src/modules/connectivity/'],
  },
});

// --- Docs index for audit reconciliation ---
const docsFiles = walkFiles(path.join(ROOT, 'docs'), (f) => f.endsWith('.md')).map(rel).sort();
const keyDocs = docsFiles.filter((f) => /AUDIT|ARCHITECTURE|FEATURE|SECURITY|INTEGRATION|TEST_|READINESS|GAP|COMPLETION|DEPENDENCIES|PLAN|MASTER|STAGE2|QUALITY|UNIFIED|RISK|KAVACH|COVERAGE/i.test(path.basename(f)));
writeJson('docs-reconciliation-index.json', {
  generatedAt: now,
  totalMarkdownDocs: docsFiles.length,
  keyAuditRelatedDocCount: keyDocs.length,
  keyDocs,
  allDocsSample: docsFiles.slice(0, 300),
});

console.log(JSON.stringify({
  generatedAt: now,
  out: rel(OUT),
  repository: { branch: repository.gitBranch, head: repository.gitHead, gitStatusCount: repository.gitStatusCount },
  backendModules: backendModules.length,
  apiRoutes: routes.length,
  controllers: controllerFiles.length,
  prismaModels: models.length,
  prismaEnums: enums.length,
  migrations: migrations.length,
  frontendPages: pages.length,
  backendSpecs: backendTests.length,
  frontendTests: frontendTests.length,
  e2eTests: e2eTests.length,
  markdownDocs: docsFiles.length,
  keyAuditDocs: keyDocs.length,
}, null, 2));
