"use client";

import React, { useMemo } from "react";
import { cn } from "@/lib/utils";
import { useStrategyStore } from "@/stores/strategy-store";
import { wizardSteps } from "@/lib/menu-data";
import { validateStep } from "@/lib/validation";
import { Badge } from "@/components/ui";

const iconSvgs: Record<string, React.ReactNode> = {
  info: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>,
  market: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>,
  filter: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>,
  "log-in": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><polyline points="10 17 15 12 10 7" /><line x1="15" y1="12" x2="3" y2="12" /></svg>,
  target: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></svg>,
  shield: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  "bar-chart": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>,
  sliders: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></svg>,
  octagon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>,
  "log-out": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>,
  "pie-chart": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.21 15.89A10 10 0 1 1 8 2.83" /><path d="M22 12A10 10 0 0 0 12 2v10z" /></svg>,
  book: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" /></svg>,
  layers: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="12 2 22 8.5 12 15 2 8.5 12 2" /><polyline points="2 15.5 12 22 22 15.5" /><polyline points="2 11.5 12 18 22 11.5" /></svg>,
  "check-circle": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>,
  "file-text": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>,
};

export function WizardSidebar() {
  const { currentStep, goToStep, strategy } = useStrategyStore();

  const stepIssues = useMemo(() => {
    const map: Record<number, number> = {};
    for (const step of wizardSteps) {
      const result = validateStep(step.id, strategy);
      map[step.id] = result.valid ? 0 : result.errors.length;
    }
    return map;
  }, [strategy]);

  return (
    <div className="w-72 shrink-0 border-r border-border bg-card overflow-y-auto">
      <div className="p-4 border-b border-border">
        <h2 className="text-sm font-semibold text-foreground">Strategy Builder</h2>
        <p className="mt-1 text-meta text-muted-foreground">
          Step {currentStep} of 10 ·{" "}
          {Object.values(stepIssues).reduce((sum, count) => sum + count, 0)} validation issue(s)
        </p>
      </div>
      <nav className="p-2 space-y-0.5" aria-label="Builder steps">
        {wizardSteps.map((step) => {
          const isActive = currentStep === step.id;
          const isCompleted = currentStep > step.id;
          const isFuture = currentStep < step.id;
          const issues = stepIssues[step.id] ?? 0;

          return (
            <button
              key={step.id}
              data-testid={`wizard-step-${step.id}`}
              data-errors={issues}
              title={isActive ? undefined : step.subtitle}
              onClick={() => goToStep(step.id)}
              disabled={isFuture}
              className={cn(
                "w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-left transition-all",
                isActive && "bg-primary/10 text-primary border border-primary/20",
                isCompleted && "text-foreground hover:bg-muted",
                isFuture && "text-muted-foreground cursor-not-allowed opacity-50"
              )}
            >
              <div
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                  isActive && "bg-primary text-primary-foreground",
                  isCompleted && issues === 0 && "bg-market-bullish/20 text-market-bullish",
                  isCompleted && issues > 0 && "bg-accent/20 text-accent",
                  isFuture && "bg-muted text-muted-foreground"
                )}
              >
                {isCompleted && issues === 0 ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                ) : (
                  <span className="text-sm font-medium">{step.id}</span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className={cn(
                  "text-sm font-medium",
                  isActive ? "text-primary" : "text-foreground",
                  isFuture && "text-muted-foreground"
                )}>
                  {step.title}
                </div>
                {isActive ? (
                  <div className="text-meta mt-0.5 text-primary">
                    {step.subtitle}
                  </div>
                ) : null}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {issues > 0 ? (
                  <Badge
                    variant={isFuture ? "neutral" : "destructive"}
                    size="sm"
                    title={`${issues} validation issue(s) in ${step.title}`}
                    aria-label={`${issues} validation issue(s) in ${step.title}`}
                  >
                    {issues}
                  </Badge>
                ) : null}
                {isActive ? (
                  <Badge variant="info" size="sm">
                    Current
                  </Badge>
                ) : null}
              </div>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
