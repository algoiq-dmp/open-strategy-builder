import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
  Body,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RemediateVersionConflictsDto } from './strategy-sync.dto';
import { StrategySyncService } from './strategy-sync.service';
import { parseClampedInt } from '../../common/query-params';

@ApiTags('strategy-sync')
@Controller('strategy-sync')
@UseGuards(AuthGuard('jwt'))
export class StrategySyncController {
  constructor(private readonly sync: StrategySyncService) {}

  @Get('status')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Strategy Factory outbox + Kuber Alpha import-link status (R-11)' })
  getStatus(@Query('limit') limit?: string) {
    return this.sync.listStatus(parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 }));
  }

  @Post('outbox/process')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Run one outbox dispatch pass now' })
  process(@Query('limit') limit?: string) {
    return this.sync.processPending(parseClampedInt(limit, { name: 'limit', defaultValue: 20, min: 1, max: 200 }));
  }

  @Post('outbox/:id/retry')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Reset a FAILED/DEAD_LETTER outbox entry to PENDING' })
  retry(@Param('id') id: string) {
    return this.sync.retryOutbox(id);
  }

  @Post('outbox/enqueue/:strategyId')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Enqueue a canonical definition push for a strategy' })
  enqueue(@Param('strategyId') strategyId: string, @Body() body?: { eventType?: string; exportedBy?: string }) {
    return this.sync.enqueueStrategy(strategyId, body?.eventType || 'STRATEGY_SAVED', body?.exportedBy);
  }

  @Post('remediate/version-conflicts')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Bump patch versions and enqueue sync for STRATEGY_VERSION_CONFLICT dead letters (dry-run by default)' })
  remediateVersionConflicts(
    @Query('apply') apply: string | undefined,
    @Body() body: RemediateVersionConflictsDto,
    @CurrentUser() user?: any,
  ) {
    const applyFlag =
      String(apply ?? '').toLowerCase() === 'true' ||
      String(apply ?? '') === '1' ||
      body?.apply === true;
    return this.sync.remediateVersionConflicts({
      apply: applyFlag,
      strategyIds: Array.isArray(body?.strategyIds) ? body.strategyIds : undefined,
      actorId: user?.sub ?? user?.userId ?? null,
    });
  }

  @Post('reconcile')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Reconcile Strategy Factory links against Kuber Alpha registry (drift report)' })
  reconcile(@Query('limit') limit?: string) {
    return this.sync.reconcileWithKuberAlpha(parseClampedInt(limit, { name: 'limit', defaultValue: 200, min: 1, max: 1000 }));
  }
}
