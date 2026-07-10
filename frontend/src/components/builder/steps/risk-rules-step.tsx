"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Button, Separator, Badge, Input } from "@/components/ui";

export function RiskRulesStep() {
  const { strategy, updateStopLoss, updatePosition, updatePortfolio, prevStep, nextStep } = useStrategyStore();
  const { stopLoss, position, portfolio } = strategy;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Risk Rules</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure stop loss, position sizing, and portfolio-level risk controls.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Stop Loss</CardTitle>
          <CardDescription>Define automatic stop-loss rules for this strategy</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Stop Loss Type</Label>
              <select value={stopLoss.type} onChange={(e) => updateStopLoss({ type: e.target.value as any })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm">
                <option value="COMBINED_PREMIUM">Combined Premium</option>
                <option value="PER_LEG">Per Leg</option>
                <option value="FIXED_POINTS">Fixed Points</option>
                <option value="PERCENTAGE">Percentage</option>
                <option value="VOLATILITY_BASED">Volatility Based</option>
                <option value="ADAPTIVE">Adaptive</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
            <div className="space-y-2 flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={stopLoss.enabled} onChange={(e) => updateStopLoss({ enabled: e.target.checked })} />
                <span className="text-sm">Enable Stop Loss</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Stop Value</Label>
              <input type="number" value={stopLoss.value} onChange={(e) => updateStopLoss({ value: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Initial Stop</Label>
              <input type="number" value={stopLoss.initialStop} onChange={(e) => updateStopLoss({ initialStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Trailing Stop</Label>
              <input type="number" value={stopLoss.trailingStop} onChange={(e) => updateStopLoss({ trailingStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Emergency Stop</Label>
              <input type="number" value={stopLoss.emergencyStop} onChange={(e) => updateStopLoss({ emergencyStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Time-Based Stop (minutes)</Label>
              <input type="number" value={stopLoss.timeBasedStop} onChange={(e) => updateStopLoss({ timeBasedStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2 flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={stopLoss.adaptiveStop} onChange={(e) => updateStopLoss({ adaptiveStop: e.target.checked })} />
                <span className="text-sm">Adaptive Stop (auto-adjust based on volatility)</span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Position Sizing</CardTitle>
          <CardDescription>Define how position size is calculated</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Unit</Label>
              <select value={position.unit} onChange={(e) => updatePosition({ unit: e.target.value as any })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm">
                <option value="LOTS">Lots</option>
                <option value="CONTRACTS">Contracts</option>
                <option value="PREMIUM">Premium (₹)</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Base Value</Label>
              <input type="number" value={position.value} onChange={(e) => updatePosition({ value: parseFloat(e.target.value) || 1 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Min Lots</Label>
              <input type="number" value={position.minLots} onChange={(e) => updatePosition({ minLots: parseInt(e.target.value) || 1 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Lots</Label>
              <input type="number" value={position.maxLots} onChange={(e) => updatePosition({ maxLots: parseInt(e.target.value) || 100 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={position.confidenceMultiplier} onChange={(e) => updatePosition({ confidenceMultiplier: e.target.checked })} />
              <span className="text-sm">Confidence-Based Multiplier</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={position.maxPosition > 0} onChange={(e) => updatePosition({ maxPosition: e.target.checked ? 1000 : 0 })} />
              <span className="text-sm">Hard Max Position</span>
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Portfolio Rules</CardTitle>
          <CardDescription>Define portfolio-level risk controls</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Max Margin (₹)</Label>
              <input type="number" value={portfolio.maxMargin} onChange={(e) => updatePortfolio({ maxMargin: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Delta</Label>
              <input type="number" value={portfolio.maxDelta} onChange={(e) => updatePortfolio({ maxDelta: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
            <div className="space-y-2">
              <Label>Max Vega</Label>
              <input type="number" value={portfolio.maxVega} onChange={(e) => updatePortfolio({ maxVega: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Max Gamma</Label>
              <input type="number" value={portfolio.maxGamma} onChange={(e) => updatePortfolio({ maxGamma: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.001} />
            </div>
            <div className="space-y-2">
              <Label>Max Theta</Label>
              <input type="number" value={portfolio.maxTheta} onChange={(e) => updatePortfolio({ maxTheta: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
            <div className="space-y-2">
              <Label>Circuit Breaker (%)</Label>
              <input type="number" value={portfolio.circuitBreaker} onChange={(e) => updatePortfolio({ circuitBreaker: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Max Trades</Label>
              <input type="number" value={portfolio.maxTrades} onChange={(e) => updatePortfolio({ maxTrades: parseInt(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Correlation</Label>
              <input type="number" value={portfolio.maxCorrelation} onChange={(e) => updatePortfolio({ maxCorrelation: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Separator />

      <div className="flex items-center justify-between">
        <Button onClick={prevStep} variant="ghost">Back</Button>
        <Button onClick={nextStep} size="lg">Continue to Exit Rules</Button>
      </div>
    </div>
  );
}
