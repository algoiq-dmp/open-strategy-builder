"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input } from "@/components/ui";

interface JournalToggle {
  key: string;
  label: string;
  description: string;
  value: boolean;
}

export function JournalStep() {
  const { strategy, updateJournal, nextStep, prevStep } = useStrategyStore();
  const { journal } = strategy;

  const toggles: JournalToggle[] = [
    { key: "captureMarketSnapshot", label: "Market Snapshot", description: "Record market data at trade time", value: journal.captureMarketSnapshot },
    { key: "captureGreeks", label: "Greeks", description: "Record option Greeks at entry", value: journal.captureGreeks },
    { key: "capturePremium", label: "Premium", description: "Record premium collected/paid", value: journal.capturePremium },
    { key: "captureStrikes", label: "Strikes", description: "Record selected strike prices", value: journal.captureStrikes },
    { key: "captureEntry", label: "Entry Details", description: "Record full entry information", value: journal.captureEntry },
    { key: "captureAdjustments", label: "Adjustments", description: "Record all adjustments made", value: journal.captureAdjustments },
    { key: "captureExit", label: "Exit Details", description: "Record exit execution details", value: journal.captureExit },
    { key: "capturePnL", label: "PnL", description: "Record profit and loss", value: journal.capturePnL },
    { key: "captureExecutionCost", label: "Execution Cost", description: "Record brokerage and taxes", value: journal.captureExecutionCost },
    { key: "captureSlippage", label: "Slippage", description: "Record execution slippage", value: journal.captureSlippage },
    { key: "captureMargin", label: "Margin", description: "Record margin requirements", value: journal.captureMargin },
  ];

  const featureToggles: JournalToggle[] = [
    { key: "enableAINotes", label: "AI Notes", description: "Auto-generate AI analysis notes", value: journal.enableAINotes },
    { key: "enableOperatorNotes", label: "Operator Notes", description: "Allow manual operator notes", value: journal.enableOperatorNotes },
    { key: "enableLessonsLearned", label: "Lessons Learned", description: "Capture lessons learned section", value: journal.enableLessonsLearned },
    { key: "autoJournalAdjustments", label: "Auto Journal Adjustments", description: "Auto-record adjustment events", value: journal.autoJournalAdjustments },
  ];

  const updateToggle = (key: string, checked: boolean) => {
    updateJournal({ [key]: checked });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Trade Journal Builder</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure what data this strategy captures in its trade journal.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Data Capture</CardTitle>
          <CardDescription>Select fields to capture in the trade journal</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3">
            {toggles.map((t) => (
              <div key={t.key} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <Switch
                  checked={t.value}
                  onCheckedChange={(checked) => updateToggle(t.key, checked)}
                />
                <div>
                  <div className="text-xs font-medium text-foreground">{t.label}</div>
                  <div className="text-[10px] text-muted-foreground">{t.description}</div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Features</CardTitle>
          <CardDescription>Enable additional journal features</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3">
            {featureToggles.map((t) => (
              <div key={t.key} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <Switch
                  checked={t.value}
                  onCheckedChange={(checked) => updateToggle(t.key, checked)}
                />
                <div>
                  <div className="text-xs font-medium text-foreground">{t.label}</div>
                  <div className="text-[10px] text-muted-foreground">{t.description}</div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Validation
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
