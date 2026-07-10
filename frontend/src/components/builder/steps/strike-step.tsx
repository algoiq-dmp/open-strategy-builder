"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input, Select } from "@/components/ui";
import { StrikeType, OptionLeg } from "@/types";

const strikeOptions: { value: StrikeType; label: string; description: string }[] = [
  { value: "ATM", label: "At-the-Money", description: "Nearest strike to current price" },
  { value: "ITM", label: "In-the-Money", description: "Select ITM strikes" },
  { value: "OTM", label: "Out-of-the-Money", description: "Select OTM strikes" },
  { value: "DELTA", label: "Delta Based", description: "Select by delta value" },
  { value: "PREMIUM", label: "Premium Based", description: "Select by premium value" },
  { value: "EXPECTED_MOVE", label: "Expected Move", description: "Based on expected move" },
  { value: "PROBABILITY", label: "Probability", description: "Based on probability of touch" },
  { value: "AI", label: "AI Selection", description: "AI-recommended strike" },
];

function PerLegStrikeRow({ leg, legIndex }: { leg: OptionLeg; legIndex: number }) {
  const { updateLeg } = useStrategyStore();

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border p-3">
      <Badge variant="outline" size="sm">Leg #{leg.legNumber}</Badge>
      <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm">{leg.action} {leg.side}</Badge>
      <select
        value={leg.strikeMethod}
        onChange={(e) => updateLeg(legIndex, { strikeMethod: e.target.value as any })}
        className="rounded border border-input bg-background px-2 py-1 text-xs"
      >
        <option value="ATM">ATM</option>
        <option value="OTM">OTM</option>
        <option value="ITM">ITM</option>
        <option value="DELTA">Delta</option>
        <option value="PREMIUM">Premium</option>
        <option value="FIXED_PRICE">Fixed Price</option>
      </select>
      <input
        type="number"
        value={leg.strikeDistance}
        onChange={(e) => updateLeg(legIndex, { strikeDistance: parseInt(e.target.value) || 0 })}
        className="w-16 rounded border border-input bg-background px-2 py-1 text-xs"
        min={0} max={20}
        placeholder="Off"
      />
      <span className="text-[10px] text-muted-foreground">
        Δ: {leg.delta != null ? leg.delta.toFixed(2) : "—"} ·
        P: {leg.premium != null ? `₹${leg.premium}` : "—"}
      </span>
    </div>
  );
}

export function StrikeStep() {
  const { strategy, updateStrike, nextStep, prevStep } = useStrategyStore();
  const { strike } = strategy;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Strike Builder</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure how strikes are selected for your strategy.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Strike Selection Method</CardTitle>
          <CardDescription>Choose the primary strike selection logic</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3">
            {strikeOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => updateStrike({ type: opt.value })}
                className={`rounded-lg border p-4 text-left transition-all ${
                  strike.type === opt.value
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${
                      strike.type === opt.value ? "border-primary" : "border-muted-foreground"
                    }`}
                  >
                    {strike.type === opt.value && (
                      <div className="h-2 w-2 rounded-full bg-primary" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-foreground">{opt.label}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">{opt.description}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Strike Parameters</CardTitle>
          <CardDescription>Fine-tune strike selection</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Offset (ATM ±n)</Label>
              <Input
                type="number"
                value={strike.offset}
                onChange={(e) => updateStrike({ offset: parseInt(e.target.value) || 0 })}
              />
            </div>
            {(strike.type === "DELTA" || strike.delta !== undefined) && (
              <div className="space-y-2">
                <Label>Delta Target</Label>
                <Input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={strike.delta || 0}
                  onChange={(e) => updateStrike({ delta: parseFloat(e.target.value) || 0 })}
                />
              </div>
            )}
            {strike.type === "PREMIUM" && (
              <div className="space-y-2">
                <Label>Premium Value (₹)</Label>
                <Input
                  type="number"
                  value={strike.premium || 0}
                  onChange={(e) => updateStrike({ premium: parseInt(e.target.value) || 0 })}
                />
              </div>
            )}
            {strike.type === "PROBABILITY" && (
              <div className="space-y-2">
                <Label>Probability (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={strike.probability || 0}
                  onChange={(e) => updateStrike({ probability: parseInt(e.target.value) || 0 })}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 pt-2">
            <div className="flex items-center gap-2">
              <Switch
                checked={strike.dynamicRecalculation}
                onCheckedChange={(checked) => updateStrike({ dynamicRecalculation: checked })}
              />
              <Label className="text-sm">Dynamic Recalculation</Label>
            </div>
            {strike.type === "AI" && (
              <div className="flex items-center gap-2">
                <Switch
                  checked={strike.aiEnabled || false}
                  onCheckedChange={(checked) => updateStrike({ aiEnabled: checked })}
                />
                <Label className="text-sm">AI Enabled</Label>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {strategy.legs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Per-Leg Strike Configuration</CardTitle>
            <CardDescription>Configure strike method individually for each leg</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {strategy.legs.filter((l) => l.enabled).map((leg, i) => (
                <PerLegStrikeRow key={leg.id} leg={leg} legIndex={i} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Hedge Builder
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
