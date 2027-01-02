"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Button, Separator, Badge, Input } from "@/components/ui";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { AiSuggestPanel } from "@/components/builder/ai-suggest-panel";
import { RiskPolicySection } from "@/components/builder/risk-policy-section";
import { buildBuilderSummary } from "@/lib/builder-summary";
import { BuilderReadinessInline } from "@/components/builder/builder-readiness-section";
import { MasterRiskGovernanceSection } from "@/components/builder/master-risk-governance-section";
import { RuleGroupEditor } from "@/components/builder/rule-group-editor";
import { JsonObjectEditor } from "@/components/builder/json-object-editor";
import { LLMService } from "@/services/llm-service";
import { prettyJson } from "@/lib/utils";
import type { StopType, PositionUnit, RuleGroup } from "@/types";

// Sprint 4: the Kavach adjustment rules editor (~88 kB source + plan schema)
// is only needed on its own tab and is loaded on demand.
const KavachAdjustmentRulesSection = dynamic(
  () =>
    import("@/components/builder/kavach-adjustment-rules-section").then((m) => ({
      default: m.KavachAdjustmentRulesSection,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-md border border-border/60 bg-muted/20 p-4 text-xs text-muted-foreground">
        Loading Kavach adjustment rules…
      </div>
    ),
  },
);

const EMPTY_DISABLE_RULES: RuleGroup = {
  id: "strategy-disable-root",
  operator: "AND",
  rules: [],
  enabled: true,
  priority: 1,
};

export function RiskRulesStep() {
  const { strategy, savedStrategyId, updateStopLoss, updatePosition, updatePortfolio, prevStep, nextStep } = useStrategyStore();
  const { stopLoss, position, portfolio } = strategy;
  const [riskTab, setRiskTab] = useState<"risk-policy" | "kavach">("risk-policy");
  const builderReadiness = useMemo(() => buildBuilderSummary(strategy).readiness, [strategy]);

  return (
    <StepContainer layout="grid">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Risk Rules</h2>
          <HelpTrigger topicId="risk-rules" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Configure stop loss, position sizing, and portfolio-level risk controls.
        </p>
      </div>

      <div className="xl:col-span-2">
        <MasterRiskGovernanceSection strategyId={savedStrategyId || undefined} />
      </div>

      <AiSuggestPanel
        className="xl:col-span-2"
        title="Suggest risk parameters"
        description="Advisory JSON from the LLM. Apply the values you agree with in the controls below."
        run={() => LLMService.suggestRiskRules(strategy as unknown as Record<string, unknown>)}
      >
        {(result) => (
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2 font-mono text-xs text-foreground">
            {prettyJson(result.text)}
          </pre>
        )}
      </AiSuggestPanel>

      <div role="tablist" aria-label="Step 7 risk configuration" className="flex flex-wrap gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={riskTab === "risk-policy"}
          onClick={() => setRiskTab("risk-policy")}
          className={`rounded-md border px-3 py-2 text-sm font-medium ${
            riskTab === "risk-policy"
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border bg-background text-muted-foreground hover:bg-muted"
          }`}
        >
          Risk Policy
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={riskTab === "kavach"}
          onClick={() => setRiskTab("kavach")}
          className={`rounded-md border px-3 py-2 text-sm font-medium ${
            riskTab === "kavach"
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border bg-background text-muted-foreground hover:bg-muted"
          }`}
        >
          Kavach Adjustment Rules
        </button>
      </div>

      <BuilderReadinessInline readiness={builderReadiness} />

      {riskTab === "risk-policy" ? (
        <RiskPolicySection strategyId={strategy.id} />
      ) : (
        <KavachAdjustmentRulesSection strategyId={strategy.id} />
      )}

      <StepCard delay={0.05} defaultOpen>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Stop Loss</CardTitle>
          <CardDescription>Define automatic stop-loss rules for this strategy</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Stop Loss Type</Label>
              <select
                aria-label="Stop Loss Type"
                value={stopLoss.type}
                onChange={(e) => updateStopLoss({ type: e.target.value as StopType })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="COMBINED_PREMIUM">Combined Premium</option>
                <option value="LEG_PREMIUM">Per Leg</option>
                <option value="PREMIUM">Premium</option>
                <option value="ATR">ATR</option>
                <option value="VWAP">VWAP</option>
                <option value="EMA">EMA</option>
                <option value="SMA">SMA</option>
                <option value="SUPERTREND">SuperTrend</option>
                <option value="DELTA">Delta</option>
                <option value="GAMMA">Gamma</option>
                <option value="THETA">Theta</option>
                <option value="PORTFOLIO">Portfolio</option>
                <option value="EMERGENCY">Emergency</option>
                <option value="DYNAMIC">Dynamic</option>
              </select>
            </div>
            <div className="space-y-2 flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={stopLoss.enabled} onChange={(e) => updateStopLoss({ enabled: e.target.checked })} />
                <span className="text-sm">Enable Stop Loss</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Stop Value</Label>
              <input type="number" value={stopLoss.value} onChange={(e) => updateStopLoss({ value: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Initial Stop</Label>
              <input type="number" value={stopLoss.initialStop} onChange={(e) => updateStopLoss({ initialStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Trailing Stop</Label>
              <input type="number" value={stopLoss.trailingStop} onChange={(e) => updateStopLoss({ trailingStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Emergency Stop</Label>
              <input type="number" value={stopLoss.emergencyStop} onChange={(e) => updateStopLoss({ emergencyStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Time-Based Stop (minutes)</Label>
              <input type="number" value={stopLoss.timeBasedStop} onChange={(e) => updateStopLoss({ timeBasedStop: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2 flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={stopLoss.adaptiveStop} onChange={(e) => updateStopLoss({ adaptiveStop: e.target.checked })} />
                <span className="text-sm">Adaptive Stop (auto-adjust based on volatility)</span>
              </label>
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border/50 bg-muted/10 p-3">
            <Label className="text-xs">Conditional stop rules</Label>
            <p className="text-xs text-muted-foreground">
              Additional rule group that can trigger the stop loss (AND/OR/NOT, nested groups).
            </p>
            <RuleGroupEditor
              group={stopLoss.conditionalStop || { id: "conditional-stop-root", operator: "AND", rules: [], enabled: true, priority: 1 }}
              onChange={(group) => updateStopLoss({ conditionalStop: group })}
            />
          </div>

          <div className="border-t border-border/50 pt-3">
            <JsonObjectEditor
              key="stop-loss-parameters"
              label="Stop loss parameters (JSON object)"
              description="Optional type-specific parameters (e.g. atrPeriod, atrMultiplier, trailingActivation, riskPolicy)."
              ariaLabel="Stop loss parameters JSON"
              initialValue={stopLoss.parameters || {}}
              onCommit={(parameters) => updateStopLoss({ parameters })}
            />
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.1}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Position Sizing</CardTitle>
          <CardDescription>Define how position size is calculated</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Unit</Label>
              <select value={position.unit} onChange={(e) => updatePosition({ unit: e.target.value as PositionUnit })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm">
                <option value="LOTS">Lots</option>
                <option value="CAPITAL">Capital (%)</option>
                <option value="MARGIN">Margin (%)</option>
                <option value="RISK">Risk (%)</option>
                <option value="PORTFOLIO">Portfolio (%)</option>
                <option value="CONFIDENCE">Confidence</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Base Value</Label>
              <input type="number" value={position.value} onChange={(e) => updatePosition({ value: parseFloat(e.target.value) || 1 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Min Lots</Label>
              <input type="number" value={position.minLots} onChange={(e) => updatePosition({ minLots: parseInt(e.target.value) || 1 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Lots</Label>
              <input type="number" value={position.maxLots} onChange={(e) => updatePosition({ maxLots: parseInt(e.target.value) || 100 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Quantity Multiplier</Label>
              <input
                type="number"
                aria-label="Quantity multiplier"
                step="0.1"
                min={0}
                value={position.multiplier}
                onChange={(e) => updatePosition({ multiplier: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label>Hard Max Position</Label>
              <input
                type="number"
                aria-label="Hard max position"
                min={0}
                value={position.maxPosition}
                onChange={(e) => updatePosition({ maxPosition: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={position.confidenceMultiplier} onChange={(e) => updatePosition({ confidenceMultiplier: e.target.checked })} />
                <span className="text-sm">Confidence-Based Multiplier</span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.15}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Portfolio Rules</CardTitle>
          <CardDescription>Define portfolio-level risk controls</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Max Margin (₹)</Label>
              <input type="number" value={portfolio.maxMargin} onChange={(e) => updatePortfolio({ maxMargin: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Delta</Label>
              <input type="number" value={portfolio.maxDelta} onChange={(e) => updatePortfolio({ maxDelta: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
            <div className="space-y-2">
              <Label>Max Vega</Label>
              <input type="number" value={portfolio.maxVega} onChange={(e) => updatePortfolio({ maxVega: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Max Gamma</Label>
              <input type="number" value={portfolio.maxGamma} onChange={(e) => updatePortfolio({ maxGamma: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.001} />
            </div>
            <div className="space-y-2">
              <Label>Max Theta</Label>
              <input type="number" value={portfolio.maxTheta} onChange={(e) => updatePortfolio({ maxTheta: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
            <div className="space-y-2">
              <Label>Circuit Breaker (%)</Label>
              <input type="number" value={portfolio.circuitBreaker} onChange={(e) => updatePortfolio({ circuitBreaker: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>Max Capital (₹)</Label>
              <input type="number" aria-label="Max capital" min={0} value={portfolio.maxCapital} onChange={(e) => updatePortfolio({ maxCapital: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Positions</Label>
              <input type="number" aria-label="Max positions" min={0} value={portfolio.maxPositions} onChange={(e) => updatePortfolio({ maxPositions: parseInt(e.target.value, 10) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Trades</Label>
              <input type="number" value={portfolio.maxTrades} onChange={(e) => updatePortfolio({ maxTrades: parseInt(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <Label>Max Correlation</Label>
              <input type="number" value={portfolio.maxCorrelation} onChange={(e) => updatePortfolio({ maxCorrelation: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-input bg-background px-3 py-2 text-sm" step={0.01} />
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border/50 bg-muted/10 p-3">
            <Label className="text-xs">Strategy disable rules</Label>
            <p className="text-xs text-muted-foreground">
              Rule group that disables new entries when matched (AND/OR/NOT, nested groups).
            </p>
            <RuleGroupEditor
              group={portfolio.strategyDisableRules || EMPTY_DISABLE_RULES}
              onChange={(group) => updatePortfolio({ strategyDisableRules: group })}
            />
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <Separator />

      <div className="flex items-center justify-between">
        <Button onClick={prevStep} variant="ghost">Back</Button>
        <Button onClick={nextStep} size="lg">Continue to Exit Rules</Button>
      </div>
    </StepContainer>
  );
}
