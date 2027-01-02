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
import { loadRouteAConfig } from '../route-a/route-a.config';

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
    // P2-05: distinguish DB failure from genuine zero counts/readiness. A failed
    // query yields null -> NaN gauge value (never a valid-looking 0) and sets
    // kuber_monitoring_db_error / kuber_readiness_metrics_available accordingly.
    const safeCount = async (promise: Promise<number>): Promise<number | null> => {
      try {
        const value = await promise;
        return typeof value === 'number' && Number.isFinite(value) ? value : null;
      } catch {
        return null;
      }
    };
    const metricValue = (value: number | null | undefined): string =>
      typeof value === 'number' && Number.isFinite(value) ? String(value) : 'NaN';

    const strategies = await safeCount(this.prisma.strategy.count());
    const auditEvents = await safeCount(this.prisma.auditLog.count());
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
      safeCount(this.prisma.strategyTestingRun.count()),
      safeCount(this.prisma.strategyTestingRun.count({ where: { OR: [{ failedTests: { gt: 0 } }, { status: 'FAILED' }] } })),
      safeCount(this.prisma.strategyDailyHealthCheck.count()),
      safeCount(this.prisma.strategyDailyHealthCheck.count({ where: { status: 'FAILED' } })),
      safeCount(
        this.prisma.strategyTestingBug.count({
          where: {
            status: { in: ['OPEN', 'IN_PROGRESS', 'IN_REVIEW'] },
            severity: { in: ['CRITICAL', 'HIGH'] },
          },
        }),
      ),
      safeCount(
        this.prisma.strategyReleaseApproval
          .findMany({
            where: { releaseStatus: 'BLOCKED' },
            select: { strategyId: true },
            distinct: ['strategyId'],
          })
          .then((rows: any[]) => rows.length),
      ),
    ]);
    let readiness: Awaited<ReturnType<typeof computeReadinessMetrics>> | null = null;
    try {
      readiness = await computeReadinessMetrics(this.prisma);
    } catch {
      readiness = null;
    }
    const readinessAvailable = readiness !== null;

    // Route A observability (read-only aggregates; no external calls).
    const routeADb = this.prisma as any;
    const safeGroups = async (query: () => Promise<any>): Promise<any[] | null> => {
      try {
        const rows = await query();
        return Array.isArray(rows) ? rows : null;
      } catch {
        return null;
      }
    };
    const [routeACanonicalGroups, routeASignalGroups, routeAReturnGroups, routeAMappingCount, routeACanonicalAssigned, routeASourceHeld] =
      await Promise.all([
        routeADb.routeACanonicalPushOutbox?.groupBy
          ? safeGroups(() => routeADb.routeACanonicalPushOutbox.groupBy({ by: ['status'], _count: { _all: true } }))
          : Promise.resolve(null),
        routeADb.routeASignalOutbox?.groupBy
          ? safeGroups(() => routeADb.routeASignalOutbox.groupBy({ by: ['status'], _count: { _all: true } }))
          : Promise.resolve(null),
        routeADb.routeAReturnEvent?.groupBy
          ? safeGroups(() => routeADb.routeAReturnEvent.groupBy({ by: ['processingStatus'], _count: { _all: true } }))
          : Promise.resolve(null),
        safeCount(routeADb.routeAStrategyMapping?.count ? routeADb.routeAStrategyMapping.count() : Promise.resolve(0)),
        safeCount(
          routeADb.routeAStrategyMapping?.count
            ? routeADb.routeAStrategyMapping.count({ where: { canonicalStrategyId: { not: null } } })
            : Promise.resolve(0),
        ),
        safeCount(
          routeADb.routeASourceEvent?.count
            ? routeADb.routeASourceEvent.count({ where: { status: 'HELD' } })
            : Promise.resolve(0),
        ),
      ]);
    const routeAConfig = loadRouteAConfig(process.env);
    const routeAFlagsEnabled = [
      routeAConfig.canonicalPushEnabled,
      routeAConfig.signalFeedEnabled,
      routeAConfig.sourceIntakeEnabled,
      routeAConfig.returnCallbackEnabled,
      routeAConfig.reconciliationEnabled,
    ].filter(Boolean).length;
    const routeAStatusCount = (groups: any[] | null, field: string): Record<string, string> => {
      const out: Record<string, string> = {};
      if (!groups) return out;
      for (const row of groups) {
        const key = String(row?.[field] ?? '').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        if (!key) continue;
        const count = typeof row?._count === 'number' ? row._count : Number(row?._count?._all ?? 0);
        out[key] = String(count);
      }
      return out;
    };
    const routeACanonical = routeAStatusCount(routeACanonicalGroups, 'status');
    const routeASignals = routeAStatusCount(routeASignalGroups, 'status');
    const routeAReturns = routeAStatusCount(routeAReturnGroups, 'processingStatus');
    const routeALines: string[] = [
      '# HELP kuber_route_a_flags_enabled Number of Route A feature flags enabled (0 when OFF)',
      '# TYPE kuber_route_a_flags_enabled gauge',
      `kuber_route_a_flags_enabled ${routeAFlagsEnabled}`,
      '# HELP kuber_route_a_mappings_total Route A strategy mappings',
      '# TYPE kuber_route_a_mappings_total gauge',
      `kuber_route_a_mappings_total ${metricValue(routeAMappingCount)}`,
      '# HELP kuber_route_a_canonical_assigned_total Route A mappings with a canonical STR- id',
      '# TYPE kuber_route_a_canonical_assigned_total gauge',
      `kuber_route_a_canonical_assigned_total ${metricValue(routeACanonicalAssigned)}`,
      '# HELP kuber_route_a_canonical_push_outbox Route A canonical push outbox rows by status',
      '# TYPE kuber_route_a_canonical_push_outbox gauge',
      ...(routeACanonicalGroups
        ? Object.entries(routeACanonical).map(([status, value]) => `kuber_route_a_canonical_push_outbox{status="${status}"} ${value}`)
        : ['kuber_route_a_canonical_push_outbox{status="unavailable"} NaN']),
      '# HELP kuber_route_a_signal_outbox Route A signal outbox rows by status',
      '# TYPE kuber_route_a_signal_outbox gauge',
      ...(routeASignalGroups
        ? Object.entries(routeASignals).map(([status, value]) => `kuber_route_a_signal_outbox{status="${status}"} ${value}`)
        : ['kuber_route_a_signal_outbox{status="unavailable"} NaN']),
      '# HELP kuber_route_a_return_events Route A return callback events by processing status',
      '# TYPE kuber_route_a_return_events gauge',
      ...(routeAReturnGroups
        ? Object.entries(routeAReturns).map(([status, value]) => `kuber_route_a_return_events{processing_status="${status}"} ${value}`)
        : ['kuber_route_a_return_events{processing_status="unavailable"} NaN']),
      '# HELP kuber_route_a_source_events_held Route A source events currently HELD',
      '# TYPE kuber_route_a_source_events_held gauge',
      `kuber_route_a_source_events_held ${metricValue(routeASourceHeld)}`,
    ];
    const monitoringDbError =
      dbUp === 0 ||
      !readinessAvailable ||
      [strategies, auditEvents, testingRunsTotal, testingRunsFailed, dailyChecksTotal, dailyChecksFailed, openCriticalBugs, blockedStrategies]
        .some((value) => value === null);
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
      '# HELP kuber_monitoring_db_error Database error while collecting monitoring metrics (1/0)',
      '# TYPE kuber_monitoring_db_error gauge',
      `kuber_monitoring_db_error ${monitoringDbError ? 1 : 0}`,
      '# HELP kuber_readiness_metrics_available Readiness metrics collection succeeded (1/0)',
      '# TYPE kuber_readiness_metrics_available gauge',
      `kuber_readiness_metrics_available ${readinessAvailable ? 1 : 0}`,
      '# HELP kuber_strategies_total Total strategies',
      '# TYPE kuber_strategies_total gauge',
      `kuber_strategies_total ${metricValue(strategies)}`,
      '# HELP kuber_audit_events_total Total audit events',
      '# TYPE kuber_audit_events_total counter',
      `kuber_audit_events_total ${metricValue(auditEvents)}`,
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
      `kuber_strategy_testing_runs_total ${metricValue(testingRunsTotal)}`,
      '# HELP kuber_strategy_testing_runs_failed_total Strategy testing runs with failures recorded',
      '# TYPE kuber_strategy_testing_runs_failed_total counter',
      `kuber_strategy_testing_runs_failed_total ${metricValue(testingRunsFailed)}`,
      '# HELP kuber_strategy_testing_daily_checks_total Total daily morning health checks recorded',
      '# TYPE kuber_strategy_testing_daily_checks_total counter',
      `kuber_strategy_testing_daily_checks_total ${metricValue(dailyChecksTotal)}`,
      '# HELP kuber_strategy_testing_daily_checks_failed_total Daily morning health checks recorded as FAILED',
      '# TYPE kuber_strategy_testing_daily_checks_failed_total counter',
      `kuber_strategy_testing_daily_checks_failed_total ${metricValue(dailyChecksFailed)}`,
      '# HELP kuber_strategy_testing_open_critical_bugs Open critical/high strategy testing bugs',
      '# TYPE kuber_strategy_testing_open_critical_bugs gauge',
      `kuber_strategy_testing_open_critical_bugs ${metricValue(openCriticalBugs)}`,
      '# HELP kuber_strategy_testing_blocked_strategies Strategies whose current release approval is BLOCKED',
      '# TYPE kuber_strategy_testing_blocked_strategies gauge',
      `kuber_strategy_testing_blocked_strategies ${metricValue(blockedStrategies)}`,
      '# HELP kuber_strategy_readiness_average Average advisory readiness score (0-100) across strategies',
      '# TYPE kuber_strategy_readiness_average gauge',
      `kuber_strategy_readiness_average ${metricValue(readiness?.average)}`,
      '# HELP kuber_strategy_readiness_min Minimum advisory readiness score across strategies',
      '# TYPE kuber_strategy_readiness_min gauge',
      `kuber_strategy_readiness_min ${metricValue(readiness?.min)}`,
      '# HELP kuber_strategy_readiness_max Maximum advisory readiness score across strategies',
      '# TYPE kuber_strategy_readiness_max gauge',
      `kuber_strategy_readiness_max ${metricValue(readiness?.max)}`,
      '# HELP kuber_strategy_readiness_capped_strategies Strategies whose readiness score is capped by a blocking gate',
      '# TYPE kuber_strategy_readiness_capped_strategies gauge',
      `kuber_strategy_readiness_capped_strategies ${metricValue(readiness?.capped)}`,
      '# HELP kuber_strategy_readiness_synced_strategies Strategies whose latest sync state is SYNCED',
      '# TYPE kuber_strategy_readiness_synced_strategies gauge',
      `kuber_strategy_readiness_synced_strategies ${metricValue(readiness?.synced)}`,
      '# HELP kuber_strategy_readiness_approved_strategies Strategies with PAPER_APPROVED or LIVE_APPROVED release status',
      '# TYPE kuber_strategy_readiness_approved_strategies gauge',
      `kuber_strategy_readiness_approved_strategies ${metricValue(readiness?.approved)}`,
      '# HELP kuber_strategy_builder_readiness_average Average Strategy Builder readiness score (0-100, config + Kavach + adjustments; runtime trade evidence not fetched server-side)',
      '# TYPE kuber_strategy_builder_readiness_average gauge',
      `kuber_strategy_builder_readiness_average ${metricValue(readiness?.builderAverage)}`,
      '# HELP kuber_strategy_builder_readiness_min Minimum Strategy Builder readiness score across strategies',
      '# TYPE kuber_strategy_builder_readiness_min gauge',
      `kuber_strategy_builder_readiness_min ${metricValue(readiness?.builderMin)}`,
      '# HELP kuber_strategy_builder_readiness_max Maximum Strategy Builder readiness score across strategies',
      '# TYPE kuber_strategy_builder_readiness_max gauge',
      `kuber_strategy_builder_readiness_max ${metricValue(readiness?.builderMax)}`,
      '# HELP kuber_strategy_builder_readiness_capped_strategies Strategies whose Builder readiness score is capped by a fail-closed gate',
      '# TYPE kuber_strategy_builder_readiness_capped_strategies gauge',
      `kuber_strategy_builder_readiness_capped_strategies ${metricValue(readiness?.builderCapped)}`,
      '# HELP kuber_strategy_kavach_readiness_average Average Kavach parameters component score (0-25) across strategies',
      '# TYPE kuber_strategy_kavach_readiness_average gauge',
      `kuber_strategy_kavach_readiness_average ${metricValue(readiness?.kavachAverage)}`,
      '# HELP kuber_strategy_adjustment_readiness_average Average adjustment plan/actions component score (0-20) across strategies',
      '# TYPE kuber_strategy_adjustment_readiness_average gauge',
      `kuber_strategy_adjustment_readiness_average ${metricValue(readiness?.adjustmentAverage)}`,
      '# HELP kuber_strategy_adjustment_evidence_unavailable_total Strategies whose adjustment-trade evidence is unavailable/not exercised server-side (read-only Kuber Alpha evidence fetched on demand)',
      '# TYPE kuber_strategy_adjustment_evidence_unavailable_total gauge',
      `kuber_strategy_adjustment_evidence_unavailable_total ${metricValue(readiness?.runtimeEvidenceUnavailable)}`,
      ...routeALines,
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
