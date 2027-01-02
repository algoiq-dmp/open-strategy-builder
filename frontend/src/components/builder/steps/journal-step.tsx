"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Switch, Button, Badge, Input } from "@/components/ui";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { Plus, Trash2 } from "lucide-react";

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
    { key: "captureLegDetails", label: "Leg Details", description: "Record per-leg execution details", value: journal.captureLegDetails },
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
    { key: "autoJournalLegEvents", label: "Auto Journal Leg Events", description: "Auto-record per-leg fill/exit events", value: journal.autoJournalLegEvents },
  ];

  const updateToggle = (key: string, checked: boolean) => {
    updateJournal({ [key]: checked });
  };

  const customFields = journal.customFields ?? [];
  const updateCustomField = (index: number, patch: Partial<{ name: string; type: string; required: boolean }>) => {
    updateJournal({
      customFields: customFields.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    });
  };
  const addCustomField = () => {
    updateJournal({ customFields: [...customFields, { name: "", type: "string", required: false }] });
  };
  const removeCustomField = (index: number) => {
    updateJournal({ customFields: customFields.filter((_, i) => i !== index) });
  };

  return (
    <StepContainer layout="grid">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Trade Journal Builder</h2>
          <HelpTrigger topicId="journal" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Configure what data this strategy captures in its trade journal.
        </p>
      </div>

      <StepCard delay={0.05} defaultOpen>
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
                  <div className="text-sm font-medium text-foreground">{t.label}</div>
                  <div className="text-xs text-muted-foreground">{t.description}</div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.1}>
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
                  <div className="text-sm font-medium text-foreground">{t.label}</div>
                  <div className="text-xs text-muted-foreground">{t.description}</div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.15} className="xl:col-span-2">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-medium">Custom Journal Fields</CardTitle>
              <CardDescription>Add strategy-specific fields captured with each journal entry</CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addCustomField}>
              <Plus className="mr-1 h-3 w-3" /> Add field
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {customFields.length === 0 ? (
            <p className="text-xs text-muted-foreground">No custom fields configured.</p>
          ) : (
            <div className="space-y-2">
              {customFields.map((field, index) => (
                <div key={index} className="flex flex-wrap items-end gap-2 rounded-md border border-border/50 p-2">
                  <div className="min-w-[160px] flex-1 space-y-1">
                    <Label htmlFor={`journal-field-name-${index}`} className="text-xs text-muted-foreground">Field name</Label>
                    <Input
                      id={`journal-field-name-${index}`}
                      aria-label={`Custom field ${index + 1} name`}
                      placeholder="e.g. IV percentile at entry"
                      value={field.name}
                      onChange={(e) => updateCustomField(index, { name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`journal-field-type-${index}`} className="text-xs text-muted-foreground">Type</Label>
                    <select
                      id={`journal-field-type-${index}`}
                      aria-label={`Custom field ${index + 1} type`}
                      value={field.type}
                      onChange={(e) => updateCustomField(index, { type: e.target.value })}
                      className="rounded border border-input bg-background px-2 py-1.5 text-sm"
                    >
                      <option value="string">string</option>
                      <option value="number">number</option>
                      <option value="boolean">boolean</option>
                      <option value="date">date</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-1.5 pb-1 text-xs">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) => updateCustomField(index, { required: e.target.checked })}
                    />
                    Required
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove custom field ${index + 1}`}
                    onClick={() => removeCustomField(index)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      </StepCard>

      <div className="hidden items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Strategy Generator
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </StepContainer>
  );
}
