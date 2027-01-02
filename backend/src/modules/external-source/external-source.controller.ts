import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  BindMappingDto,
  CreateExternalSourceDto,
  RotateCredentialsDto,
  SetSourceEnabledDto,
  UpdateExternalSourceDto,
  UpdateExternalSourceRouteABindingDto,
} from './dto/external-source.dto';
import { ExternalMappingService } from './external-mapping.service';
import { ExternalSourceService } from './external-source.service';

/**
 * External source CONFIGURATION endpoints (Strategy Factory scope).
 *
 * Strategy Factory configures provider connections, discovers their strategy
 * catalog and maps provider strategies to reusable rule templates. Runtime
 * signal ingestion, strategy instances and execution were retired from
 * Strategy Factory (Stage 2) — Kuber Alpha owns signal gateway, instances and
 * all trading activity.
 *
 * Authorization: reads are open to analysts, configuration writes require
 * trader or admin, and deleting a connection requires admin.
 */

@ApiTags('external-sources')
@Controller('external-sources')
export class ExternalSourcesController {
  constructor(
    private readonly sources: ExternalSourceService,
    private readonly mappings: ExternalMappingService,
  ) {}

  // ---- Connection configuration ----

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List configured external sources (credentials never returned)' })
  list() {
    return this.sources.list();
  }

  @Post()
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'externalSource' })
  @ApiOperation({ summary: 'Register an external source; credentials are sealed by the vault' })
  create(@Body() dto: CreateExternalSourceDto, @CurrentUser('sub') userId?: string) {
    return this.sources.create(dto, userId);
  }

  @Get(':id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get one external source (credential status only)' })
  findOne(@Param('id') id: string) {
    return this.sources.findOne(id);
  }

  @Patch(':id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update', entity: 'externalSource' })
  @ApiOperation({ summary: 'Update connection metadata or non-secret settings' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateExternalSourceDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.sources.update(id, dto, userId);
  }

  @Delete(':id')
  @Roles('admin')
  @AuditLog({ action: 'delete', entity: 'externalSource' })
  @ApiOperation({ summary: 'Delete a source that has no signal or instance history' })
  remove(@Param('id') id: string) {
    return this.sources.remove(id);
  }

  @Post(':id/credentials')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'rotate_credentials', entity: 'externalSource' })
  @ApiOperation({ summary: 'Replace the stored credentials (rotation)' })
  rotate(
    @Param('id') id: string,
    @Body() dto: RotateCredentialsDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.sources.rotateCredentials(id, dto.credentials, userId);
  }

  @Post(':id/enable')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'enable', entity: 'externalSource' })
  @ApiOperation({ summary: 'Enable a source' })
  enable(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.sources.setEnabled(id, true, userId);
  }

  @Post(':id/disable')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'disable', entity: 'externalSource' })
  @ApiOperation({ summary: 'Disable a source configuration' })
  disable(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.sources.setEnabled(id, false, userId);
  }

  @Post(':id/enabled')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'set_enabled', entity: 'externalSource' })
  @ApiOperation({ summary: 'Set the enabled flag explicitly' })
  setEnabled(
    @Param('id') id: string,
    @Body() dto: SetSourceEnabledDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.sources.setEnabled(id, dto.enabled, userId);
  }

  // ---- Connection test and catalog sync ----

  @Post(':id/test-connection')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Test the connection against the configured health endpoint' })
  testConnection(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.sources.testConnection(id, userId);
  }

  // ---- Route A (Sprint 4): non-secret source binding ----

  @Get(':id/route-a')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get the resolved Route A source binding (no secrets)' })
  getRouteABinding(@Param('id') id: string) {
    return this.sources.getRouteABinding(id);
  }

  @Put(':id/route-a')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update_route_a_binding', entity: 'externalSource' })
  @ApiOperation({ summary: 'Configure the Route A source binding (sourceId/sourceType/owner/allowlist/execution defaults)' })
  updateRouteABinding(
    @Param('id') id: string,
    @Body() dto: UpdateExternalSourceRouteABindingDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.sources.updateRouteABinding(id, dto, userId);
  }

  @Post(':id/sync')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'sync_catalog', entity: 'externalSource' })
  @ApiOperation({ summary: 'Discover the provider strategy catalog' })
  sync(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.sources.syncCatalog(id, userId);
  }

  @Get(':id/catalog')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List discovered external strategies and whether each is mapped' })
  catalog(@Param('id') id: string, @Query('onlyTradable') onlyTradable?: string) {
    return this.sources.getCatalog(id, onlyTradable === 'true' || onlyTradable === '1');
  }

  // ---- Mapping: external strategy → reusable rule template ----

  @Get(':id/mappings')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List the source+strategy → rule template mappings' })
  listMappings(@Param('id') id: string) {
    return this.mappings.list(id);
  }

  @Post(':id/mappings')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'bind_mapping', entity: 'externalStrategyMapping' })
  @ApiOperation({ summary: 'Bind an external strategy to a rule template (configure once)' })
  bind(
    @Param('id') sourceId: string,
    @Body() dto: BindMappingDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.mappings.bind({
      sourceId,
      externalStrategyId: dto.externalStrategyId,
      ruleTemplateId: dto.ruleTemplateId,
      mappedById: userId ?? null,
    });
  }

  @Delete(':id/mappings/:mappingId')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'unbind_mapping', entity: 'externalStrategyMapping' })
  @ApiOperation({ summary: 'Deactivate a mapping (history is preserved)' })
  unbind(@Param('id') sourceId: string, @Param('mappingId') mappingId: string) {
    return this.mappings.deactivate(mappingId, sourceId);
  }
}
