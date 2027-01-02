"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Select, Input } from "@/components/ui";
import { RuleGroup, RuleNode, RuleOperator, EntryCategory } from "@/types";
import { StepContainer, StepCard } from "@/components/builder/step-container";
import { HelpTrigger } from "@/components/help";
import { AiSuggestPanel } from "@/components/builder/ai-suggest-panel";
import { LLMService } from "@/services/llm-service";
import { cn, prettyJson, uuid } from "@/lib/utils";
import {
  ENTRY_RULE_DRAG_MIME,
  RuleGroupEditor,
  countLeafRules,
  createRuleForCategory,
  entryCategories,
} from "@/components/builder/rule-group-editor";

export function EntryRulesStep() {
  const { strategy, updateEntryRules, nextStep, prevStep } = useStrategyStore();

  const groups = strategy.entryRules.groups ?? [];
  const mainGroup = groups[0] || {
    id: "root",
    operator: "AND" as RuleOperator,
    rules: [],
    enabled: true,
    priority: 1,
  };

  const maxRules = typeof strategy.entryRules.maxRules === "number" && strategy.entryRules.maxRules > 0
    ? strategy.entryRules.maxRules
    : 50;
  const totalRuleCount = groups.reduce((sum, group) => sum + countLeafRules(group), 0);
  const ruleLimitReached = totalRuleCount >= maxRules;

  const updateMainGroup = (group: RuleGroup) => {
    updateEntryRules({ groups: groups.length > 0 ? [group, ...groups.slice(1)] : [group] });
  };

  const addCategoryToRoot = (categoryValue: string) => {
    if (ruleLimitReached) return;
    const newRule = createRuleForCategory(categoryValue);
    if (!newRule) return;
    updateMainGroup({ ...mainGroup, rules: [...mainGroup.rules, newRule] });
  };

  if (!mainGroup) return null;

  return (
    <StepContainer layout="grid">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-bold text-foreground">Entry Rule Builder</h2>
          <HelpTrigger topicId="entry-rules" />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Build entry conditions visually with nested rule groups.
        </p>
      </div>

      <AiSuggestPanel
        className="xl:col-span-2"
        title="Suggest entry conditions"
        description="Returns advisory JSON from the LLM. Add the conditions you agree with using the builder below."
        run={() =>
          LLMService.suggestEntryRules({
            family: strategy.info.family,
            market: strategy.market.indices.join(",") || "NIFTY",
            legs: strategy.legs,
          })
        }
      >
        {(result) => (
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2 font-mono text-xs text-foreground">
            {prettyJson(result.text)}
          </pre>
        )}
      </AiSuggestPanel>

      <StepCard delay={0.05} defaultOpen>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Visual Rule Builder</CardTitle>
          <CardDescription>Configure entry conditions using logical groups</CardDescription>
        </CardHeader>
        <CardContent>
          {ruleLimitReached && (
            <p role="alert" className="mb-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Maximum of {maxRules} entry rules reached. Remove a rule before adding another.
            </p>
          )}
          <RuleGroupEditor
            group={mainGroup}
            onChange={updateMainGroup}
            depth={0}
            ruleLimitReached={ruleLimitReached}
          />
        </CardContent>
      </Card>
      </StepCard>

      <StepCard delay={0.1}>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Available Categories</CardTitle>
          <CardDescription>Drag a category onto a group, or click to add a rule to the root group</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {entryCategories.map((cat) => (
              <div
                key={cat.value}
                role="button"
                tabIndex={ruleLimitReached ? -1 : 0}
                aria-label={`Add ${cat.label} rule`}
                aria-disabled={ruleLimitReached}
                draggable={!ruleLimitReached}
                onDragStart={(e) => {
                  if (ruleLimitReached) {
                    e.preventDefault();
                    return;
                  }
                  e.dataTransfer.setData(ENTRY_RULE_DRAG_MIME, cat.value);
                  e.dataTransfer.setData("text/plain", cat.value);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => addCategoryToRoot(cat.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    addCategoryToRoot(cat.value);
                  }
                }}
                className={cn(
                  "rounded-lg border border-border p-3 transition-colors",
                  ruleLimitReached
                    ? "cursor-not-allowed opacity-50"
                    : "cursor-grab active:cursor-grabbing hover:border-primary/30 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                )}
              >
                <div className="text-xs font-semibold text-foreground mb-1">{cat.label}</div>
                <div className="text-xs text-muted-foreground">
                  {cat.fields.length} fields available
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Supported deterministic categories: Price, Time, Premium, Greeks, Indicator, Volatility.
            Probability and AI are configured as strike/leg parameters, not as entry-rule conditions.
          </p>
        </CardContent>
      </Card>
      </StepCard>

      <div className="hidden items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Strike Builder
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </StepContainer>
  );
}
