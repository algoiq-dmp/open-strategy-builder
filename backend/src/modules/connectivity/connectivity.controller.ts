import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, RawBodyRequest, Req, Res, UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { parseClampedInt } from '../../common/query-params';
import { contentDispositionAttachment } from '../../common/http-filename';
import { ConnectivityDocumentationService } from './connectivity-documentation.service';
import { ConnectivityService } from './connectivity.service';
import { CONNECTIVITY_HEADERS, CONNECTIVITY_PATHS } from './connectivity.types';
import {
  buildScreenerCanonical,
  engineHeadersFromRequest,
  headerValue,
  isValidSignatureFormat,
  newNonce,
  screenerHeadersFromRequest,
  sha256Hex,
  signCanonical,
  unixSeconds,
} from './connectivity-crypto';

type AuthUser = { sub: string; role: string; email?: string; name?: string };

function actorFrom(user: AuthUser) {
  return { id: user.sub, role: user.role, email: user.email, name: user.name };
}

@ApiTags('connectivity')
@Controller('connectivity')
export class ConnectivityController {
  constructor(
    private readonly connectivity: ConnectivityService,
    private readonly docs: ConnectivityDocumentationService,
  ) {}

  // ============================================================ overview / catalog / identities

  @Get('overview')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Central Algo IQ connectivity monitoring dashboard snapshot with filters' })
  overview(@Query() query: Record<string, string>) {
    return this.connectivity.getOverview(query || {});
  }

  @Get('catalog')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Algo IQ connectivity component catalog + protocol constants' })
  catalog() {
    return this.connectivity.getCatalog();
  }

  @Get('audit')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Central connectivity audit trail' })
  audit(@Query('limit') limit?: string) {
    return { entries: this.connectivity.recentAudit(parseClampedInt(limit, { name: 'limit', defaultValue: 300, min: 1, max: 2000 })) };
  }

  @Get('identities')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Central identity registry for engines, applications, integrations, agents' })
  identities(@Query('kind') kind?: string, @Query('active') active?: string) {
    return { identities: this.connectivity.listIdentities({ kind, active }) };
  }

  @Post('identities')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_identity_save', entity: 'connectivityIdentity' })
  @ApiOperation({ summary: 'Register or update a connectivity identity (admin)' })
  saveIdentity(@Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.createOrUpdateIdentity(body || {}, actorFrom(user));
  }

  // ============================================================ API key management

  @Get('keys')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List masked API keys (secret is never returned)' })
  keys(@Query('identityId') identityId?: string, @Query('engineId') engineId?: string) {
    return { keys: this.connectivity.listKeys(identityId || engineId) };
  }

  @Post('keys')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_key_create', entity: 'connectivityKey' })
  @ApiOperation({ summary: 'Generate an API key (secret returned once only)' })
  createKey(@Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    const identityId = String(body?.identityId || body?.engineId || '').trim();
    if (!identityId) throw new BadRequestException({ code: 'IDENTITY_ID_REQUIRED', message: 'identityId or engineId is required.' });
    return this.connectivity.createEngineKey(identityId, body || {}, actorFrom(user));
  }

  @Post('keys/:keyId/rotate')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_key_rotate', entity: 'connectivityKey' })
  rotateKey(@Param('keyId') keyId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.rotateKey(keyId, body || {}, actorFrom(user));
  }

  @Post('keys/:keyId/revoke')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  @AuditLog({ action: 'connectivity_key_revoke', entity: 'connectivityKey' })
  revokeKey(@Param('keyId') keyId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.revokeKey(keyId, body || {}, actorFrom(user));
  }

  @Post('keys/:keyId/disable')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  disableKey(@Param('keyId') keyId: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.disableKey(keyId, actorFrom(user));
  }

  @Post('keys/:keyId/enable')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  enableKey(@Param('keyId') keyId: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.enableKey(keyId, actorFrom(user));
  }

  @Post('keys/:keyId/test')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  testKey(@Param('keyId') keyId: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.testKey(keyId, actorFrom(user));
  }

  @Get('keys/:keyId/usage')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  keyUsage(@Param('keyId') keyId: string) {
    return this.connectivity.keyUsage(keyId);
  }

  // ============================================================ Screener Master API keys & N strategies

  @Get('screeners')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  listScreeners() {
    return { screeners: this.connectivity.listScreeners() };
  }

  @Get('screeners/:screenerId')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  getScreener(@Param('screenerId') screenerId: string) {
    return { screener: this.connectivity.getScreener(screenerId) };
  }

  @Post('screeners')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_screener_create', entity: 'screenerIdentity' })
  createScreener(@Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.createScreener(body || {}, actorFrom(user));
  }

  @Post('screeners/:screenerId/keys')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_screener_key_create', entity: 'screenerKey' })
  createScreenerKey(@Param('screenerId') screenerId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.createScreenerKey(screenerId, body || {}, actorFrom(user));
  }

  @Post('screeners/:screenerId/keys/:keyId/rotate')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  rotateScreenerKey(@Param('screenerId') screenerId: string, @Param('keyId') keyId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.rotateScreenerKey(screenerId, keyId, body || {}, actorFrom(user));
  }

  @Post('screeners/:screenerId/keys/:keyId/revoke')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  revokeScreenerKey(@Param('screenerId') screenerId: string, @Param('keyId') keyId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.revokeScreenerKey(screenerId, keyId, body || {}, actorFrom(user));
  }

  @Post('screeners/:screenerId/keys/:keyId/disable')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  disableScreenerKey(@Param('screenerId') screenerId: string, @Param('keyId') keyId: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.disableScreenerKey(screenerId, keyId, actorFrom(user));
  }

  @Post('screeners/:screenerId/keys/:keyId/enable')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  enableScreenerKey(@Param('screenerId') screenerId: string, @Param('keyId') keyId: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.enableScreenerKey(screenerId, keyId, actorFrom(user));
  }

  @Post('screeners/:screenerId/keys/:keyId/test')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  testScreenerKey(@Param('screenerId') screenerId: string, @Param('keyId') keyId: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.testScreenerKey(screenerId, keyId, actorFrom(user));
  }

  @Get('screeners/:screenerId/strategies')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  listScreenerStrategies(@Param('screenerId') screenerId: string) {
    return { screenerId, strategies: this.connectivity.listScreenerStrategies(screenerId) };
  }

  @Post('screeners/:screenerId/strategies')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader')
  @AuditLog({ action: 'connectivity_screener_strategy_register', entity: 'screenerStrategy' })
  async registerScreenerStrategy(
    @Param('screenerId') screenerId: string,
    @Body() body: Record<string, any>,
    @CurrentUser() user: AuthUser,
  ) {
    const rec = await this.connectivity.registerScreenerStrategy(screenerId, body || {}, actorFrom(user));
    return { strategy: rec, note: 'Strategy provenance registered as inactive. Normal canonical validation, Master Risk Governance and approval are still required before live activation.' };
  }

  @Get('screeners/:screenerId/events')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  listScreenerEvents(@Param('screenerId') screenerId: string, @Query('limit') limit?: string) {
    return { screenerId, events: this.connectivity.listScreenerEvents(screenerId, parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 1000 })) };
  }

  @Get('screener-events')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  allScreenerEvents(@Query('limit') limit?: string) {
    return { events: this.connectivity.listScreenerEvents(undefined, parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 1000 })) };
  }

  // ============================================================ Connections

  @Get('connections')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  connections(@Query() query: Record<string, string>) {
    return { connections: this.connectivity.listConnections(query || {}) };
  }

  @Get('connections/:id')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  connection(@Param('id') id: string) {
    return { connection: this.connectivity.getConnection(id) };
  }

  @Post('connections')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_connection_create', entity: 'connectivityConnection' })
  createConnection(@Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return { connection: this.connectivity.createConnection(body || {}, actorFrom(user)) };
  }

  @Put('connections/:id')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_connection_update', entity: 'connectivityConnection' })
  updateConnection(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return { connection: this.connectivity.updateConnection(id, body || {}, actorFrom(user)) };
  }

  @Delete('connections/:id')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  disconnectConnection(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.disconnectConnection(id, actorFrom(user));
  }

  @Post('connections/:id/credential')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_connection_credential_import', entity: 'connectivityConnection' })
  importCredential(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.importConnectionCredential(id, body || {}, actorFrom(user));
  }

  @Post('connections/:id/read-credential')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_connection_read_credential_import', entity: 'connectivityConnection' })
  @ApiOperation({ summary: 'Import sealed read-only provider credential (DXCC x-api-key scope connectivity:read)' })
  importReadCredential(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.importConnectionReadCredential(id, body || {}, actorFrom(user));
  }

  // ============================================================ DXCC engine information & live status (read-only)

  @Get('dxcc/engines')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Cached read-only DXCC engine information and live status snapshot (never probes engines)' })
  dxccEngines() {
    return this.connectivity.getDxccEngineConnectivitySnapshot();
  }

  @Get('dxcc/engines/:engineId')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Single DXCC engine information and live status row' })
  dxccEngine(@Param('engineId') engineId: string) {
    return this.connectivity.getDxccEngine(engineId);
  }

  @Post('dxcc/refresh')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader')
  @HttpCode(200)
  @ApiOperation({ summary: 'Refresh read-only DXCC engine information/live status from DXCC consolidated API' })
  refreshDxccEngines(@CurrentUser() user: AuthUser) {
    return this.connectivity.refreshDxccEngineConnectivity(actorFrom(user), { manual: true });
  }

  @Post('connections/:id/provision-credential')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @AuditLog({ action: 'connectivity_connection_credential_provision', entity: 'connectivityConnection' })
  provisionCredential(@Param('id') id: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.provisionKuberAlphaCredential(id, body || {}, actorFrom(user));
  }

  @Post('connections/:id/test')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader')
  @HttpCode(200)
  testConnection(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.testConnection(id, actorFrom(user));
  }

  @Post('connections/:id/validate-key')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  validateConnectionKey(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.validateConnectionKey(id, actorFrom(user));
  }

  @Post('connections/:id/handshake')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  handshakeConnection(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.handshakeConnection(id, actorFrom(user));
  }

  @Post('connections/:id/heartbeat')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  heartbeatConnection(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.heartbeatConnection(id, actorFrom(user));
  }

  @Post('connections/:id/reconnect')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  reconnectConnection(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.reconnectConnection(id, actorFrom(user));
  }

  @Post('connections/:id/restart-worker')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  restartWorker(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.restartConnectionWorker(id, actorFrom(user));
  }

  @Post('connections/:id/disconnect')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  disconnect(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.connectivity.disconnectConnection(id, actorFrom(user));
  }

  @Get('connections/:id/logs')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  connectionLogs(@Param('id') id: string) {
    return this.connectivity.connectionLogs(id);
  }

  // ============================================================ Alerts

  @Get('alerts')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  alerts(@Query() query: Record<string, string>) {
    return { alerts: this.connectivity.listAlerts(query || {}) };
  }

  @Post('alerts/:alertId/ack')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader')
  @HttpCode(200)
  ackAlert(@Param('alertId') alertId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.acknowledgeAlert(alertId, actorFrom(user), body?.note);
  }

  @Post('alerts/:alertId/resolve')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin')
  @HttpCode(200)
  resolveAlert(@Param('alertId') alertId: string, @Body() body: Record<string, any>, @CurrentUser() user: AuthUser) {
    return this.connectivity.resolveAlert(alertId, body || {}, actorFrom(user));
  }

  // ============================================================ Documentation (MD / PDF)

  @Get('docs/engine/:engineId')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  engineDocs(@Param('engineId') engineId: string, @Query('format') format: string | undefined, @Res() res: Response) {
    const md = this.docs.generateEngineMarkdown(engineId);
    if (String(format || '').toLowerCase() === 'pdf') {
      const pdf = this.docs.buildPdf(`Algo IQ Connectivity - ${engineId}`, md);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDispositionAttachment(`algoiq-connectivity-${engineId}.pdf`, 'algoiq-connectivity.pdf'));
      res.send(pdf);
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', contentDispositionAttachment(`algoiq-connectivity-${engineId}.md`, 'algoiq-connectivity.md'));
    res.send(md);
  }

  @Get('docs/screener/:screenerId')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  screenerDocs(@Param('screenerId') screenerId: string, @Query('format') format: string | undefined, @Res() res: Response) {
    const md = this.docs.generateScreenerMarkdown(screenerId);
    if (String(format || '').toLowerCase() === 'pdf') {
      const pdf = this.docs.buildPdf(`Algo IQ Screener Connectivity - ${screenerId}`, md);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDispositionAttachment(`algoiq-connectivity-screener-${screenerId}.pdf`, 'algoiq-connectivity-screener.pdf'));
      res.send(pdf);
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', contentDispositionAttachment(`algoiq-connectivity-screener-${screenerId}.md`, 'algoiq-connectivity-screener.md'));
    res.send(md);
  }

  @Get('docs/overview')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  overviewDocs(@Query('format') format: string | undefined, @Res() res: Response) {
    const md = this.docs.generateOverviewMarkdown();
    if (String(format || '').toLowerCase() === 'pdf') {
      const pdf = this.docs.buildPdf('Algo IQ Connectivity - Strategy Factory', md);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="algoiq-connectivity-strategy-factory.pdf"');
      res.send(pdf);
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="algoiq-connectivity-strategy-factory.md"');
    res.send(md);
  }

  // ============================================================ Public signed inbound endpoints

  private rawBody(request: RawBodyRequest<Request>, fallback: unknown): Buffer {
    if (request.rawBody && Buffer.isBuffer(request.rawBody)) return request.rawBody;
    return Buffer.from(typeof fallback === 'string' ? fallback : JSON.stringify(fallback ?? {}), 'utf8');
  }

  private pathOf(request: Request, fallback: string): string {
    return String(request.originalUrl || request.url || fallback).split('?')[0];
  }

  @Public()
  @Post('inbound/handshake')
  @HttpCode(200)
  @ApiOperation({ summary: 'Signed engine/application handshake (HMAC + nonce replay protection)' })
  async inboundHandshake(
    @Req() request: RawBodyRequest<Request>,
    @Body() body: Record<string, any>,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const raw = this.rawBody(request, body);
    const pathValue = this.pathOf(request, CONNECTIVITY_PATHS.HANDSHAKE);
    const verification = await this.connectivity.verifyEngineRequest({
      method: request.method || 'POST', path: pathValue, rawBody: raw, headers: request.headers as Record<string, any>,
      requiredScope: 'engine.handshake', source: 'EXTERNAL', remoteIp: request.ip,
    });
    const h = engineHeadersFromRequest(request.headers as Record<string, any>);
    const result = this.connectivity.inboundHandshakeResponse(verification, h.nonce);
    for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
    return result;
  }

  @Public()
  @Post('inbound/heartbeat')
  @HttpCode(200)
  @ApiOperation({ summary: 'Signed application-level heartbeat' })
  async inboundHeartbeat(
    @Req() request: RawBodyRequest<Request>,
    @Body() body: Record<string, any>,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const raw = this.rawBody(request, body);
    const pathValue = this.pathOf(request, CONNECTIVITY_PATHS.HEARTBEAT);
    const verification = await this.connectivity.verifyEngineRequest({
      method: request.method || 'POST', path: pathValue, rawBody: raw, headers: request.headers as Record<string, any>,
      requiredScope: 'engine.heartbeat', source: 'EXTERNAL', remoteIp: request.ip,
    });
    return this.connectivity.inboundHeartbeatAccepted(verification, body || {});
  }

  @Public()
  @Post('inbound/engine/event')
  @HttpCode(200)
  @ApiOperation({ summary: 'Signed engine event/alert ingestion' })
  async inboundEngineEvent(
    @Req() request: RawBodyRequest<Request>,
    @Body() body: Record<string, any>,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const raw = this.rawBody(request, body);
    const pathValue = this.pathOf(request, CONNECTIVITY_PATHS.ENGINE_EVENT);
    const verification = await this.connectivity.verifyEngineRequest({
      method: request.method || 'POST', path: pathValue, rawBody: raw, headers: request.headers as Record<string, any>,
      requiredScope: 'engine.events.write', source: 'EXTERNAL', remoteIp: request.ip,
    });
    return this.connectivity.inboundEngineEventAccepted(verification, body || {});
  }

  @Public()
  @Post('inbound/screener/alert')
  @HttpCode(200)
  @ApiOperation({ summary: 'Signed Screener Master API key alert (N strategies per screener)' })
  async inboundScreenerAlert(
    @Req() request: RawBodyRequest<Request>,
    @Body() body: Record<string, any>,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const raw = this.rawBody(request, body);
    const pathValue = this.pathOf(request, CONNECTIVITY_PATHS.SCREENER_ALERT);
    const ctx = await this.connectivity.verifyScreenerRequest({
      method: request.method || 'POST', path: pathValue, rawBody: raw, headers: request.headers as Record<string, any>,
      requiredScope: 'screener.alerts.publish', remoteIp: request.ip,
    });
    const result = await this.connectivity.acceptScreenerAlert(ctx, body || {}, sha256Hex(raw), request.ip);
    return {
      success: true, verified: true, accepted: true, duplicate: result.duplicate, acceptedEvent: result.event,
      identity: { screenerId: ctx.screenerId, keyId: ctx.keyId, strategyId: ctx.strategyId, ownerUserId: ctx.ownerUserId, clientId: ctx.clientId },
      receivedAtUtc: new Date().toISOString(),
    };
  }

  @Public()
  @Post('inbound/screener/strategy')
  @HttpCode(201)
  @ApiOperation({ summary: 'Signed real-time Screener strategy creation with preserved provenance' })
  async inboundScreenerStrategy(
    @Req() request: RawBodyRequest<Request>,
    @Body() body: Record<string, any>,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const raw = this.rawBody(request, body);
    const pathValue = this.pathOf(request, CONNECTIVITY_PATHS.SCREENER_STRATEGY);
    const ctx = await this.connectivity.verifyScreenerRequest({
      method: request.method || 'POST', path: pathValue, rawBody: raw, headers: request.headers as Record<string, any>,
      requiredScope: 'screener.strategy.create', remoteIp: request.ip,
    });
    const rec = await this.connectivity.registerStrategyFromSignedRequest(ctx, body || {}, raw);
    res.status(201);
    return {
      success: true, verified: true, strategy: rec,
      provenance: {
        strategyId: rec.strategyId, screenerId: rec.screenerId, parentKeyId: rec.parentKeyId,
        ownerUserId: rec.ownerUserId, clientId: rec.clientId, strategyName: rec.strategyName,
        source: rec.source, provenanceHash: rec.provenanceHash, configHash: rec.configHash,
        createdAtUtc: rec.createdAtUtc, lifecycleStatus: rec.lifecycleStatus,
        validationStatus: rec.validationStatus, kuberAlphaRegistrationStatus: rec.kuberAlphaRegistrationStatus,
      },
      note: 'Screener identity verified and provenance registered. The strategy is inactive; canonical validation, Master Risk Governance, approval and activation are still required before live trading.',
    };
  }

  // ============================================================ Internal helper: build a signed demo/client config

  @Get('connections/:id/client-config')
  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Copy-ready connection configuration (never includes the raw secret)' })
  connectionClientConfig(@Param('id') id: string) {
    const connection = this.connectivity.getConnection(id);
    return {
      connectionId: connection.connectionId,
      sourceEngineId: connection.sourceEngineId,
      destinationEngineId: connection.destinationEngineId,
      protocol: connection.protocol,
      direction: connection.direction,
      baseUrl: connection.baseUrl,
      remoteEngineId: connection.remoteEngineId,
      endpoints: connection.endpoints,
      heartbeat: connection.heartbeat,
      credential: connection.credential ? { provider: connection.credential.provider, keyId: connection.credential.keyId, maskedKey: connection.credential.maskedKey, last4: connection.credential.last4 } : null,
      readCredential: connection.readCredential ? { provider: connection.readCredential.provider, keyId: connection.readCredential.keyId, maskedKey: connection.readCredential.maskedKey, last4: connection.readCredential.last4, scopes: connection.readCredential.scopes } : null,
      headers: connection.adapter === 'dxcc' ? ['x-api-key'] : ['X-KA-Engine-Id', 'X-KA-Key-Id', 'X-KA-Timestamp', 'X-KA-Nonce', 'X-KA-Signature'],
      canonical: 'METHOD\\nPATH\\nsha256_hex(body)\\nengineId\\nkeyId\\ntimestamp\\nnonce',
      note: 'Secret is never included. Obtain/rotate it from provider Settings or import a sealed credential.',
    };
  }
}
