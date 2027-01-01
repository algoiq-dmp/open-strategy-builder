import { describe, it, expect, vi } from 'vitest';
import { MonitoringController } from '../modules/enterprise/monitoring.controller';

/**
 * P1-05: metrics DB-failure behaviour must be explicit (dbStatus='down' /
 * kuber_db_up 0), never a false zero/healthy claim when the database query fails.
 */
function makeController() {
  const count = vi.fn().mockResolvedValue(0);
  const findMany = vi.fn().mockResolvedValue([]);
  const prisma: any = {
    $queryRawUnsafe: vi.fn().mockRejectedValue(new Error('database unreachable')),
    refreshToken: { findMany },
    auditLog: { count },
    strategy: { count },
    strategyTestingRun: { count, findMany },
    strategyDailyHealthCheck: { count },
    strategyTestingBug: { count },
    strategyReleaseApproval: { findMany, count },
    strategyTestReport: { findMany },
    strategyTestingRunMetric: { findMany },
    strategySyncOutbox: { count },
    strategyImportLink: { count },
  };
  const metrics: any = {
    snapshot: () => ({
      requests: 4,
      errors: 1,
      errorRate: 25,
      avgResponseTimeMs: 12.5,
      eventLoopLagMs: { p50: 0, p95: 1, p99: 2, max: 3 },
      cpuUsage: 1.5,
    }),
  };
  const instrumentMaster: any = {
    cacheStats: () => ({ hitRate: 0, entries: 0, hits: 0, misses: 0 }),
  };
  return new MonitoringController(prisma, metrics, instrumentMaster);
}

function makeRes() {
  return {
    setHeader: vi.fn(),
    status: vi.fn(() => ({ end: vi.fn() })),
    json: vi.fn(),
    send: vi.fn(),
  } as any;
}

describe('P1-05 monitoring metrics DB-failure truthfulness', () => {
  it('reports dbStatus=down instead of healthy when SELECT 1 fails', async () => {
    const controller = makeController();
    const res = makeRes();
    await controller.getMetrics({ headers: {} } as any, res);
    expect(res.json).toHaveBeenCalledTimes(1);
    const body = res.json.mock.calls[0][0];
    expect(body).toMatchObject({ dbStatus: 'down', apiStatus: 'healthy', requestCount24h: 4, errorRate: 25 });
    expect(body.dbStatus).not.toBe('healthy');
  });

  it('emits kuber_db_up 0 in Prometheus output when the database check fails', async () => {
    const controller = makeController();
    const res = makeRes();
    await controller.prometheusMetrics({ headers: {} } as any, res);
    expect(res.send).toHaveBeenCalledTimes(1);
    const text = String(res.send.mock.calls[0][0]);
    expect(text).toContain('kuber_db_up 0');
    expect(text).not.toContain('kuber_db_up 1');
  });
});
