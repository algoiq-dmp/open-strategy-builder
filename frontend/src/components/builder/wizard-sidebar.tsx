"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  FileText,
  Info,
  Layers,
  LogIn,
  LogOut,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useStrategyStore } from "@/stores/strategy-store";
import { wizardSteps } from "@/lib/menu-data";
import { validateStep } from "@/lib/validation";
import styles from "@/components/builder/builder-redesign.module.css";

const STEP_ICONS: Record<string, LucideIcon> = {
  info: Info,
  layers: Layers,
  "log-in": LogIn,
  target: Target,
  shield: Shield,
  sliders: SlidersHorizontal,
  octagon: ShieldAlert,
  "log-out": LogOut,
  book: BookOpen,
  "file-text": FileText,
};

const SHORT_LABELS: Record<number, string> = {
  1: "Family",
  2: "Legs",
  3: "Entry",
  4: "Strike",
  5: "Hedge",
  6: "Adjust",
  7: "Risk",
  8: "Exit",
  9: "Journal",
  10: "Outputs",
};

/**
 * Compact horizontal workflow stepper.
 *
 * Replaces the oversized left sidebar: numbered icon chips with short labels,
 * Completed / Current / Pending states and rich hover tooltips.
 */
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

  const totalIssues = Object.values(stepIssues).reduce((sum, count) => sum + count, 0);

  return (
    <nav
      aria-label="Builder steps"
      data-testid="builder-stepper"
      className="flex min-w-0 items-stretch gap-1 overflow-x-auto pb-0.5 [scrollbar-width:thin]"
    >
      {wizardSteps.map((step) => {
        const isActive = currentStep === step.id;
        const isCompleted = currentStep > step.id;
        const isFuture = currentStep < step.id;
        const issues = stepIssues[step.id] ?? 0;
        const Icon = STEP_ICONS[step.icon] ?? Info;
        const shortLabel = SHORT_LABELS[step.id] ?? step.title;
        const stateLabel = isActive ? "Current" : isCompleted ? "Completed" : "Pending";
        const statusText = isFuture
          ? "Complete earlier steps first"
          : issues > 0
            ? `${issues} validation issue${issues === 1 ? "" : "s"}`
            : isActive
              ? "In progress"
              : "Validated";

        return (
          <div key={step.id} className={cn("relative shrink-0", styles.stepItem)}>
            <button
              type="button"
              data-testid={`wizard-step-${step.id}`}
              data-errors={issues}
              data-state={isActive ? "current" : isCompleted ? "completed" : "pending"}
              aria-current={isActive ? "step" : undefined}
              aria-label={`Step ${step.id} ${step.title} — ${stateLabel}${issues > 0 ? `, ${issues} validation issue${issues === 1 ? "" : "s"}` : ""}`}
              title={`${step.id}. ${step.title} — ${step.subtitle}. ${step.description}. ${stateLabel}${issues > 0 ? ` · ${statusText}` : ""}`}
              onClick={() => goToStep(step.id)}
              disabled={isFuture}
              className={cn(
                "group relative flex min-w-[5.25rem] flex-col items-start gap-0.5 rounded-md border px-1.5 py-1 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive &&
                  "border-primary/70 bg-primary/10 text-primary shadow-[0_0_0_1px_hsl(var(--primary)/0.15)]",
                isCompleted &&
                  issues === 0 &&
                  "border-border/60 bg-background/40 text-foreground hover:border-market-bullish/50 hover:bg-muted/50",
                isCompleted &&
                  issues > 0 &&
                  "border-accent/40 bg-accent/5 text-foreground hover:bg-accent/10",
                isFuture && "cursor-not-allowed border-border/40 bg-transparent text-muted-foreground/60 opacity-70",
              )}
            >
              <span className="flex w-full items-center gap-1">
                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-xs font-bold tabular-nums",
                    isActive && "bg-primary text-primary-foreground",
                    isCompleted && issues === 0 && "bg-market-bullish/20 text-market-bullish",
                    isCompleted && issues > 0 && "bg-accent/20 text-accent",
                    isFuture && "bg-muted/60 text-muted-foreground",
                  )}
                  aria-hidden="true"
                >
                  {isCompleted && issues === 0 ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : step.id}
                </span>
                <Icon
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    isActive
                      ? "text-primary"
                      : isCompleted && issues === 0
                        ? "text-market-bullish/80"
                        : issues > 0
                          ? "text-accent"
                          : "text-muted-foreground/70",
                  )}
                  aria-hidden="true"
                />
                <span
                  className={cn(
                    "truncate text-xs font-medium leading-4",
                    isActive ? "text-primary" : isFuture ? "text-muted-foreground/70" : "text-foreground",
                  )}
                >
                  {shortLabel}
                </span>
                {issues > 0 ? (
                  <span
                    className={cn(
                      "ml-auto inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-xs font-semibold leading-none",
                      isFuture
                        ? "bg-muted text-muted-foreground"
                        : "bg-destructive/15 text-destructive ring-1 ring-destructive/40",
                    )}
                    title={`${issues} validation issue(s) in ${step.title}`}
                  >
                    {issues}
                  </span>
                ) : null}
                {isActive ? (
                  <span
                    className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                ) : null}
              </span>
              {isActive ? (
                <div className="text-meta mt-0.5 text-primary">
                  {step.subtitle}
                </div>
              ) : (
                <span className="text-xs leading-4 text-muted-foreground/70">
                  {isCompleted ? (issues > 0 ? <AlertTriangle className="inline h-3 w-3 text-accent" aria-hidden="true" /> : "Done") : "Pending"}
                </span>
              )}
            </button>

            <div role="tooltip" className={cn("hidden md:block", styles.stepTooltip)}>
              <p className="font-semibold text-foreground">
                {step.id}. {step.title}
              </p>
              <p className="mt-0.5 text-muted-foreground">{step.description}</p>
              <p className={cn("mt-1 font-medium", issues > 0 ? "text-accent" : isActive ? "text-primary" : "text-muted-foreground")}>
                {stateLabel} · {statusText}
              </p>
            </div>
          </div>
        );
      })}
      {totalIssues > 0 ? (
        <span className="sr-only">{totalIssues} validation issue(s) across all steps</span>
      ) : null}
    </nav>
  );
}
