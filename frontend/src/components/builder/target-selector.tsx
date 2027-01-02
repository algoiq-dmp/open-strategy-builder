"use client";

import React from "react";
import { Badge } from "@/components/ui";
import type { AdjustmentTarget } from "@/types";

const targetOptions: { value: AdjustmentTarget; label: string; description: string }[] = [
  { value: "ENTIRE_PORTFOLIO", label: "Entire Portfolio", description: "Apply to all legs" },
  { value: "INDIVIDUAL_LEG", label: "Individual Leg", description: "Apply to a single leg" },
  { value: "SELECTED_LEGS", label: "Selected Legs", description: "Apply to specific legs" },
  { value: "ALL_CE", label: "All Calls (CE)", description: "Apply to all Call legs" },
  { value: "ALL_PE", label: "All Puts (PE)", description: "Apply to all Put legs" },
  { value: "HIGHEST_DELTA", label: "Highest Delta", description: "Apply to leg with highest delta" },
  { value: "LOWEST_PREMIUM", label: "Lowest Premium", description: "Apply to leg with lowest premium" },
  { value: "HEDGE_LEGS", label: "Hedge Legs Only", description: "Apply to hedge legs" },
  { value: "SELL_LEGS", label: "Sell Legs Only", description: "Apply to sell-side legs" },
  { value: "BUY_LEGS", label: "Buy Legs Only", description: "Apply to buy-side legs" },
];

interface TargetSelectorProps {
  target: AdjustmentTarget;
  targetLegIds: string[];
  legs: { id: string; legNumber: number; action: string; side: string }[];
  onTargetChange: (target: AdjustmentTarget) => void;
  onTargetLegIdsChange: (ids: string[]) => void;
}

export function TargetSelector({ target, targetLegIds, legs, onTargetChange, onTargetLegIdsChange }: TargetSelectorProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {targetOptions.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onTargetChange(opt.value)}
            className={`rounded-lg border p-2.5 text-left transition-all text-sm ${
              target === opt.value ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
            }`}
          >
            <div className="font-medium text-foreground">{opt.label}</div>
            <div className="text-muted-foreground mt-0.5">{opt.description}</div>
          </button>
        ))}
      </div>

      {(target === "SELECTED_LEGS" || target === "INDIVIDUAL_LEG") && legs.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {legs.filter((l) => l).map((leg) => (
            <button
              key={leg.id}
              onClick={() => {
                if (targetLegIds.includes(leg.id)) {
                  onTargetLegIdsChange(targetLegIds.filter((id) => id !== leg.id));
                } else {
                  onTargetLegIdsChange([...targetLegIds, leg.id]);
                }
              }}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-all ${
                targetLegIds.includes(leg.id)
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:border-muted-foreground"
              }`}
            >
              <Badge variant={leg.action === "BUY" ? "success" : "destructive"} size="sm" className="mr-1">
                #{leg.legNumber}
              </Badge>
              {leg.action} {leg.side}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
