import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { ENGINE_IDS, buildRegistryOverview, getEngine, listEngines } from './engine-catalog';
import { EngineConnectivityService } from './engine-connectivity.service';
import { StrategyEngineResolverService } from './strategy-engine-resolver.service';

/**
 * Engine Registry API — exposes verified engine metadata, live read-only
 * connectivity probes and strategy→engine dependency resolution. Nothing here
 * places orders or starts strategies.
 */
@ApiTags('engine-registry')
@Controller('engine-registry')
export class EngineRegistryController {
  constructor(
    private readonly connectivity: EngineConnectivityService,
    private readonly resolver: StrategyEngineResolverService,
  ) {}

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Engine registry overview (metadata only, no live probe)' })
  overview() {
    return buildRegistryOverview();
  }

  @Get('engines')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List registered engines with verified capability metadata' })
  engines() {
    return { engines: listEngines(), ids: ENGINE_IDS };
  }

  @Get('engines/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get one registered engine descriptor' })
  engine(@Param('id') id: string) {
    const engine = getEngine(id);
    if (!engine) {
      throw new NotFoundException({
        code: 'ENGINE_NOT_REGISTERED',
        message: `Engine "${id}" is not registered. Known ids: ${ENGINE_IDS.join(', ')}`,
      });
    }
    return engine;
  }

  @Get('connectivity')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({
    summary:
      'Run read-only live connectivity probes (all engines, or ?ids=ganesh,surya). Never returns secrets.',
  })
  async connectivityAll(@Query('ids') ids?: string) {
    const requested = ids
      ? ids
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      : undefined;
    const results = await this.connectivity.checkAll({}, requested);
    const summary = results.reduce<Record<string, number>>((acc, result) => {
      acc[result.status] = (acc[result.status] ?? 0) + 1;
      return acc;
    }, {});
    return {
      checkedAt: new Date().toISOString(),
      readOnly: true,
      summary,
      results,
    };
  }

  @Get('connectivity/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Run a read-only live connectivity probe for one engine' })
  async connectivityOne(@Param('id') id: string) {
    if (!ENGINE_IDS.includes(id as (typeof ENGINE_IDS)[number])) {
      throw new NotFoundException({
        code: 'ENGINE_NOT_REGISTERED',
        message: `Engine "${id}" is not registered. Known ids: ${ENGINE_IDS.join(', ')}`,
      });
    }
    return this.connectivity.check(id as (typeof ENGINE_IDS)[number], {});
  }

  @Get('strategies/:strategyId/dependency-map')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({
    summary:
      'Resolve strategy requirements to engines; ?live=false skips live probes (default live=true, read-only)',
  })
  async dependencyMap(
    @Param('strategyId') strategyId: string,
    @Query('live') live?: string,
  ) {
    const liveCheck =
      live === undefined ? true : !['false', '0', 'no', 'off'].includes(live.toLowerCase());
    return this.resolver.evaluateStrategy(strategyId, { live: liveCheck });
  }
}
