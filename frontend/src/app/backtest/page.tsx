"use client";

import React, { useState, useEffect } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";
import { Card, Button, Badge, Label } from "@/components/ui";
import { runBacktestOnStrategy } from "@/services/backtest-service";
import { StrategyService, type StrategyListItem } from "@/services/backend-service";
import type { BacktestConfig, BacktestResult, BacktestMetrics, TradeLog, EquityCurvePoint } from "@/lib/backtesting";
import { DEFAULT_BACKTEST_CONFIG, formatCurrency, formatPercent } from "@/lib/backtesting";
import { Play, RotateCcw, TrendingUp, TrendingDown, BarChart3, AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/layout";

type PageState = "form" | "running" | "results" | "error";

export default function BacktestPage() {
  const [strategies, setStrategies] = useState<StrategyListItem[]>([]);
  const [state, setState] = useState<PageState>("form");
  const [config, setConfig] = useState<BacktestConfig>(DEFAULT_BACKTEST_CONFIG);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    StrategyService.list().then((items) => {
      setStrategies(items || []);
    }).catch(() => {
      setStrategies([]);
    });
  }, []);

  const runTest = async () => {
    if (!config.strategyId) {
      setError("Select a strategy first");
      setState("error");
      return;
    }
    setState("running");
    setError("");
    try {
      const strategy = await StrategyService.getById(config.strategyId);
      const res = await runBacktestOnStrategy(strategy as any, config);
      if (res.success && res.data) {
        setResult(res.data);
        setState("results");
      } else {
        setError(res.error || "Backtest failed");
        setState("error");
      }
    } catch (err: any) {
      setError(err.message);
      setState("error");
    }
  };

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-6">
          <div>
            <PageHeader helpTopic="backtesting"
              title="Backtesting"
              subtitle="Deterministic synthetic option paths via the backend engine — not historical market data"
              className="pb-0"
            />
            <Badge variant="warning" size="sm" className="mt-1">SYNTHETIC PATHS</Badge>
          </div>

          <Card className="p-6">
            <h2 className="font-semibold mb-4">Configuration</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label>Strategy</Label>
                <select
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.strategyId}
                  onChange={(e) => setConfig({ ...config, strategyId: e.target.value })}
                >
                  <option value="">Select a strategy</option>
                  {strategies.map((s) => (
                    <option key={s.id} value={s.id}>{s.name || s.id}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Start Date</Label>
                <input
                  type="date"
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.startDate}
                  onChange={(e) => setConfig({ ...config, startDate: e.target.value })}
                />
              </div>
              <div>
                <Label>End Date</Label>
                <input
                  type="date"
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.endDate}
                  onChange={(e) => setConfig({ ...config, endDate: e.target.value })}
                />
              </div>
              <div>
                <Label>Initial Capital (₹)</Label>
                <input
                  type="number"
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.initialCapital}
                  onChange={(e) => setConfig({ ...config, initialCapital: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Position Size (lots)</Label>
                <input
                  type="number"
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.positionSize}
                  onChange={(e) => setConfig({ ...config, positionSize: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Commission per Leg {config.commissionType === "PERCENT" ? "(%)" : "(₹)"}</Label>
                <input
                  type="number"
                  min={0}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.commissionPerLeg}
                  onChange={(e) => setConfig({ ...config, commissionPerLeg: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Commission Type</Label>
                <select
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.commissionType}
                  onChange={(e) => setConfig({ ...config, commissionType: e.target.value as BacktestConfig["commissionType"] })}
                >
                  <option value="FLAT">FLAT (₹ per lot per side)</option>
                  <option value="PERCENT">PERCENT (% of premium per side)</option>
                </select>
              </div>
              <div>
                <Label>Slippage {config.slippageType === "PERCENT" ? "(%)" : "(points)"}</Label>
                <input
                  type="number"
                  min={0}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.slippage}
                  onChange={(e) => setConfig({ ...config, slippage: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Slippage Type</Label>
                <select
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.slippageType}
                  onChange={(e) => setConfig({ ...config, slippageType: e.target.value as BacktestConfig["slippageType"] })}
                >
                  <option value="POINTS">POINTS (per unit)</option>
                  <option value="PERCENT">PERCENT (% of leg price)</option>
                </select>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Costs are applied per leg on both entry and exit (adverse to BUY/SELL). Synthetic lot size is 50 units per lot.
            </p>
            <div className="mt-4 flex gap-3">
              <Button onClick={runTest} disabled={state === "running"}>
                {state === "running" ? (
                  <>Running... <RotateCcw className="ml-2 h-4 w-4 animate-spin" /></>
                ) : (
                  <><Play className="mr-2 h-4 w-4" /> Run Backtest</>
                )}
              </Button>
            </div>
          </Card>

          {state === "running" && (
            <Card className="p-8 text-center">
              <RotateCcw className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
              <p className="mt-4 text-muted-foreground">Running backtest simulation...</p>
            </Card>
          )}

          {state === "error" && (
            <Card className="p-6 border-destructive/50">
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                <p className="font-medium">Backtest Failed</p>
              </div>
              <p className="text-sm text-muted-foreground mt-2">{error}</p>
            </Card>
          )}

          {state === "results" && result && (
            <>
              <p className="text-xs text-muted-foreground">
                Methodology: deterministic simulated option paths seeded from strategy + date range
                (assumed prices and IV). Slippage (POINTS/PERCENT) and commission (FLAT/PERCENT) are applied
                per leg on entry and exit using a synthetic 50-unit lot; stop/target levels use net PnL after costs.
                This is not historical market data and does not predict live profitability.
              </p>
              <ResultsView result={result} />
            </>
          )}
        </div>
      </AnimatedPage>
    </AppShell>
  );
}

function ResultsView({ result }: { result: BacktestResult }) {
  const m = result.metrics;
  const isPositive = m.totalReturn >= 0;
  const equityCurve = result.equityCurve;
  const maxEq = Math.max(...equityCurve.map((p) => p.equity), result.config.initialCapital);
  const minEq = Math.min(...equityCurve.map((p) => p.equity), result.config.initialCapital);
  const range = maxEq - minEq || 1;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 xl:grid-cols-7">
        <MetricCard label="Total Return" value={formatCurrency(m.totalReturn)} sub={formatPercent(m.totalReturnPercent)} color={isPositive ? "text-market-bullish" : "text-market-bearish"} />
        <MetricCard label="Max Drawdown" value={formatCurrency(m.maxDrawdown)} sub={formatPercent(m.maxDrawdownPercent)} color="text-destructive" />
        <MetricCard label="Sharpe Ratio" value={m.sharpeRatio.toFixed(2)} sub={`Sortino: ${m.sortinoRatio.toFixed(2)}`} />
        <MetricCard label="Win Rate" value={`${m.winRate.toFixed(1)}%`} sub={`${m.winningTrades}W / ${m.losingTrades}L`} />
        <MetricCard label="Profit Factor" value={m.profitFactor === Infinity ? "âˆž" : m.profitFactor.toFixed(2)} sub={`${m.totalTrades} trades`} />
        <MetricCard label="Total Fees" value={formatCurrency(m.totalFees)} sub="Entry + exit commission" />
        <MetricCard label="Total Slippage" value={formatCurrency(m.totalSlippage)} sub="Entry + exit slippage" />
      </div>

      <Card className="p-6">
        <h3 className="font-semibold mb-3">Equity Curve</h3>
        <div className="relative h-48 bg-muted/30 rounded-lg overflow-hidden">
          {equityCurve.length > 1 && (
            <svg viewBox={`0 0 ${equityCurve.length} 100`} className="w-full h-full" preserveAspectRatio="none">
              <defs>
                <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isPositive ? "rgb(34,197,94)" : "rgb(239,68,68)"} stopOpacity="0.2" />
                  <stop offset="100%" stopColor={isPositive ? "rgb(34,197,94)" : "rgb(239,68,68)"} stopOpacity="0" />
                </linearGradient>
              </defs>
              <polygon
                points={`0,${100 - ((equityCurve[0].equity - minEq) / range) * 100} ${equityCurve.map((p, i) => `${i},${100 - ((p.equity - minEq) / range) * 100}`).join(" ")} ${equityCurve.length - 1},100 0,100`}
                fill="url(#equityGrad)"
              />
              <polyline
                points={equityCurve.map((p, i) => `${i},${100 - ((p.equity - minEq) / range) * 100}`).join(" ")}
                fill="none"
                stroke={isPositive ? "rgb(34,197,94)" : "rgb(239,68,68)"}
                strokeWidth="2"
              />
            </svg>
          )}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground mt-2">
          <span>{equityCurve[0]?.date}</span>
          <span>{equityCurve[equityCurve.length - 1]?.date}</span>
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="font-semibold mb-3">Trade Log ({result.trades.length} trades)</h3>
        {result.trades.length === 0 ? (
          <p className="text-sm text-muted-foreground">No trades were generated during the backtest period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="pb-2 pr-4">#</th>
                  <th className="pb-2 pr-4">Entry</th>
                  <th className="pb-2 pr-4">Exit</th>
                  <th className="pb-2 pr-4">Reason</th>
                  <th className="pb-2 pr-4 text-right">PnL</th>
                  <th className="pb-2 pr-4 text-right">Return</th>
                </tr>
              </thead>
              <tbody>
                {result.trades.map((t, i) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="py-2 pr-4">{i + 1}</td>
                    <td className="py-2 pr-4">{t.entryDate}</td>
                    <td className="py-2 pr-4">{t.exitDate}</td>
                    <td className="py-2 pr-4"><Badge variant="outline">{t.exitReason}</Badge></td>
                    <td className={`py-2 pr-4 text-right font-mono ${t.pnl >= 0 ? "text-market-bullish" : "text-market-bearish"}`}>
                      {formatCurrency(t.pnl)}
                    </td>
                    <td className={`py-2 text-right font-mono ${t.pnl >= 0 ? "text-market-bullish" : "text-market-bearish"}`}>
                      {formatPercent(t.pnlPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function MetricCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-bold mt-1 ${color || ""}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </Card>
  );
}
