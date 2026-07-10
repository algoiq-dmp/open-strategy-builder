"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input } from "@/components/ui";
import { ExitType, OptionLeg } from "@/types";

const exitTypes: { value: ExitType; label: string; description: string }[] = [
  { value: "TARGET_POINTS", label: "Target Points", description: "Exit at target profit points" },
  { value: "TARGET_PERCENT", label: "Target %", description: "Exit at target profit percentage" },
  { value: "PREMIUM", label: "Premium Based", description: "Exit based on premium level" },
  { value: "THETA_CAPTURE", label: "Theta Capture", description: "Exit after theta decay target" },
  { value: "IV_CRUSH", label: "IV Crush", description: "Exit after volatility crush" },
  { value: "TIME", label: "Time Exit", description: "Exit at specific time" },
  { value: "TRAILING", label: "Trailing Exit", description: "Trailing stop exit" },
  { value: "PARTIAL", label: "Partial Exit", description: "Partial profit booking" },
  { value: "AI", label: "AI Exit", description: "AI-recommended exit" },
];

function PerLegExitRow({ leg, legIndex }: { leg: OptionLeg; legIndex: number }) {
  const { updateLeg } = useStrategyStore();

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border p-2">
      <Badge variant="outline" size="sm">Leg #{leg.legNumber}</Badge>
      <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm">{leg.action} {leg.side}</Badge>
      <div className="flex items-center gap-2 ml-auto">
        <Switch
          checked={leg.independentExit}
          onCheckedChange={(checked) => updateLeg(legIndex, { independentExit: checked })}
        />
        <span className="text-xs text-muted-foreground">{leg.independentExit ? "Independent Exit" : "Global Exit"}</span>
      </div>
      {leg.independentExit && (
        <>
          <select
            value={leg.exitType || "TARGET_POINTS"}
            onChange={(e) => updateLeg(legIndex, { exitType: e.target.value as any })}
            className="rounded border border-input bg-background px-2 py-1 text-xs"
          >
            <option value="TARGET_POINTS">Target Points</option>
            <option value="TARGET_PERCENT">Target %</option>
            <option value="PREMIUM">Premium</option>
            <option value="TIME">Time</option>
            <option value="TRAILING">Trailing</option>
          </select>
          <input
            type="number"
            value={leg.exitValue || 0}
            onChange={(e) => updateLeg(legIndex, { exitValue: parseInt(e.target.value) || 0 })}
            className="w-16 rounded border border-input bg-background px-2 py-1 text-xs"
            placeholder="Val"
          />
        </>
      )}
    </div>
  );
}

export function ExitStep() {
  const { strategy, updateExit, nextStep, prevStep } = useStrategyStore();
  const { exit } = strategy;

  const addPartialExit = () => {
    updateExit({
      partialExit: [...(exit.partialExit || []), { percentage: 25, target: 0 }],
    });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Exit Builder</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure exit rules and profit targets.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Exit Type</CardTitle>
          <CardDescription>Primary exit mechanism</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3">
            {exitTypes.map((et) => (
              <button
                key={et.value}
                onClick={() => updateExit({ type: et.value })}
                className={`rounded-lg border p-3 text-left transition-all ${
                  exit.type === et.value
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={`h-3 w-3 rounded-full border-2 ${
                      exit.type === et.value ? "border-primary" : "border-muted-foreground"
                    }`}
                  >
                    {exit.type === et.value && <div className="h-1.5 w-1.5 rounded-full bg-primary m-[1px]" />}
                  </div>
                  <span className="text-xs font-medium text-foreground">{et.label}</span>
                </div>
                <p className="text-[10px] text-muted-foreground ml-5 mt-0.5">{et.description}</p>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Exit Parameters</CardTitle>
          <CardDescription>Configure target values and conditions</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Target Value</Label>
              <Input
                type="number"
                value={exit.value}
                onChange={(e) => updateExit({ value: parseInt(e.target.value) || 0 })}
              />
            </div>
            <div className="space-y-2">
              <Label>Exit Percentage (%)</Label>
              <Input
                type="number"
                value={exit.percentage}
                onChange={(e) => updateExit({ percentage: parseInt(e.target.value) || 100 })}
              />
            </div>
            <div className="space-y-2">
              <Label>Time Exit (min)</Label>
              <Input
                type="number"
                value={exit.timeExit}
                onChange={(e) => updateExit({ timeExit: parseInt(e.target.value) || 0 })}
              />
            </div>
          </div>

          {exit.type === "TRAILING" && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Trailing Activation</Label>
                <Input
                  type="number"
                  value={exit.trailingActivation}
                  onChange={(e) => updateExit({ trailingActivation: parseInt(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <Label>Trail Distance</Label>
                <Input
                  type="number"
                  value={exit.trailDistance}
                  onChange={(e) => updateExit({ trailDistance: parseInt(e.target.value) || 0 })}
                />
              </div>
            </div>
          )}

          {exit.type === "PARTIAL" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm">Partial Exits</Label>
                <Button variant="outline" size="sm" onClick={addPartialExit}>
                  + Add Partial Exit
                </Button>
              </div>
              {(exit.partialExit || []).map((pe, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Input
                    className="w-24 h-8 text-xs"
                    placeholder="%"
                    value={pe.percentage}
                    onChange={(e) => {
                      const newPartial = [...(exit.partialExit || [])];
                      newPartial[i] = { ...pe, percentage: parseInt(e.target.value) || 0 };
                      updateExit({ partialExit: newPartial });
                    }}
                  />
                  <span className="text-xs text-muted-foreground">at</span>
                  <Input
                    className="w-24 h-8 text-xs"
                    placeholder="Target"
                    value={pe.target}
                    onChange={(e) => {
                      const newPartial = [...(exit.partialExit || [])];
                      newPartial[i] = { ...pe, target: parseInt(e.target.value) || 0 };
                      updateExit({ partialExit: newPartial });
                    }}
                  />
                  <button
                    onClick={() => updateExit({ partialExit: (exit.partialExit || []).filter((_, j) => j !== i) })}
                    className="text-destructive hover:text-destructive/80"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Per-Leg Exit Configuration</CardTitle>
          <CardDescription>Enable independent exit rules for individual legs</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {strategy.legs.filter((l) => l.enabled).map((leg, i) => (
              <PerLegExitRow key={leg.id} leg={leg} legIndex={i} />
            ))}
            {strategy.legs.filter((l) => l.enabled).length === 0 && (
              <p className="text-xs text-muted-foreground">No active legs to configure exit for.</p>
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
          Continue to Trade Journal
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
