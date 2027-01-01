"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input, Select } from "@/components/ui";
import { StrikeType, OptionLeg } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { TargetSelector } from "@/components/builder/target-selector";
import { JsonObjectEditor } from "@/components/builder/json-object-editor";

const strikeOptions: { value: StrikeType; label: string; description: string }[] = [
  { value: "ATM", label: "At-the-Money", description: "Nearest strike to current price" },
  { value: "ITM", label: "In-the-Money", description: "Select ITM strikes" },
  { value: "OTM", label: "Out-of-the-Money", description: "Select OTM strikes" },
  { value: "DELTA", label: "Delta Based", description: "Select by delta value" },
  { value: "PREMIUM", label: "Premium Based", description: "Select by premium value" },
  { value: "EXPECTED_MOVE", label: "Expected Move", description: "Based on expected move" },
  { value: "PROBABILITY", label: "Probability", description: "Based on probability of touch" },
  { value: "FIXED_PRICE", label: "Fixed Price", description: "Fixed strike price target" },
  { value: "TARGET_CREDIT", label: "Target Credit", description: "Strike targeting a net credit" },
  { value: "AI", label: "AI Selection", description: "AI-recommended strike" },
];

function PerLegStrikeRow({ leg, legIndex }: { leg: OptionLeg; legIndex: number }) {
  const { updateLeg } = useStrategyStore();
  const numberValue = (value: undefined | number, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
      <Badge variant="outline" size="sm">Leg #{leg.legNumber}</Badge>
      <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm">{leg.action} {leg.side}</Badge>
      <select
        aria-label={`Leg ${leg.legNumber} strike method`}
        value={leg.strikeMethod}
        onChange={(e) => updateLeg(legIndex, { strikeMethod: e.target.value as any })}
        className="rounded border border-input bg-background px-2 py-1 text-sm"
      >
        {strikeOptions.map((option) => (
          <option key={option.value} value={option.value}>{option.value.replace(/_/g, " ")}</option>
        ))}
      </select>
      <input
        type="number"
        aria-label={`Leg ${leg.legNumber} strike offset`}
        value={leg.strikeDistance}
        onChange={(e) => updateLeg(legIndex, { strikeDistance: parseInt(e.target.value) || 0 })}
        className="w-16 rounded border border-input bg-background px-2 py-1 text-sm"
        min={0} max={20}
        placeholder="Off"
      />
      {leg.strikeMethod === "DELTA" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          Delta
          <input
            type="number"
            step="0.01"
            min="0"
            max="1"
            aria-label={`Leg ${leg.legNumber} strike delta`}
            value={numberValue(leg.delta, 0.3)}
            onChange={(e) => updateLeg(legIndex, { delta: parseFloat(e.target.value) || 0 })}
            className="w-16 rounded border border-input bg-background px-2 py-1 text-sm"
          />
        </label>
      )}
      {leg.strikeMethod === "PREMIUM" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          Premium
          <input
            type="number"
            step="0.01"
            min="0"
            aria-label={`Leg ${leg.legNumber} strike premium`}
            value={numberValue(leg.premium, 0)}
            onChange={(e) => updateLeg(legIndex, { premium: parseFloat(e.target.value) || 0 })}
            className="w-20 rounded border border-input bg-background px-2 py-1 text-sm"
          />
        </label>
      )}
      {leg.strikeMethod === "PROBABILITY" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          Prob %
          <input
            type="number"
            step="0.1"
            min="0"
            max="100"
            aria-label={`Leg ${leg.legNumber} strike probability`}
            value={numberValue(leg.probability, 0)}
            onChange={(e) => updateLeg(legIndex, { probability: parseFloat(e.target.value) || 0 })}
            className="w-16 rounded border border-input bg-background px-2 py-1 text-sm"
          />
        </label>
      )}
      {leg.strikeMethod === "FIXED_PRICE" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          Strike
          <input
            type="number"
            step="0.05"
            min="0"
            aria-label={`Leg ${leg.legNumber} fixed strike price`}
            value={numberValue(leg.fixedPrice, 0)}
            onChange={(e) => updateLeg(legIndex, { fixedPrice: parseFloat(e.target.value) || 0 })}
            className="w-20 rounded border border-input bg-background px-2 py-1 text-sm"
          />
        </label>
      )}
      {leg.strikeMethod === "TARGET_CREDIT" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          Credit
          <input
            type="number"
            step="0.05"
            min="0"
            aria-label={`Leg ${leg.legNumber} target credit`}
            value={numberValue(leg.targetCredit, 0)}
            onChange={(e) => updateLeg(legIndex, { targetCredit: parseFloat(e.target.value) || 0 })}
            className="w-20 rounded border border-input bg-background px-2 py-1 text-sm"
          />
        </label>
      )}
      {leg.strikeMethod === "EXPECTED_MOVE" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            aria-label={`Leg ${leg.legNumber} expected move`}
            checked={Boolean(leg.expectedMove)}
            onChange={(e) => updateLeg(legIndex, { expectedMove: e.target.checked })}
          />
          Expected move
        </label>
      )}
      {leg.strikeMethod === "AI" && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            aria-label={`Leg ${leg.legNumber} AI strike selection`}
            checked={Boolean(leg.aiEnabled)}
            onChange={(e) => updateLeg(legIndex, { aiEnabled: e.target.checked })}
          />
          AI enabled
        </label>
      )}
      <span className="text-xs text-muted-foreground">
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
    <StepContainer className="space-y-6 max-w-3xl 2xl:max-w-none">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Strike Builder</h2>
          <HelpTrigger topicId="strike-config" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Configure how strikes are selected for your strategy.
        </p>
      </div>

      <StepCard delay={0.05}>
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
      </StepCard>

      <StepCard delay={0.1}>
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

          {(strike.type === "FIXED_PRICE" || strike.type === "TARGET_CREDIT") && (
            <p className="rounded border border-border/50 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
              {strike.type === "FIXED_PRICE"
                ? "Fixed price is configured per leg in Leg Builder → Advanced leg settings (Fixed price). You can also store shared defaults in Strike parameters JSON (e.g. fixedPrice)."
                : "Target credit is configured per leg in Leg Builder → Advanced leg settings (Target credit). You can also store shared defaults in Strike parameters JSON (e.g. targetCredit)."}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <div className="flex items-center gap-2">
              <Switch
                checked={strike.dynamicRecalculation}
                onCheckedChange={(checked) => updateStrike({ dynamicRecalculation: checked })}
              />
              <Label className="text-sm">Dynamic Recalculation</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={!!strike.expectedMove}
                onCheckedChange={(checked) => updateStrike({ expectedMove: checked })}
              />
              <Label className="text-sm">Expected Move</Label>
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

          <div className="border-t border-border/50 pt-3">
            <JsonObjectEditor
              key="strike-parameters"
              label="Strike parameters (JSON object)"
              description="Optional algorithm parameters (e.g. strikeWindow, fixedPrice, targetCredit, allowItmFallback)."
              ariaLabel="Strike parameters JSON"
              initialValue={strike.parameters || {}}
              onCommit={(parameters) => updateStrike({ parameters })}
            />
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.15}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Leg Targeting</CardTitle>
          <CardDescription>Choose which legs this strike configuration applies to</CardDescription>
        </CardHeader>
        <CardContent>
          <TargetSelector
            target={strategy.strike.target}
            targetLegIds={strategy.strike.targetLegIds}
            legs={strategy.legs}
            onTargetChange={(target) => updateStrike({ target })}
            onTargetLegIdsChange={(targetLegIds) => updateStrike({ targetLegIds })}
          />
        </CardContent>
      </Card>
      </StepCard>

      {strategy.legs.length > 0 && (
      <StepCard delay={0.2}>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Per-Leg Strike Configuration</CardTitle>
            <CardDescription>Configure strike method individually for each leg</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {strategy.legs.filter((l) => l.enabled).map((leg) => (
                <PerLegStrikeRow key={leg.id} leg={leg} legIndex={strategy.legs.findIndex((l) => l.id === leg.id)} />
              ))}
            </div>
          </CardContent>
        </Card>
      </StepCard>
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
    </StepContainer>
  );
}
