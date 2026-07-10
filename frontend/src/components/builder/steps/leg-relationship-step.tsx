"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Button, Badge, Separator } from "@/components/ui";
import { LegRelationshipType, WidthType } from "@/types";

const relationshipTypes: { value: LegRelationshipType; label: string; desc: string }[] = [
  { value: "INDEPENDENT", label: "Independent", desc: "Each leg priced independently" },
  { value: "SYMMETRICAL", label: "Symmetric", desc: "Legs maintain equal distance from underlying" },
  { value: "ASYMMETRICAL", label: "Asymmetric", desc: "Legs have independent strike distances" },
  { value: "MIRROR", label: "Mirrored", desc: "CE and PE legs mirror each other's parameters" },
  { value: "EQUAL_PREMIUM", label: "Equal Premium", desc: "Premium collected = premium paid" },
  { value: "EQUAL_DELTA", label: "Equal Delta", desc: "Legs balanced by delta exposure" },
  { value: "EQUAL_THETA", label: "Equal Theta", desc: "Theta exposure balanced across legs" },
  { value: "TARGET_CREDIT", label: "Target Credit", desc: "Target net credit received" },
  { value: "TARGET_RISK", label: "Target Risk", desc: "Target max risk amount" },
  { value: "AI_BALANCED", label: "AI Balanced", desc: "AI-optimized leg balance" },
];

const widthTypes: { value: WidthType; label: string; desc: string }[] = [
  { value: "FIXED", label: "Fixed", desc: "Fixed point width" },
  { value: "PERCENTAGE", label: "Percentage", desc: "Percentage of underlying width" },
  { value: "DELTA", label: "Delta Based", desc: "Width determined by delta" },
  { value: "IV", label: "IV Based", desc: "Width based on implied volatility" },
  { value: "PREMIUM", label: "Premium Target", desc: "Width based on premium target" },
  { value: "EXPECTED_MOVE", label: "Expected Move", desc: "Width based on expected move" },
  { value: "ATR", label: "ATR Based", desc: "Width based on average true range" },
  { value: "AI", label: "AI Optimized", desc: "AI-determined optimal width" },
];

export function LegRelationshipStep() {
  const { strategy, setLegRelationship, setWidthConfig, nextStep, prevStep } = useStrategyStore();
  const { legRelationship, widthConfig, legs } = strategy;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Leg Relationship & Width Management</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Define how legs relate to each other and configure spread width.
        </p>
      </div>

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        Active Legs: {legs.filter((l) => l.enabled).length}/{legs.length}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Leg Relationship</CardTitle>
          <CardDescription>How legs relate to each other during pricing and execution</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2">
            {relationshipTypes.map((rel) => (
              <button key={rel.value} onClick={() => setLegRelationship({ type: rel.value })}
                className={`rounded-lg border p-3 text-left transition-all ${
                  legRelationship.type === rel.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
                }`}>
                <div className="text-sm font-semibold">{rel.label}</div>
                <div className="text-xs text-muted-foreground mt-0.5">{rel.desc}</div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Width Configuration</CardTitle>
          <CardDescription>Define the width between strike legs (for strangles, spreads)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {widthTypes.map((wt) => (
              <button key={wt.value} onClick={() => setWidthConfig({ type: wt.value })}
                className={`rounded-lg border p-3 text-left transition-all ${
                  widthConfig.type === wt.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
                }`}>
                <div className="text-sm font-semibold">{wt.label}</div>
                <div className="text-xs text-muted-foreground mt-0.5">{wt.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Width Value</Label>
              <input type="number" value={widthConfig.value} onChange={(e) => setWidthConfig({ value: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" placeholder="0" />
            </div>
            <div className="space-y-2 flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={widthConfig.enabled} onChange={(e) => setWidthConfig({ enabled: e.target.checked })}
                  className="rounded border-input" />
                <span className="text-sm">Enable Width Management</span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      <Separator />

      <div className="flex items-center justify-between">
        <Button onClick={prevStep} variant="ghost">Back</Button>
        <Button onClick={nextStep} size="lg">Continue to Strike Config</Button>
      </div>
    </div>
  );
}
