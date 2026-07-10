"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Input, Label, Select, Switch, Separator } from "@/components/ui";
import { AdjustmentTemplate, AdjustmentType, AdjustmentTarget } from "@/types";

const adjustmentTargets: { value: AdjustmentTarget; label: string }[] = [
  { value: "ENTIRE_PORTFOLIO", label: "Entire Portfolio" },
  { value: "INDIVIDUAL_LEG", label: "Individual Leg" },
  { value: "SELECTED_LEGS", label: "Selected Legs" },
  { value: "ALL_CE", label: "All Calls (CE)" },
  { value: "ALL_PE", label: "All Puts (PE)" },
  { value: "HIGHEST_DELTA", label: "Highest Delta" },
  { value: "LOWEST_PREMIUM", label: "Lowest Premium" },
  { value: "HEDGE_LEGS", label: "Hedge Legs Only" },
  { value: "SELL_LEGS", label: "Sell Legs Only" },
  { value: "BUY_LEGS", label: "Buy Legs Only" },
];

const adjustmentTypes: { value: AdjustmentType; label: string; description: string; color: string }[] = [
  { value: "PRICE", label: "Price Adjustment", description: "Triggered by price movement", color: "text-blue-400" },
  { value: "DELTA_NEUTRAL", label: "Delta Neutral", description: "Maintain delta neutrality", color: "text-green-400" },
  { value: "GAMMA_NEUTRAL", label: "Gamma Neutral", description: "Maintain gamma neutrality", color: "text-emerald-400" },
  { value: "PREMIUM", label: "Premium Based", description: "Adjust based on premium", color: "text-yellow-400" },
  { value: "TIME", label: "Time Based", description: "Scheduled time adjustments", color: "text-purple-400" },
  { value: "LEG", label: "Leg Based", description: "Individual leg adjustments", color: "text-orange-400" },
  { value: "ROLL", label: "Roll Logic", description: "Roll positions forward", color: "text-pink-400" },
  { value: "REHEDGE", label: "Re-Hedge", description: "Re-balance hedge positions", color: "text-cyan-400" },
  { value: "EXPIRY", label: "Expiry Logic", description: "Expiry-based adjustments", color: "text-red-400" },
  { value: "AI", label: "AI Logic", description: "AI-recommended adjustments", color: "text-indigo-400" },
];

function AdjustmentCard({ adjustment, onChange, onDelete, index }: {
  adjustment: AdjustmentTemplate;
  onChange: (a: AdjustmentTemplate) => void;
  onDelete: () => void;
  index: number;
}) {
  return (
    <div className="rounded-lg border border-border p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-muted-foreground font-mono">#{index + 1}</span>
          <Input
            className="w-48 h-8 text-sm"
            placeholder="Adjustment name"
            value={adjustment.name}
            onChange={(e) => onChange({ ...adjustment, name: e.target.value })}
          />
          <Select
            className="w-36 h-8 text-xs"
            value={adjustment.type}
            options={adjustmentTypes.map((t) => ({ value: t.value, label: t.label }))}
            onChange={(e) => onChange({ ...adjustment, type: e.target.value as AdjustmentType })}
          />
        </div>
        <div className="flex items-center gap-2">
          <Switch
            checked={adjustment.enabled}
            onCheckedChange={(checked) => onChange({ ...adjustment, enabled: checked })}
          />
          <button onClick={onDelete} className="text-destructive hover:text-destructive/80">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <div className="space-y-1">
          <Label className="text-xs">Priority</Label>
          <Input
            type="number"
            className="h-8 text-xs"
            value={adjustment.priority}
            onChange={(e) => onChange({ ...adjustment, priority: parseInt(e.target.value) || 0 })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Max Executions</Label>
          <Input
            type="number"
            className="h-8 text-xs"
            value={adjustment.maxExecutions}
            onChange={(e) => onChange({ ...adjustment, maxExecutions: parseInt(e.target.value) || 0 })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Cooling Period (min)</Label>
          <Input
            type="number"
            className="h-8 text-xs"
            value={adjustment.coolingPeriod}
            onChange={(e) => onChange({ ...adjustment, coolingPeriod: parseInt(e.target.value) || 0 })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Exec Order</Label>
          <Input
            type="number"
            className="h-8 text-xs"
            value={adjustment.executionOrder}
            onChange={(e) => onChange({ ...adjustment, executionOrder: parseInt(e.target.value) || 0 })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label className="text-xs">Target</Label>
          <select
            value={adjustment.target}
            onChange={(e) => onChange({ ...adjustment, target: e.target.value as AdjustmentTarget })}
            className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs"
          >
            {adjustmentTargets.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
        {adjustment.target === "SELECTED_LEGS" && (
          <div className="space-y-2">
            <Label className="text-xs">Target Legs</Label>
            <div className="flex flex-wrap gap-1">
              {useStrategyStore.getState().strategy.legs.filter((l) => l.enabled).map((leg) => (
                <label key={leg.id} className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adjustment.targetLegIds.includes(leg.id)}
                    onChange={() => {
                      const ids = adjustment.targetLegIds.includes(leg.id)
                        ? adjustment.targetLegIds.filter((id) => id !== leg.id)
                        : [...adjustment.targetLegIds, leg.id];
                      onChange({ ...adjustment, targetLegIds: ids });
                    }}
                    className="rounded border-input"
                  />
                  <span className="text-xs">#{leg.legNumber} {leg.action} {leg.side}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label className="text-xs">Action Description</Label>
        <textarea
          className="flex min-h-[60px] w-full rounded-md border border-input bg-background px-3 py-2 text-xs ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="Describe what this adjustment does..."
          value={adjustment.description}
          onChange={(e) => onChange({ ...adjustment, description: e.target.value })}
        />
      </div>

      {adjustment.dependencies.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {adjustment.dependencies.map((dep, i) => (
            <Badge key={i} variant="outline" size="sm">
              {dep}
              <button
                onClick={() => onChange({
                  ...adjustment,
                  dependencies: adjustment.dependencies.filter((_, j) => j !== i)
                })}
                className="ml-1 hover:text-destructive"
              >
                ×
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdjustmentsStep() {
  const { strategy, updateAdjustments, nextStep, prevStep } = useStrategyStore();
  const { adjustments } = strategy;

  const addAdjustment = () => {
    const newAdjustment: AdjustmentTemplate = {
      id: `adj-${Date.now()}`,
      name: `Adjustment ${adjustments.length + 1}`,
      type: "PRICE",
      enabled: true,
      trigger: { id: `trigger-${Date.now()}`, operator: "AND", rules: [], enabled: true, priority: 1 },
      conditions: { id: `cond-${Date.now()}`, operator: "AND", rules: [], enabled: true, priority: 1 },
      action: "SHIFT_ATM",
      actionParameters: {},
      priority: adjustments.length + 1,
      maxExecutions: 3,
      coolingPeriod: 30,
      dependencies: [],
      executionOrder: adjustments.length + 1,
      description: "",
      target: "ENTIRE_PORTFOLIO",
      targetLegIds: [],
    };
    updateAdjustments([...adjustments, newAdjustment]);
  };

  const updateAdjustment = (index: number, adj: AdjustmentTemplate) => {
    const newAdjustments = [...adjustments];
    newAdjustments[index] = adj;
    updateAdjustments(newAdjustments);
  };

  const removeAdjustment = (index: number) => {
    updateAdjustments(adjustments.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Adjustment Studio</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure adjustment templates. Each adjustment defines a trigger, action, and execution rules.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Adjustment Templates</CardTitle>
          <CardDescription>Add, configure, and reorder adjustments</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-5 gap-2">
            {adjustmentTypes.map((at) => (
              <div key={at.value} className={`rounded-lg border border-border p-2 text-center ${at.color}`}>
                <div className="text-[10px] font-semibold">{at.label}</div>
                <div className="text-[8px] opacity-60 mt-0.5">{at.description}</div>
              </div>
            ))}
          </div>

          <Separator />

          {adjustments.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm text-muted-foreground">No adjustments configured yet.</p>
              <p className="text-xs text-muted-foreground mt-1">Add adjustments to define how your strategy adapts to market conditions.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {adjustments.map((adj, i) => (
                <AdjustmentCard
                  key={adj.id}
                  adjustment={adj}
                  onChange={(a) => updateAdjustment(i, a)}
                  onDelete={() => removeAdjustment(i)}
                  index={i}
                />
              ))}
            </div>
          )}

          <Button onClick={addAdjustment} variant="outline" className="w-full">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Add Adjustment
          </Button>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Risk Rules
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
