/**
 * Read-only Strategy → Engine dependency map audit.
 *
 * Usage:
 *   npm run audit:dependencies
 *   npm run audit:dependencies -- --strategy-id=<id>
 *   npm run audit:dependencies -- --ids=id1,id2 --live=false
 *   npm run audit:dependencies -- --limit=5
 *
 * Loads saved strategies from PostgreSQL and resolves required engines using
 * the Engine Registry + read-only connectivity probes. Never places orders or
 * changes strategy state.
 */

import * as path from 'path';
import * as dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { EngineConnectivityService } from '../src/modules/engine-registry/engine-connectivity.service';
import { StrategyEngineResolverService } from '../src/modules/engine-registry/strategy-engine-resolver.service';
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
  const prisma = new PrismaClient();
  try {
    const singleId = readArg('strategy-id');
    const idsArg = readArg('ids');
    const limit = Math.min(100, Math.max(1, Number(readArg('limit') ?? 10) || 10));
    const live = (readArg('live') ?? 'true').toLowerCase() !== 'false';

    const resolver = new StrategyEngineResolverService(
      prisma as unknown as ConstructorParameters<typeof StrategyEngineResolverService>[0],
      new EngineConnectivityService(),
      new GaneshMarketDataService(new GaneshClient()),
    );

    let ids: string[];
    if (singleId) ids = [singleId];
    else if (idsArg) ids = idsArg.split(',').map((id) => id.trim()).filter(Boolean);
    else {
      const rows = await prisma.strategy.findMany({
        select: { id: true },
        orderBy: { updatedAt: 'desc' },
        take: limit,
      });
      ids = rows.map((row) => row.id);
    }

    const maps = [];
    for (const id of ids) {
      maps.push(await resolver.evaluateStrategy(id, { live }));
    }
    const summary = maps.map((map) => ({
      strategyId: map.strategyId,
      strategyName: map.strategyName,
      strategyStatus: map.strategyStatus,
      configHash: map.configHash,
      liveCheck: map.liveCheck,
      verdict: map.verdict,
      deployable: map.deployable,
      requiredEngines: map.engines
        .filter((engine) => engine.requirement === 'REQUIRED')
        .map((engine) => ({
          engineId: engine.engineId,
          ready: engine.ready,
          connectivityStatus: engine.connectivityStatus,
          integrationStatus: engine.integrationStatus,
          capabilities: engine.capabilities,
        })),
      optionalEngines: map.engines
        .filter((engine) => engine.requirement === 'OPTIONAL')
        .map((engine) => engine.engineId),
      unresolved: map.unresolved,
      dataValidation: map.dataValidation ?? [],
      blockingReasons: map.blockingReasons,
    }));
    console.log(
      JSON.stringify(
        {
          at: new Date().toISOString(),
          readOnly: true,
          count: maps.length,
          maps: process.argv.includes('--full') ? maps : summary,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
