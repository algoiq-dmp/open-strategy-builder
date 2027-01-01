import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Query, UseGuards, HttpCode } from '@nestjs/common';
import { ParseArrayPipe } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { StrategiesService } from './strategies.service';
import { CanonicalStrategyExporter } from './canonical-strategy.exporter';
import { CreateStrategyDto, UpdateStrategyDto, CreateLegDto, UpdateLegDto, UpdateStatusDto, ValidateAdjustmentPlanDto } from './dto/strategy.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RiskGovernanceService } from '../risk-governance/risk-governance.service';
import { parseClampedInt } from '../../common/query-params';

@ApiTags('strategies')
@Controller('strategies')
export class StrategiesController {
  constructor(
    private readonly service: StrategiesService,
    private readonly canonicalExporter: CanonicalStrategyExporter,
    private readonly riskGovernance: RiskGovernanceService,
  ) {}

  // ---- Family Templates (public) ----

  @Public()
  @Get('families')
  @ApiOperation({ summary: 'List all strategy family templates' })
  getFamilies() {
    return this.service.getFamilies();
  }

  @Public()
  @Get('families/:family/defaults')
  @ApiOperation({ summary: 'Get default configuration for a strategy family' })
  getFamilyDefaults(@Param('family') family: string) {
    return this.service.getFamilyDefaults(family);
  }

  // ---- Strategy CRUD ----

  @UseGuards(AuthGuard('jwt'))
  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List all strategies' })
  findAll(@Query() params: { status?: string; search?: string; market?: string; page?: string; limit?: string }) {
    return this.service.findAll(params);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('stats')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get strategy counts for the dashboard' })
  getStats() {
    return this.service.getStats();
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('activity')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get recent strategy activity' })
  getActivity(@Query('limit') limit?: string) {
    return this.service.getActivity(parseClampedInt(limit, { name: 'limit', defaultValue: 10, min: 1, max: 100 }));
  }

  @UseGuards(AuthGuard('jwt'))
  @Get(':id/canonical')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Export the canonical Strategy Definition v1.0 envelope' })
  exportCanonical(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.canonicalExporter.export(id, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':id/adjustment-plan/validate')
  @HttpCode(200)
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Validate a Kavach adjustmentPlan against the strategy riskPolicy' })
  validateAdjustmentPlan(@Param('id') id: string, @Body() dto: ValidateAdjustmentPlanDto) {
    return this.service.validateAdjustmentPlanForStrategy(id, dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get(':id/kavach-adjustment-status')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Proxy Kuber Alpha Kavach adjustment status for this strategy' })
  getKavachAdjustmentStatus(@Param('id') id: string) {
    return this.service.getKavachAdjustmentStatus(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get(':id/kavach-monitoring-health')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Proxy Kavach monitoring health and TalkDelta portfolio mapping for this strategy' })
  getKavachMonitoringHealth(@Param('id') id: string) {
    return this.service.getKavachMonitoringHealth(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get(':id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get a strategy by ID' })
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post()
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'strategy' })
  @ApiOperation({ summary: 'Create a new strategy' })
  create(@Body() dto: CreateStrategyDto, @CurrentUser('sub') userId?: string) {
    return this.service.create({ ...dto, ownerId: userId });
  }

  @UseGuards(AuthGuard('jwt'))
  @Put(':id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update', entity: 'strategy' })
  @ApiOperation({ summary: 'Update a strategy' })
  update(@Param('id') id: string, @Body() dto: UpdateStrategyDto, @CurrentUser('sub') userId?: string) {
    return this.service.update(id, dto, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader')
  @Delete(':id')
  @AuditLog({ action: 'delete', entity: 'strategy' })
  @ApiOperation({ summary: 'Delete a strategy' })
  remove(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.service.remove(id, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':id/duplicate')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'duplicate', entity: 'strategy' })
  @ApiOperation({ summary: 'Duplicate an existing strategy' })
  duplicate(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.service.duplicate(id, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch(':id/status')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update_status', entity: 'strategy' })
  @ApiOperation({ summary: 'Update the status of a strategy' })
  async updateStatus(@Param('id') id: string, @Body() dto: UpdateStatusDto, @CurrentUser('sub') userId?: string) {
    // Master Risk Governance: READY / ACTIVE is a publication boundary. A strategy
    // cannot be marked live-trading-ready without a complete, valid, approved seven-field contract.
    if (['READY', 'ACTIVE'].includes(String(dto.status).toUpperCase())) {
      await this.riskGovernance.assertPublishable(id);
    }
    return this.service.updateStatus(id, dto.status, userId);
  }

  // ---- Leg CRUD ----

  @UseGuards(AuthGuard('jwt'))
  @Get(':id/legs')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List all legs of a strategy' })
  findAllLegs(@Param('id') strategyId: string) {
    return this.service.findAllLegs(strategyId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':id/legs')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create_leg', entity: 'leg' })
  @ApiOperation({ summary: 'Create a leg for a strategy' })
  createLeg(@Param('id') strategyId: string, @Body() dto: CreateLegDto, @CurrentUser('sub') userId?: string) {
    return this.service.createLeg(strategyId, dto, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Put(':id/legs/:legId')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update_leg', entity: 'leg' })
  @ApiOperation({ summary: 'Update a strategy leg' })
  updateLeg(@Param('id') strategyId: string, @Param('legId') legId: string, @Body() dto: UpdateLegDto, @CurrentUser('sub') userId?: string) {
    return this.service.updateLeg(strategyId, legId, dto, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete(':id/legs/:legId')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'delete_leg', entity: 'leg' })
  @ApiOperation({ summary: 'Delete a strategy leg' })
  removeLeg(@Param('id') strategyId: string, @Param('legId') legId: string, @CurrentUser('sub') userId?: string) {
    return this.service.removeLeg(strategyId, legId, userId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Put(':id/legs')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'replace_legs', entity: 'strategy' })
  @ApiOperation({ summary: 'Replace all legs of a strategy' })
  replaceAllLegs(@Param('id') strategyId: string, @Body(new ParseArrayPipe({ items: CreateLegDto })) legs: CreateLegDto[], @CurrentUser('sub') userId?: string) {
    return this.service.replaceAllLegs(strategyId, legs, userId);
  }
}
