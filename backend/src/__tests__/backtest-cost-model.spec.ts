import { describe, it, expect, vi } from 'vitest';
import { BacktestService, SYNTHETIC_LOT_SIZE } from '../modules/enterprise/backtest.service';
import type { BacktestInput } from '../modules/enterprise/backtest.service';

const baseInput: BacktestInput = {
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
};

function makeService(legs: Array<Record<string, any>> = [
  { action: 'SELL', side: 'CE', strikeDistance: 0, quantity: 2 },
]): BacktestService {
  return new BacktestService({
    strategy: {
      findUnique: vi.fn(async () => ({
        id: 'strat-bt',
        name: 'Backtest cost test',
        // Huge thresholds isolate cost math: only END_OF_DATA exits, one deterministic trade.
        stopLossConfig: { enabled: true, type: 'PORTFOLIO', value: 1_000_000_000 },
        exitConfig: { enabled: true, type: 'TARGET_POINTS', value: 1_000_000_000 },
        legs,
      })),
    },
  } as any);
}

const run = (service: BacktestService, overrides: Partial<BacktestInput> = {}) =>
  service.run('strat-bt', { ...baseInput, ...overrides });

const closeTo = (actual: number, expected: number, digits = 6) => {
  expect(actual).toBeCloseTo(expected, digits);
};

describe('backtest cost model (PC-05-01 / P1-01)', () => {
  it('rejects negative or non-finite slippage/commission/position inputs', async () => {
    const service = makeService();
    await expect(run(service, { slippage: -1 })).rejects.toThrow(/slippage must be a non-negative number/);
    await expect(run(service, { commissionPerLeg: -0.5 })).rejects.toThrow(/commissionPerLeg must be a non-negative number/);
    await expect(run(service, { positionSize: 0 })).rejects.toThrow(/positionSize must be a positive number/);
    await expect(run(service, { slippage: Number.NaN })).rejects.toThrow(/slippage must be a non-negative number/);
    await expect(run(service, { commissionPerLeg: Number.POSITIVE_INFINITY })).rejects.toThrow(/commissionPerLeg must be a non-negative number/);
  });

  it('applies POINTS slippage per leg on both entry and exit and reduces PnL exactly', async () => {
    const service = makeService();
    const zero = await run(service);
    const withSlip = await run(service, { slippage: 1.5, slippageType: 'POINTS' });
    expect(zero.status).toBe('COMPLETED');
    expect(zero.synthetic).toBe(true);
    expect(zero.metrics.totalTrades).toBeGreaterThan(0);
    expect(withSlip.metrics.totalTrades).toBe(zero.metrics.totalTrades);

    // quantity 2 lots x SYNTHETIC_LOT_SIZE units, slippage 1.5 points on each side.
    const units = 2 * SYNTHETIC_LOT_SIZE;
    const expectedSlippage = 1.5 * units * 2;
    closeTo(withSlip.metrics.totalSlippage, expectedSlippage);
    closeTo(withSlip.metrics.totalReturn, zero.metrics.totalReturn - expectedSlippage);
    const trade = withSlip.trades[0] as any;
    closeTo(trade.totalSlippage, expectedSlippage);
    closeTo(trade.legs[0].entrySlippage, 1.5 * units);
    closeTo(trade.legs[0].exitSlippage, 1.5 * units);
    closeTo(trade.pnl, trade.grossPnl - trade.totalCosts);
    expect(withSlip.appliedRules).toMatchObject({
      syntheticLotSize: SYNTHETIC_LOT_SIZE,
      costModel: expect.stringContaining('entry and exit'),
    });
    expect(withSlip.disclaimer).toMatch(/Slippage \(POINTS or PERCENT\)/);
  });

  it('applies adverse fills for both BUY and SELL legs', async () => {
    for (const action of ['BUY', 'SELL'] as const) {
      const service = makeService([{ action, side: 'CE', strikeDistance: 0, quantity: 1 }]);
      const zero = await run(service);
      const slipped = await run(service, { slippage: 2, slippageType: 'POINTS' });
      const units = 1 * SYNTHETIC_LOT_SIZE;
      const expectedTotalSlip = 2 * units * 2;
      closeTo(slipped.metrics.totalSlippage, expectedTotalSlip);
      closeTo(slipped.metrics.totalReturn, zero.metrics.totalReturn - expectedTotalSlip);
      const leg = (slipped.trades[0] as any).legs[0];
      if (action === 'BUY') {
        closeTo(leg.entryFill, leg.entry + 2);
        closeTo(leg.exitFill, leg.exit - 2);
      } else {
        closeTo(leg.entryFill, leg.entry - 2);
        closeTo(leg.exitFill, leg.exit + 2);
      }
      closeTo(leg.entryFill - leg.entry, action === 'BUY' ? 2 : -2);
      closeTo(leg.exitFill - leg.exit, action === 'BUY' ? -2 : 2);
    }
  });

  it('implements PERCENT slippage and PERCENT commission against leg notional', async () => {
    const service = makeService([{ action: 'SELL', side: 'CE', strikeDistance: 0, quantity: 2 }]);
    const result = await run(service, {
      slippage: 1,
      slippageType: 'PERCENT',
      commissionPerLeg: 2,
      commissionType: 'PERCENT',
    });
    expect(result.status).toBe('COMPLETED');
    let expectedSlippage = 0;
    let expectedFees = 0;
    for (const t of result.trades as any[]) {
      for (const leg of t.legs) {
        expectedSlippage += (leg.entry + leg.exit) * 0.01 * leg.units;
        expectedFees += (leg.entry + leg.exit) * 0.02 * leg.units;
      }
    }
    expect(expectedSlippage).toBeGreaterThan(0);
    closeTo(result.metrics.totalSlippage, expectedSlippage, 4);
    closeTo(result.metrics.totalFees, expectedFees, 4);
    const trade = result.trades[0] as any;
    closeTo(trade.pnl, trade.grossPnl - trade.totalCosts);
    closeTo(trade.totalCosts, trade.totalFees + trade.totalSlippage);
  });

  it('implements FLAT commission on both entry and exit per lot', async () => {
    const service = makeService([{ action: 'SELL', side: 'CE', strikeDistance: 0, quantity: 2 }]);
    const result = await run(service, { commissionPerLeg: 20, commissionType: 'FLAT' });
    const trade = result.trades[0] as any;
    // 2 lots x 20 per side = 40 each side, 80 total.
    closeTo(trade.legs[0].entryCommission, 40);
    closeTo(trade.legs[0].exitCommission, 40);
    closeTo(trade.totalFees, 80);
    closeTo(result.metrics.totalFees, 80);
    closeTo(result.metrics.totalReturn, (await run(service)).metrics.totalReturn - 80);
  });

  it('reconciles trades, totals, and equity curve and is deterministic', async () => {
    const service = makeService();
    const input = { slippage: 0.75, slippageType: 'PERCENT' as const, commissionPerLeg: 10, commissionType: 'FLAT' as const };
    const first = await run(service, input);
    const second = await run(service, input);
    expect(first.metrics).toEqual(second.metrics);
    expect(first.trades).toEqual(second.trades);
    expect(first.equityCurve).toEqual(second.equityCurve);

    const trades = first.trades as any[];
    const sumPnl = trades.reduce((s, t) => s + t.pnl, 0);
    const sumFees = trades.reduce((s, t) => s + t.totalFees, 0);
    const sumSlip = trades.reduce((s, t) => s + t.totalSlippage, 0);
    closeTo(first.metrics.totalReturn, sumPnl, 4);
    closeTo(first.metrics.totalFees, sumFees, 4);
    closeTo(first.metrics.totalSlippage, sumSlip, 4);
    closeTo(first.metrics.totalFees + first.metrics.totalSlippage, trades.reduce((s, t) => s + t.totalCosts, 0), 4);
    // Last trade exits at END_OF_DATA and exit-bar equity reflects realized net capital.
    const last = first.equityCurve[first.equityCurve.length - 1];
    closeTo(last.equity, baseInput.initialCapital + first.metrics.totalReturn, 4);
    const lastTradeExitDate = trades[trades.length - 1].exitDate;
    expect(last.date).toBe(lastTradeExitDate);
  });
});
