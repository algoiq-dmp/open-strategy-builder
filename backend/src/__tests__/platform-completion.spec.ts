import { describe, it, expect, vi } from 'vitest';
import { BacktestService } from '../modules/enterprise/backtest.service';
import { acquireJobLease } from '../common/job-lease';

describe('backtest service (Sprint 32)', () => {
  const prismaMock = (legs: any[]) =>
    ({
      strategy: {
        findUnique: vi.fn(async () => ({
          id: 'strat-1',
          name: 'Test',
          legs,
        })),
      },
    }) as any;

  it('returns a deterministic synthetic-path result from server-side engine', async () => {
    const service = new BacktestService(
      prismaMock([
        { action: 'SELL', side: 'CE', strikeDistance: 0, quantity: 1 },
        { action: 'SELL', side: 'PE', strikeDistance: 0, quantity: 1 },
      ]),
    );
    const input = {
      startDate: '2026-10-01',
      endDate: '2026-11-15',
      initialCapital: 100000,
      positionSize: 1,
      positionUnit: 'LOTS' as const,
      commissionPerLeg: 50,
      commissionType: 'FLAT' as const,
      slippage: 0.05,
      slippageType: 'POINTS' as const,
      dataSource: 'mock' as const,
    };
    const first = await service.run('strat-1', input);
    const second = await service.run('strat-1', input);
    expect(first.status).toBe('COMPLETED');
    expect(first.synthetic).toBe(true);
    expect(first.disclaimer).toMatch(/not historical market data/i);
    expect(first.metrics.totalTrades).toBeGreaterThan(0);
    expect(first.metrics).toEqual(second.metrics);
    expect(first.trades).toEqual(second.trades);
  });

  it('applies configured currency stop/target thresholds and strike-step distances (BUG-12)', async () => {
    const strategyMock = {
      strategy: {
        findUnique: vi.fn(async () => ({
          id: 'strat-1',
          name: 'Configured',
          stopLossConfig: { enabled: true, type: 'PORTFOLIO', value: 1200 },
          exitConfig: { enabled: true, type: 'TARGET_PERCENT', percentage: 8, value: 0 },
          legs: [
            { action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2, quantity: 1 },
            { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 2, quantity: 1 },
          ],
        })),
      },
    } as any;
    const service = new BacktestService(strategyMock);
    const input = {
      startDate: '2026-10-01',
      endDate: '2026-11-15',
      initialCapital: 100000,
      positionSize: 1,
      positionUnit: 'LOTS' as const,
      commissionPerLeg: 0,
      commissionType: 'FLAT' as const,
      slippage: 0,
      slippageType: 'POINTS' as const,
      dataSource: 'mock' as const,
    };
    const result = await service.run('strat-1', input);
    expect(result.status).toBe('COMPLETED');
    expect(result.synthetic).toBe(true);
    expect((result as any).appliedRules.stopLossType).toBe('PORTFOLIO');
    expect((result as any).appliedRules.stopLossAmount).toBe(1200);
    expect((result as any).appliedRules.fallbackStopLossUsed).toBe(false);
    expect((result as any).appliedRules.targetType).toBe('TARGET_PERCENT');
    expect((result as any).appliedRules.targetAmount).toBe(8000);
    expect((result as any).appliedRules.fallbackTargetUsed).toBe(false);
    expect((result as any).appliedRules.unsupportedConfiguredRules).toEqual([]);
    expect(result.metrics.totalTrades).toBeGreaterThan(0);
    const firstTrade: any = result.trades[0];
    expect(firstTrade.legs[0].strike - firstTrade.legs[1].strike).toBeGreaterThan(100); // CE +2 steps vs PE -2 steps
  });

  it('reports unsupported configured stop/exit rule types honestly', async () => {
    const service = new BacktestService({
      strategy: {
        findUnique: vi.fn(async () => ({
          id: 'strat-1',
          name: 'Unsupported rules',
          stopLossConfig: { enabled: true, type: 'ATR', value: 1.5 },
          exitConfig: { enabled: true, type: 'TRAILING', value: 50 },
          legs: [{ action: 'SELL', side: 'CE', strikeDistance: 0, quantity: 1 }],
        })),
      },
    } as any);
    const result = await service.run('strat-1', {
      startDate: '2026-10-01',
      endDate: '2026-11-15',
      initialCapital: 100000,
      positionSize: 1,
      positionUnit: 'LOTS',
      commissionPerLeg: 0,
      commissionType: 'FLAT',
      slippage: 0,
      slippageType: 'POINTS',
      dataSource: 'mock',
    });
    expect((result as any).appliedRules.unsupportedConfiguredRules).toContain('stopLoss:ATR');
    expect((result as any).appliedRules.unsupportedConfiguredRules).toContain('exit:TRAILING');
    expect((result as any).appliedRules.fallbackStopLossUsed).toBe(true);
    expect((result as any).appliedRules.fallbackTargetUsed).toBe(true);
  });

  it('fails cleanly when a strategy has no legs', async () => {
    const service = new BacktestService(prismaMock([]));
    const result = await service.run('strat-1', {
      startDate: '2026-10-01',
      endDate: '2026-11-15',
      initialCapital: 100000,
      positionSize: 1,
      positionUnit: 'LOTS',
      commissionPerLeg: 0,
      commissionType: 'FLAT',
      slippage: 0,
      slippageType: 'POINTS',
    });
    expect(result.status).toBe('FAILED');
    expect(result.error).toMatch(/no legs/i);
    expect(result.synthetic).toBe(true);
  });
});

describe("background job lease (Sprint 33)", () => {
  it("grants one owner at a time, renews for the same owner and takes over after expiry", async () => {
    let row: { jobName: string; owner: string | null; expiresAt: Date | null } | null = null;
    const prisma: any = {
      backgroundJobLease: {
        findUnique: async () => row,
        create: async ({ data }: any) => {
          row = { ...data };
          return row;
        },
        update: async ({ data }: any) => {
          row = { ...(row as any), ...data };
          return row;
        },
        updateMany: async ({ where, data }: any) => {
          const expired = !row?.expiresAt || row.expiresAt.getTime() < where.OR[1].expiresAt.lt.getTime();
          const sameOwner = row?.owner === where.OR[0].owner;
          if (row && (sameOwner || expired)) {
            row = { ...row, ...data };
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
    };
    const t0 = 1_000_000;
    expect(await acquireJobLease(prisma, "job-a", "owner-1", 10_000, t0)).toBe(true);
    expect(await acquireJobLease(prisma, "job-a", "owner-2", 10_000, t0 + 1000)).toBe(false);
    expect(await acquireJobLease(prisma, "job-a", "owner-1", 10_000, t0 + 5000)).toBe(true);
    expect(await acquireJobLease(prisma, "job-a", "owner-2", 10_000, t0 + 20_000)).toBe(true);
    expect((row as { owner?: string | null } | null)?.owner).toBe("owner-2");
    // DB failure -> not leader (fail closed).
    expect(
      await acquireJobLease(
        { backgroundJobLease: { findUnique: async () => { throw new Error("db down"); }, create: async () => null, update: async () => null, updateMany: async () => ({ count: 0 }) } } as any,
        "job-a",
        "owner-3",
        10_000,
        t0,
      ),
    ).toBe(false);
  });
});
