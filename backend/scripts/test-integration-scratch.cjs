#!/usr/bin/env node
/**
 * One-command scratch-database integration test run.
 *
 * Creates (or recreates) a disposable PostgreSQL database from an admin URL,
 * applies all Prisma migrations from zero, runs every *.integration.spec.ts
 * suite serially, then drops the scratch database in a finally block.
 *
 * Environment:
 *   SCRATCH_ADMIN_DATABASE_URL / ADMIN_DATABASE_URL
 *     default: postgresql://vyuh@127.0.0.1:8032/postgres?schema=public
 *   SCRATCH_DB_NAME
 *     default: kuber_alpha_integration_test
 *   JWT_SECRET (optional; defaults to a local test-only value)
 */
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const dbName = process.env.SCRATCH_DB_NAME || 'kuber_alpha_integration_test';
if (!/^[a-z0-9_]+$/.test(dbName)) {
  console.error(`[scratch] Invalid SCRATCH_DB_NAME "${dbName}" (lowercase letters, digits and underscore only).`);
  process.exit(1);
}
const adminUrl =
  process.env.SCRATCH_ADMIN_DATABASE_URL ||
  process.env.ADMIN_DATABASE_URL ||
  'postgresql://vyuh@127.0.0.1:8032/postgres?schema=public';

function scratchUrlFor(baseAdminUrl, name) {
  const url = new URL(baseAdminUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

const scratchUrl = scratchUrlFor(adminUrl, dbName);
const prismaBin = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
const integrationScript = path.join(root, 'scripts', 'test-integration-all.cjs');
const scratchDbScript = path.join(root, 'scripts', 'scratch-db.cjs');

function run(label, bin, args, env = process.env) {
  console.log(`\n[scratch] ${label}`);
  const result = spawnSync(bin, args, { cwd: root, stdio: 'inherit', env });
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit ${result.status ?? 'unknown'})`);
  }
}

function tryRun(bin, args, env = process.env) {
  spawnSync(bin, args, { cwd: root, stdio: 'ignore', env });
}

let created = false;
try {
  tryRun(process.execPath, [scratchDbScript, 'drop', dbName], {
    ...process.env,
    ADMIN_DATABASE_URL: adminUrl,
  });
  run('create scratch database', process.execPath, [scratchDbScript, 'create', dbName], {
    ...process.env,
    ADMIN_DATABASE_URL: adminUrl,
  });
  created = true;

  const testEnv = {
    ...process.env,
    DATABASE_URL: scratchUrl,
    TEST_DATABASE_URL: scratchUrl,
    JWT_SECRET: process.env.JWT_SECRET || 'scratch-integration-test-secret',
  };

  run('apply migrations from zero', process.execPath, [prismaBin, 'migrate', 'deploy'], testEnv);
  run('run integration specs', process.execPath, [integrationScript], testEnv);
  console.log('\n[scratch] Integration suites passed against scratch database.');
} catch (error) {
  console.error(`\n[scratch] FAILED: ${(error && error.message) || error}`);
  process.exitCode = 1;
} finally {
  if (created) {
    tryRun(process.execPath, [scratchDbScript, 'drop', dbName], {
      ...process.env,
      ADMIN_DATABASE_URL: adminUrl,
    });
    console.log(`[scratch] Dropped scratch database ${dbName}.`);
  }
}
