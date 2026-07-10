"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Input, Label, Button, Badge, Select, Separator } from "@/components/ui";
import { strategyFamilies, getDefaultLegsForFamily } from "@/lib/strategy-families";
import { StrategyFamily } from "@/types";

const familyIcons: Record<string, React.ReactNode> = {
  straddle: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M2 12h20" /><circle cx="12" cy="12" r="8" opacity="0.3" /></svg>,
  "long-straddle": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M2 12h20" /><circle cx="12" cy="12" r="8" opacity="0.3" fill="currentColor" fillOpacity="0.1" /></svg>,
  strangle: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 3l14 18M19 3L5 21" /><circle cx="12" cy="12" r="2" opacity="0.3" /></svg>,
  "long-strangle": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 3l14 18M19 3L5 21" /><circle cx="12" cy="12" r="2" fill="currentColor" fillOpacity="0.1" /></svg>,
  custom: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>,
  "iron-fly": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12h18M12 3v18" /><circle cx="8" cy="12" r="2" /><circle cx="16" cy="12" r="2" /></svg>,
  "iron-condor": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12h18M12 3v18" /><circle cx="6" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18" cy="12" r="1.5" /></svg>,
  butterfly: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2C8 8 2 12 2 12s6 4 10 10c4-6 10-10 10-10s-6-4-10-10z" /></svg>,
  calendar: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>,
  ratio: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="8" width="6" height="12" /><rect x="16" y="4" width="6" height="16" /><line x1="10" y1="12" x2="14" y2="12" /></svg>,
  diagonal: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="4" y1="20" x2="20" y2="4" /><circle cx="8" cy="16" r="2" /><circle cx="16" cy="8" r="2" /></svg>,
  "multi-leg": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M3 12h18M3 18h18" /><circle cx="6" cy="6" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="18" r="1" /></svg>,
};

export function FamilyStep() {
  const { strategy, updateStrategyInfo, setFamily, setLegs, nextStep } = useStrategyStore();
  const { info } = strategy;

  const handleSelectFamily = (family: StrategyFamily) => {
    setFamily(family);
    if (family !== "CUSTOM") {
      const defaultLegs = getDefaultLegsForFamily(family);
      setLegs(defaultLegs);
    } else {
      setLegs([]);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Strategy Family</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Select the strategy family. This determines the default leg structure.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Select Family</CardTitle>
          <CardDescription>Choose a pre-configured strategy template or start from scratch</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3">
            {strategyFamilies.map((fam) => (
              <button
                key={fam.id}
                onClick={() => handleSelectFamily(fam.id)}
                disabled={!fam.supported}
                className={`rounded-lg border p-4 text-left transition-all ${
                  !fam.supported
                    ? "opacity-40 cursor-not-allowed border-border"
                    : info.family === fam.id
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-muted-foreground"
                }`}
              >
                <div className="flex items-center gap-3 mb-2">
                  <div className={`${info.family === fam.id && fam.supported ? "text-primary" : "text-muted-foreground"}`}>
                    {familyIcons[fam.icon] || familyIcons.custom}
                  </div>
                  <span className={`text-sm font-semibold ${info.family === fam.id && fam.supported ? "text-primary" : "text-foreground"}`}>
                    {fam.label}
                  </span>
                  {!fam.supported && <Badge variant="neutral" size="sm">Soon</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">{fam.description}</p>
                {fam.supported && fam.defaultLegs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {fam.defaultLegs.map((leg, i) => (
                      <Badge key={i} variant="outline" size="sm">
                        {leg.action} {leg.side}
                      </Badge>
                    ))}
                  </div>
                )}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Strategy Details</CardTitle>
          <CardDescription>Name and describe your strategy</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">Strategy Name</Label>
              <Input
                id="name"
                placeholder="e.g., Delta Neutral Iron Condor"
                value={info.name}
                onChange={(e) => updateStrategyInfo({ name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="owner">Owner / Desk</Label>
              <Input
                id="owner"
                placeholder="Trader / Desk name"
                value={info.owner}
                onChange={(e) => updateStrategyInfo({ owner: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <textarea
              id="description"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Describe the strategy objective, logic, and key characteristics..."
              value={info.description}
              onChange={(e) => updateStrategyInfo({ description: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Risk Profile</Label>
              <div className="flex gap-2">
                {(["LOW", "MEDIUM", "HIGH", "EXTREME"] as const).map((risk) => (
                  <button key={risk} onClick={() => updateStrategyInfo({ riskProfile: risk })}
                    className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-all ${
                      info.riskProfile === risk ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-muted-foreground"
                    }`}>{risk}</button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="objective">Objective</Label>
              <Select id="objective" options={[{ value: "INCOME", label: "Income Generation" }, { value: "GROWTH", label: "Capital Growth" }, { value: "HEDGE", label: "Hedging" }, { value: "SPECULATION", label: "Speculation" }, { value: "ARBITRAGE", label: "Arbitrage" }]}
                value={info.objective} onChange={(e) => updateStrategyInfo({ objective: e.target.value })} placeholder="Select objective" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="version">Version</Label>
              <Input id="version" placeholder="1.0.0" value={info.version} onChange={(e) => updateStrategyInfo({ version: e.target.value })} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <div />
        <Button onClick={nextStep} size="lg">
          Continue to Leg Builder
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
