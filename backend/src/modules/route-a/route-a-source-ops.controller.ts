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
import { RouteASourceIntakeService } from './route-a-source-intake.service';

/**
 * Route A source intake operations (Sprint 4): read-only source-event ledger,
 * manual provider poll and held-event replay. All actions are JWT role-gated
 * and audited; no external execution/order path exists.
 */
@ApiTags('route-a')
@Controller('route-a')
@UseGuards(AuthGuard('jwt'))
export class RouteASourceOpsController {
  constructor(private readonly intake: RouteASourceIntakeService) {}

  @Get('source-events')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List Route A source intake events with HELD/EMITTED reasons' })
  listEvents(
    @Query('limit') limit?: string,
    @Query('sourceId') sourceId?: string,
    @Query('status') status?: string,
  ) {
    return this.intake.listEvents(
      parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 }),
      { sourceId, status },
    );
  }

  @Post('sources/:sourceId/poll')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'poll_route_a_source', entity: 'externalSource' })
  @ApiOperation({ summary: 'Poll one configured external source through its provider adapter (no invented endpoints)' })
  poll(@Param('sourceId') sourceId: string) {
    return this.intake.pollSource(sourceId);
  }

  @Post('sources/poll-all')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'poll_all_route_a_sources', entity: 'externalSource' })
  @ApiOperation({ summary: 'Poll all enabled sources with routeA pollingEnabled=true' })
  pollAll() {
    return this.intake.pollAllSources();
  }

  @Post('source-events/:id/replay')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'replay_route_a_source_event', entity: 'routeASourceEvent' })
  @ApiOperation({ summary: 'Replay a held source event after mapping/template/risk fixes (same eventKey)' })
  replay(@Param('id') id: string) {
    return this.intake.replayEvent(id);
  }
}
