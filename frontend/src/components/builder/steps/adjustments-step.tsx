"use client";

import React, { useState } from "react";
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Input, Label, Select, Switch, Separator, ConfirmDialog } from "@/components/ui";
import { AdjustmentTemplate, AdjustmentType, AdjustmentTarget, OptionLeg, RuleGroup, RuleOperator } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { uuid } from "@/lib/utils";
import { JsonObjectEditor } from "@/components/builder/json-object-editor";
import { RuleGroupEditor } from "@/components/builder/rule-group-editor";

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

const ADJUSTMENT_ACTIONS: { value: string; label: string; description: string }[] = [
  { value: "SHIFT_ATM", label: "Shift to ATM", description: "Move strike selection to at-the-money" },
  { value: "TIGHTEN_STOP", label: "Tighten stop", description: "Tighten trailing/stop levels" },
  { value: "ROLL_SHORT_LEG", label: "Roll short leg", description: "Roll the short leg to a new strike/expiry" },
  { value: "ROLL_LEG", label: "Roll leg(s)", description: "Roll selected leg(s) forward/down" },
  { value: "BOOK_PARTIAL", label: "Book partial profit", description: "Exit a percentage of the position" },
  { value: "ADD_HEDGE", label: "Add hedge", description: "Add/adjust protective hedge legs" },
  { value: "SQUARE_OFF", label: "Square off", description: "Close the entire position" },
  { value: "REHEDGE_WING", label: "Re-hedge wing", description: "Re-balance hedge wing protection" },
  { value: "AI_REBALANCE", label: "AI rebalance (advisory)", description: "Advisory AI-suggested rebalance" },
];

const EMPTY_TRIGGER = { id: "trigger", operator: "AND", rules: [], enabled: true, priority: 1 };

function SortableAdjustmentCard({
  adjustment,
  onChange,
  onDelete,
  index,
  legs,
  allAdjustments,
}: {
  adjustment: AdjustmentTemplate;
  onChange: (a: AdjustmentTemplate) => void;
  onDelete: () => void;
  index: number;
  legs: OptionLeg[];
  allAdjustments: AdjustmentTemplate[];
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: adjustment.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.85 : undefined,
  };

  const [showTriggerJson, setShowTriggerJson] = useState(false);
  const isCatalogAction = ADJUSTMENT_ACTIONS.some((a) => a.value === adjustment.action);
  const otherAdjustments = allAdjustments.filter((a) => a.id !== adjustment.id);
  const enabledLegs = legs.filter((l) => l.enabled);
  const showLegTargets = adjustment.target === "SELECTED_LEGS" || adjustment.target === "INDIVIDUAL_LEG";
  const rawTrigger = (adjustment.trigger ?? adjustment.conditions ?? EMPTY_TRIGGER) as Partial<RuleGroup>;
  const triggerValue: RuleGroup = {
    id: typeof rawTrigger.id === "string" && rawTrigger.id ? rawTrigger.id : "trigger",
    operator: (["AND", "OR", "NOT"] as RuleOperator[]).includes(rawTrigger.operator as RuleOperator)
      ? (rawTrigger.operator as RuleOperator)
      : "AND",
    rules: Array.isArray(rawTrigger.rules) ? rawTrigger.rules : [],
    enabled: rawTrigger.enabled !== false,
    priority: typeof rawTrigger.priority === "number" ? rawTrigger.priority : 1,
  };
  const knownDependencyIds = new Set(otherAdjustments.map((a) => a.id));
  const orphanDependencies = (adjustment.dependencies || []).filter((dep) => !knownDependencyIds.has(dep));

  const toggleDependency = (depId: string) => {
    const deps = adjustment.dependencies || [];
    onChange({
      ...adjustment,
      dependencies: deps.includes(depId) ? deps.filter((d) => d !== depId) : [...deps, depId],
    });
  };

  return (
    <div ref={setNodeRef} style={style}>
      <div className="rounded-lg border border-border p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 text-muted-foreground hover:text-foreground -ml-1" aria-label="Drag to reorder">
              <GripVertical className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium text-muted-foreground font-mono">#{index + 1}</span>
            <Input
              className="w-48 h-8 text-sm"
              placeholder="Adjustment name"
              aria-label={`Adjustment ${index + 1} name`}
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
            <button onClick={onDelete} className="text-destructive hover:text-destructive/80" aria-label={`Remove adjustment ${index + 1}`}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="space-y-1">
            <Label className="text-xs">Priority</Label>
            <Input type="number" className="h-8 text-xs" value={adjustment.priority} onChange={(e) => onChange({ ...adjustment, priority: parseInt(e.target.value) || 0 })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Max Executions</Label>
            <Input type="number" className="h-8 text-xs" value={adjustment.maxExecutions} onChange={(e) => onChange({ ...adjustment, maxExecutions: parseInt(e.target.value) || 0 })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Cooling Period (min)</Label>
            <Input type="number" className="h-8 text-xs" value={adjustment.coolingPeriod} onChange={(e) => onChange({ ...adjustment, coolingPeriod: parseInt(e.target.value) || 0 })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Exec Order</Label>
            <Input type="number" className="h-8 text-xs" value={adjustment.executionOrder} onChange={(e) => onChange({ ...adjustment, executionOrder: parseInt(e.target.value) || 0 })} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`adj-action-${adjustment.id}`} className="text-xs">Action</Label>
            <select
              id={`adj-action-${adjustment.id}`}
              aria-label={`Adjustment ${index + 1} action`}
              value={isCatalogAction ? adjustment.action : "__CUSTOM__"}
              onChange={(e) => {
                if (e.target.value === "__CUSTOM__") {
                  if (isCatalogAction) onChange({ ...adjustment, action: "" });
                } else {
                  onChange({ ...adjustment, action: e.target.value });
                }
              }}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
            >
              {ADJUSTMENT_ACTIONS.map((action) => (
                <option key={action.value} value={action.value}>
                  {action.label} ({action.value})
                </option>
              ))}
              <option value="__CUSTOM__">Custom action…</option>
            </select>
            {!isCatalogAction && (
              <Input
                className="mt-1 h-8 text-xs"
                aria-label={`Adjustment ${index + 1} custom action`}
                placeholder="Custom action name (e.g. SHIFT_ATM)"
                value={adjustment.action}
                onChange={(e) => onChange({ ...adjustment, action: e.target.value })}
              />
            )}
            <p className="text-xs text-muted-foreground">
              {ADJUSTMENT_ACTIONS.find((a) => a.value === adjustment.action)?.description || "Custom action name is recorded with the adjustment."}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`adj-desc-${adjustment.id}`} className="text-xs">Description</Label>
            <textarea
              id={`adj-desc-${adjustment.id}`}
              className="flex min-h-[64px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Describe what this adjustment does..."
              value={adjustment.description}
              onChange={(e) => onChange({ ...adjustment, description: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-xs">Target</Label>
            <select value={adjustment.target} onChange={(e) => onChange({ ...adjustment, target: e.target.value as AdjustmentTarget })}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
              {adjustmentTargets.map((t) => (<option key={t.value} value={t.value}>{t.label}</option>))}
            </select>
          </div>
          {showLegTargets && (
            <div className="space-y-2">
              <Label className="text-xs">Target Legs</Label>
              <div className="flex flex-wrap gap-1">
                {enabledLegs.length === 0 && <span className="text-xs text-muted-foreground">No enabled legs.</span>}
                {enabledLegs.map((leg) => (
                  <label key={leg.id} className="flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={adjustment.targetLegIds.includes(leg.id)}
                      onChange={() => {
                        const ids = adjustment.targetLegIds.includes(leg.id)
                          ? adjustment.targetLegIds.filter((id) => id !== leg.id)
                          : [...adjustment.targetLegIds, leg.id];
                        onChange({ ...adjustment, targetLegIds: ids });
                      }} className="rounded border-input" />
                    <span className="text-xs">#{leg.legNumber} {leg.action} {leg.side}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-md border border-border/50 bg-muted/10 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Label className="text-xs">Trigger rules (rule group)</Label>
            <span className="text-xs text-muted-foreground">
              Shared single source — saved to both trigger and conditions
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              aria-label={`Adjustment ${index + 1} ${showTriggerJson ? "hide" : "show"} trigger JSON`}
              onClick={() => setShowTriggerJson((open) => !open)}
            >
              {showTriggerJson ? "Hide JSON" : "Advanced JSON"}
            </Button>
          </div>
          <div role="group" aria-label={`Adjustment ${index + 1} trigger rules`}>
            <RuleGroupEditor
              group={triggerValue}
              onChange={(next) => onChange({ ...adjustment, trigger: next, conditions: next })}
            />
          </div>
          {showTriggerJson && (
            <JsonObjectEditor
              key={`${adjustment.id}-trigger`}
              label="Trigger / conditions definition"
              description='JSON rule group: {"operator":"AND|OR|NOT","rules":[...], "enabled":true, "priority":1}'
              ariaLabel={`Adjustment ${index + 1} trigger JSON`}
              initialValue={triggerValue}
              onCommit={(parsed) => onChange({ ...adjustment, trigger: parsed as any, conditions: parsed as any })}
              validate={(parsed) => {
                if (typeof parsed.operator !== "string" || !["AND", "OR", "NOT"].includes(parsed.operator)) {
                  return "operator must be AND, OR or NOT";
                }
                if (!Array.isArray(parsed.rules)) return "rules must be an array";
                return null;
              }}
              minHeightClass="min-h-[84px]"
            />
          )}
        </div>

        <div className="space-y-2 rounded-md border border-border/50 bg-muted/10 p-3">
          <JsonObjectEditor
            key={`${adjustment.id}-params`}
            label="Action parameters (JSON object)"
            description="Parameters consumed by the adjustment action (e.g. shiftSteps, direction, percentage, wingSteps)."
            ariaLabel={`Adjustment ${index + 1} action parameters JSON`}
            initialValue={adjustment.actionParameters || {}}
            onCommit={(parsed) => onChange({ ...adjustment, actionParameters: parsed })}
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs">Dependencies (must be configured before this adjustment)</Label>
          {otherAdjustments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No other adjustments to depend on.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {otherAdjustments.map((other) => (
                <label key={other.id} className="flex items-center gap-1.5 rounded border border-border/50 px-2 py-1 text-xs">
                  <input
                    type="checkbox"
                    aria-label={`Adjustment ${index + 1} dependency ${other.name}`}
                    checked={(adjustment.dependencies || []).includes(other.id)}
                    onChange={() => toggleDependency(other.id)}
                  />
                  <span>{other.name || `Adjustment`} <span className="text-muted-foreground">({other.type})</span></span>
                </label>
              ))}
            </div>
          )}
          {orphanDependencies.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {orphanDependencies.map((dep) => (
                <Badge key={dep} variant="outline" size="sm">
                  missing: {dep}
                  <button
                    type="button"
                    className="ml-1 hover:text-destructive"
                    onClick={() => onChange({
                      ...adjustment,
                      dependencies: (adjustment.dependencies || []).filter((d) => d !== dep),
                    })}
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AdjustmentsStep() {
  const { strategy, updateAdjustments, reorderAdjustments, nextStep, prevStep } = useStrategyStore();
  const { adjustments, legs } = strategy;
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = adjustments.findIndex((a) => a.id === active.id);
      const newIndex = adjustments.findIndex((a) => a.id === over.id);
      if (oldIndex !== -1 && newIndex !== -1) reorderAdjustments(oldIndex, newIndex);
    }
  };

  const addAdjustment = () => {
    const trigger = { id: uuid(), operator: "AND" as const, rules: [], enabled: true, priority: 1 };
    const newAdjustment: AdjustmentTemplate = {
      id: uuid(),
      name: `Adjustment ${adjustments.length + 1}`,
      type: "PRICE",
      enabled: true,
      trigger,
      conditions: { ...trigger },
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
    // Keep trigger/conditions in sync for every change made in this step.
    const synced = { ...adj, conditions: adj.trigger };
    const newAdjustments = [...adjustments];
    newAdjustments[index] = synced;
    updateAdjustments(newAdjustments);
  };

  const removeAdjustment = (index: number) => {
    const removedId = adjustments[index]?.id;
    updateAdjustments(
      adjustments
        .filter((_, i) => i !== index)
        .map((adj) =>
          removedId && (adj.dependencies || []).includes(removedId)
            ? { ...adj, dependencies: adj.dependencies.filter((d) => d !== removedId) }
            : adj,
        ),
    );
  };

  return (
    <StepContainer className="space-y-6 max-w-5xl 2xl:max-w-none">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Adjustment Studio</h2>
          <HelpTrigger topicId="adjustments-concept" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Configure adjustment templates. Each adjustment defines a trigger, action, parameters and execution rules.
        </p>
      </div>

      <StepCard delay={0.05}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Adjustment Templates</CardTitle>
          <CardDescription>Add, configure, and reorder adjustments</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {adjustmentTypes.map((at) => (
              <div key={at.value} className={`rounded-lg border border-border p-2 text-center ${at.color}`}>
                <div className="text-xs font-semibold">{at.label}</div>
                <div className="text-xs opacity-60 mt-0.5">{at.description}</div>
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
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={adjustments.map((a) => a.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-3">
                  {adjustments.map((adj, i) => (
                    <SortableAdjustmentCard
                      key={adj.id}
                      adjustment={adj}
                      legs={legs}
                      allAdjustments={adjustments}
                      onChange={(a) => updateAdjustment(i, a)}
                      onDelete={() => setPendingDelete(i)}
                      index={i}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          <Button onClick={addAdjustment} variant="outline" className="w-full">
            <Plus className="mr-2 h-4 w-4" />
            Add Adjustment
          </Button>
        </CardContent>
      </Card>
      </StepCard>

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

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete !== null) removeAdjustment(pendingDelete);
          setPendingDelete(null);
        }}
        title="Remove adjustment?"
        message={
          pendingDelete !== null
            ? `"${adjustments[pendingDelete]?.name ?? "This adjustment"}" will be deleted. This cannot be undone.`
            : ""
        }
        confirmLabel="Remove adjustment"
        variant="destructive"
      />
    </StepContainer>
  );
}
