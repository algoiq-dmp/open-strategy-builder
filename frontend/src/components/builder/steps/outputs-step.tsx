"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Progress, Separator } from "@/components/ui";
import { GeneratedOutput } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { strategyPackageGenerator } from "@/lib/strategy-package/package-generator";
import { downloadStrategyPackage } from "@/lib/strategy-package/zip-export";
import { compileStrategy } from "@/lib/strategy-compiler";
import { saveCompiledExecution } from "@/api/enterprise";
import { formatCompactDateTime } from "@/lib/utils";
import { sanitizeDownloadFilename } from "@/lib/download-filename";
import type { CompilationResult } from "@/lib/strategy-compiler";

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
  const router = useRouter();
  const { strategy, outputs, setOutputs, prevStep, reset } = useStrategyStore();
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [currentOutput, setCurrentOutput] = React.useState("");
  const [compileResult, setCompileResult] = React.useState<CompilationResult | null>(null);
  const [compiling, setCompiling] = React.useState(false);
  const generationIntervalRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const generationTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const packageTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const outputsAreStale = Boolean(
    outputs && JSON.stringify((outputs as any).strategyJSON ?? null) !== JSON.stringify(strategy),
  );

  React.useEffect(() => {
    return () => {
      if (generationIntervalRef.current) clearInterval(generationIntervalRef.current);
      if (generationTimeoutRef.current) clearTimeout(generationTimeoutRef.current);
      if (packageTimeoutRef.current) clearTimeout(packageTimeoutRef.current);
    };
  }, []);

  const handleGenerate = () => {
    if (generationIntervalRef.current) clearInterval(generationIntervalRef.current);
    if (generationTimeoutRef.current) clearTimeout(generationTimeoutRef.current);
    setIsGenerating(true);
    setProgress(0);

    let step = 0;
    generationIntervalRef.current = setInterval(() => {
      step++;
      setProgress(Math.min((step / outputItems.length) * 100, 95));
      setCurrentOutput(outputItems[Math.min(step - 1, outputItems.length - 1)]?.label || "Generating...");

      if (step >= outputItems.length) {
        if (generationIntervalRef.current) {
          clearInterval(generationIntervalRef.current);
          generationIntervalRef.current = null;
        }
        const generated = generateOutputs(strategy);
        setOutputs(generated);
        setProgress(100);
        setCurrentOutput("Complete");
        generationTimeoutRef.current = setTimeout(() => {
          generationTimeoutRef.current = null;
          setIsGenerating(false);
        }, 500);
      }
    }, 300);
  };

  const handleDownload = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeDownloadFilename(filename, "strategy-output.md");
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJSON = (data: any, filename: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeDownloadFilename(filename, "strategy-output.json");
    a.click();
    URL.revokeObjectURL(url);
  };

  const getOutputContent = (id: string): string => {
    if (!outputs) return "";
    if (id === "strategyJSON") return JSON.stringify(outputs.strategyJSON, null, 2);
    if (id === "strategyDNA") return JSON.stringify(outputs.strategyDNA, null, 2);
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
    <StepContainer layout="grid">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Generate Outputs</h2>
          <HelpTrigger topicId="outputs" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Generate the complete Strategy Definition Package for this strategy.
        </p>
      </div>

      <StepCard delay={0.05} defaultOpen>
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
                  item.type === "Business" ? "bg-primary/10" :
                  item.type === "Technical" ? "bg-market-bullish/10" :
                  item.type === "Machine" ? "bg-purple-500/10" :
                  "bg-accent/10"
                }`}>
                  <span className={`text-xs font-bold ${
                    item.type === "Business" ? "text-primary" :
                    item.type === "Technical" ? "text-market-bullish" :
                    item.type === "Machine" ? "text-purple-400" :
                    "text-accent"
                  }`}>
                    {item.type.substring(0, 2)}
                  </span>
                </div>
                <div>
                  <div className="text-sm font-medium text-foreground">{item.label}</div>
                  <div className="text-xs text-muted-foreground">{item.type} Output</div>
                </div>
                {outputs && outputs[item.id as keyof GeneratedOutput] && (
                  <Badge variant="success" size="sm" className="ml-auto" title="Output generated">Generated</Badge>
                )}
              </div>
            ))}
          </div>

          {!outputs && (
            <>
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
                  Generate Outputs
                </span>
              )}
            </Button>
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">or</span>
              </div>
            </div>
            <Button
              onClick={() => {
                setIsGenerating(true);
                setProgress(0);
                const pkg = strategyPackageGenerator.generate(strategy);
                setProgress(50);
                if (packageTimeoutRef.current) clearTimeout(packageTimeoutRef.current);
                packageTimeoutRef.current = setTimeout(() => {
                  packageTimeoutRef.current = null;
                  downloadStrategyPackage(pkg, { includeMarkdown: true, includeJSON: true });
                  setProgress(100);
                  setCurrentOutput("Package downloaded");
                  generationTimeoutRef.current = setTimeout(() => {
                    generationTimeoutRef.current = null;
                    setIsGenerating(false);
                  }, 1000);
                }, 500);
              }}
              disabled={isGenerating}
              size="lg"
              variant="secondary"
              className="w-full"
            >
              <span className="flex items-center gap-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>
                Generate Complete Package (ZIP)
              </span>
            </Button>
            </>
          )}

          {isGenerating && <Progress value={progress} variant="default" />}
        </CardContent>
      </Card>
      </StepCard>

      {outputs && outputsAreStale && (
        <StepCard delay={0.08} className="xl:col-span-2">
          <Card className="border-accent/40 bg-accent/5">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div role="alert" className="text-xs text-foreground">
                <span className="font-medium">Outputs are out of date.</span> The strategy was edited after these
                outputs were generated. Regenerate to refresh the downloadable outputs. Package export and the
                compiler always use the current strategy.
              </div>
              <Button type="button" size="sm" onClick={handleGenerate} disabled={isGenerating}>
                {isGenerating ? "Regenerating..." : "Regenerate Outputs"}
              </Button>
            </CardContent>
          </Card>
        </StepCard>
      )}

      {outputs && (
        <>
          <StepCard delay={0.1}>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Generated Outputs</CardTitle>
              <CardDescription>Download individual files or the complete package</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {outputItems.map((item) => {
                const content = getOutputContent(item.id);
                const isJSON = item.id === "strategyJSON" || item.id === "strategyDNA";
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`h-8 w-8 rounded-md flex items-center justify-center ${
                        item.type === "Business" ? "bg-primary/10" :
                        item.type === "Technical" ? "bg-market-bullish/10" :
                        item.type === "Machine" ? "bg-purple-500/10" :
                        "bg-accent/10"
                      }`}>
                        <span className={`text-xs font-bold ${
                          item.type === "Business" ? "text-primary" :
                          item.type === "Technical" ? "text-market-bullish" :
                          item.type === "Machine" ? "text-purple-400" :
                          "text-accent"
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
                      disabled={outputsAreStale}
                      title={outputsAreStale ? "Regenerate outputs before downloading" : undefined}
                      onClick={() => {
                        if (isJSON) {
                          const data = item.id === "strategyDNA" ? outputs.strategyDNA : outputs.strategyJSON;
                          handleDownloadJSON(data, `${strategy.info.name?.replace(/\s+/g, "-").toLowerCase() || "strategy"}-${item.id}.json`);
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
          </StepCard>

          <StepCard delay={0.15}>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Strategy Package Export</CardTitle>
              <CardDescription>Download the strategy as a portable, self-contained ZIP package</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button
                onClick={() => {
                  const pkg = strategyPackageGenerator.generate(strategy);
                  downloadStrategyPackage(pkg, { includeMarkdown: true, includeJSON: true });
                }}
                size="lg"
                className="w-full"
              >
                <span className="flex items-center gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>
                  Complete Package (Markdown + JSON)
                </span>
              </Button>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const pkg = strategyPackageGenerator.generate(strategy);
                    downloadStrategyPackage(pkg, { includeMarkdown: true, includeJSON: false });
                  }}
                >
                  Docs Only
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const pkg = strategyPackageGenerator.generate(strategy);
                    downloadStrategyPackage(pkg, { includeMarkdown: false, includeJSON: true });
                  }}
                >
                  JSON Only
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const pkg = strategyPackageGenerator.generate(strategy);
                    downloadStrategyPackage(pkg, { includeMarkdown: false, includeJSON: false, includeKnowledgeBase: true });
                  }}
                >
                  KB Only
                </Button>
              </div>
            </CardContent>
          </Card>
          </StepCard>

          <StepCard delay={0.2} className="xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
                Strategy Compiler
              </CardTitle>
              <CardDescription>Compile the generated package into an executable strategy object</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                onClick={async () => {
                  setCompiling(true);
                  setCompileResult(null);
                  try {
                    const pkg = strategyPackageGenerator.generate(strategy);
                    const result = await compileStrategy(pkg);
                    setCompileResult(result);
                    if (result.success && result.executionObject) {
                      try {
                        const existing = JSON.parse(localStorage.getItem("osf-executions") || "[]");
                        existing.push(result.executionObject);
                        localStorage.setItem("osf-executions", JSON.stringify(existing));
                      } catch {}
                      // Sprint 32: persist server-side (best-effort; local cache remains fallback).
                      try {
                        await saveCompiledExecution({
                          configId: result.executionObject.config?.id,
                          name: result.executionObject.metadata.name,
                          family: result.executionObject.metadata.family,
                          hash: result.executionObject.dna.hash,
                          payload: result.executionObject as unknown as Record<string, unknown>,
                        });
                      } catch {
                        /* backend unavailable: object stays cached locally */
                      }
                    }
                  } catch (err) {
                    setCompileResult({
                      success: false,
                      errors: [{ code: "UNKNOWN_ERROR", message: err instanceof Error ? err.message : "Compilation failed", severity: "error" }],
                      warnings: [],
                      metadata: { strategyName: strategy.info.name, version: strategy.info.version, compiledAt: new Date().toISOString(), packageHash: "", source: "package" },
                    });
                  } finally {
                    setCompiling(false);
                  }
                }}
                disabled={compiling}
                size="lg"
                variant={compileResult?.success ? "secondary" : "default"}
                className="w-full"
              >
                {compiling ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Compiling...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
                    {compileResult?.success ? "Recompile Strategy" : "Compile Strategy"}
                  </span>
                )}
              </Button>

              {compileResult && (
                <div className={`rounded-lg border p-4 ${compileResult.success ? "border-market-bullish/30 bg-market-bullish/10" : "border-destructive/30 bg-destructive/10"}`}>
                  <div className="flex items-center gap-2 mb-2">
                    <div className={`h-2 w-2 rounded-full ${compileResult.success ? "bg-market-bullish" : "bg-destructive"}`} />
                    <span className="text-sm font-medium">{compileResult.success ? "Compilation Successful" : "Compilation Failed"}</span>
                  </div>

                  {compileResult.errors.length > 0 && (
                    <div className="space-y-1 mb-2">
                      <p className="text-sm font-medium text-muted-foreground">Errors ({compileResult.errors.length})</p>
                      {compileResult.errors.map((err, i) => (
                        <div key={i} className="text-xs text-destructive flex items-start gap-2">
                          <span className="font-mono shrink-0">[{err.code}]</span>
                          <span>{err.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {compileResult.warnings.length > 0 && (
                    <div className="space-y-1 mb-2">
                      <p className="text-sm font-medium text-muted-foreground">Warnings ({compileResult.warnings.length})</p>
                      {compileResult.warnings.map((w, i) => (
                        <div key={i} className="text-xs text-accent">{w}</div>
                      ))}
                    </div>
                  )}

                  {compileResult.success && compileResult.executionObject && (
                    <div className="mt-2 space-y-1">
                      <p className="text-sm font-medium text-muted-foreground">Execution Object</p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-muted-foreground">Name: </span>
                          <span className="text-foreground">{compileResult.executionObject.metadata.name}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Family: </span>
                          <span className="text-foreground">{compileResult.executionObject.metadata.family}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Legs: </span>
                          <span className="text-foreground">{compileResult.executionObject.dna.legCount}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">DNA Hash: </span>
                          <span className="font-mono text-xs">{compileResult.executionObject.dna.hash.substring(0, 16)}...</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground mt-2">{formatCompactDateTime(compileResult.metadata.compiledAt)}</div>
                </div>
              )}
            </CardContent>
          </Card>
          </StepCard>

          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={prevStep}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
              Back to Trade Journal
            </Button>
            <Button
              onClick={() => {
                reset();
                router.replace("/builder");
              }}
              variant="secondary"
              size="lg"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
              New Strategy
            </Button>
          </div>
        </>
      )}
    </StepContainer>
  );
}
