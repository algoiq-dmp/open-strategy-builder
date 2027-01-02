"use client";

import React, { useState } from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Input, Label, Button, Badge, Select, ConfirmDialog, useToast } from "@/components/ui";
import { strategyFamilies, getDefaultLegsForFamily } from "@/lib/strategy-families";
import { LLMService } from "@/services/llm-service";
import { StrategyFamily, StrategyInfo } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { KbSuggestions } from "@/components/builder/kb-suggestions";
import { MarketEligibilitySection } from "@/components/builder/market-eligibility-section";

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

const OBJECTIVE_OPTIONS = [
  { value: "INCOME", label: "Income Generation" },
  { value: "GROWTH", label: "Capital Growth" },
  { value: "HEDGE", label: "Hedging" },
  { value: "SPECULATION", label: "Speculation" },
  { value: "ARBITRAGE", label: "Arbitrage" },
  { value: "RANGE_INCOME", label: "Range Income" },
  { value: "THETA_PLAY", label: "Theta Play" },
  { value: "VOLATILITY_LONG", label: "Volatility Long" },
  { value: "DIRECTIONAL_BULLISH", label: "Directional Bullish" },
  { value: "DIRECTIONAL_BEARISH", label: "Directional Bearish" },
  { value: "HEDGED_LONG", label: "Hedged Long" },
];

function objectiveOptionsFor(current: string | undefined): { value: string; label: string }[] {
  if (!current || OBJECTIVE_OPTIONS.some((option) => option.value === current)) {
    return OBJECTIVE_OPTIONS;
  }
  return [...OBJECTIVE_OPTIONS, { value: current, label: current }];
}

export function FamilyStep() {
  const { strategy, updateStrategyInfo, setFamily, setLegs, nextStep } = useStrategyStore();
  const { addToast } = useToast();
  const { info } = strategy;
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<{ recommendedName: string; description: string; riskProfile: string; suggestions: { field: string; value: string; reason: string }[] } | null>(null);
  const [pendingFamily, setPendingFamily] = useState<StrategyFamily | null>(null);

  const handleAiSuggest = async () => {
    if (!info.family || info.family === "CUSTOM") return;
    setAiLoading(true);
    try {
      const s = await LLMService.suggestStrategy(info.family as string);
      setAiSuggestion(s);
    } catch (err) {
      addToast({
        type: "error",
        title: "AI suggestion failed",
        message: err instanceof Error ? err.message : "The AI service is unavailable. Check the backend LLM configuration.",
      });
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiSuggestion = () => {
    if (!aiSuggestion) return;
    const patch: Partial<StrategyInfo> = {
      name: aiSuggestion.recommendedName,
      description: aiSuggestion.description,
      riskProfile: aiSuggestion.riskProfile as StrategyInfo["riskProfile"],
    };
    // Apply the remaining suggestion rows as well, so the button does what the
    // list above it promises.
    for (const suggestion of aiSuggestion.suggestions ?? []) {
      const value = suggestion.value;
      switch (suggestion.field.toLowerCase()) {
        case "owner":
        case "desk":
          patch.owner = value;
          break;
        case "objective":
          patch.objective = value;
          break;
        case "version":
          patch.version = value;
          break;
        case "notes":
          patch.notes = value;
          break;
        default:
          break;
      }
    }
    updateStrategyInfo(patch);
    setAiSuggestion(null);
  };

  const applyFamily = (family: StrategyFamily) => {
    setFamily(family);
    setLegs(family === "CUSTOM" ? [] : getDefaultLegsForFamily(family));
  };

  const handleSelectFamily = (family: StrategyFamily) => {
    // Clicking the card that is already selected must never re-seed the legs.
    if (family === info.family) return;
    // Changing family would replace any leg customisation, so confirm first.
    if (strategy.legs.length > 0) {
      setPendingFamily(family);
      return;
    }
    applyFamily(family);
  };

  const confirmFamilyChange = () => {
    if (!pendingFamily) return;
    applyFamily(pendingFamily);
    setPendingFamily(null);
  };

  return (
    <StepContainer layout="grid">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Strategy Family</h2>
          <HelpTrigger topicId="family-selection" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Select the strategy family. This determines the default leg structure.
        </p>
      </div>

      <StepCard delay={0.05} defaultOpen>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Select Family</CardTitle>
          <CardDescription>Choose a pre-configured strategy template or start from scratch</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {strategyFamilies.map((fam) => (
              <button
                key={fam.id}
                type="button"
                onClick={() => handleSelectFamily(fam.id)}
                disabled={!fam.supported}
                title={fam.description + (fam.defaultLegs.length > 0 ? ` · ${fam.defaultLegs.map((l) => `${l.action} ${l.side}`).join(", ")}` : "")}
                className={`rounded-lg border p-2.5 text-left transition-all ${
                  !fam.supported
                    ? "cursor-not-allowed border-border opacity-40"
                    : info.family === fam.id
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-muted-foreground"
                }`}
              >
                <div className="mb-1 flex items-center gap-1.5">
                  <div className={`shrink-0 ${info.family === fam.id && fam.supported ? "text-primary" : "text-muted-foreground"}`}>
                    {familyIcons[fam.icon] || familyIcons.custom}
                  </div>
                  <span className={`truncate text-sm font-semibold leading-tight ${info.family === fam.id && fam.supported ? "text-primary" : "text-foreground"}`}>
                    {fam.label}
                  </span>
                  {!fam.supported && <Badge variant="neutral" size="sm">Soon</Badge>}
                </div>
                <p className="line-clamp-2 text-meta leading-4 text-muted-foreground">{fam.description}</p>
                {fam.supported && fam.defaultLegs.length > 0 && (
                  <p className="mt-1 text-meta text-muted-foreground">
                    {fam.defaultLegs.length} leg{fam.defaultLegs.length === 1 ? "" : "s"} · {fam.defaultLegs.map((leg) => `${leg.action} ${leg.side}`).join(" / ")}
                  </p>
                )}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.1}>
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
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Risk Profile</Label>
              <div className="flex flex-wrap gap-2">
                {(["LOW", "MEDIUM", "HIGH", "EXTREME", "DEFINED"] as const).map((risk) => (
                  <button key={risk} onClick={() => updateStrategyInfo({ riskProfile: risk })}
                    className={`flex-1 rounded-md border px-2 py-1.5 text-sm font-medium transition-all ${
                      info.riskProfile === risk ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-muted-foreground"
                    }`}>{risk}</button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="objective">Objective</Label>
              <Select id="objective" options={objectiveOptionsFor(info.objective)}
                value={info.objective} onChange={(e) => updateStrategyInfo({ objective: e.target.value })} placeholder="Select objective" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="version">Version</Label>
              <Input id="version" placeholder="1.0.0" value={info.version} onChange={(e) => updateStrategyInfo({ version: e.target.value })} />
            </div>
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.12} className="xl:col-span-2" collapsible={false}>
        <MarketEligibilitySection />
      </StepCard>

      {info.family && info.family !== "CUSTOM" && (
      <StepCard delay={0.15}>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-medium">AI Assistant</CardTitle>
              <CardDescription>Get AI-powered suggestions for your strategy</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={handleAiSuggest} disabled={aiLoading}>
              {aiLoading ? (
                <span className="flex items-center gap-1.5">
                  <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                  Thinking...
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a4 4 0 0 0-4 4c0 2 4 6 4 6s4-4 4-6a4 4 0 0 0-4-4z" /><path d="M12 14v4" /><path d="M12 22v-2" /></svg>
                  AI Suggest
                </span>
              )}
            </Button>
          </CardHeader>
          {aiSuggestion && (
            <CardContent className="border-t border-border/50 pt-4 space-y-3">
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">{aiSuggestion.recommendedName}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{aiSuggestion.description}</p>
                  </div>
                  <Badge variant={aiSuggestion.riskProfile === "HIGH" || aiSuggestion.riskProfile === "EXTREME" ? "warning" : "info"} size="sm">{aiSuggestion.riskProfile}</Badge>
                </div>
                <div className="space-y-1">
                  {aiSuggestion.suggestions.map((s, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{s.field}:</span>
                      <span className="text-foreground font-medium">{s.value}</span>
                    </div>
                  ))}
                </div>
                <Button size="sm" variant="outline" className="w-full text-sm" onClick={applyAiSuggestion}>
                  Apply Suggestions
                </Button>
              </div>
            </CardContent>
          )}
        </Card>
      </StepCard>
      )}

      {info.family && info.family !== "CUSTOM" && (
        <KbSuggestions searchTerm={info.family.replace(/_/g, " ")} />
      )}

      <div className="hidden items-center justify-between">
        <div />
        <Button onClick={nextStep} size="lg">
          Continue to Leg Builder
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>

      <ConfirmDialog
        open={!!pendingFamily}
        onClose={() => setPendingFamily(null)}
        onConfirm={confirmFamilyChange}
        title="Replace leg configuration?"
        message={`Your ${strategy.legs.length} configured leg(s) will be replaced by the ${pendingFamily ?? "new"} family defaults, and per-leg targets will be cleared.`}
        confirmLabel="Replace legs"
        variant="destructive"
      />
    </StepContainer>
  );
}
