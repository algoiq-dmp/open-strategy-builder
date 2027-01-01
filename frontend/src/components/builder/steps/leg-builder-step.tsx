"use client";

import React, { useState } from "react";
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, verticalListSortingStrategy, arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Label, Badge, Separator, ConfirmDialog } from "@/components/ui";
import { ExitType, LegRelationshipType, StopType, WidthType } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { AiSuggestPanel } from "@/components/builder/ai-suggest-panel";
import { LLMService, type LegSuggestion } from "@/services/llm-service";

const actions = ["BUY", "SELL"] as const;
const sides = ["CE", "PE", "FUT"] as const;
const strikeMethods = [
  "ATM",
  "OTM",
  "ITM",
  "FIXED_PRICE",
  "DELTA",
  "PREMIUM",
  "EXPECTED_MOVE",
  "PROBABILITY",
  "AI",
  "TARGET_CREDIT",
] as const;
const expiries = ["WEEKLY", "MONTHLY", "QUARTERLY"] as const;
const stopTypes: StopType[] = [
  "COMBINED_PREMIUM",
  "LEG_PREMIUM",
  "PREMIUM",
  "ATR",
  "VWAP",
  "EMA",
  "SMA",
  "SUPERTREND",
  "DELTA",
  "GAMMA",
  "THETA",
  "PORTFOLIO",
  "EMERGENCY",
  "DYNAMIC",
];
const exitTypes: ExitType[] = [
  "TARGET_POINTS",
  "TARGET_PERCENT",
  "PREMIUM",
  "THETA_CAPTURE",
  "IV_CRUSH",
  "TIME",
  "TRAILING",
  "PARTIAL",
  "AI",
];

function optionalNumber(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function optionalLabel(value: string | undefined): string {
  return value ? value.replace(/_/g, " ") : "";
}

export function LegBuilderStep() {
  const { strategy, updateLeg, addLeg, removeLeg, reorderLegs, nextStep, prevStep } = useStrategyStore();
  const { legs, info } = strategy;
  const [removeIndex, setRemoveIndex] = useState<number | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = legs.findIndex((l) => l.id === active.id);
      const newIndex = legs.findIndex((l) => l.id === over.id);
      if (oldIndex !== -1 && newIndex !== -1) reorderLegs(oldIndex, newIndex);
    }
  };

  const addSuggestedLeg = (suggestion: LegSuggestion) => {
    const index = useStrategyStore.getState().strategy.legs.length;
    addLeg();
    updateLeg(index, {
      side: suggestion.side,
      action: suggestion.action,
      strikeMethod: (strikeMethods as readonly string[]).includes(suggestion.strikeMethod)
        ? (suggestion.strikeMethod as (typeof strikeMethods)[number])
        : "ATM",
      quantity: suggestion.quantity && suggestion.quantity > 0 ? suggestion.quantity : 1,
    });
  };

  const handleLegChange = (index: number, field: string, value: unknown) => {
    updateLeg(index, { [field]: value });
  };

  return (
    <StepContainer className="space-y-6 max-w-5xl 2xl:max-w-none">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-foreground">Universal Leg Builder</h2>
            <HelpTrigger topicId="leg-builder" />
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Define each option leg. You can add, remove, or modify any leg freely.
          </p>
        </div>
        <Badge variant="info" size="sm">{info.family.replace(/_/g, " ")} &middot; {legs.length} Leg{legs.length !== 1 ? "s" : ""}</Badge>
      </div>

      <AiSuggestPanel
        title="Suggest legs with AI"
        description="Generates a leg configuration for this family. Review and add each leg individually."
        disabled={!info.family}
        disabledReason="Select a strategy family first."
        run={() => LLMService.suggestLegs(info.family)}
      >
        {(suggestions) =>
          suggestions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No suggestions returned.</p>
          ) : (
            <div className="space-y-2">
              {suggestions.map((s, i) => (
                <div key={`${s.side}-${s.action}-${i}`} className="flex items-start justify-between gap-3 rounded border border-border/60 bg-card px-2.5 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {s.action} {s.side} · {s.strikeMethod} · {s.quantity} lot(s)
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{s.reason}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => addSuggestedLeg(s)}>
                    Add
                  </Button>
                </div>
              ))}
            </div>
          )
        }
      </AiSuggestPanel>

      <div className="space-y-3">
        {legs.length === 0 && (
          <StepCard delay={0.05}>
          <Card>
            <CardContent className="py-8 text-center">
              <p className="text-sm text-muted-foreground mb-3">No legs defined yet.</p>
              <Button onClick={addLeg} variant="secondary">Add Your First Leg</Button>
            </CardContent>
          </Card>
          </StepCard>
        )}

        {legs.length > 0 && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={legs.map((l) => l.id)} strategy={verticalListSortingStrategy}>
              {legs.map((leg, index) => (
                <SortableLegRow key={leg.id} leg={leg} index={index} onChange={handleLegChange} onRemove={setRemoveIndex} />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>

      {legs.length > 0 && (
        <div className="flex gap-2">
          <Button onClick={addLeg} variant="secondary" size="sm">+ Add Another Leg</Button>
        </div>
      )}

      <details className="rounded-lg border border-border">
        <summary className="flex items-center gap-2 cursor-pointer px-4 py-3 text-sm font-medium hover:bg-muted/50 rounded-lg select-none">
          Leg Relationship & Width Management
          <span className="text-xs text-muted-foreground ml-auto">Optional</span>
        </summary>
        <div className="px-4 pb-4 space-y-4">
          <RelationshipSection />
          <WidthSection />
        </div>
      </details>

      <Separator />

      <div className="flex items-center justify-between">
        <Button onClick={prevStep} variant="ghost">Back</Button>
        <Button onClick={nextStep} size="lg">Continue to Entry Rules</Button>
      </div>

      <ConfirmDialog
        open={removeIndex !== null}
        onClose={() => setRemoveIndex(null)}
        onConfirm={() => {
          if (removeIndex !== null) removeLeg(removeIndex);
          setRemoveIndex(null);
        }}
        title="Remove leg?"
        message={
          removeIndex !== null
            ? `Leg #${removeIndex + 1} will be removed. Any strike, hedge, adjustment or exit targeting that references it will be cleared.`
            : ""
        }
        confirmLabel="Remove leg"
        variant="destructive"
      />
    </StepContainer>
  );
}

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

function RelationshipSection() {
  const { strategy, setLegRelationship } = useStrategyStore();
  const { legRelationship } = strategy;
  return (
    <div>
      <Label className="text-xs text-muted-foreground mb-2 block">Relationship Type</Label>
      <div className="grid grid-cols-2 gap-2">
        {relationshipTypes.map((rel) => (
          <button key={rel.value} onClick={() => setLegRelationship({ type: rel.value })}
            className={`rounded-lg border p-2.5 text-left transition-all text-sm ${
              legRelationship.type === rel.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
            }`}>
            <div className="font-semibold">{rel.label}</div>
            <div className="text-muted-foreground mt-0.5">{rel.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function WidthSection() {
  const { strategy, setWidthConfig } = useStrategyStore();
  const { widthConfig } = strategy;
  return (
    <div className="space-y-3">
      <Label className="text-xs text-muted-foreground block">Width Type</Label>
      <div className="grid grid-cols-2 gap-2">
        {widthTypes.map((wt) => (
          <button key={wt.value} onClick={() => setWidthConfig({ type: wt.value })}
            className={`rounded-lg border p-2.5 text-left transition-all text-sm ${
              widthConfig.type === wt.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
            }`}>
            <div className="font-semibold">{wt.label}</div>
            <div className="text-muted-foreground mt-0.5">{wt.desc}</div>
          </button>
        ))}
      </div>
      <div className="flex gap-4 items-end">
        <div className="space-y-1 flex-1">
          <Label className="text-xs">Width Value</Label>
          <input type="number" value={widthConfig.value} onChange={(e) => setWidthConfig({ value: parseFloat(e.target.value) || 0 })}
            className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm" placeholder="0" />
        </div>
        <label className="flex items-center gap-2 cursor-pointer pb-1">
          <input type="checkbox" checked={widthConfig.enabled} onChange={(e) => setWidthConfig({ enabled: e.target.checked })}
            className="rounded border-input" />
          <span className="text-xs">Enable Width</span>
        </label>
      </div>
    </div>
  );
}

function SortableLegRow({ leg, index, onChange, onRemove }: {
  leg: ReturnType<typeof useStrategyStore.getState>["strategy"]["legs"][number];
  index: number;
  onChange: (index: number, field: string, value: unknown) => void;
  onRemove: (index: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: leg.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.85 : undefined,
  };
  const toggleEnabled = () => onChange(index, "enabled", !leg.enabled);

  return (
    <div ref={setNodeRef} style={style} className={isDragging ? "relative" : ""}>
      <Card className={`border-l-4 ${leg.enabled ? "border-l-primary" : "border-l-muted opacity-60"}`}>
        <CardHeader className="py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 text-muted-foreground hover:text-foreground -ml-1" aria-label="Drag to reorder">
                <GripVertical className="h-4 w-4" />
              </button>
              <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm">
                Leg #{leg.legNumber} &middot; {leg.action}
              </Badge>
              <button onClick={toggleEnabled} className="text-sm text-muted-foreground hover:text-foreground">
                {leg.enabled ? "Enabled" : "Disabled"}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => onChange(index, "action", leg.action === "BUY" ? "SELL" : "BUY")} variant="outline" size="sm">
                {leg.action}
              </Button>
              <Button onClick={() => onRemove(index)} variant="ghost" size="sm" className="text-destructive">Remove</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="py-0 pb-3">
          <div className="grid grid-cols-6 sm:grid-cols-12 gap-3 items-end">
            <div className="col-span-3 sm:col-span-1 space-y-1">
              <Label className="text-xs">Side</Label>
              <select value={leg.side} onChange={(e) => onChange(index, "side", e.target.value)}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                {sides.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div className="col-span-3 sm:col-span-2 space-y-1">
              <Label className="text-xs">Strike Method</Label>
              <select value={leg.strikeMethod} onChange={(e) => onChange(index, "strikeMethod", e.target.value)}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                {strikeMethods.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Offset</Label>
              <input type="number" value={leg.strikeDistance} onChange={(e) => onChange(index, "strikeDistance", parseInt(e.target.value) || 0)}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm" min={0} max={20} />
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Expiry</Label>
              <select value={leg.expiry} onChange={(e) => onChange(index, "expiry", e.target.value)}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                {expiries.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Qty</Label>
              <input type="number" value={leg.quantity} onChange={(e) => onChange(index, "quantity", parseInt(e.target.value) || 1)}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm" min={1} max={999} />
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Ratio</Label>
              <input type="number" value={leg.lotRatio} onChange={(e) => onChange(index, "lotRatio", parseInt(e.target.value) || 1)}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm" min={1} max={10} />
            </div>

            <div className="col-span-2 sm:col-span-2 space-y-1">
              <Label className="text-xs">Hedge</Label>
              <select value={String(leg.hedgeEnabled)} onChange={(e) => onChange(index, "hedgeEnabled", e.target.value === "true")}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                <option value="false">Off</option>
                <option value="true">On</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Adj Allowed</Label>
              <select value={String(leg.adjustmentAllowed)} onChange={(e) => onChange(index, "adjustmentAllowed", e.target.value === "true")}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Ind. Stop</Label>
              <select value={String(leg.independentStop)} onChange={(e) => onChange(index, "independentStop", e.target.value === "true")}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                <option value="false">Off</option>
                <option value="true">On</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 space-y-1">
              <Label className="text-xs">Ind. Exit</Label>
              <select value={String(leg.independentExit)} onChange={(e) => onChange(index, "independentExit", e.target.value === "true")}
                className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
                <option value="false">Off</option>
                <option value="true">On</option>
              </select>
            </div>
          </div>

          <details className="mt-3 rounded-md border border-border/50 bg-muted/10">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
              Advanced leg settings
              <span className="ml-2 font-normal text-muted-foreground/80">
                strike parameters · stop loss · exit rules
              </span>
              {(leg.delta !== undefined || leg.premium !== undefined || leg.stopType || leg.exitType) && (
                <span className="ml-2 text-accent">
                  configured
                </span>
              )}
            </summary>
            <div className="space-y-4 border-t border-border/50 px-3 py-3">
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">
                  Strike parameters <span className="font-normal text-muted-foreground">(optional, used by matching strike methods)</span>
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor={`leg-delta-${leg.id}`} className="text-xs">Delta</Label>
                    <input
                      id={`leg-delta-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} delta`}
                      type="number"
                      step="0.01"
                      min={-1}
                      max={1}
                      value={leg.delta ?? ""}
                      placeholder="e.g. 0.55"
                      onChange={(e) => onChange(index, "delta", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-premium-${leg.id}`} className="text-xs">Premium (₹)</Label>
                    <input
                      id={`leg-premium-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} premium`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.premium ?? ""}
                      placeholder="e.g. 150"
                      onChange={(e) => onChange(index, "premium", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-probability-${leg.id}`} className="text-xs">Probability (%)</Label>
                    <input
                      id={`leg-probability-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} probability`}
                      type="number"
                      min={0}
                      max={100}
                      value={leg.probability ?? ""}
                      placeholder="e.g. 55"
                      onChange={(e) => onChange(index, "probability", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-fixed-${leg.id}`} className="text-xs">Fixed price</Label>
                    <input
                      id={`leg-fixed-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} fixed price`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.fixedPrice ?? ""}
                      placeholder="e.g. 24800"
                      onChange={(e) => onChange(index, "fixedPrice", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-target-credit-${leg.id}`} className="text-xs">Target credit</Label>
                    <input
                      id={`leg-target-credit-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} target credit`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.targetCredit ?? ""}
                      placeholder="e.g. 25"
                      onChange={(e) => onChange(index, "targetCredit", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-4 text-xs">
                    <input
                      type="checkbox"
                      checked={!!leg.expectedMove}
                      onChange={(e) => onChange(index, "expectedMove", e.target.checked)}
                    />
                    Expected move
                  </label>
                  <label className="flex items-center gap-2 pt-4 text-xs">
                    <input
                      type="checkbox"
                      checked={!!leg.aiEnabled}
                      onChange={(e) => onChange(index, "aiEnabled", e.target.checked)}
                    />
                    AI enabled
                  </label>
                </div>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-foreground">
                  Per-leg stop loss <span className="font-normal text-muted-foreground">(used when Ind. Stop is On)</span>
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor={`leg-stop-type-${leg.id}`} className="text-xs">Stop type</Label>
                    <select
                      id={`leg-stop-type-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} stop type`}
                      value={leg.stopType ?? ""}
                      onChange={(e) => onChange(index, "stopType", e.target.value || undefined)}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    >
                      <option value="">None</option>
                      {stopTypes.map((type) => (
                        <option key={type} value={type}>{optionalLabel(type)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-stop-value-${leg.id}`} className="text-xs">Stop value</Label>
                    <input
                      id={`leg-stop-value-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} stop value`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.stopValue ?? ""}
                      placeholder="e.g. 20"
                      onChange={(e) => onChange(index, "stopValue", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-emergency-stop-${leg.id}`} className="text-xs">Emergency stop</Label>
                    <input
                      id={`leg-emergency-stop-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} emergency stop`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.emergencyStop ?? ""}
                      placeholder="e.g. 40"
                      onChange={(e) => onChange(index, "emergencyStop", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-trailing-stop-${leg.id}`} className="text-xs">Trailing stop</Label>
                    <input
                      id={`leg-trailing-stop-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} trailing stop`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.trailingStop ?? ""}
                      placeholder="e.g. 10"
                      onChange={(e) => onChange(index, "trailingStop", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-foreground">
                  Per-leg exit <span className="font-normal text-muted-foreground">(used when Ind. Exit is On)</span>
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor={`leg-exit-type-${leg.id}`} className="text-xs">Exit type</Label>
                    <select
                      id={`leg-exit-type-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} exit type`}
                      value={leg.exitType ?? ""}
                      onChange={(e) => onChange(index, "exitType", e.target.value || undefined)}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    >
                      <option value="">None</option>
                      {exitTypes.map((type) => (
                        <option key={type} value={type}>{optionalLabel(type)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-exit-value-${leg.id}`} className="text-xs">Exit value</Label>
                    <input
                      id={`leg-exit-value-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} exit value`}
                      type="number"
                      step="0.01"
                      min={0}
                      value={leg.exitValue ?? ""}
                      placeholder="e.g. 35"
                      onChange={(e) => onChange(index, "exitValue", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-exit-pct-${leg.id}`} className="text-xs">Exit percentage (%)</Label>
                    <input
                      id={`leg-exit-pct-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} exit percentage`}
                      type="number"
                      min={0}
                      max={100}
                      value={leg.exitPercentage ?? ""}
                      placeholder="e.g. 50"
                      onChange={(e) => onChange(index, "exitPercentage", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`leg-time-exit-${leg.id}`} className="text-xs">Time exit (min)</Label>
                    <input
                      id={`leg-time-exit-${leg.id}`}
                      aria-label={`Leg ${leg.legNumber} time exit`}
                      type="number"
                      min={0}
                      value={leg.timeExit ?? ""}
                      placeholder="e.g. 30"
                      onChange={(e) => onChange(index, "timeExit", optionalNumber(e.target.value))}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
