"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input } from "@/components/ui";
import { ExitType, OptionLeg } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { TargetSelector } from "@/components/builder/target-selector";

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
            aria-label={`Leg ${leg.legNumber} exit type`}
            value={leg.exitType || "TARGET_POINTS"}
            onChange={(e) => updateLeg(legIndex, { exitType: e.target.value as any })}
            className="rounded border border-input bg-background px-2 py-1 text-sm"
          >
            {exitTypes.map((type) => (
              <option key={type.value} value={type.value}>{type.label}</option>
            ))}
          </select>
          <input
            type="number"
            aria-label={`Leg ${leg.legNumber} exit value`}
            step="0.01"
            value={leg.exitValue || 0}
            onChange={(e) => updateLeg(legIndex, { exitValue: parseFloat(e.target.value) || 0 })}
            className="w-16 rounded border border-input bg-background px-2 py-1 text-sm"
            placeholder="Val"
          />
          {(leg.exitType === "TARGET_PERCENT" || leg.exitType === "PARTIAL") && (
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              %
              <input
                type="number"
                aria-label={`Leg ${leg.legNumber} exit percentage`}
                step="0.01"
                min="0"
                max="100"
                value={leg.exitPercentage ?? 100}
                onChange={(e) => updateLeg(legIndex, { exitPercentage: parseFloat(e.target.value) || 0 })}
                className="w-16 rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </label>
          )}
          {leg.exitType === "TIME" && (
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              Min
              <input
                type="number"
                aria-label={`Leg ${leg.legNumber} time exit minutes`}
                step="1"
                min="0"
                value={leg.timeExit ?? 0}
                onChange={(e) => updateLeg(legIndex, { timeExit: parseFloat(e.target.value) || 0 })}
                className="w-16 rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </label>
          )}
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
    <StepContainer layout="grid">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Exit Builder</h2>
          <HelpTrigger topicId="exit-strategies" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Configure exit rules and profit targets.
        </p>
      </div>

      <Card className="xl:col-span-2">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <Label htmlFor="exit-enabled">Enable exit rules</Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              When off, the runtime ignores this exit configuration entirely.
            </p>
          </div>
          <Switch
            id="exit-enabled"
            checked={exit.enabled}
            onCheckedChange={(checked) => updateExit({ enabled: checked })}
          />
        </CardContent>
      </Card>

      <StepCard delay={0.05} defaultOpen>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Exit Type</CardTitle>
          <CardDescription>Primary exit mechanism</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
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
                  <span className="text-sm font-medium text-foreground">{et.label}</span>
                </div>
                <p className="text-xs text-muted-foreground ml-5 mt-0.5">{et.description}</p>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.1}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Exit Parameters</CardTitle>
          <CardDescription>Configure target values and conditions</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Target Value</Label>
              <Input
                type="number"
                aria-label="Target Value"
                step="0.01"
                value={exit.value}
                onChange={(e) => updateExit({ value: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div className="space-y-2">
              <Label>Exit Percentage (%)</Label>
              <Input
                type="number"
                aria-label="Exit Percentage"
                step="0.01"
                value={exit.percentage}
                onChange={(e) => {
                  const raw = e.target.value;
                  const value = parseFloat(raw);
                  updateExit({ percentage: raw.trim() === "" || !Number.isFinite(value) ? 100 : value });
                }}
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

          {/* Trailing and partial-exit parameters are always visible so configured values
              on non-TRAILING/non-PARTIAL exits remain discoverable and editable (BUG-21). */}
          <div className="space-y-2 rounded-lg border border-border p-3">
            <div>
              <Label className="text-sm">Trailing Exit Parameters</Label>
              <p className="text-xs text-muted-foreground">
                Used when trailing exit is configured (also preserved for other exit types).
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Trailing Activation</Label>
                <Input
                  type="number"
                  aria-label="Trailing Activation"
                  step="0.01"
                  value={exit.trailingActivation}
                  onChange={(e) => updateExit({ trailingActivation: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <Label>Trail Distance</Label>
                <Input
                  type="number"
                  aria-label="Trail Distance"
                  step="0.01"
                  value={exit.trailDistance}
                  onChange={(e) => updateExit({ trailDistance: parseFloat(e.target.value) || 0 })}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm">Partial Exits</Label>
                <p className="text-xs text-muted-foreground">
                  Optional partial profit schedule; preserved regardless of the primary exit type.
                </p>
              </div>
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
                    newPartial[i] = { ...pe, percentage: parseFloat(e.target.value) || 0 };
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
                    newPartial[i] = { ...pe, target: parseFloat(e.target.value) || 0 };
                    updateExit({ partialExit: newPartial });
                  }}
                />
                <button
                  onClick={() => updateExit({ partialExit: (exit.partialExit || []).filter((_, j) => j !== i) })}
                  className="text-destructive hover:text-destructive/80"
                  aria-label={`Remove partial exit ${i + 1}`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
              </div>
            ))}
            {(exit.partialExit || []).length === 0 && (
              <p className="text-xs text-muted-foreground">No partial exits configured.</p>
            )}
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.15}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Leg Targeting</CardTitle>
          <CardDescription>Choose which legs this exit configuration applies to</CardDescription>
        </CardHeader>
        <CardContent>
          <TargetSelector
            target={strategy.exit.target}
            targetLegIds={strategy.exit.targetLegIds}
            legs={strategy.legs}
            onTargetChange={(target) => updateExit({ target })}
            onTargetLegIdsChange={(targetLegIds) => updateExit({ targetLegIds })}
          />
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.2}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Per-Leg Exit Configuration</CardTitle>
          <CardDescription>Enable independent exit rules for individual legs</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {strategy.legs.filter((l) => l.enabled).map((leg) => (
              <PerLegExitRow key={leg.id} leg={leg} legIndex={strategy.legs.findIndex((l) => l.id === leg.id)} />
            ))}
            {strategy.legs.filter((l) => l.enabled).length === 0 && (
              <p className="text-xs text-muted-foreground">No active legs to configure exit for.</p>
            )}
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <div className="hidden items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Trade Journal
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </StepContainer>
  );
}
