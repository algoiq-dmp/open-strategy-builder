import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { parseClampedInt } from '../../common/query-params';
import { RouteAReturnService } from './route-a-return.service';

/**
 * Route A return-flow read models + reconciliation trigger (Sprint 5).
 * Read-only feedback only; no trading/order actions.
 */
@ApiTags('route-a')
@Controller('route-a')
@UseGuards(AuthGuard('jwt'))
export class RouteAReturnOpsController {
  constructor(private readonly returns: RouteAReturnService) {}

  @Get('return-events')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List Route A return events (sanitized, no secrets)' })
  list(
    @Query('limit') limit?: string,
    @Query('signalId') signalId?: string,
    @Query('eventType') eventType?: string,
    @Query('processingStatus') processingStatus?: string,
  ) {
    return this.returns.listReturnEvents(
      parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 }),
      { signalId, eventType, processingStatus },
    );
  }

  @Get('return-events/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get one Route A return event by id or eventId' })
  get(@Param('id') id: string) {
    return this.returns.getReturnEvent(id);
  }

  @Post('returns/reconcile')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'reconcile_route_a_returns', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'Reconcile Route A return feedback / emitted signals against Main Kuber Alpha status' })
  reconcile(@Query('limit') limit?: string) {
    return this.returns.reconcileNow(
      parseClampedInt(limit, { name: 'limit', defaultValue: 50, min: 1, max: 200 }),
    );
  }
}
