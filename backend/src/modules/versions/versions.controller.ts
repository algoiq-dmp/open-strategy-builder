import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { VersionsService } from './versions.service';
import { CreateVersionDto } from './dto/versions.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('versions')
@Controller('versions')
@UseGuards(AuthGuard('jwt'))
export class VersionsController {
  constructor(private readonly service: VersionsService) {}

  @Get(':strategyId')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get version history for a strategy' })
  findVersions(@Param('strategyId') strategyId: string) {
    return this.service.findVersions(strategyId);
  }

  @Post(':strategyId')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'version' })
  @ApiOperation({ summary: 'Create a new version of a strategy' })
  createVersion(
    @Param('strategyId') strategyId: string,
    @Body() dto: CreateVersionDto,
    @CurrentUser() user?: { sub?: string; role?: string },
  ) {
    return this.service.createVersion(strategyId, dto.changes, user?.sub || 'system', user);
  }

  @Post('rollback/:strategyId/:versionId')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'rollback', entity: 'version' })
  @ApiOperation({ summary: 'Rollback a strategy to a previous version' })
  rollback(
    @Param('strategyId') strategyId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() user?: { sub?: string; role?: string },
  ) {
    return this.service.rollback(strategyId, versionId, user?.sub || 'system', user);
  }
}
