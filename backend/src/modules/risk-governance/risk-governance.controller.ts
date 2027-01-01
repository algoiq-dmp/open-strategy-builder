import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RiskGovernanceService } from './risk-governance.service';

type AuthUser = { sub: string; role: string; name?: string; email?: string };

function actorFrom(user: AuthUser) {
  return { actorId: user.sub, actorName: user.name || user.email || user.sub, role: user.role || 'viewer' };
}

@ApiTags('risk-governance')
@Controller('risk-governance')
@UseGuards(AuthGuard('jwt'))
export class RiskGovernanceController {
  constructor(private readonly governance: RiskGovernanceService) {}

  @Get('policy')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Master/user risk governance policy bundle + seven-field defaults for a strategy' })
  getPolicy(
    @CurrentUser() user: AuthUser,
    @Query('ownerUserId') ownerUserId?: string,
    @Query('clientId') clientId?: string,
    @Query('strategyId') strategyId?: string,
  ) {
    return this.governance.getPolicyBundle(user.sub, ownerUserId, clientId, strategyId);
  }

  @Post('master-policy/sync')
  @Roles('admin')
  @ApiOperation({ summary: 'Explicitly pull the latest Master Risk Policy from Kuber Alpha' })
  syncMasterPolicy() {
    return this.governance.syncMasterPolicyFromKuberAlpha('explicit-sync');
  }

  @Put('master-policy')
  @Roles('admin')
  @ApiOperation({ summary: 'Publish a new version of the Strategy Factory Master Risk Policy' })
  saveMasterPolicy(@Body() body: Record<string, any>, @CurrentUser() user: AuthUser, @Query('reason') reason?: string) {
    return this.governance.saveMasterPolicy(body, actorFrom(user), reason || String(body?.reason || ''));
  }

  @Post('user-policies')
  @Roles('admin')
  @ApiOperation({ summary: 'Publish a new version of an owner/client risk policy' })
  saveUserPolicy(@Body() body: Record<string, any>, @CurrentUser() user: AuthUser, @Query('reason') reason?: string) {
    return this.governance.saveUserPolicy(body, actorFrom(user), reason || String(body?.reason || ''));
  }

  @Get('strategies/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Seven mandatory fields, GO/NO-GO report, history and Kuber Alpha validation status' })
  getStrategyGovernance(@Param('id') id: string) {
    return this.governance.getStrategyGovernance(id);
  }

  @Put('strategies/:id')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Save the Master Risk Governance configuration for a strategy' })
  saveStrategyGovernance(
    @Param('id') id: string,
    @Body() body: Record<string, any>,
    @CurrentUser() user: AuthUser,
    @Query('reason') reason?: string,
  ) {
    return this.governance.saveStrategyGovernance(id, body, actorFrom(user), reason || String(body?.reason || ''));
  }

  @Post('strategies/:id/validate')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Run the mandatory GO / NO-GO pre-trade go-live validation checklist' })
  validate(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.governance.validateStrategyGovernance(id, actorFrom(user));
  }

  @Post('strategies/:id/approve')
  @Roles('admin', 'risk_approver')
  @ApiOperation({ summary: 'Approve validated risk governance (maker-checker; approver cannot be editor/owner)' })
  approve(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.governance.approveStrategyGovernance(id, actorFrom(user), String(body?.comment || ''));
  }

  @Post('strategies/:id/reject')
  @Roles('admin', 'risk_approver')
  @ApiOperation({ summary: 'Reject strategy risk governance configuration' })
  reject(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.governance.rejectStrategyGovernance(id, actorFrom(user), String(body?.reason || ''));
  }

  @Post('strategies/:id/exception/request')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Request an exception ceiling above standard risk (does not grant approval)' })
  requestException(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.governance.requestException(id, body, actorFrom(user));
  }

  @Post('strategies/:id/exception/decide')
  @Roles('admin', 'risk_approver')
  @ApiOperation({ summary: 'Approve or reject an exception ceiling request (maker-checker)' })
  decideException(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.governance.decideException(id, body, actorFrom(user));
  }

  @Post('strategies/:id/refresh-kuber-alpha')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Pull Kuber Alpha independent validation result (two-way status sync)' })
  refreshKuberAlpha(@Param('id') id: string) {
    return this.governance.refreshKuberAlphaStatus(id);
  }
}
