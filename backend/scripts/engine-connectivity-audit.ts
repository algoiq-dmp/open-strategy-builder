/**
 * Read-only engine connectivity audit.
 *
 * Usage:
 *   npm run audit:engines
 *   npm run audit:engines -- --ids=ganesh,surya,kuber-alpha
 *   npm run audit:engines -- --strict
 *
 * Reads configuration from backend/.env and backend/.env.local (same as the
 * API). It never prints credential values, never places orders and never
 * starts a strategy. Exit code is 0 unless --strict is passed, in which case
 * it is 1 when any engine is not READY.
 */

import * as path from 'path';
import * as dotenv from 'dotenv';
import { EngineConnectivityService } from '../src/modules/engine-registry/engine-connectivity.service';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local'), override: true });

function readArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

async function main() {
  const service = new EngineConnectivityService();
  const idsArg = readArg('ids');
  const ids = idsArg
    ? idsArg
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    : undefined;
  const strict = process.argv.includes('--strict');

  const results = await service.checkAll({}, ids);
  const summary = results.reduce<Record<string, number>>((acc, result) => {
    acc[result.status] = (acc[result.status] ?? 0) + 1;
    return acc;
  }, {});

  const output = {
    at: new Date().toISOString(),
    readOnly: true,
    summary,
    results,
  };
  console.log(JSON.stringify(output, null, 2));

  const allReady = results.every((result) => result.status === 'READY');
  return strict && !allReady ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
