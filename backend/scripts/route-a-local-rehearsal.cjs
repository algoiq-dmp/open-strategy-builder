#!/usr/bin/env node
/**
 * Route A Sprint 9B - one-command local two-service PAPER-like simulator rehearsal.
 *
 * Creates a disposable scratch PostgreSQL database, applies all Prisma
 * migrations from zero, runs only `route-a-local-simulator.integration.spec.ts`
 * (real SF HTTP app against a local mock Main Kuber Alpha server), then drops
 * the scratch database. Internal simulation only - never touches the running
 * app DB or live/PAPER external services and never closes findings.
 */
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const dbName = process.env.SCRATCH_DB_NAME || 'kuber_alpha_route_a_rehearsal';
if (!/^[a-z0-9_]+$/.test(dbName)) {
  console.error(`[route-a-rehearsal] Invalid SCRATCH_DB_NAME "${dbName}"`);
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
const scratchDbScript = path.join(root, 'scripts', 'scratch-db.cjs');
const vitestBin = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');

function run(label, bin, args, env = process.env) {
  console.log(`\n[route-a-rehearsal] ${label}`);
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
    JWT_SECRET: process.env.JWT_SECRET || 'route-a-local-rehearsal-jwt-secret',
    ROUTE_A_WORKER_DISABLED: 'true',
    NODE_ENV: 'test',
  };

  run('apply migrations from zero', process.execPath, [prismaBin, 'migrate', 'deploy'], testEnv);
  run(
    'run local two-service simulator rehearsal spec',
    process.execPath,
    [vitestBin, 'run', 'src/__tests__/route-a-local-simulator.integration.spec.ts', '--maxWorkers=1', '--testTimeout=300000'],
    testEnv,
  );
  console.log('\n[route-a-rehearsal] Local two-service simulator rehearsal passed (internal simulation only; not PAPER evidence).');
} catch (error) {
  console.error(`\n[route-a-rehearsal] FAILED: ${(error && error.message) || error}`);
  process.exitCode = 1;
} finally {
  if (created) {
    tryRun(process.execPath, [scratchDbScript, 'drop', dbName], {
      ...process.env,
      ADMIN_DATABASE_URL: adminUrl,
    });
    console.log(`[route-a-rehearsal] Dropped scratch database ${dbName}.`);
  }
}
