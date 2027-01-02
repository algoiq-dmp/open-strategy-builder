import {
  Body,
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
import {
  RouteASignalProducerService,
  type RouteAProducerInput,
  type RouteATestSourceInput,
} from './route-a-signal-producer.service';
import { RouteASignalDispatchService } from './route-a-signal-dispatch.service';

/**
 * Route A signal producer/outbox operations (Sprint 2).
 *
 * Persists validated signal requests for Main Kuber Alpha; no network send and
 * no execution/trading side effect exists in this controller. Delivery and
 * status reconciliation are Sprint 3+ work behind their own flags.
 */
@ApiTags('route-a')
@Controller('route-a')
@UseGuards(AuthGuard('jwt'))
export class RouteASignalController {
  constructor(
    private readonly producer: RouteASignalProducerService,
    private readonly dispatch: RouteASignalDispatchService,
  ) {}

  @Get('signals')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List persisted Route A signal outbox rows (read-only feedback/status)' })
  listSignals(
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('strategyId') strategyId?: string,
  ) {
    return this.producer.listSignals(
      parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 }),
      { status, strategyId },
    );
  }

  @Get('signals/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get one Route A signal outbox row by id or signalId' })
  getSignal(@Param('id') id: string) {
    return this.producer.getSignal(id);
  }

  @Post('signals/enqueue')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'enqueue_route_a_signal', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'Validate eligibility and persist a Route A signal request in the outbox (no send)' })
  enqueue(@Body() body: Record<string, any>) {
    // Reviewed raw body: the strict Route A signal contract/service validates
    // fields and returns coded 400/409 errors (see dto-contract RAW_BODY_ROUTES).
    return this.producer.enqueueFromSource(body as unknown as RouteAProducerInput);
  }

  @Post('test-source/events')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'route_a_test_source_signal', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'PAPER-only labelled test source event producing a Route A signal request (not a real connector)' })
  testSource(@Body() body: Record<string, any>) {
    // Reviewed raw body: strict service/contract validation returns coded 400/409.
    return this.producer.enqueueTestSource(body as unknown as RouteATestSourceInput);
  }

  @Post('signals/process')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'process_route_a_signals', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'Run one Route A signal dispatch/status-query pass now (signed calls to Main Kuber Alpha only)' })
  process(@Query('limit') limit?: string) {
    return this.dispatch.processPending(
      parseClampedInt(limit, { name: 'limit', defaultValue: 20, min: 1, max: 200 }),
    );
  }

  @Post('signals/:id/retry')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'retry_route_a_signal', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'Reset a Route A signal outbox row for retry with the same signalId/idempotencyKey' })
  retry(@Param('id') id: string) {
    return this.dispatch.retrySignal(id);
  }

  @Post('signals/reconcile')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'reconcile_route_a_signals', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'Query Main Kuber Alpha status for emitted Route A signals and flag mismatches' })
  reconcileSignals(@Query('limit') limit?: string) {
    return this.dispatch.reconcileSignals(
      parseClampedInt(limit, { name: 'limit', defaultValue: 50, min: 1, max: 200 }),
    );
  }

  @Post('signals/:id/reconcile')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'reconcile_route_a_signal', entity: 'routeASignalOutbox' })
  @ApiOperation({ summary: 'Query Main Kuber Alpha status for one Route A signal' })
  reconcileSignal(@Param('id') id: string) {
    return this.dispatch.reconcileSignal(id);
  }
}
