"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Label, Badge, Separator } from "@/components/ui";
import { LegRelationshipType, WidthType } from "@/types";

const actions = ["BUY", "SELL"] as const;
const sides = ["CE", "PE"] as const;
const strikeMethods = ["ATM", "OTM", "ITM", "FIXED_PRICE"] as const;
const expiries = ["WEEKLY", "MONTHLY", "QUARTERLY"] as const;

export function LegBuilderStep() {
  const { strategy, updateLeg, addLeg, removeLeg, nextStep, prevStep } = useStrategyStore();
  const { legs, info } = strategy;

  const handleLegChange = (index: number, field: string, value: unknown) => {
    updateLeg(index, { [field]: value });
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground">Universal Leg Builder</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Define each option leg. You can add, remove, or modify any leg freely.
          </p>
        </div>
        <Badge variant="info" size="sm">{info.family.replace(/_/g, " ")} &middot; {legs.length} Leg{legs.length !== 1 ? "s" : ""}</Badge>
      </div>

      <div className="space-y-3">
        {legs.length === 0 && (
          <Card>
            <CardContent className="py-8 text-center">
              <p className="text-sm text-muted-foreground mb-3">No legs defined yet.</p>
              <Button onClick={addLeg} variant="secondary">Add Your First Leg</Button>
            </CardContent>
          </Card>
        )}

        {legs.map((leg, index) => (
          <LegRow key={leg.id} leg={leg} index={index} onChange={handleLegChange} onRemove={removeLeg} />
        ))}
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
    </div>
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
            className={`rounded-lg border p-2.5 text-left transition-all text-xs ${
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
            className={`rounded-lg border p-2.5 text-left transition-all text-xs ${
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
            className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs" placeholder="0" />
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

function LegRow({ leg, index, onChange, onRemove }: {
  leg: ReturnType<typeof useStrategyStore.getState>["strategy"]["legs"][number];
  index: number;
  onChange: (index: number, field: string, value: unknown) => void;
  onRemove: (index: number) => void;
}) {
  const toggleEnabled = () => onChange(index, "enabled", !leg.enabled);

  return (
    <Card className={`border-l-4 ${leg.enabled ? "border-l-primary" : "border-l-muted opacity-60"}`}>
      <CardHeader className="py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm">
              Leg #{leg.legNumber} &middot; {leg.action}
            </Badge>
            <button onClick={toggleEnabled} className="text-xs text-muted-foreground hover:text-foreground">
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
        <div className="grid grid-cols-12 gap-3 items-end">
          <div className="col-span-1 space-y-1">
            <Label className="text-[10px]">Side</Label>
            <select value={leg.side} onChange={(e) => onChange(index, "side", e.target.value)}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              {sides.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="col-span-2 space-y-1">
            <Label className="text-[10px]">Strike Method</Label>
            <select value={leg.strikeMethod} onChange={(e) => onChange(index, "strikeMethod", e.target.value)}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              {strikeMethods.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
            </select>
          </div>

          <div className="col-span-1 space-y-1">
            <Label className="text-[10px]">Offset</Label>
            <input type="number" value={leg.strikeDistance} onChange={(e) => onChange(index, "strikeDistance", parseInt(e.target.value) || 0)}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs" min={0} max={20} />
          </div>

          <div className="col-span-1.5 space-y-1">
            <Label className="text-[10px]">Expiry</Label>
            <select value={leg.expiry} onChange={(e) => onChange(index, "expiry", e.target.value)}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              {expiries.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>

          <div className="col-span-1 space-y-1">
            <Label className="text-[10px]">Qty</Label>
            <input type="number" value={leg.quantity} onChange={(e) => onChange(index, "quantity", parseInt(e.target.value) || 1)}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs" min={1} max={999} />
          </div>

          <div className="col-span-1 space-y-1">
            <Label className="text-[10px]">Ratio</Label>
            <input type="number" value={leg.lotRatio} onChange={(e) => onChange(index, "lotRatio", parseInt(e.target.value) || 1)}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs" min={1} max={10} />
          </div>

          <div className="col-span-1.5 space-y-1">
            <Label className="text-[10px]">Hedge</Label>
            <select value={String(leg.hedgeEnabled)} onChange={(e) => onChange(index, "hedgeEnabled", e.target.value === "true")}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              <option value="false">Off</option>
              <option value="true">On</option>
            </select>
          </div>

          <div className="col-span-1.5 space-y-1">
            <Label className="text-[10px]">Adj Allowed</Label>
            <select value={String(leg.adjustmentAllowed)} onChange={(e) => onChange(index, "adjustmentAllowed", e.target.value === "true")}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          </div>

          <div className="col-span-1 space-y-1">
            <Label className="text-[10px]">Ind. Stop</Label>
            <select value={String(leg.independentStop)} onChange={(e) => onChange(index, "independentStop", e.target.value === "true")}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              <option value="false">Off</option>
              <option value="true">On</option>
            </select>
          </div>

          <div className="col-span-1 space-y-1">
            <Label className="text-[10px]">Ind. Exit</Label>
            <select value={String(leg.independentExit)} onChange={(e) => onChange(index, "independentExit", e.target.value === "true")}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs">
              <option value="false">Off</option>
              <option value="true">On</option>
            </select>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
