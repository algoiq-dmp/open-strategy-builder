"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input, Select } from "@/components/ui";
import { HedgeType, OptionLeg } from "@/types";

const hedgeOptions: { value: HedgeType; label: string; description: string }[] = [
  { value: "NONE", label: "No Hedge", description: "No hedging applied" },
  { value: "WING", label: "Wing Hedge", description: "Fixed distance OTM wing hedge" },
  { value: "LEG_WISE", label: "Leg-Wise Hedge", description: "Hedge each leg individually" },
  { value: "DELTA", label: "Delta Hedge", description: "Delta-neutral hedging" },
  { value: "GAMMA", label: "Gamma Hedge", description: "Gamma-targeted hedging" },
  { value: "PREMIUM", label: "Premium Hedge", description: "Premium-based hedge" },
  { value: "EXPECTED_MOVE", label: "Expected Move Hedge", description: "Based on expected move" },
  { value: "DYNAMIC", label: "Dynamic Hedge", description: "Adaptive hedge adjustment" },
  { value: "AI", label: "AI Hedge", description: "AI-optimized hedge" },
];

function PerLegHedgeRow({ leg, legIndex }: { leg: OptionLeg; legIndex: number }) {
  const { updateLeg } = useStrategyStore();

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border p-2">
      <Badge variant="outline" size="sm">Leg #{leg.legNumber}</Badge>
      <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm">{leg.action} {leg.side}</Badge>
      <div className="flex items-center gap-2 ml-auto">
        <Switch
          checked={leg.hedgeEnabled}
          onCheckedChange={(checked) => updateLeg(legIndex, { hedgeEnabled: checked })}
        />
        <span className="text-xs text-muted-foreground">{leg.hedgeEnabled ? "Hedged" : "Unhedged"}</span>
      </div>
    </div>
  );
}

export function HedgeStep() {
  const { strategy, updateHedge, nextStep, prevStep } = useStrategyStore();
  const { hedge } = strategy;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Hedge Builder</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure hedging rules and parameters for your strategy.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Hedge Type</CardTitle>
          <CardDescription>Select hedging strategy</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3">
            {hedgeOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => updateHedge({ type: opt.value })}
                className={`rounded-lg border p-3 text-left transition-all ${
                  hedge.type === opt.value
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <div
                    className={`h-3 w-3 rounded-full border-2 flex items-center justify-center ${
                      hedge.type === opt.value ? "border-primary" : "border-muted-foreground"
                    }`}
                  >
                    {hedge.type === opt.value && <div className="h-1.5 w-1.5 rounded-full bg-primary" />}
                  </div>
                  <span className="text-xs font-medium text-foreground">{opt.label}</span>
                </div>
                <p className="text-[10px] text-muted-foreground ml-5">{opt.description}</p>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {hedge.type !== "NONE" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Hedge Parameters</CardTitle>
            <CardDescription>Configure hedge distance, premium, and lots</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Distance (%)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={hedge.distance}
                  onChange={(e) => updateHedge({ distance: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <Label>Premium (₹)</Label>
                <Input
                  type="number"
                  value={hedge.premium}
                  onChange={(e) => updateHedge({ premium: parseInt(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <Label>Lots</Label>
                <Input
                  type="number"
                  value={hedge.lots}
                  onChange={(e) => updateHedge({ lots: parseInt(e.target.value) || 0 })}
                />
              </div>
            </div>

            <div className="flex items-center gap-6 pt-2">
              <div className="flex items-center gap-2">
                <Switch
                  checked={hedge.replacement}
                  onCheckedChange={(checked) => updateHedge({ replacement: checked })}
                />
                <Label className="text-sm">Auto Replacement</Label>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Per-Leg Hedge Toggle</CardTitle>
          <CardDescription>Enable or disable hedging for individual legs</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {strategy.legs.filter((l) => l.enabled).map((leg, i) => (
              <PerLegHedgeRow key={leg.id} leg={leg} legIndex={i} />
            ))}
            {strategy.legs.filter((l) => l.enabled).length === 0 && (
              <p className="text-xs text-muted-foreground">No active legs to configure hedge for.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Adjustment Studio
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
