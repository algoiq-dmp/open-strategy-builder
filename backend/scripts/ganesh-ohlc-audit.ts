/**
 * Read-only Ganesh OHLC + freshness gate audit.
 *
 * Usage:
 *   npm run audit:ganesh
 *   npm run audit:ganesh -- --token=4 --instrument=IXCM --bucket="1 min"
 *
 * Historical window checks data integrity (sequence/OHLC invariants) and
 * reports STALE freshness honestly. Recent window with requireFresh=true must
 * fail closed with 503 when Ganesh has no fresh candles.
 */

import * as path from 'path';
import * as dotenv from 'dotenv';
import { GaneshClient } from '../src/modules/market-data/ganesh.client';
import { GaneshMarketDataService } from '../src/modules/market-data/market-data.service';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local'), override: true });

function readArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

async function main() {
  const service = new GaneshMarketDataService(new GaneshClient());
  const token = Number(readArg('token') ?? 4);
  const instrument = readArg('instrument') ?? 'IXCM';
  const bucketSize = readArg('bucket') ?? '1 min';

  const output: Record<string, unknown> = {
    at: new Date().toISOString(),
    readOnly: true,
    status: service.status(),
  };

  // Documented historical sample window from the Ganesh audit (17 Apr 2026).
  const histFrom = Date.parse('2026-04-17T03:45:00Z');
  const histTo = Date.parse('2026-04-17T10:00:00Z');
  try {
    const hist = await service.getOhlc({
      token,
      instrument,
      bucketSize,
      from: histFrom,
      to: histTo,
      pageSize: 1000,
      requireFresh: false,
    });
    output.historical = {
      request: hist.request,
      pages: hist.pages,
      candles: hist.candles.length,
      freshness: hist.freshness,
      first: hist.candles[0] ?? null,
      last: hist.candles[hist.candles.length - 1] ?? null,
    };
  } catch (error: any) {
    output.historical = {
      error: {
        status: error?.status ?? null,
        response: typeof error?.getResponse === 'function' ? error.getResponse() : String(error),
      },
    };
  }

  // Recent/live window with the freshness gate enabled (fail closed).
  try {
    const fresh = await service.getOhlc({
      token,
      instrument,
      bucketSize,
      lookbackMinutes: 60,
      pageSize: 500,
      requireFresh: true,
    });
    output.recent = {
      candles: fresh.candles.length,
      freshness: fresh.freshness,
    };
  } catch (error: any) {
    output.recent = {
      gateBlocked: true,
      error: {
        status: error?.status ?? null,
        response: typeof error?.getResponse === 'function' ? error.getResponse() : String(error),
      },
    };
  }

  console.log(JSON.stringify(output, null, 2));
}

main()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
