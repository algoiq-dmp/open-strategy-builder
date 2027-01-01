import type { Strategy, OptionLeg } from "@/types";
import type { BacktestConfig, BacktestResult, BacktestMetrics, TradeLog, EquityCurvePoint, MarketDataBar } from "./types";

// Board-lot defaults used when a leg does not carry an explicit lotSize.
// NIFTY/SENSEX values match the live contract master observed in this repo.
const MARKET_LOT_SIZES: Record<string, number> = {
  NIFTY: 65,
  BANKNIFTY: 30,
  FINNIFTY: 65,
  SENSEX: 20,
  BANKEX: 30,
  MIDCPNIFTY: 120,
};

export function resolveLotSize(strategy: Partial<Strategy>, leg: Partial<OptionLeg>, index = 0): number {
  const explicit = Number((leg as any).lotSize ?? (leg as any).lot_size);
  if (Number.isFinite(explicit) && explicit > 0) return Math.trunc(explicit);
  const rawUnderlying =
    (strategy as any)?.underlying ||
    strategy.market?.indices?.[0] ||
    strategy.market?.stocks?.[0] ||
    "";
  const underlying = String(rawUnderlying).trim().toUpperCase();
  return MARKET_LOT_SIZES[underlying] ?? 1;
}

function generateMockMarketData(config: BacktestConfig): MarketDataBar[] {
  const bars: MarketDataBar[] = [];
  const start = new Date(config.startDate);
  const end = new Date(config.endDate);
  let price = 18500;
  let iv = 0.15;

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const drift = (Math.random() - 0.498) * 60;
    const vol = (Math.random() * 0.015 + 0.005) * price;
    price = price + drift + (Math.random() - 0.5) * vol;
    price = Math.max(price, 10000);
    iv = Math.max(0.08, Math.min(0.45, iv + (Math.random() - 0.5) * 0.02));

    const dailyVol = price * (Math.random() * 0.02 + 0.005);
    bars.push({
      date: d.toISOString().slice(0, 10),
      open: price - dailyVol * (Math.random() * 0.5),
      high: price + dailyVol * Math.random(),
      low: price - dailyVol * Math.random(),
      close: price,
      volume: Math.floor(Math.random() * 500000 + 100000),
      iv,
    });
  }
  return bars;
}

function estimateOptionPrice(leg: OptionLeg, underlyingPrice: number, iv: number, dte: number): number {
  const isCall = leg.side === "CE";
  const strike = underlyingPrice + leg.strikeDistance;
  const moneyness = (underlyingPrice - strike) / (isCall ? strike : underlyingPrice);
  const timeValue = Math.sqrt(dte / 365) * iv * underlyingPrice * 0.4;
  const intrinsicValue = isCall
    ? Math.max(0, underlyingPrice - strike)
    : Math.max(0, strike - underlyingPrice);
  return intrinsicValue + timeValue * Math.max(0.1, 1 - Math.abs(moneyness) * 2);
}

function effectiveQuantity(leg: OptionLeg, config: BacktestConfig): number {
  const base = Number.isFinite(leg.quantity) && leg.quantity > 0 ? leg.quantity : 1;
  const multiplier =
    config.positionUnit === "LOTS" && Number.isFinite(config.positionSize) && config.positionSize > 0
      ? config.positionSize
      : 1;
  return base * multiplier;
}

function totalTradedUnits(legs: OptionLeg[], lotSizes: number[], config: BacktestConfig): number {
  return legs.reduce((sum, leg, idx) => sum + effectiveQuantity(leg, config) * lotSizes[idx], 0);
}

function simulatePnL(
  legs: OptionLeg[],
  entryPrices: number[],
  exitPrices: number[],
  lotSizes: number[],
  config: BacktestConfig,
): number {
  let pnl = 0;
  for (let i = 0; i < legs.length; i++) {
    const multiplier = legs[i].action === "BUY" ? 1 : -1;
    pnl +=
      (exitPrices[i] - entryPrices[i]) *
      multiplier *
      effectiveQuantity(legs[i], config) *
      lotSizes[i];
  }
  return pnl;
}

function notionalValue(
  legs: OptionLeg[],
  prices: number[],
  lotSizes: number[],
  config: BacktestConfig,
): number {
  return legs.reduce(
    (sum, leg, idx) => sum + Math.abs(prices[idx] || 0) * effectiveQuantity(leg, config) * lotSizes[idx],
    0,
  );
}

function simulateCosts(
  legs: OptionLeg[],
  entryPrices: number[],
  exitPrices: number[],
  lotSizes: number[],
  config: BacktestConfig,
): { commission: number; slippage: number } {
  const units = totalTradedUnits(legs, lotSizes, config);
  const entryNotional = notionalValue(legs, entryPrices, lotSizes, config);
  const exitNotional = notionalValue(legs, exitPrices, lotSizes, config);
  const turnover = entryNotional + exitNotional;

  const commission =
    config.commissionType === "PERCENT"
      ? (config.commissionPerLeg / 100) * turnover
      : units * config.commissionPerLeg;

  const slippage =
    config.slippageType === "PERCENT"
      ? (config.slippage / 100) * turnover
      : config.slippage * units * 2; // entry + exit

  return { commission, slippage };
}

function inferDirection(
  legs: OptionLeg[],
  entryPrices: number[],
  lotSizes: number[],
  config: BacktestConfig,
): "LONG" | "SHORT" {
  // Net credit (SELL premium > BUY premium) is a short strategy; net debit is long.
  let netCash = 0;
  legs.forEach((leg, idx) => {
    const sign = leg.action === "SELL" ? 1 : -1;
    netCash += sign * entryPrices[idx] * effectiveQuantity(leg, config) * lotSizes[idx];
  });
  return netCash >= 0 ? "SHORT" : "LONG";
}

export function runBacktest(strategy: Partial<Strategy>, config: BacktestConfig): BacktestResult {
  const startTime = Date.now();
  const legs = Array.isArray(strategy.legs) ? strategy.legs : [];
  if (legs.length === 0) {
    const duration = Date.now() - startTime;
    return {
      config,
      metrics: createEmptyMetrics(),
      trades: [],
      equityCurve: [],
      status: "FAILED",
      error: "Strategy has no legs configured",
      durationMs: duration,
    };
  }

  const lotSizes = legs.map((leg, idx) => resolveLotSize(strategy, leg, idx));
  const marketData = generateMockMarketData(config);
  if (marketData.length < 5) {
    return {
      config,
      metrics: createEmptyMetrics(),
      trades: [],
      equityCurve: [],
      status: "FAILED",
      error: "Not enough market data bars",
      durationMs: Date.now() - startTime,
    };
  }

  const trades: TradeLog[] = [];
  const equityCurve: EquityCurvePoint[] = [];
  let capital = config.initialCapital;
  let peakEquity = config.initialCapital;
  let maxDrawdown = 0;
  let maxDrawdownPercent = 0;
  let consecutiveLosses = 0;
  let maxConsecutiveLosses = 0;
  let consecutiveWins = 0;
  let maxConsecutiveWins = 0;
  let totalFees = 0;
  let totalSlippage = 0;

  let inPosition = false;
  let entryDate = "";
  let entryIndex = 0;
  let entryPrices: number[] = [];
  let currentTradeLegs: OptionLeg[] = [];

  for (let i = 0; i < marketData.length; i++) {
    const bar = marketData[i];
    const dte = Math.max(1, 30 - Math.floor(i / 5));

    if (!inPosition && i % 5 === 0) {
      entryPrices = legs.map((l) => estimateOptionPrice(l, bar.close, bar.iv || 0.15, dte));
      entryDate = bar.date;
      entryIndex = i;
      currentTradeLegs = legs.map((l) => ({ ...l }));
      inPosition = true;
    }

    if (inPosition) {
      const currentPrices = legs.map((l) => estimateOptionPrice(l, bar.close, bar.iv || 0.15, dte));
      const unrealizedPnL = simulatePnL(currentTradeLegs, entryPrices, currentPrices, lotSizes, config);

      const exitReason = (() => {
        if (i >= marketData.length - 1) return "END_OF_DATA";
        if (unrealizedPnL <= -config.initialCapital * 0.1) return "STOP_LOSS";
        if (unrealizedPnL >= config.initialCapital * 0.05) return "TARGET";
        if (dte <= 1) return "EXPIRY";
        return "";
      })();

      let equity: number;
      if (exitReason) {
        const { commission, slippage: slippageCost } = simulateCosts(
          currentTradeLegs,
          entryPrices,
          currentPrices,
          lotSizes,
          config,
        );
        const grossPnL = unrealizedPnL;
        const netPnL = grossPnL - commission - slippageCost;
        capital += netPnL;
        totalFees += commission;
        totalSlippage += slippageCost;

        const direction = inferDirection(currentTradeLegs, entryPrices, lotSizes, config);
        const trade: TradeLog = {
          id: `trade-${trades.length + 1}`,
          entryDate,
          exitDate: bar.date,
          direction,
          legs: currentTradeLegs.map((l, idx) => ({
            side: l.side,
            strike: bar.close + l.strikeDistance,
            entry: entryPrices[idx],
            exit: currentPrices[idx],
            quantity: l.quantity,
          })),
          entryPrice: entryPrices.reduce((s, p) => s + p, 0) / entryPrices.length,
          exitPrice: currentPrices.reduce((s, p) => s + p, 0) / currentPrices.length,
          pnl: netPnL,
          pnlPercent: (netPnL / config.initialCapital) * 100,
          barsHeld: i - entryIndex + 1,
          exitReason,
        };
        trades.push(trade);

        if (netPnL >= 0) { consecutiveWins++; consecutiveLosses = 0; }
        else { consecutiveLosses++; consecutiveWins = 0; }
        maxConsecutiveLosses = Math.max(maxConsecutiveLosses, consecutiveLosses);
        maxConsecutiveWins = Math.max(maxConsecutiveWins, consecutiveWins);

        inPosition = false;
        equity = capital;
      } else {
        equity = capital + unrealizedPnL;
      }

      if (equity > peakEquity) peakEquity = equity;
      const dd = Math.max(0, peakEquity - equity);
      const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
      if (dd > maxDrawdown) maxDrawdown = dd;
      if (ddPct > maxDrawdownPercent) maxDrawdownPercent = ddPct;

      equityCurve.push({
        date: bar.date,
        equity,
        drawdown: dd,
        drawdownPercent: ddPct,
      });
    }
  }

  const totalReturn = capital - config.initialCapital;
  const totalReturnPercent = (totalReturn / config.initialCapital) * 100;
  const winningTrades = trades.filter((t) => t.pnl > 0);
  const losingTrades = trades.filter((t) => t.pnl <= 0);
  const avgWin = winningTrades.length > 0 ? winningTrades.reduce((s, t) => s + t.pnl, 0) / winningTrades.length : 0;
  const avgLoss = losingTrades.length > 0 ? losingTrades.reduce((s, t) => s + t.pnl, 0) / losingTrades.length : 0;

  const returns = equityCurve.map((p, i) => i > 0 ? ((p.equity - equityCurve[i - 1].equity) / Math.max(equityCurve[i - 1].equity, 1)) : 0);
  const avgReturn = returns.reduce((s, r) => s + r, 0) / Math.max(returns.length, 1);
  const stdDev = Math.sqrt(returns.reduce((s, r) => s + (r - avgReturn) ** 2, 0) / Math.max(returns.length, 1));

  const negativeReturns = returns.filter((r) => r < 0);
  const negAvg = negativeReturns.reduce((s, r) => s + r, 0) / Math.max(negativeReturns.length, 1);
  const negStdDev = Math.sqrt(negativeReturns.reduce((s, r) => s + (r - negAvg) ** 2, 0) / Math.max(negativeReturns.length, 1));

  const metrics: BacktestMetrics = {
    totalReturn,
    totalReturnPercent,
    annualizedReturn: totalReturnPercent / (marketData.length / 252),
    maxDrawdown,
    maxDrawdownPercent,
    sharpeRatio: stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0,
    sortinoRatio: negStdDev > 0 ? (avgReturn / negStdDev) * Math.sqrt(252) : 0,
    winRate: trades.length > 0 ? (winningTrades.length / trades.length) * 100 : 0,
    profitFactor: losingTrades.length > 0
      ? Math.abs(
          winningTrades.reduce((s, t) => s + t.pnl, 0) /
            Math.min(-0.01, losingTrades.reduce((s, t) => s + t.pnl, 0)),
        )
      : trades.length > 0 ? Infinity : 0,
    totalTrades: trades.length,
    winningTrades: winningTrades.length,
    losingTrades: losingTrades.length,
    avgWin,
    avgLoss,
    maxConsecutiveLosses,
    maxConsecutiveWins,
    returnOverMaxDrawdown: maxDrawdown > 0 ? totalReturn / maxDrawdown : 0,
    totalFees,
    totalSlippage,
  };

  return {
    config,
    metrics,
    trades,
    equityCurve,
    status: "COMPLETED",
    durationMs: Date.now() - startTime,
  };
}

function createEmptyMetrics(): BacktestMetrics {
  return {
    totalReturn: 0, totalReturnPercent: 0, annualizedReturn: 0,
    maxDrawdown: 0, maxDrawdownPercent: 0, sharpeRatio: 0, sortinoRatio: 0,
    winRate: 0, profitFactor: 0, totalTrades: 0, winningTrades: 0, losingTrades: 0,
    avgWin: 0, avgLoss: 0, maxConsecutiveLosses: 0, maxConsecutiveWins: 0,
    returnOverMaxDrawdown: 0, totalFees: 0, totalSlippage: 0,
  };
}
