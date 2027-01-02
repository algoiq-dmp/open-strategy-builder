#!/usr/bin/env node
/**
 * Runs every database integration spec (`src/__tests__/*.integration.spec.ts`)
 * serially with the local Vitest binary. Generated at runtime so the script
 * never drifts when new integration suites are added.
 *
 * Requires TEST_DATABASE_URL (or DATABASE_URL) to point at a disposable test database.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const testDir = path.join(root, 'src', '__tests__');
const files = fs
  .readdirSync(testDir)
  .filter((file) => file.endsWith('.integration.spec.ts'))
  .sort()
  .map((file) => path.join('src', '__tests__', file));

if (files.length === 0) {
  console.error('[integration] No *.integration.spec.ts files found.');
  process.exit(1);
}
if (!process.env.TEST_DATABASE_URL && !process.env.DATABASE_URL) {
  console.error('[integration] TEST_DATABASE_URL (or DATABASE_URL) is required for integration tests.');
  process.exit(1);
}

const vitestBin = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
if (!fs.existsSync(vitestBin)) {
  console.error(`[integration] Vitest binary not found at ${vitestBin}`);
  process.exit(1);
}
console.log(`[integration] Running ${files.length} suite(s): ${files.map((f) => path.basename(f)).join(', ')}`);
const result = spawnSync(
  process.execPath,
  [vitestBin, 'run', '--no-file-parallelism', ...files],
  { cwd: root, stdio: 'inherit', env: process.env },
);
process.exit(result.status ?? 1);
