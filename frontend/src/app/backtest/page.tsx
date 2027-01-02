"use client";

import React, { useMemo, useState, useEffect } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { Card, Button, Badge, Label, Input } from "@/components/ui";
import { runBacktestOnStrategy } from "@/services/backtest-service";
import { StrategyService, type StrategyListItem } from "@/services/backend-service";
import type { BacktestConfig, BacktestResult } from "@/lib/backtesting";
import { DEFAULT_BACKTEST_CONFIG, formatCurrency, formatPercent } from "@/lib/backtesting";
import { Play, RotateCcw, AlertCircle, Download } from "lucide-react";
import { PageHeader } from "@/components/layout";

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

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

  const validationError = !config.strategyId
    ? "Select a strategy first."
    : !(Number(config.initialCapital) > 0)
      ? "Initial capital must be greater than zero."
      : !(Number(config.positionSize) > 0)
        ? "Position size must be at least one lot."
        : config.startDate && config.endDate && config.startDate > config.endDate
          ? "Start date must be on or before end date."
          : "";

  const applyDatePreset = (days: number) => {
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
    setConfig((c) => ({ ...c, startDate: isoDate(start), endDate: isoDate(end) }));
  };

  const applyCostPreset = (preset: "zero" | "default" | "retail") => {
    setConfig((c) => {
      if (preset === "zero") {
        return { ...c, commissionType: "FLAT", commissionPerLeg: 0, slippageType: "POINTS", slippage: 0 };
      }
      if (preset === "retail") {
        return { ...c, commissionType: "FLAT", commissionPerLeg: 20, slippageType: "POINTS", slippage: 1 };
      }
      return {
        ...c,
        commissionType: DEFAULT_BACKTEST_CONFIG.commissionType,
        commissionPerLeg: DEFAULT_BACKTEST_CONFIG.commissionPerLeg,
        slippageType: DEFAULT_BACKTEST_CONFIG.slippageType,
        slippage: DEFAULT_BACKTEST_CONFIG.slippage,
      };
    });
  };

  const runTest = async () => {
    if (validationError) {
      setError(validationError);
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
            <PageHeader
              helpTopic="backtesting"
              title="Backtesting"
              subtitle="Deterministic synthetic option paths via the backend engine — not historical market data. Results include configured fees and slippage; apply the strategy's supported stop/target rules where available and read the methodology note before drawing conclusions."
              meta={
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant="warning" size="sm">SYNTHETIC PATHS</Badge>
                  <span>Method: simulated paths seeded from strategy + date range</span>
                </span>
              }
              className="pb-0"
            />
          </div>

          {state === "form" && !result ? (
            <Card className="border-primary/20 bg-primary/5 p-4" data-testid="backtest-empty-guide">
              <h2 className="text-sm font-semibold text-foreground">Before you run</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose a saved strategy, a date range and cost assumptions below, then run the synthetic simulation. No orders are placed and nothing is sent to Kuber Alpha.
              </p>
              <p className="mt-1 text-meta text-muted-foreground">
                Tip: start with the <span className="font-medium text-foreground">Last 90 days</span> preset and review fees, slippage and unsupported configured rules in the results.
              </p>
            </Card>
          ) : null}

          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Configuration</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="backtest-strategy">Strategy</Label>
                <select
                  id="backtest-strategy"
                  aria-label="Strategy to backtest"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="backtest-start">Start Date</Label>
                  <div className="flex items-center gap-1" role="group" aria-label="Date range presets">
                    {[
                      { days: 30, label: "30d" },
                      { days: 90, label: "90d" },
                      { days: 180, label: "180d" },
                    ].map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => applyDatePreset(preset.days)}
                        className="rounded border border-border px-1.5 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
                        title={`Set date range to the last ${preset.days} calendar days`}
                      >
                        Last {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="backtest-start"
                  type="date"
                  aria-label="Backtest start date"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={config.startDate}
                  onChange={(e) => setConfig({ ...config, startDate: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="backtest-end">End Date</Label>
                <input
                  id="backtest-end"
                  type="date"
                  aria-label="Backtest end date"
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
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
            <div className="mt-3 flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
              <span>Cost presets:</span>
              <button type="button" onClick={() => applyCostPreset("zero")} className="rounded border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground">Zero costs</button>
              <button type="button" onClick={() => applyCostPreset("default")} className="rounded border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground">Defaults</button>
              <button type="button" onClick={() => applyCostPreset("retail")} className="rounded border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground" title="Illustrative preset: flat ₹20 per leg and 1 point slippage — review before running">Illustrative retail</button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Costs are applied per leg on both entry and exit (adverse to BUY/SELL). Synthetic lot size is 50 units per lot. Presets are illustrative only — confirm your own cost assumptions.
            </p>
            {validationError ? (
              <p className="mt-2 text-sm text-accent" role="status" data-testid="backtest-validation-hint">{validationError}</p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                onClick={runTest}
                disabled={state === "running"}
                title={validationError || "Run the deterministic synthetic backtest"}
              >
                {state === "running" ? (
                  <>Running... <RotateCcw className="ml-2 h-4 w-4 animate-spin" /></>
                ) : (
                  <><Play className="mr-2 h-4 w-4" /> Run Backtest</>
                )}
              </Button>
              <Button
                variant="outline"
                onClick={() => { setConfig({ ...DEFAULT_BACKTEST_CONFIG, strategyId: config.strategyId }); setState("form"); setResult(null); setError(""); }}
                disabled={state === "running"}
              >
                Reset configuration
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
            <Card className="border-destructive/50 p-6" role="alert" data-testid="backtest-error">
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
                <p className="font-medium">Backtest failed</p>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{error}</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => { setError(""); setState("form"); }}>
                Back to configuration
              </Button>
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
  const grossReturn = m.totalReturn + m.totalFees + m.totalSlippage;
  const [tradeFilter, setTradeFilter] = useState<"all" | "wins" | "losses">("all");
  const [sortBy, setSortBy] = useState<"order" | "pnl_desc" | "pnl_asc">("order");

  const visibleTrades = useMemo(() => {
    const rows = result.trades.filter((t) => {
      if (tradeFilter === "wins") return t.pnl >= 0;
      if (tradeFilter === "losses") return t.pnl < 0;
      return true;
    });
    if (sortBy === "pnl_desc") return [...rows].sort((a, b) => b.pnl - a.pnl);
    if (sortBy === "pnl_asc") return [...rows].sort((a, b) => a.pnl - b.pnl);
    return rows;
  }, [result.trades, tradeFilter, sortBy]);

  const exportCsv = () => {
    const lines = [
      ["id", "entryDate", "exitDate", "exitReason", "pnl", "pnlPercent"],
      ...result.trades.map((t) => [t.id, t.entryDate, t.exitDate, t.exitReason, String(t.pnl), String(t.pnlPercent)]),
    ];
    const csv = lines.map((line) => line.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "backtest-trades.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "backtest-result.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" data-testid="backtest-results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">Synthetic backtest results</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={result.trades.length === 0} title="Download the trade log as CSV">
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Trade log CSV
          </Button>
          <Button size="sm" variant="outline" onClick={exportJson} title="Download the full synthetic result as JSON">
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Result JSON
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
        <MetricCard label="Net Return" value={formatCurrency(m.totalReturn)} sub={`${formatPercent(m.totalReturnPercent)} · after costs`} color={isPositive ? "text-market-bullish" : "text-market-bearish"} />
        <MetricCard label="Gross Return" value={formatCurrency(grossReturn)} sub="before fees + slippage" />
        <MetricCard label="Max Drawdown" value={formatCurrency(m.maxDrawdown)} sub={formatPercent(m.maxDrawdownPercent)} color="text-destructive" />
        <MetricCard label="Sharpe Ratio" value={m.sharpeRatio.toFixed(2)} sub={`Sortino: ${m.sortinoRatio.toFixed(2)}`} />
        <MetricCard label="Win Rate" value={`${m.winRate.toFixed(1)}%`} sub={`${m.winningTrades}W / ${m.losingTrades}L`} />
        <MetricCard label="Profit Factor" value={m.profitFactor === Infinity ? "∞" : m.profitFactor.toFixed(2)} sub={`${m.totalTrades} trades`} />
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Trade Log ({visibleTrades.length} of {result.trades.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label="Filter trades">
              {([
                ["all", "All"],
                ["wins", "Wins"],
                ["losses", "Losses"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTradeFilter(value)}
                  aria-pressed={tradeFilter === value}
                  className={
                    tradeFilter === value
                      ? "rounded-md bg-primary/15 px-2 py-0.5 text-meta font-medium text-primary"
                      : "rounded-md px-2 py-0.5 text-meta text-muted-foreground hover:bg-muted hover:text-foreground"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort trades"
              className="h-7 rounded-md border border-border/50 bg-background px-2 text-sm outline-none"
            >
              <option value="order">Sort: Trade order</option>
              <option value="pnl_desc">Sort: PnL high → low</option>
              <option value="pnl_asc">Sort: PnL low → high</option>
            </select>
          </div>
        </div>
        {result.trades.length === 0 ? (
          <p className="text-sm text-muted-foreground">No trades were generated during the backtest period.</p>
        ) : visibleTrades.length === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            No trades match this filter.
            <button type="button" onClick={() => setTradeFilter("all")} className="ml-2 text-primary hover:underline">
              Show all trades
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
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
                {visibleTrades.map((t, i) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="py-2 pr-4">{result.trades.indexOf(t) + 1 || i + 1}</td>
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
