import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StrategyTestingService, type ActorInfo } from './strategy-testing.service';
import { parseClampedInt, parseOptionalDateQuery } from '../../common/query-params';
import { contentDispositionAttachment } from '../../common/http-filename';
import {
  ApprovalActionDto,
  CreateBugDto,
  EmergencyStopDto,
  MorningChecksDto,
  ResolveBugDto,
  RunAllStrategiesDto,
  RunStrategyTestsDto,
  UpdateSafetyConfigDto,
} from './dto/strategy-testing.dto';

function actorFrom(user: any): ActorInfo {
  return { userId: user?.sub ?? null, email: user?.email ?? null, role: user?.role ?? null, name: user?.name ?? null };
}

@ApiTags('strategy-testing')
@Controller('strategy-testing')
export class StrategyTestingController {
  constructor(private readonly service: StrategyTestingService) {}

  // ---- Master Control ----
  @UseGuards(AuthGuard('jwt'))
  @Get('overview')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Strategy Quality & Safety Master Control overview (all strategies, health, releases, bugs, reports, loop detection)' })
  overview() {
    return this.service.getOverview();
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('master-control/overview')
  @Roles('admin', 'trader', 'analyst')
  masterOverview() {
    return this.service.getOverview();
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('test-all')
  @HttpCode(200)
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Run complete test suite for all/selected strategies with bounded concurrency' })
  runAll(@Body() dto: RunAllStrategiesDto, @CurrentUser() user: any) {
    const actor = actorFrom(user);
    return this.service.runAllStrategies({
      strategyIds: dto.strategyIds,
      concurrency: dto.concurrency,
      trigger: (dto.trigger as any) ?? 'TEST_ALL_STRATEGIES',
      userId: actor.userId,
      actorEmail: actor.email,
    });
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('master-control/test-all')
  @HttpCode(200)
  @Roles('admin', 'trader')
  runAllMaster(@Body() dto: RunAllStrategiesDto, @CurrentUser() user: any) {
    return this.runAll(dto, user);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('morning-checks')
  @HttpCode(200)
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Run the 20-item daily morning health check for all/selected strategies' })
  async runMorningChecks(@Body() dto: MorningChecksDto, @CurrentUser() user: any) {
    const actor = actorFrom(user);
    const ids = dto.strategyIds?.length ? dto.strategyIds : (await this.service.getOverview()).strategies.map((s) => s.strategyId);
    const results: any[] = [];
    for (const id of ids) {
      try {
        results.push({ strategyId: id, ok: true, check: await this.service.runMorningCheck(id, { userId: actor.userId ?? null }) });
      } catch (err: any) {
        results.push({ strategyId: id, ok: false, error: err?.message ?? String(err) });
      }
    }
    return { total: ids.length, passed: results.filter((r) => r.ok && r.check.status === 'PASSED').length, failed: results.filter((r) => !r.ok || r.check?.status === 'FAILED').length, results };
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('master-control/morning-checks')
  @HttpCode(200)
  @Roles('admin', 'trader')
  runMorningChecksMaster(@Body() dto: MorningChecksDto, @CurrentUser() user: any) {
    return this.runMorningChecks(dto, user);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('master-control/emergency-stop')
  @HttpCode(200)
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Emergency stop: freeze affected strategies and set release status BLOCKED' })
  emergencyStopAll(@Body() dto: EmergencyStopDto, @CurrentUser() user: any) {
    return this.service.emergencyStopAll(dto.strategyIds, dto.reason || 'EMERGENCY_STOP', actorFrom(user));
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('master-control/bugs')
  @Roles('admin', 'trader', 'analyst')
  bugsMaster(@Query('status') status?: string) {
    return this.service.listBugs(undefined, status);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('master-control/reports')
  @Roles('admin', 'trader', 'analyst')
  async reportsMaster() {
    return (await this.service.getOverview()).masterControl.reports;
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('master-control/loop-detection')
  @Roles('admin', 'trader', 'analyst')
  async loopDetection() {
    return (await this.service.getOverview()).masterControl.loopAnomalies;
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('master-control/approvals')
  @Roles('admin', 'trader', 'analyst')
  async approvalsMaster() {
    return (await this.service.getOverview()).masterControl.approvals;
  }

  // ---- Per strategy ----
  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Per-strategy Strategy Testing Dashboard' })
  dashboard(@Param('id') id: string) {
    return this.service.getStrategyDashboard(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id/release-gate')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Check whether a strategy is allowed to move to PAPER / LIVE / activation (fail-closed release gate)' })
  releaseGate(@Param('id') id: string, @Query('target') target?: string) {
    return this.service.getReleaseGate(id, target || 'LIVE');
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id/safety-config')
  @Roles('admin', 'trader', 'analyst')
  getSafety(@Param('id') id: string) {
    return this.service.getSafetyConfig(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Put('strategies/:id/safety-config')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Update individual strategy safety configuration (triggers safety regression)' })
  updateSafety(@Param('id') id: string, @Body() dto: UpdateSafetyConfigDto, @CurrentUser() user: any) {
    return this.service.updateSafetyConfig(id, dto as any, actorFrom(user));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/test-all')
  @HttpCode(200)
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'One-click Test All for one strategy (all six stages + reports)' })
  testAll(@Param('id') id: string, @CurrentUser() user: any) {
    const actor = actorFrom(user);
    return this.service.runStrategyTests(id, { scope: 'ALL', trigger: 'ONE_CLICK_TEST_ALL', userId: actor.userId, actorEmail: actor.email });
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/test')
  @HttpCode(200)
  @Roles('admin', 'trader')
  runTests(@Param('id') id: string, @Body() dto: RunStrategyTestsDto, @CurrentUser() user: any) {
    const actor = actorFrom(user);
    const scope = (dto.scope as any) ?? 'ALL';
    return this.service.runStrategyTests(id, {
      scope,
      trigger: (dto.trigger as any) ?? (scope === 'ALL' ? 'MANUAL' : 'CHANGE_REGRESSION'),
      affectedModules: scope === 'AFFECTED' ? ['CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION'] : undefined,
      userId: actor.userId,
      actorEmail: actor.email,
    });
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/regression')
  @HttpCode(200)
  @Roles('admin', 'trader')
  regression(@Param('id') id: string, @CurrentUser() user: any) {
    const actor = actorFrom(user);
    return this.service.runStrategyTests(id, {
      scope: 'AFFECTED',
      trigger: 'CHANGE_REGRESSION',
      affectedModules: ['CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION'],
      userId: actor.userId,
      actorEmail: actor.email,
    });
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id/runs')
  @Roles('admin', 'trader', 'analyst')
  runs(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.service.listRuns(id, parseClampedInt(limit, { name: 'limit', defaultValue: 20, min: 1, max: 100 }));
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('runs/:runId')
  @Roles('admin', 'trader', 'analyst')
  runDetail(@Param('runId') runId: string) {
    return this.service.getRunDetail(runId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/morning-check')
  @HttpCode(200)
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Run the automated 20-item morning health check for this strategy' })
  morningCheck(@Param('id') id: string, @CurrentUser() user: any) {
    const actor = actorFrom(user);
    return this.service.runMorningCheck(id, { userId: actor.userId ?? null });
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id/morning-checks')
  @Roles('admin', 'trader', 'analyst')
  morningChecks(@Param('id') id: string, @Query('date') date?: string) {
    return this.service.getDailyChecks(id, parseOptionalDateQuery(date, 'date'));
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id/reports')
  @Roles('admin', 'trader', 'analyst')
  reports(@Param('id') id: string) {
    return this.service.listReports(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/reports')
  @HttpCode(200)
  @Roles('admin', 'trader')
  regenerateReports(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.generateReportsForStrategy(id, undefined, actorFrom(user));
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('reports/:reportId/download')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Download an immutable PDF/Markdown testing report from the strategy report repository' })
  async downloadReport(@Param('reportId') reportId: string, @Res({ passthrough: true }) res: any): Promise<StreamableFile> {
    const { report, buffer } = await this.service.getReportFile(reportId);
    const mime = report.format === 'PDF' ? 'application/pdf' : report.format === 'MD' ? 'text/markdown; charset=utf-8' : 'application/json';
    res.set({
      'Content-Type': mime,
      'Content-Disposition': contentDispositionAttachment(report.fileName, `report-${report.id}`),
      'Content-Length': String(buffer.length),
    });
    return new StreamableFile(buffer);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('strategies/:id/bugs')
  @Roles('admin', 'trader', 'analyst')
  bugs(@Param('id') id: string, @Query('status') status?: string) {
    return this.service.listBugs(id, status);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/bugs')
  @Roles('admin', 'trader')
  createBug(@Param('id') id: string, @Body() dto: CreateBugDto, @CurrentUser() user: any) {
    return this.service.createBug(id, dto, actorFrom(user));
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch('bugs/:bugId/resolve')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Resolve bug only after successful retest + regression (fails with 409 if retest fails)' })
  resolveBug(@Param('bugId') bugId: string, @Body() dto: ResolveBugDto, @CurrentUser() user: any) {
    return this.service.resolveBug(bugId, dto.resolutionNotes, actorFrom(user));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/approval')
  @HttpCode(200)
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Developer sign-off / independent QA approval / PAPER APPROVED / LIVE APPROVED / revoke' })
  approval(@Param('id') id: string, @Body() dto: ApprovalActionDto, @CurrentUser() user: any) {
    return this.service.approvalAction(id, dto.action, actorFrom(user), dto.notes);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/emergency-stop')
  @HttpCode(200)
  @Roles('admin', 'trader')
  emergencyStop(@Param('id') id: string, @Body() dto: EmergencyStopDto, @CurrentUser() user: any) {
    return this.service.emergencyStop(id, dto.reason || 'EMERGENCY_STOP', actorFrom(user));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('strategies/:id/emergency-reset')
  @HttpCode(200)
  @Roles('admin', 'trader')
  emergencyReset(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.emergencyReset(id, actorFrom(user));
  }
}
