import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { parseClampedInt } from '../../common/query-params';
import {
  EnqueueCanonicalPushDto,
  UpsertRouteAMappingDto,
} from './route-a.dto';
import { RouteACanonicalPushService } from './route-a-canonical-push.service';
import { RouteADashboardService } from './route-a-dashboard.service';
import { buildRouteAHealthReport } from './route-a.config';

/**
 * Route A (Sprint 1) - canonical strategy push operations and read-only status.
 *
 * Stage 2 boundary preserved: this controller never activates/deploys a strategy,
 * never places orders and never calls Vega/Middleware directly. It publishes
 * approved strategy definitions only to Main Kuber Alpha's existing S6 push API.
 */
@ApiTags('route-a')
@Controller('route-a')
@UseGuards(AuthGuard('jwt'))
export class RouteAController {
  constructor(
    private readonly push: RouteACanonicalPushService,
    private readonly dashboard: RouteADashboardService,
  ) {}

  @Get('dashboard')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Read-only Route A operational lifecycle dashboard (strategy/deployment/callback/reconciliation/source/connectivity metrics + blocker reasons)' })
  operationalDashboard() {
    return this.dashboard.getDashboard();
  }

  @Get('status')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Route A canonical push flags, mappings, outbox and summary (no secrets)' })
  status(@Query('limit') limit?: string) {
    return this.push.getStatus(parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 }));
  }

  @Get('health')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Route A configuration readiness/health report (no secrets)' })
  health() {
    return buildRouteAHealthReport(process.env);
  }

  @Get('mappings')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List Route A strategy mappings (externalStrategyId, ownerSubLogin, canonicalStrategyId)' })
  mappings(@Query('limit') limit?: string) {
    return this.push.listMappings(parseClampedInt(limit, { name: 'limit', defaultValue: 200, min: 1, max: 1000 }));
  }

  @Put('strategies/:strategyId/mapping')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'upsert_route_a_mapping', entity: 'routeAStrategyMapping' })
  @ApiOperation({ summary: 'Set the explicit ownerSubLogin/sourceId mapping used for Route A S6 push' })
  upsertMapping(
    @Param('strategyId') strategyId: string,
    @Body() dto: UpsertRouteAMappingDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.push.upsertMapping(strategyId, dto, userId);
  }

  @Get('canonical-push/status')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Canonical push status (same read model as /route-a/status)' })
  canonicalStatus(@Query('limit') limit?: string) {
    return this.push.getStatus(parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 }));
  }

  @Post('canonical-push/strategies/:strategyId/enqueue')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'enqueue_route_a_canonical_push', entity: 'routeACanonicalPushOutbox' })
  @ApiOperation({ summary: 'Enqueue an approved+mapped strategy definition for S6 canonical push' })
  enqueue(
    @Param('strategyId') strategyId: string,
    @Body() dto: EnqueueCanonicalPushDto,
  ) {
    return this.push.enqueueStrategy(strategyId, {
      notes: dto?.notes ?? null,
      exportedBy: dto?.exportedBy ?? null,
    });
  }

  @Post('canonical-push/process')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'process_route_a_canonical_push', entity: 'routeACanonicalPushOutbox' })
  @ApiOperation({ summary: 'Run one Route A canonical push outbox dispatch pass now' })
  process(@Query('limit') limit?: string) {
    return this.push.processPending(parseClampedInt(limit, { name: 'limit', defaultValue: 20, min: 1, max: 200 }));
  }

  @Post('canonical-push/:outboxId/retry')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'retry_route_a_canonical_push', entity: 'routeACanonicalPushOutbox' })
  @ApiOperation({ summary: 'Reset a failed/rejected Route A canonical push row for manual retry' })
  retry(@Param('outboxId') outboxId: string) {
    return this.push.retryOutbox(outboxId);
  }

  @Post('canonical-push/strategies/:strategyId/refresh-status')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'refresh_route_a_canonical_status', entity: 'routeAStrategyMapping' })
  @ApiOperation({ summary: 'Refresh canonical STR- status from Kuber Alpha S6 status endpoint' })
  refreshStatus(@Param('strategyId') strategyId: string) {
    return this.push.refreshStatus(strategyId);
  }

  @Post('canonical-push/reconcile')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'reconcile_route_a_canonical_statuses', entity: 'routeAStrategyMapping' })
  @ApiOperation({ summary: 'Refresh status for mapped strategies against Kuber Alpha S6' })
  reconcile(@Query('limit') limit?: string) {
    return this.push.reconcileCanonicalStatuses(
      parseClampedInt(limit, { name: 'limit', defaultValue: 50, min: 1, max: 200 }),
    );
  }

  @Get('canonical-push/remote-health')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Signed read-only S6 health check against Main Kuber Alpha' })
  remoteHealth() {
    return this.push.checkRemoteHealth();
  }
}
