"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Progress, Separator } from "@/components/ui";
import { GeneratedOutput } from "@/types";

const outputItems = [
  { id: "strategyDocument", label: "Strategy Definition Document", icon: "file-text", type: "Business" },
  { id: "developerLogic", label: "Developer Logic Document", icon: "code", type: "Technical" },
  { id: "tradePlan", label: "Trade Plan", icon: "list", type: "Business" },
  { id: "stateMachine", label: "Strategy State Machine", icon: "git-branch", type: "Technical" },
  { id: "flowDiagram", label: "Strategy Flow Diagram", icon: "share-2", type: "Visual" },
  { id: "strategyJSON", label: "Strategy JSON", icon: "brackets", type: "Machine" },
  { id: "strategyDNA", label: "Strategy DNA", icon: "dna", type: "Technical" },
  { id: "tradeJournalTemplate", label: "Trade Journal Template", icon: "book", type: "Business" },
  { id: "configurationSummary", label: "Configuration Summary", icon: "settings", type: "Business" },
  { id: "developerChecklist", label: "Developer Checklist", icon: "check-square", type: "Technical" },
];

function generateOutputs(strategy: any): GeneratedOutput {
  const info = strategy.info;
  const date = new Date().toISOString();
  const version = strategy.version;

  return {
    strategyDocument: `# ${info.name}
## Version ${info.version}
**Family:** ${info.family} | **Objective:** ${info.objective} | **Risk Profile:** ${info.riskProfile}
**Owner:** ${info.owner} | **Created:** ${date}

### Description
${info.description}

### Objective
${info.objective}

### Markets
${strategy.market.indices.join(", ")}

### Expiry
${strategy.market.expiry.join(", ")}

### Entry Conditions
${JSON.stringify(strategy.entryRules, null, 2)}

### Strike Selection
${strategy.strike.type}${strategy.strike.offset ? ` ±${strategy.strike.offset}` : ""}

### Hedge Configuration
Type: ${strategy.hedge.type}

### Position Sizing
${strategy.position.value} ${strategy.position.unit}

### Adjustments
${strategy.adjustments.map((a: any) => `- ${a.name} (${a.type})`).join("\n")}

### Stop Loss
${strategy.stopLoss.type}: ${strategy.stopLoss.value}

### Exit Rules
${strategy.exit.type}: ${strategy.exit.value}

### Portfolio Limits
Max Capital: ₹${strategy.portfolio.maxCapital}
Max Delta: ${strategy.portfolio.maxDelta}
Circuit Breaker: ${strategy.portfolio.circuitBreaker}%
`,

    developerLogic: `# Developer Logic: ${info.name}

## Overview
This document provides the technical implementation logic for the strategy.

## Entry Logic
\`\`\`
WHEN EntryConditions ARE MET:
  SELECT Strike: ${strategy.strike.type}
  CALCULATE Position: ${strategy.position.value} ${strategy.position.unit}
  APPLY Hedge: ${strategy.hedge.type}
\`\`\`

## Adjustment Logic
${strategy.adjustments.map((a: any, i: number) => `### ${i + 1}. ${a.name}
- Trigger: ${a.trigger?.operator || "N/A"}
- Action: ${a.action}
- Priority: ${a.priority}
- Max Executions: ${a.maxExecutions}
- Cooling Period: ${a.coolingPeriod}min`).join("\n\n")}

## Risk Management
- Stop Loss: ${strategy.stopLoss.type} at ${strategy.stopLoss.value}
- Emergency Stop: ${strategy.stopLoss.emergencyStop}%
- Circuit Breaker: ${strategy.portfolio.circuitBreaker}%

## Exit Logic
- Primary Exit: ${strategy.exit.type} at ${strategy.exit.value}
- Time Exit: ${strategy.exit.timeExit}min
`,

    tradePlan: `# Trade Plan: ${info.name}

## Pre-Trade Checklist
- [ ] Market conditions verified
- [ ] Eligibility rules checked
- [ ] Entry conditions monitored
- [ ] Risk limits confirmed
- [ ] Margin availability confirmed

## Execution Plan
1. Monitor market for eligible conditions
2. On signal, execute entry order
3. Apply hedge immediately
4. Set stop loss
5. Set profit target

## Adjustment Plan
${strategy.adjustments.length === 0 ? "No adjustments configured." : strategy.adjustments.map((a: any, i: number) => `${i + 1}. ${a.description || a.name}`).join("\n")}

## Exit Plan
- Take profit at target
- Cut losses at stop
- Time exit at ${strategy.exit.timeExit}min
`,

    stateMachine: `# Strategy State Machine

States:
- MONITORING: Waiting for entry conditions
- ENTERED: Position is active
- HEDGED: Hedge is applied
- ADJUSTING: Adjustment in progress
- STOPPED: Stop loss triggered
- EXITED: Position closed
- DISABLED: Strategy disabled

Transitions:
MONITORING → ENTERED: Entry conditions met
ENTERED → HEDGED: Hedge applied
HEDGED → ADJUSTING: Adjustment trigger fired
ADJUSTING → HEDGED: Adjustment complete
HEDGED → STOPPED: Stop loss hit
HEDGED → EXITED: Exit condition met
STOPPED → MONITORING: Reset for next cycle
EXITED → MONITORING: Reset for next cycle
ANY → DISABLED: Circuit breaker / portfolio rule violation
`,

    flowDiagram: `┌─────────────────┐
│   MONITORING    │
│  Market Watch   │
└────────┬────────┘
         │ Entry Signal
         ▼
┌─────────────────┐     ┌─────────────────┐
│    ENTERED      │────▶│    HEDGED       │
│  Position Open  │     │  Risk Protected │
└────────┬────────┘     └────────┬────────┘
         │                       │
         ▼                       ▼
┌─────────────────┐     ┌─────────────────┐
│   ADJUSTING     │◀───▶│   MONITORING    │
│  Modify Position│     │    Greeks       │
└────────┬────────┘     └────────┬────────┘
         │                       │
         ▼                       ▼
┌─────────────────┐     ┌─────────────────┐
│    EXITED       │     │    STOPPED      │
│  Position Close │     │  Risk Limit Hit │
└─────────────────┘     └─────────────────┘
`,

    strategyJSON: strategy as any,

    strategyDNA: {
      strategyId: strategy.id,
      version: version,
      signature: `KUBER-${info.family || "GEN"}-${version}-${date.substring(0, 10)}`,
      hash: `0x${Array.from(strategy.id || "0000").map((c: any) => c.charCodeAt(0).toString(16)).join("").substring(0, 16)}`,
      components: {
        family: info.family,
        legs: strategy.legs.map((l: any) => `${l.action}_${l.side}_${l.strikeMethod}`).join("|"),
        market: strategy.market.indices.join("_"),
        eligibility: strategy.eligibility.filter((r: any) => r.enabled).map((r: any) => r.condition).join("_"),
        entry: `groups_${strategy.entryRules.groups.length}`,
        strike: strategy.strike.type,
        hedge: strategy.hedge.type,
        position: `${strategy.position.unit}_${strategy.position.value}`,
        adjustments: strategy.adjustments.map((a: any) => a.type),
        stopLoss: strategy.stopLoss.type,
        exit: strategy.exit.type,
        portfolio: `cap_${strategy.portfolio.maxCapital}_delta_${strategy.portfolio.maxDelta}`,
        journal: "standard",
        legRelationship: strategy.legRelationship.type,
        widthConfig: strategy.widthConfig.type,
      },
      createdAt: date,
    },

    tradeJournalTemplate: `# Trade Journal Template: ${info.name}

## Trade Information
- Strategy: ${info.name}
- Version: ${info.version}
- Date: ________
- Operator: ________

## Market Snapshot
- Index: ________
- Spot Price: ________
- Volatility: ________
- Trend: ________

## Entry Details
- Strike: ________
- Premium: ________
- Delta: ________
- Gamma: ________
- Theta: ________
- Vega: ________

## Adjustments Log
| # | Time | Type | Details | Premium |
|---|------|------|---------|---------|
| 1 |      |      |         |         |
| 2 |      |      |         |         |

## Exit Details
- Exit Time: ________
- Exit Price: ________
- PnL: ________
- Execution Cost: ________

## Notes
- AI Notes: ________
- Operator Notes: ________
- Lessons Learned: ________
`,

    configurationSummary: `# Configuration Summary: ${info.name}

## Core Settings
- Name: ${info.name}
- Version: ${info.version}
- Risk Profile: ${info.riskProfile}
- Markets: ${strategy.market.indices.join(", ")}
- Expiry: ${strategy.market.expiry.join(", ")}

## Trading Rules
- Entry Rules: ${strategy.entryRules.groups[0]?.rules.length || 0} conditions
- Strike Method: ${strategy.strike.type}
- Hedge: ${strategy.hedge.type}
- Position: ${strategy.position.value} ${strategy.position.unit}

## Risk Parameters
- Stop Loss: ${strategy.stopLoss.value} (${strategy.stopLoss.type})
- Emergency Stop: ${strategy.stopLoss.emergencyStop}%
- Circuit Breaker: ${strategy.portfolio.circuitBreaker}%
- Max Capital: ₹${strategy.portfolio.maxCapital}
- Max Delta: ${strategy.portfolio.maxDelta}

## Adjustments: ${strategy.adjustments.length}
${strategy.adjustments.map((a: any) => `  ${a.priority}. ${a.name} (${a.type})`).join("\n")}
`,

    developerChecklist: `# Developer Checklist: ${info.name}

## Pre-Development
- [ ] Strategy document reviewed
- [ ] Trade plan understood
- [ ] State machine reviewed
- [ ] All edge cases identified

## Implementation
- [ ] Market conditions handler
- [ ] Entry logic
- [ ] Strike selection
- [ ] Hedge implementation
- [ ] Adjustment routines
- [ ] Stop loss handler
- [ ] Exit logic
- [ ] Portfolio rule enforcement
- [ ] Journal integration

## Testing
- [ ] Unit tests for each module
- [ ] Integration tests
- [ ] Edge case coverage
- [ ] Performance validation

## Deployment
- [ ] Configuration verified
- [ ] Risk limits confirmed
- [ ] Documentation complete
- [ ] Sign-off obtained
`,
  };
}

export function OutputsStep() {
  const { strategy, outputs, setOutputs, prevStep, setCurrentStep } = useStrategyStore();
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [currentOutput, setCurrentOutput] = React.useState("");

  const handleGenerate = () => {
    setIsGenerating(true);
    setProgress(0);

    let step = 0;
    const interval = setInterval(() => {
      step++;
      setProgress(Math.min((step / outputItems.length) * 100, 95));
      setCurrentOutput(outputItems[Math.min(step - 1, outputItems.length - 1)]?.label || "Generating...");

      if (step >= outputItems.length) {
        clearInterval(interval);
        const generated = generateOutputs(strategy);
        setOutputs(generated);
        setProgress(100);
        setCurrentOutput("Complete");
        setTimeout(() => setIsGenerating(false), 500);
      }
    }, 300);
  };

  const handleDownload = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJSON = (data: any, filename: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getOutputContent = (id: string): string => {
    if (!outputs) return "";
    const map: Record<string, string> = {
      strategyDocument: outputs.strategyDocument,
      developerLogic: outputs.developerLogic,
      tradePlan: outputs.tradePlan,
      stateMachine: outputs.stateMachine,
      flowDiagram: outputs.flowDiagram,
      tradeJournalTemplate: outputs.tradeJournalTemplate,
      configurationSummary: outputs.configurationSummary,
      developerChecklist: outputs.developerChecklist,
    };
    return map[id] || "";
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Generate Outputs</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Generate the complete Strategy Definition Package for this strategy.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Strategy Definition Package</CardTitle>
          <CardDescription>10 outputs will be generated as a single package</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {outputItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-lg border border-border p-3"
              >
                <div className={`h-8 w-8 rounded-md flex items-center justify-center ${
                  item.type === "Business" ? "bg-blue-500/10" :
                  item.type === "Technical" ? "bg-green-500/10" :
                  item.type === "Machine" ? "bg-purple-500/10" :
                  "bg-orange-500/10"
                }`}>
                  <span className={`text-xs font-bold ${
                    item.type === "Business" ? "text-blue-400" :
                    item.type === "Technical" ? "text-green-400" :
                    item.type === "Machine" ? "text-purple-400" :
                    "text-orange-400"
                  }`}>
                    {item.type.substring(0, 2)}
                  </span>
                </div>
                <div>
                  <div className="text-xs font-medium text-foreground">{item.label}</div>
                  <div className="text-[10px] text-muted-foreground">{item.type} Output</div>
                </div>
                {outputs && outputs[item.id as keyof GeneratedOutput] && (
                  <Badge variant="success" size="sm" className="ml-auto">✓</Badge>
                )}
              </div>
            ))}
          </div>

          {!outputs && (
            <Button
              onClick={handleGenerate}
              disabled={isGenerating}
              size="lg"
              className="w-full"
            >
              {isGenerating ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Generating: {currentOutput}...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                  Generate Strategy Package
                </span>
              )}
            </Button>
          )}

          {isGenerating && <Progress value={progress} variant="default" />}
        </CardContent>
      </Card>

      {outputs && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Generated Outputs</CardTitle>
              <CardDescription>Download individual files or the complete package</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {outputItems.map((item) => {
                const content = getOutputContent(item.id);
                const isJSON = item.id === "strategyJSON";
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`h-8 w-8 rounded-md flex items-center justify-center ${
                        item.type === "Business" ? "bg-blue-500/10" :
                        item.type === "Technical" ? "bg-green-500/10" :
                        item.type === "Machine" ? "bg-purple-500/10" :
                        "bg-orange-500/10"
                      }`}>
                        <span className={`text-xs font-bold ${
                          item.type === "Business" ? "text-blue-400" :
                          item.type === "Technical" ? "text-green-400" :
                          item.type === "Machine" ? "text-purple-400" :
                          "text-orange-400"
                        }`}>{item.type.substring(0, 2)}</span>
                      </div>
                      <div>
                        <div className="text-sm font-medium text-foreground">{item.label}</div>
                        <div className="text-xs text-muted-foreground">
                          {content.length} chars
                        </div>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (isJSON) {
                          handleDownloadJSON(outputs.strategyJSON, `${strategy.info.name?.replace(/\s+/g, "-").toLowerCase() || "strategy"}-${item.id}.json`);
                        } else {
                          handleDownload(content, `${strategy.info.name?.replace(/\s+/g, "-").toLowerCase() || "strategy"}-${item.id}.md`);
                        }
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      Download
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={prevStep}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
              Back to Validation
            </Button>
            <Button
              onClick={() => setCurrentStep(1)}
              variant="secondary"
              size="lg"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
              New Strategy
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
