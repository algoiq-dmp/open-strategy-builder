import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

export interface BacktestInput {
  strategyId?: string;
  startDate: string;
  endDate: string;
  initialCapital: number;
  positionSize: number;
  positionUnit: 'LOTS' | 'PERCENT_CAPITAL';
  commissionPerLeg: number;
  commissionType: 'FLAT' | 'PERCENT';
  slippage: number;
  slippageType: 'POINTS' | 'PERCENT';
  dataSource?: 'mock' | 'api';
}

/** Synthetic engine lot convention (documented in disclaimer and cost model). */
export const SYNTHETIC_LOT_SIZE = 50;

function seedFrom(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SimLeg {
  action: string;
  side: string;
  strikeMethod?: string;
  strikeDistance: number;
  quantity: number;
}

export interface AppliedSyntheticRules {
  stopLossType: string;
  stopLossAmount: number;
  targetType: string;
  targetAmount: number;
  fallbackStopLossUsed: boolean;
  fallbackTargetUsed: boolean;
  unsupportedConfiguredRules: string[];
  strikeStepAssumption: string;
  costModel: string;
  syntheticLotSize: number;
}

/**
 * Sprint 32 — server-side backtest endpoint replacing the dead
 * `POST /api/backtest/:strategyId` reference. Deterministic synthetic option
 * paths (seeded from strategy id + date range) using the same payoff model as
 * the client engine. It is explicitly synthetic — not historical market data —
 * and every result carries `synthetic: true` + a disclaimer.
 */
@Injectable()
export class BacktestService {
  constructor(private readonly prisma: PrismaService) {}

  async run(strategyId: string, input: BacktestInput) {
    if (!strategyId) throw new BadRequestException('strategyId is required');
    if (!input?.startDate || !input?.endDate) {
      throw new BadRequestException('startDate and endDate are required');
    }
    const initialCapital = Number(input.initialCapital);
    if (!Number.isFinite(initialCapital) || initialCapital <= 0) {
      throw new BadRequestException('initialCapital must be a positive number');
    }
    const positionSize = input.positionSize === undefined ? 1 : Number(input.positionSize);
    if (!Number.isFinite(positionSize) || positionSize <= 0) {
      throw new BadRequestException('positionSize must be a positive number');
    }
    const commissionPerLeg = input.commissionPerLeg === undefined ? 0 : Number(input.commissionPerLeg);
    if (!Number.isFinite(commissionPerLeg) || commissionPerLeg < 0) {
      throw new BadRequestException('commissionPerLeg must be a non-negative number');
    }
    const slippage = input.slippage === undefined ? 0 : Number(input.slippage);
    if (!Number.isFinite(slippage) || slippage < 0) {
      throw new BadRequestException('slippage must be a non-negative number');
    }
    const commissionType = input.commissionType ?? 'FLAT';
    if (commissionType !== 'FLAT' && commissionType !== 'PERCENT') {
      throw new BadRequestException("commissionType must be 'FLAT' or 'PERCENT'");
    }
    const slippageType = input.slippageType ?? 'POINTS';
    if (slippageType !== 'POINTS' && slippageType !== 'PERCENT') {
      throw new BadRequestException("slippageType must be 'POINTS' or 'PERCENT'");
    }
    const start = new Date(input.startDate);
    const end = new Date(input.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('startDate/endDate must be valid dates');
    }
    if (end.getTime() < start.getTime()) {
      throw new BadRequestException('endDate must be on or after startDate');
    }
    const daySpan = Math.round((end.getTime() - start.getTime()) / 86400000);
    if (daySpan > 3660) throw new BadRequestException('date range is too large (max 10 years)');

    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      include: { legs: { where: { enabled: true }, orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) throw new NotFoundException(`strategy ${strategyId} not found`);

    const startedAt = Date.now();
    const config = {
      strategyId,
      startDate: input.startDate.slice(0, 10),
      endDate: input.endDate.slice(0, 10),
      initialCapital,
      positionSize,
      positionUnit: input.positionUnit ?? 'LOTS',
      commissionPerLeg,
      commissionType,
      slippage,
      slippageType,
      dataSource: 'mock' as const,
    };
    const legs: SimLeg[] = strategy.legs.map((leg) => ({
      action: leg.action,
      side: leg.side,
      strikeMethod: leg.strikeMethod ?? 'ATM',
      strikeDistance: leg.strikeDistance ?? 0,
      quantity: leg.quantity ?? 1,
    }));
    const unsupportedConfiguredRules: string[] = [];
    const stopCfg = (strategy as any).stopLossConfig;
    const exitCfg = (strategy as any).exitConfig;
    const currencyStopTypes = new Set(['COMBINED_PREMIUM', 'LEG_PREMIUM', 'PORTFOLIO']);
    let stopLossType = 'SYNTHETIC_DEFAULT_10PCT_CAPITAL';
    let stopLossAmount = initialCapital * 0.1;
    let fallbackStopLossUsed = true;
    if (stopCfg && typeof stopCfg === 'object' && stopCfg.enabled !== false) {
      const rawType = String(stopCfg.type ?? 'COMBINED_PREMIUM').toUpperCase();
      const emergency = Number(stopCfg.emergencyStop) || 0;
      const value = Number(stopCfg.value) || 0;
      if (emergency > 0) {
        stopLossType = 'EMERGENCY';
        stopLossAmount = emergency;
        fallbackStopLossUsed = false;
      } else if (currencyStopTypes.has(rawType) && value > 0) {
        stopLossType = rawType;
        stopLossAmount = value;
        fallbackStopLossUsed = false;
      } else if (rawType) {
        unsupportedConfiguredRules.push(`stopLoss:${rawType}`);
      }
    }
    const targetTypes = new Set(['TARGET_POINTS', 'TARGET_PERCENT', 'PREMIUM']);
    let targetType = 'SYNTHETIC_DEFAULT_5PCT_CAPITAL';
    let targetAmount = initialCapital * 0.05;
    let fallbackTargetUsed = true;
    if (exitCfg && typeof exitCfg === 'object' && exitCfg.enabled !== false) {
      const rawType = String(exitCfg.type ?? 'TARGET_POINTS').toUpperCase();
      const value = Number(exitCfg.value) || 0;
      const pct = Number(exitCfg.percentage) || 0;
      if (targetTypes.has(rawType)) {
        targetType = rawType;
        targetAmount = rawType === 'TARGET_PERCENT'
          ? (pct > 0 ? initialCapital * (pct / 100) : value)
          : value;
        if (targetAmount > 0) fallbackTargetUsed = false;
        else { targetAmount = initialCapital * 0.05; targetType = 'SYNTHETIC_DEFAULT_5PCT_CAPITAL'; }
      } else if (rawType) {
        unsupportedConfiguredRules.push(`exit:${rawType}`);
      }
    }
    let strikeStepAssumption = 'step = 50 points when spot >= 15000 else 10; CE/OTM adds steps, PE/OTM subtracts steps, ITM inverts';
    const costModel =
      'Slippage (POINTS or PERCENT) and commission (FLAT or PERCENT) are applied per leg on both entry and exit; ' +
      'POINTS is price points per underlying unit, PERCENT is % of leg price; FLAT commission is per lot per side; ' +
      `synthetic lot size is ${SYNTHETIC_LOT_SIZE} units per lot`;
    const appliedRules: AppliedSyntheticRules = {
      stopLossType,
      stopLossAmount,
      targetType,
      targetAmount,
      fallbackStopLossUsed,
      fallbackTargetUsed,
      unsupportedConfiguredRules,
      strikeStepAssumption,
      costModel,
      syntheticLotSize: SYNTHETIC_LOT_SIZE,
    };
    const emptyMetrics = () => ({
      totalReturn: 0,
      totalReturnPercent: 0,
      annualizedReturn: 0,
      maxDrawdown: 0,
      maxDrawdownPercent: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      winRate: 0,
      profitFactor: 0,
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      avgWin: 0,
      avgLoss: 0,
      maxConsecutiveLosses: 0,
      maxConsecutiveWins: 0,
      returnOverMaxDrawdown: 0,
      totalFees: 0,
      totalSlippage: 0,
    });
    if (legs.length === 0) {
      return {
        config,
        metrics: emptyMetrics(),
        trades: [],
        equityCurve: [],
        status: 'FAILED',
        error: 'Strategy has no legs configured',
        durationMs: Date.now() - startedAt,
        synthetic: true,
      };
    }

    const rand = seedFrom(`${strategyId}|${config.startDate}|${config.endDate}`);
    const bars: Array<{ date: string; close: number; iv: number }> = [];
    let price = 18500;
    let iv = 0.15;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      const drift = (rand() - 0.498) * 60;
      const vol = (rand() * 0.015 + 0.005) * price;
      price = Math.max(10000, price + drift + (rand() - 0.5) * vol);
      iv = Math.max(0.08, Math.min(0.45, iv + (rand() - 0.5) * 0.02));
      bars.push({ date: d.toISOString().slice(0, 10), close: Math.round(price * 100) / 100, iv });
      if (bars.length >= 1500) break;
    }
    if (bars.length < 5) {
      return {
        config,
        metrics: emptyMetrics(),
        trades: [],
        equityCurve: [],
        status: 'FAILED',
        error: 'Not enough market data bars in the selected range',
        durationMs: Date.now() - startedAt,
        synthetic: true,
      };
    }

    const syntheticStrike = (leg: SimLeg, spot: number): number => {
      const step = spot >= 15000 ? 50 : 10;
      const sideDirection = leg.side === 'CE' ? 1 : -1;
      const itm = String(leg.strikeMethod ?? '').toUpperCase() === 'ITM' ? -1 : 1;
      const steps = (Number(leg.strikeDistance) || 0) * sideDirection * itm;
      return Math.max(1, Math.round((spot + steps * step) * 100) / 100);
    };
    const optionPrice = (leg: SimLeg, spot: number, sigma: number, dte: number): number => {
      const isCall = leg.side === 'CE';
      const strike = syntheticStrike(leg, spot);
      const moneyness = (spot - strike) / (isCall ? strike : spot);
      const timeValue = Math.sqrt(dte / 365) * sigma * spot * 0.4;
      const intrinsic = isCall ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
      return intrinsic + timeValue * Math.max(0.1, 1 - Math.abs(moneyness) * 2);
    };
    const legUnits = (leg: SimLeg): number => Math.max(0, Number(leg.quantity) || 0) * SYNTHETIC_LOT_SIZE;
    const sideMultiplier = (leg: SimLeg): number => (String(leg.action).toUpperCase() === 'BUY' ? 1 : -1);
    const slippagePerUnit = (price: number): number => {
      if (config.slippage <= 0) return 0;
      return config.slippageType === 'PERCENT'
        ? Math.max(0, price) * (config.slippage / 100)
        : config.slippage;
    };
    const legCommissionCost = (leg: SimLeg, price: number): number => {
      if (config.commissionPerLeg <= 0) return 0;
      return config.commissionType === 'PERCENT'
        ? Math.max(0, price) * (config.commissionPerLeg / 100) * legUnits(leg)
        : Math.max(0, Number(leg.quantity) || 0) * config.commissionPerLeg;
    };
    const legSideCosts = (leg: SimLeg, price: number): { fees: number; slippage: number } => ({
      fees: legCommissionCost(leg, price),
      slippage: slippagePerUnit(price) * legUnits(leg),
    });
    const sideCosts = (prices: number[]): { fees: number; slippage: number; total: number } => {
      let fees = 0;
      let slippageCost = 0;
      for (let i = 0; i < legs.length; i += 1) {
        const side = legSideCosts(legs[i], prices[i] ?? 0);
        fees += side.fees;
        slippageCost += side.slippage;
      }
      return { fees, slippage: slippageCost, total: fees + slippageCost };
    };
    const grossPnlFor = (entry: number[], exit: number[]): number => {
      let pnl = 0;
      for (let i = 0; i < legs.length; i += 1) {
        pnl += (exit[i] - entry[i]) * sideMultiplier(legs[i]) * legUnits(legs[i]);
      }
      return pnl;
    };

    const trades: Array<Record<string, unknown>> = [];
    const equityCurve: Array<{ date: string; equity: number; drawdown: number; drawdownPercent: number }> = [];
    let capital = initialCapital;
    let peak = initialCapital;
    let inPosition = false;
    let entryDate = '';
    let entryPrices: number[] = [];
    let entryCosts = { fees: 0, slippage: 0, total: 0 };
    let wins = 0;
    let losses = 0;
    let maxWins = 0;
    let maxLosses = 0;
    let totalFees = 0;
    let totalSlippage = 0;

    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i];
      const dte = Math.max(1, 30 - Math.floor(i / 5));
      if (!inPosition && i % 5 === 0) {
        entryPrices = legs.map((l) => optionPrice(l, bar.close, bar.iv, dte));
        entryDate = bar.date;
        entryCosts = sideCosts(entryPrices);
        inPosition = true;
      }
      if (!inPosition) continue;
      const current = legs.map((l) => optionPrice(l, bar.close, bar.iv, dte));
      const exitCosts = sideCosts(current);
      const grossUnrealized = grossPnlFor(entryPrices, current);
      const unrealizedNet = grossUnrealized - entryCosts.total - exitCosts.total;
      const equity = capital + unrealizedNet;
      let exitReason = '';
      if (i >= bars.length - 1) exitReason = 'END_OF_DATA';
      else if (unrealizedNet <= -stopLossAmount) exitReason = fallbackStopLossUsed ? 'STOP_LOSS' : `STOP_LOSS(${stopLossType})`;
      else if (unrealizedNet >= targetAmount) exitReason = fallbackTargetUsed ? 'TARGET' : `TARGET(${targetType})`;
      else if (dte <= 1) exitReason = 'EXPIRY';
      if (exitReason) {
        const fees = entryCosts.fees + exitCosts.fees;
        const slip = entryCosts.slippage + exitCosts.slippage;
        const totalCosts = fees + slip;
        const net = grossUnrealized - totalCosts;
        capital += net;
        totalFees += fees;
        totalSlippage += slip;
        trades.push({
          id: `trade-${trades.length + 1}`,
          entryDate,
          exitDate: bar.date,
          direction: 'LONG',
          legs: legs.map((l, idx) => {
            const entryPrice = entryPrices[idx];
            const exitPrice = current[idx];
            const entrySide = legSideCosts(l, entryPrice);
            const exitSide = legSideCosts(l, exitPrice);
            const entrySlipPerUnit = slippagePerUnit(entryPrice);
            const exitSlipPerUnit = slippagePerUnit(exitPrice);
            const direction = sideMultiplier(l);
            return {
              side: l.side,
              action: l.action,
              strike: syntheticStrike(l, bar.close),
              entry: entryPrice,
              exit: exitPrice,
              // Adverse fills: BUY pays more on entry and receives less on exit; SELL receives less on entry and pays more on exit.
              entryFill: entryPrice + direction * entrySlipPerUnit,
              exitFill: exitPrice - direction * exitSlipPerUnit,
              quantity: l.quantity,
              units: legUnits(l),
              entrySlippage: entrySide.slippage,
              exitSlippage: exitSide.slippage,
              entryCommission: entrySide.fees,
              exitCommission: exitSide.fees,
            };
          }),
          entryPrice: entryPrices.reduce((s, p) => s + p, 0) / entryPrices.length,
          exitPrice: current.reduce((s, p) => s + p, 0) / current.length,
          grossPnl: grossUnrealized,
          totalFees: fees,
          totalSlippage: slip,
          totalCosts,
          pnl: net,
          pnlPercent: (net / initialCapital) * 100,
          barsHeld: (i % 5) + 1,
          exitReason,
        });
        if (net >= 0) {
          wins += 1;
          maxWins = Math.max(maxWins, wins);
          losses = 0;
        } else {
          losses += 1;
          maxLosses = Math.max(maxLosses, losses);
          wins = 0;
        }
        inPosition = false;
      }
      // Equity is always post-cost: entry costs are incurred at entry, exit costs are
      // marked at current prices and realized on exit (net capital change equals equity).
      const barEquity = exitReason ? capital : equity;
      if (barEquity > peak) peak = barEquity;
      const dd = peak - barEquity;
      const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
      equityCurve.push({ date: bar.date, equity: barEquity, drawdown: dd, drawdownPercent: ddPct });
    }

    const totalReturn = capital - initialCapital;
    const totalReturnPercent = (totalReturn / initialCapital) * 100;
    const winningTrades = trades.filter((t) => (t.pnl as number) > 0);
    const losingTrades = trades.filter((t) => (t.pnl as number) <= 0);
    const avgWin =
      winningTrades.length > 0
        ? winningTrades.reduce((s, t) => s + (t.pnl as number), 0) / winningTrades.length
        : 0;
    const avgLoss =
      losingTrades.length > 0
        ? losingTrades.reduce((s, t) => s + (t.pnl as number), 0) / losingTrades.length
        : 0;
    const returns = equityCurve.map((p, i) =>
      i > 0 ? (p.equity - equityCurve[i - 1].equity) / Math.max(equityCurve[i - 1].equity, 1) : 0,
    );
    const avgReturn = returns.reduce((s, r) => s + r, 0) / Math.max(returns.length, 1);
    const std = Math.sqrt(
      returns.reduce((s, r) => s + (r - avgReturn) ** 2, 0) / Math.max(returns.length, 1),
    );
    const neg = returns.filter((r) => r < 0);
    const negAvg = neg.reduce((s, r) => s + r, 0) / Math.max(neg.length, 1);
    const negStd = Math.sqrt(
      neg.reduce((s, r) => s + (r - negAvg) ** 2, 0) / Math.max(neg.length, 1),
    );
    const maxEquity = equityCurve.reduce((max, p) => Math.max(max, p.equity), initialCapital);
    const maxDD = maxEquity - equityCurve.reduce((min, p) => Math.min(min, p.equity), maxEquity);

    return {
      config,
      metrics: {
        totalReturn,
        totalReturnPercent,
        annualizedReturn: totalReturnPercent / (bars.length / 252),
        maxDrawdown: maxDD,
        maxDrawdownPercent: maxEquity > 0 ? (maxDD / maxEquity) * 100 : 0,
        sharpeRatio: std > 0 ? (avgReturn / std) * Math.sqrt(252) : 0,
        sortinoRatio: negStd > 0 ? (avgReturn / negStd) * Math.sqrt(252) : 0,
        winRate: trades.length > 0 ? (winningTrades.length / trades.length) * 100 : 0,
        profitFactor:
          losingTrades.length > 0
            ? Math.abs(
                winningTrades.reduce((s, t) => s + (t.pnl as number), 0) /
                  Math.max(Math.abs(losingTrades.reduce((s, t) => s + (t.pnl as number), 0)), 0.01),
              )
            : trades.length > 0
              ? 0
              : 0,
        totalTrades: trades.length,
        winningTrades: winningTrades.length,
        losingTrades: losingTrades.length,
        avgWin,
        avgLoss,
        maxConsecutiveLosses: maxLosses,
        maxConsecutiveWins: maxWins,
        returnOverMaxDrawdown: maxDD > 0 ? totalReturn / maxDD : 0,
        totalFees,
        totalSlippage,
      },
      trades,
      equityCurve,
      status: 'COMPLETED',
      durationMs: Date.now() - startedAt,
      synthetic: true,
      appliedRules,
      disclaimer:
        'Backtest uses deterministic synthetic option paths (assumed prices/IV/strike steps), not historical market data. ' +
        'Configured currency stop-loss/target thresholds are applied to synthetic net PnL after costs; unsupported rule types are reported in appliedRules.unsupportedConfiguredRules and are not simulated. ' +
        costModel + '.',
    };
  }
}
