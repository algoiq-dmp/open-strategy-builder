import { Controller, Get, Header, Req, Res } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createHash } from 'crypto';
import { envPositiveInt } from '../../common/ttl-cache';
import { MetricsService } from '../../common/metrics.service';
import { PrismaService } from '../../common/prisma.service';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { InstrumentMasterService } from '../reference-data/instrument-master.service';
import { computeReadinessMetrics } from '../strategy-testing/readiness-summary';

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
}

@ApiTags('monitoring')
@Controller('monitoring')
export class MonitoringController {
  private readonly cacheTtlMs = envPositiveInt('MONITORING_METRICS_CACHE_TTL_MS', 5000);
  private metricsCache: { value: any; etag: string; expiresAt: number } | null = null;
  private prometheusCache: { value: string; etag: string; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
    private readonly instrumentMaster: InstrumentMasterService,
  ) {}

  private sendJsonCached(res: Response, req: Request, value: any, etag: string, cacheControl: string) {
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', cacheControl);
    if (String(req.headers['if-none-match'] || '').trim() === etag) {
      res.status(304).end();
      return;
    }
    res.json(value);
  }

  private sendTextCached(res: Response, req: Request, value: string, etag: string, cacheControl: string) {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', cacheControl);
    if (String(req.headers['if-none-match'] || '').trim() === etag) {
      res.status(304).end();
      return;
    }
    res.send(value);
  }

  @Get('metrics')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Process and database metrics' })
  async getMetrics(@Req() req: Request, @Res() res: Response) {
    if (this.metricsCache && this.metricsCache.expiresAt > Date.now()) {
      return this.sendJsonCached(res, req, this.metricsCache.value, this.metricsCache.etag, `private, max-age=${Math.floor(this.cacheTtlMs / 1000)}`);
    }
    const started = Date.now();
    let dbStatus: 'healthy' | 'down' = 'healthy';
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
    } catch {
      dbStatus = 'down';
    }
    const responseTime = Date.now() - started;

    const [activeUsers, auditCount] = await Promise.all([
      this.prisma.refreshToken
        .findMany({ where: { expiresAt: { gt: new Date() } }, distinct: ['userId'], select: { userId: true } })
        .then((rows) => rows.length)
        .catch(() => 0),
      this.prisma.auditLog.count().catch(() => 0),
    ]);

    const mem = process.memoryUsage();
    const memoryUsage = Math.round((mem.heapUsed / mem.heapTotal) * 100);
    const uptimeSeconds = process.uptime();
    const runtime = this.metrics.snapshot();
    const cache = this.instrumentMaster.cacheStats();

    const value = {
      apiStatus: 'healthy',
      dbStatus,
      wsStatus: 'down', // no WebSocket server in this build
      uptime: formatUptime(uptimeSeconds),
      responseTime,
      errorRate: runtime.errorRate,
      activeUsers,
      memoryUsage,
      cpuUsage: runtime.cpuUsage,
      cacheHitRate: cache.hitRate,
      cacheSize: `${cache.entries} entries (${cache.hits} hits / ${cache.misses} misses)`,
      requestCount24h: runtime.requests,
      avgResponseTimeMs: runtime.avgResponseTimeMs,
      eventLoopLagMs: runtime.eventLoopLagMs,
      auditEventsTotal: auditCount,
      nodeVersion: process.version,
      pid: process.pid,
      timestamp: new Date().toISOString(),
    };
    const etag = `"${createHash('sha1').update(JSON.stringify(value)).digest('hex')}"`;
    this.metricsCache = { value, etag, expiresAt: Date.now() + this.cacheTtlMs };
    return this.sendJsonCached(res, req, value, etag, `private, max-age=${Math.floor(this.cacheTtlMs / 1000)}`);
  }

  @Public()
  @Get('metrics/prometheus')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @ApiOperation({ summary: 'Prometheus-formatted metrics' })
  async prometheusMetrics(@Req() req: Request, @Res() res: Response) {
    if (this.prometheusCache && this.prometheusCache.expiresAt > Date.now()) {
      return this.sendTextCached(res, req, this.prometheusCache.value, this.prometheusCache.etag, `public, max-age=${Math.floor(this.cacheTtlMs / 1000)}`);
    }
    let dbUp = 1;
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
    } catch {
      dbUp = 0;
    }
    const mem = process.memoryUsage();
    const runtime = this.metrics.snapshot();
    const [strategies, auditEvents] = await Promise.all([
      this.prisma.strategy.count().catch(() => 0),
      this.prisma.auditLog.count().catch(() => 0),
    ]);
    // Strategy quality & safety observability (R-02): persisted testing outcomes,
    // daily-check failures, open critical bugs and blocked strategy releases.
    const [
      testingRunsTotal,
      testingRunsFailed,
      dailyChecksTotal,
      dailyChecksFailed,
      openCriticalBugs,
      blockedStrategies,
    ] = await Promise.all([
      this.prisma.strategyTestingRun.count().catch(() => 0),
      this.prisma.strategyTestingRun
        .count({ where: { OR: [{ failedTests: { gt: 0 } }, { status: 'FAILED' }] } })
        .catch(() => 0),
      this.prisma.strategyDailyHealthCheck.count().catch(() => 0),
      this.prisma.strategyDailyHealthCheck.count({ where: { status: 'FAILED' } }).catch(() => 0),
      this.prisma.strategyTestingBug
        .count({
          where: {
            status: { in: ['OPEN', 'IN_PROGRESS', 'IN_REVIEW'] },
            severity: { in: ['CRITICAL', 'HIGH'] },
          },
        })
        .catch(() => 0),
      this.prisma.strategyReleaseApproval
        .findMany({
          where: { releaseStatus: 'BLOCKED' },
          select: { strategyId: true },
          distinct: ['strategyId'],
        })
        .then((rows) => rows.length)
        .catch(() => 0),
    ]);
    const readiness = await computeReadinessMetrics(this.prisma).catch(() => ({
      total: 0, average: 0, min: 0, max: 0, capped: 0, blocked: 0, synced: 0, approved: 0,
    }));
    const lines = [
      '# HELP kuber_api_up API process is running',
      '# TYPE kuber_api_up gauge',
      'kuber_api_up 1',
      '# HELP kuber_api_uptime_seconds Process uptime in seconds',
      '# TYPE kuber_api_uptime_seconds gauge',
      `kuber_api_uptime_seconds ${process.uptime().toFixed(3)}`,
      '# HELP kuber_api_heap_used_bytes Node heap used',
      '# TYPE kuber_api_heap_used_bytes gauge',
      `kuber_api_heap_used_bytes ${mem.heapUsed}`,
      '# HELP kuber_api_heap_total_bytes Node heap total',
      '# TYPE kuber_api_heap_total_bytes gauge',
      `kuber_api_heap_total_bytes ${mem.heapTotal}`,
      '# HELP kuber_db_up Database reachable (1/0)',
      '# TYPE kuber_db_up gauge',
      `kuber_db_up ${dbUp}`,
      '# HELP kuber_strategies_total Total strategies',
      '# TYPE kuber_strategies_total gauge',
      `kuber_strategies_total ${strategies}`,
      '# HELP kuber_audit_events_total Total audit events',
      '# TYPE kuber_audit_events_total counter',
      `kuber_audit_events_total ${auditEvents}`,
      '# HELP kuber_http_requests_total HTTP requests handled since start',
      '# TYPE kuber_http_requests_total counter',
      `kuber_http_requests_total ${runtime.requests}`,
      '# HELP kuber_http_errors_total HTTP error responses since start',
      '# TYPE kuber_http_errors_total counter',
      `kuber_http_errors_total ${runtime.errors}`,
      '# HELP kuber_http_avg_response_ms Average HTTP response time in ms',
      '# TYPE kuber_http_avg_response_ms gauge',
      `kuber_http_avg_response_ms ${runtime.avgResponseTimeMs}`,
      '# HELP kuber_api_event_loop_lag_seconds Node event loop delay quantiles in seconds',
      '# TYPE kuber_api_event_loop_lag_seconds gauge',
      `kuber_api_event_loop_lag_seconds{quantile="0.5"} ${(runtime.eventLoopLagMs.p50 / 1000).toFixed(5)}`,
      `kuber_api_event_loop_lag_seconds{quantile="0.95"} ${(runtime.eventLoopLagMs.p95 / 1000).toFixed(5)}`,
      `kuber_api_event_loop_lag_seconds{quantile="0.99"} ${(runtime.eventLoopLagMs.p99 / 1000).toFixed(5)}`,
      '# HELP kuber_strategy_testing_runs_total Total strategy testing runs recorded',
      '# TYPE kuber_strategy_testing_runs_total counter',
      `kuber_strategy_testing_runs_total ${testingRunsTotal}`,
      '# HELP kuber_strategy_testing_runs_failed_total Strategy testing runs with failures recorded',
      '# TYPE kuber_strategy_testing_runs_failed_total counter',
      `kuber_strategy_testing_runs_failed_total ${testingRunsFailed}`,
      '# HELP kuber_strategy_testing_daily_checks_total Total daily morning health checks recorded',
      '# TYPE kuber_strategy_testing_daily_checks_total counter',
      `kuber_strategy_testing_daily_checks_total ${dailyChecksTotal}`,
      '# HELP kuber_strategy_testing_daily_checks_failed_total Daily morning health checks recorded as FAILED',
      '# TYPE kuber_strategy_testing_daily_checks_failed_total counter',
      `kuber_strategy_testing_daily_checks_failed_total ${dailyChecksFailed}`,
      '# HELP kuber_strategy_testing_open_critical_bugs Open critical/high strategy testing bugs',
      '# TYPE kuber_strategy_testing_open_critical_bugs gauge',
      `kuber_strategy_testing_open_critical_bugs ${openCriticalBugs}`,
      '# HELP kuber_strategy_testing_blocked_strategies Strategies whose current release approval is BLOCKED',
      '# TYPE kuber_strategy_testing_blocked_strategies gauge',
      `kuber_strategy_testing_blocked_strategies ${blockedStrategies}`,
      '# HELP kuber_strategy_readiness_average Average advisory readiness score (0-100) across strategies',
      '# TYPE kuber_strategy_readiness_average gauge',
      `kuber_strategy_readiness_average ${readiness.average}`,
      '# HELP kuber_strategy_readiness_min Minimum advisory readiness score across strategies',
      '# TYPE kuber_strategy_readiness_min gauge',
      `kuber_strategy_readiness_min ${readiness.min}`,
      '# HELP kuber_strategy_readiness_max Maximum advisory readiness score across strategies',
      '# TYPE kuber_strategy_readiness_max gauge',
      `kuber_strategy_readiness_max ${readiness.max}`,
      '# HELP kuber_strategy_readiness_capped_strategies Strategies whose readiness score is capped by a blocking gate',
      '# TYPE kuber_strategy_readiness_capped_strategies gauge',
      `kuber_strategy_readiness_capped_strategies ${readiness.capped}`,
      '# HELP kuber_strategy_readiness_synced_strategies Strategies whose latest sync state is SYNCED',
      '# TYPE kuber_strategy_readiness_synced_strategies gauge',
      `kuber_strategy_readiness_synced_strategies ${readiness.synced}`,
      '# HELP kuber_strategy_readiness_approved_strategies Strategies with PAPER_APPROVED or LIVE_APPROVED release status',
      '# TYPE kuber_strategy_readiness_approved_strategies gauge',
      `kuber_strategy_readiness_approved_strategies ${readiness.approved}`,
    ];
    const body = lines.join('\n') + '\n';
    const etag = `"${createHash('sha1').update(body).digest('hex')}"`;
    this.prometheusCache = { value: body, etag, expiresAt: Date.now() + this.cacheTtlMs };
    return this.sendTextCached(res, req, body, etag, `public, max-age=${Math.floor(this.cacheTtlMs / 1000)}`);
  }

  @Get('logs')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Recent audit-backed log entries (own entries for non-admins)' })
  async getLogs(@CurrentUser() user?: { sub?: string; role?: string }) {
    const where: Record<string, unknown> = {};
    if (user?.role !== 'admin' && user?.sub) where.userId = user.sub;
    const logs = await this.prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: 50,
      include: { strategy: { select: { name: true } } },
    }).catch(() => []);
    if (logs.length === 0) {
      return [{
        id: 'no-events',
        level: 'INFO',
        message: 'No audit events recorded yet.',
        source: 'audit',
        timestamp: new Date().toISOString(),
      }];
    }
    return logs.map((log) => ({
      id: log.id,
      level: log.action.includes('delete') ? 'WARN' : 'INFO',
      message: `${log.action}${log.strategy?.name ? ` — ${log.strategy.name}` : ''}`,
      source: 'audit',
      timestamp: log.timestamp.toISOString(),
      details: log.field || undefined,
    }));
  }
}
