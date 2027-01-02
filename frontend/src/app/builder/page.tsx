"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { AppShell } from "@/components/layout/app-shell";
import { PageInfo } from "@/components/layout";
import { WizardSidebar } from "@/components/builder/wizard-sidebar";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, Button, StatusBadge, useToast } from "@/components/ui";
import { Save, Loader2, AlertTriangle, ChevronLeft, ChevronRight, Upload, Package, ChevronDown, Lightbulb, MoreHorizontal } from "lucide-react";
import { createStrategy, getStrategy, updateStrategy } from "@/api/strategies";
import { toDomainStrategy, toStrategyPayload } from "@/lib/strategy-mapper";
import {
  drainPendingManualRuleTemplateSyncs,
  queueManualRuleTemplateSync,
  syncManualRuleTemplate,
} from "@/lib/manual-rule-template";
import { wizardSteps } from "@/lib/menu-data";
import { validateAllSteps } from "@/lib/validation";
import { BuilderContextPanel } from "@/components/builder/builder-context-panel";
import { StepErrorBoundary } from "@/components/builder/step-error-boundary";
import { HelpTrigger } from "@/components/help";
import type { Strategy } from "@/types";

// Sprint 4: heavy, interaction-only modules are split out of the first-load
// /builder bundle and imported on demand.
const KnowledgePanel = dynamic(
  () => import("@/components/builder/knowledge-panel").then((m) => ({ default: m.KnowledgePanel })),
  { ssr: false },
);

const FamilyStep = dynamic(() => import("@/components/builder/steps/family-step").then(m => ({ default: m.FamilyStep })), { ssr: false });
const LegBuilderStep = dynamic(() => import("@/components/builder/steps/leg-builder-step").then(m => ({ default: m.LegBuilderStep })), { ssr: false });
const EntryRulesStep = dynamic(() => import("@/components/builder/steps/entry-rules-step").then(m => ({ default: m.EntryRulesStep })), { ssr: false });
const StrikeStep = dynamic(() => import("@/components/builder/steps/strike-step").then(m => ({ default: m.StrikeStep })), { ssr: false });
const HedgeStep = dynamic(() => import("@/components/builder/steps/hedge-step").then(m => ({ default: m.HedgeStep })), { ssr: false });
const AdjustmentsStep = dynamic(() => import("@/components/builder/steps/adjustments-step").then(m => ({ default: m.AdjustmentsStep })), { ssr: false });
const RiskRulesStep = dynamic(() => import("@/components/builder/steps/risk-rules-step").then(m => ({ default: m.RiskRulesStep })), { ssr: false });
const ExitStep = dynamic(() => import("@/components/builder/steps/exit-step").then(m => ({ default: m.ExitStep })), { ssr: false });
const JournalStep = dynamic(() => import("@/components/builder/steps/journal-step").then(m => ({ default: m.JournalStep })), { ssr: false });
const OutputsStep = dynamic(() => import("@/components/builder/steps/outputs-step").then(m => ({ default: m.OutputsStep })), { ssr: false });

const stepComponents: Record<number, React.ComponentType> = {
  1: FamilyStep,
  2: LegBuilderStep,
  3: EntryRulesStep,
  4: StrikeStep,
  5: HedgeStep,
  6: AdjustmentsStep,
  7: RiskRulesStep,
  8: ExitStep,
  9: JournalStep,
  10: OutputsStep,
};

const pageVariants = {
  initial: { opacity: 0, x: 20 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20 },
};

const pageTransition = {
  type: "spring",
  stiffness: 260,
  damping: 30,
  mass: 0.5,
};

function BuilderSkeleton() {
  return (
    <AppShell pageContainerClassName="!p-0">
      <div className="flex h-[calc(100dvh-var(--header-h))] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading builder…
        </div>
      </div>
    </AppShell>
  );
}

function BuilderWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("id");
  const isNewRequest = searchParams.get("new") === "1";

  const { currentStep, strategy, savedStrategyId, validationErrors, nextStep, prevStep, setSavedId, setValidationErrors, setStrategyStatus, loadStrategy, setPackageMetadata, goToStep, reset } = useStrategyStore();
  const { addToast } = useToast();

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [kbPanelOpen, setKbPanelOpen] = useState(false);
  const [loadingStrategy, setLoadingStrategy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef<string | null>(null);
  const savedSnapshotRef = useRef<string>(JSON.stringify(useStrategyStore.getState().strategy));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [compactTools, setCompactTools] = useState(false);
  const StepComponent = stepComponents[currentStep];
  const stepRegionRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedStepRef = useRef(currentStep);
  const allValidation = useMemo(() => validateAllSteps(strategy), [strategy]);

  // Move keyboard focus into the active step region when the wizard step
  // changes so assistive-tech users land on the new content immediately.
  useEffect(() => {
    if (lastFocusedStepRef.current === currentStep) return;
    lastFocusedStepRef.current = currentStep;
    const raf = requestAnimationFrame(() => {
      stepRegionRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [currentStep]);

  // On narrow screens the rare toolbar tools collapse into a "More" menu so
  // Save draft remains the single primary action. Rendered once (not duplicated)
  // to keep keyboard/assistive navigation unambiguous.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setCompactTools(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  // "New Strategy" entry point: wipe the persisted draft on every request.
  // After router.replace("/builder") clears the query flag, reset the sentinel
  // so clicking "+ New Strategy" again while this page stays mounted works.
  useEffect(() => {
    if (!isNewRequest || loadedRef.current === "new") return;
    loadedRef.current = "new";
    reset();
    savedSnapshotRef.current = JSON.stringify(useStrategyStore.getState().strategy);
    useStrategyStore.getState().setSavedSnapshot(null);
    setHasUnsavedChanges(false);
    setSaveError(null);
    router.replace("/builder");
  }, [isNewRequest, reset, router]);

  // Track server-saved snapshot separately from the localStorage crash-recovery
  // draft so beforeunload reliably warns about real unsaved server changes.
  useEffect(() => {
    setHasUnsavedChanges(JSON.stringify(strategy) !== savedSnapshotRef.current);
  }, [strategy]);

  useEffect(() => {
    if (!isNewRequest && !requestedId) {
      loadedRef.current = null;
    }
  }, [isNewRequest, requestedId]);

  // Open an existing strategy when the route carries an id.
  useEffect(() => {
    if (!requestedId || loadedRef.current === requestedId) return;
    loadedRef.current = requestedId;
    let cancelled = false;
    setLoadingStrategy(true);
    setLoadError(null);
    getStrategy(requestedId)
      .then((row) => {
        if (cancelled) return;
        loadStrategy(toDomainStrategy(row));
        const loadedSnapshot = JSON.stringify(useStrategyStore.getState().strategy);
        savedSnapshotRef.current = loadedSnapshot;
        useStrategyStore.getState().setSavedSnapshot(loadedSnapshot);
        setHasUnsavedChanges(false);
      })
      .catch((err) => {
        if (cancelled) return;
        loadedRef.current = null;
        setLoadError(err instanceof Error ? err.message : "Could not load this strategy.");
      })
      .finally(() => {
        if (!cancelled) setLoadingStrategy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [requestedId, loadAttempt, loadStrategy]);

  // Auto-save to localStorage on strategy change (debounced 2s)
  useEffect(() => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem("osf-auto-save", JSON.stringify(strategy));
      } catch { /* storage full - ignore */ }
    }, 2000);
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
  }, [strategy]);

  // Unsaved changes warning: compare with the last server-saved / loaded
  // snapshot, not the localStorage crash-recovery draft (which updates itself
  // after 2 s and previously suppressed this warning).
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      const current = JSON.stringify(useStrategyStore.getState().strategy);
      if (current !== savedSnapshotRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  // Clear validation errors when step changes
  useEffect(() => {
    setValidationErrors([]);
  }, [currentStep, setValidationErrors]);

  // Retry any best-effort manual rule-template mirrors queued by an earlier
  // failed save when this page reopens. Never blocks the builder.
  useEffect(() => {
    void drainPendingManualRuleTemplateSyncs()
      .then((result) => {
        if (result.synced > 0) {
          addToast({
            type: "info",
            title: "Queued rule template sync retried",
            message: `${result.synced} queued template mirror(s) synced${result.remaining > 0 ? `, ${result.remaining} still pending` : ""}.`,
          });
        }
      })
      .catch(() => undefined);
  }, [addToast]);

  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const persistStrategy = useCallback(async (mode: "draft" | "finish" = "draft"): Promise<boolean> => {
    const allValidation = validateAllSteps(strategy);
    if (mode === "finish" && !allValidation.valid) {
      setSaveError(null);
      setValidationErrors(allValidation.errors);
      addToast({
        type: "error",
        title: "Strategy incomplete",
        message: `Fix ${allValidation.errors.length} validation issue(s) across steps before finishing.`,
      });
      return false;
    }
    if (!strategy.info.name.trim()) {
      setSaveError("Give the strategy a name before saving.");
      addToast({ type: "error", title: "Name required", message: "Add a strategy name in step 1 before saving." });
      goToStep(1);
      return false;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const payload = toStrategyPayload(strategy);
      // Save draft: an incomplete configuration is explicitly persisted and
      // labelled DRAFT (never claims completion/READY). Finish requires all 10
      // steps to pass validateAllSteps above.
      if (mode === "draft" || !allValidation.valid) {
        (payload as any).status = "DRAFT";
      }
      let strategyId = savedStrategyId;
      if (savedStrategyId) {
        await updateStrategy(savedStrategyId, payload);
      } else {
        const created = await createStrategy(payload);
        // Mark as loaded so the new ?id= route does not reset the user to step 1.
        loadedRef.current = created.id;
        setSavedId(created.id);
        strategyId = created.id;
        router.replace(`/builder?id=${created.id}`);
      }

      if (!allValidation.valid || mode === "draft") {
        // Keep local status consistent with the DRAFT persisted above.
        if (strategy.status !== "DRAFT") {
          setStrategyStatus("DRAFT");
        }
      }
      const pkgVersion = (strategy.packageVersion || 0) + 1;
      const pkgPath = `/packages/${strategy.info.name.replace(/\s+/g, "-").toLowerCase() || "strategy"}-v${pkgVersion}`;
      setPackageMetadata(pkgPath, pkgVersion);
      const savedSnapshot = JSON.stringify(useStrategyStore.getState().strategy);
      savedSnapshotRef.current = savedSnapshot;
      useStrategyStore.getState().setSavedSnapshot(savedSnapshot);
      setHasUnsavedChanges(false);

      addToast({
        type: "success",
        title: mode === "finish" ? "Strategy saved" : allValidation.valid ? "Draft saved" : "Draft saved (incomplete)",
        message:
          mode === "finish"
            ? `${strategy.info.name} was validated across all 10 steps and saved to the server.`
            : allValidation.valid
              ? `${strategy.info.name} was saved as a draft to the server.`
              : `${strategy.info.name} was saved as DRAFT with ${allValidation.errors.length} validation issue(s); finish validation before completing.`,
      });

      // Integration Phase 1: the backend now records an append-only StrategyVersion
      // (including legs) inside the same transaction as create/update; the old
      // client-side best-effort snapshot call would create a duplicate version.

      // Mode 2 alignment (Sprint 23): mirror unambiguous risk limits into a
      // reusable MANUAL rule template linked by baseStrategyId. Best-effort —
      // a template sync failure never fails the strategy save itself.
      if (strategyId) {
        try {
          const synced = await syncManualRuleTemplate(strategyId, strategy);
          if (synced && (synced.created || synced.updated)) {
            addToast({
              type: "info",
              title: synced.created ? "Rule template created" : "Rule template updated",
              message: `${synced.template.templateCode} v${synced.template.configVersion} mirrors this strategy's risk limits.`,
            });
          }
        } catch (templateError) {
          const queued = queueManualRuleTemplateSync(strategyId, strategy);
          addToast({
            type: "warning",
            title: "Rule template not synced",
            message:
              (templateError instanceof Error
                ? templateError.message
                : "Could not mirror the risk limits into a rule template.") +
              (queued ? " Queued for retry on the next builder save." : ""),
          });
        }
        // Retry any earlier failed mirrors without blocking the save.
        void drainPendingManualRuleTemplateSyncs()
          .then((retry) => {
            if (retry.synced > 0) {
              addToast({
                type: "info",
                title: "Queued rule template sync retried",
                message: `${retry.synced} queued template mirror(s) synced${retry.remaining > 0 ? `, ${retry.remaining} still pending` : ""}.`,
              });
            }
          })
          .catch(() => undefined);
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "The server rejected the save request.";
      setSaveError(message);
      addToast({ type: "error", title: "Save failed", message });
      return false;
    } finally {
      setSaving(false);
    }
  }, [strategy, savedStrategyId, setSavedId, setStrategyStatus, setPackageMetadata, addToast, goToStep, router, setValidationErrors]);

  const handleSave = useCallback(async (): Promise<boolean> => persistStrategy("draft"), [persistStrategy]);

  const handleFinish = useCallback(async () => {
    const saved = await persistStrategy("finish");
    if (saved) router.push("/strategies");
  }, [persistStrategy, router]);

  const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const { importFromZip } = await import("@/lib/strategy-package/import");
      const result = await importFromZip(file);
      if (result.success && result.strategy) {
        loadStrategy(result.strategy as Strategy, { markSaved: false });
        savedSnapshotRef.current = "";
        setHasUnsavedChanges(true);
        addToast({ type: "success", title: "Package imported", message: `${result.strategy.info?.name || "Strategy"} loaded into the builder.` });
        if (result.warnings.length > 0) {
          console.warn("Import warnings:", result.warnings);
        }
      } else {
        addToast({
          type: "error",
          title: "Import failed",
          message: result.errors.join(" · ") || "The file is not a valid strategy package.",
        });
      }
    } catch (err) {
      addToast({
        type: "error",
        title: "Import error",
        message: err instanceof Error ? err.message : "Unknown error while reading the ZIP file.",
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, [loadStrategy, addToast]);

  // Listen for Ctrl+S from command palette
  useEffect(() => {
    const handler = () => void handleSave();
    window.addEventListener("osf-save", handler);
    return () => window.removeEventListener("osf-save", handler);
  }, [handleSave]);

  // Arrow key step navigation (ignored while typing and with modifier keys)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) return;
      if (target.closest("button, a, [role='button'], [role='switch']")) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevStep();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nextStep();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [nextStep, prevStep]);

  const statusLabel = saving
    ? "Saving to server…"
    : saveError
      ? "Save failed — not stored on server"
      : savedStrategyId
        ? hasUnsavedChanges
          ? "Unsaved changes — server copy is older"
          : "Saved to server"
        : hasUnsavedChanges
          ? "Local draft — unsaved changes"
          : "Local draft (auto-saved)";

  const statusShortLabel = saving
    ? "Saving…"
    : saveError
      ? "Save failed"
      : savedStrategyId
        ? hasUnsavedChanges
          ? "Unsaved changes"
          : "Saved to server"
        : hasUnsavedChanges
          ? "Local draft — unsaved changes"
          : "Local draft saved";

  const statusTone = saving
    ? "pending"
    : saveError
      ? "danger"
      : savedStrategyId && !hasUnsavedChanges
        ? "success"
        : "warning";

  const exportPackage = async () => {
    try {
      const [{ strategyPackageGenerator }, { downloadStrategyPackage }] = await Promise.all([
        import("@/lib/strategy-package/package-generator"),
        import("@/lib/strategy-package/zip-export"),
      ]);
      const pkg = strategyPackageGenerator.generate(strategy);
      await downloadStrategyPackage(pkg, { includeMarkdown: true, includeJSON: true });
    } catch (err) {
      addToast({
        type: "error",
        title: "Package export failed",
        message: err instanceof Error ? err.message : "Could not generate the strategy package.",
      });
    }
  };

  const renderToolButtons = () => (
    <>
      <Button
        onClick={() => fileInputRef.current?.click()}
        disabled={importing}
        size="sm"
        variant="ghost"
        title="Import a strategy package ZIP into the builder"
      >
        <Upload className="h-4 w-4 mr-1" />
        {importing ? "Importing..." : "Import"}
      </Button>
      <Button onClick={() => void exportPackage()} size="sm" variant="ghost" title="Export the strategy package ZIP">
        <Package className="h-4 w-4 mr-1" />
        Package
      </Button>
      <Button onClick={() => setKbPanelOpen(!kbPanelOpen)} size="sm" variant="ghost" title="Open the knowledge base panel">
        <Lightbulb className="h-4 w-4 mr-1" />
        KB
      </Button>
    </>
  );

  return (
    <>
      <AppShell pageContainerClassName="!p-0">
        <div className="flex h-[calc(100dvh-var(--header-h))] min-w-0">
          <div className="hidden xl:block">
            <WizardSidebar />
          </div>
          <div className="min-w-0 flex-1 overflow-y-auto p-4">
            <div
              data-testid="builder-action-bar"
              className="sticky top-0 z-[var(--z-sticky)] -mx-4 -mt-4 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/85"
            >
              <div className="flex flex-wrap items-center gap-2">
                <motion.span
                  key={statusShortLabel}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  role="status"
                  data-testid="builder-save-status"
                  title={statusLabel}
                  className="inline-flex items-center"
                >
                  <StatusBadge tone={statusTone} label={statusShortLabel} />
                </motion.span>
                <PageInfo
                  label="About saving"
                  description="Save draft stores the current configuration as DRAFT even when some steps are incomplete. Finish & Save (on step 10) validates all 10 steps first and is required before handoff. Leaving with unsaved changes prompts before closing the tab."
                />
                <span
                  data-testid="builder-validation-summary"
                  title={
                    allValidation.valid
                      ? "All 10 steps pass validation."
                      : allValidation.errors.slice(0, 8).join("\n")
                  }
                  className={
                    allValidation.valid
                      ? "rounded border border-market-bullish/30 bg-market-bullish/10 px-1.5 py-0.5 text-meta text-market-bullish"
                      : "rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-meta text-accent"
                  }
                >
                  {allValidation.valid
                    ? "All 10 steps valid"
                    : `${allValidation.errors.length} validation issue${allValidation.errors.length === 1 ? "" : "s"}`}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  Builder guide
                  <HelpTrigger topicId="builder-overview" />
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={handleImport}
                />
                {compactTools ? (
                  <details className="relative">
                    <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1 rounded-md border border-border px-2.5 text-sm text-foreground hover:bg-muted">
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                      More
                    </summary>
                    <div className="absolute right-0 top-full z-[var(--z-popover)] mt-1 flex min-w-40 flex-col gap-1 rounded-md border border-border bg-popover p-1 shadow-xl">
                      {renderToolButtons()}
                    </div>
                  </details>
                ) : (
                  <div className="flex items-center gap-1">{renderToolButtons()}</div>
                )}
                <Button
                  onClick={() => void handleSave()}
                  disabled={saving}
                  size="sm"
                  variant="outline"
                  title="Save the current configuration as a draft (incomplete steps allowed)"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Save className="h-4 w-4 mr-1" />
                  )}
                  {saving ? "Saving..." : "Save draft"}
                </Button>
              </div>
            </div>
            <div className="flex xl:hidden items-center gap-3 mb-4 p-3 rounded-lg bg-card border border-border">
              <span className="text-sm font-medium text-muted-foreground shrink-0">Step</span>
              <div className="relative flex-1">
                <select
                  value={currentStep}
                  onChange={(e) => {
                    const target = Number(e.target.value);
                    if (target > currentStep) nextStep();
                    else goToStep(target);
                  }}
                  className="w-full appearance-none bg-background border border-border rounded-md px-3 py-1.5 pr-8 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                >
                  {wizardSteps.map((step) => (
                    <option key={step.id} value={step.id} disabled={step.id > currentStep + 1}>
                      {step.id}. {step.title}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              </div>
              <span className="text-xs text-muted-foreground shrink-0">of 10</span>
            </div>
            {loadError && (
              <div className="mb-4 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4" role="alert">
                <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-destructive">Could not load this strategy</p>
                  <p className="mt-0.5 text-sm text-destructive">{loadError}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    loadedRef.current = null;
                    setLoadAttempt((n) => n + 1);
                  }}
                >
                  Retry
                </Button>
              </div>
            )}
            {validationErrors.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4"
                role="alert"
              >
                <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                  <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-destructive">Please fix before continuing</p>
                    <ul className="ml-4 mt-1 list-disc space-y-0.5 text-sm text-destructive">
                      {validationErrors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}
            <Card className="min-h-full border-0 shadow-none bg-transparent">
              {loadingStrategy ? (
                <div className="flex items-center justify-center py-24 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Loading strategy…
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentStep}
                    ref={stepRegionRef}
                    tabIndex={-1}
                    aria-label={`Step ${currentStep} of 10: ${wizardSteps[currentStep - 1]?.title ?? "Strategy Builder"}`}
                    data-testid="builder-step-region"
                    variants={pageVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={pageTransition}
                    className="focus:outline-none"
                  >
                    {StepComponent && (
                      <StepErrorBoundary resetKey={currentStep} stepName={wizardSteps[currentStep - 1]?.title ?? "Step"}>
                        <StepComponent />
                      </StepErrorBoundary>
                    )}
                  </motion.div>
                </AnimatePresence>
              )}
            </Card>
            <div
              data-testid="builder-step-nav"
              className="sticky bottom-0 z-[var(--z-sticky)] -mx-4 mt-6 flex items-center justify-between border-t border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/85"
            >
              <Button
                onClick={prevStep}
                disabled={currentStep === 1 || saving}
                size="sm"
                variant="outline"
              >
                <ChevronLeft className="h-4 w-4 mr-1" />
                Previous
              </Button>
              <span className="text-xs text-muted-foreground" aria-live="polite">
                Step {currentStep} of 10 · {wizardSteps[currentStep - 1]?.title}
              </span>
              {currentStep === 10 ? (
                <Button
                  onClick={() => void handleFinish()}
                  disabled={saving}
                  size="sm"
                  title={
                    allValidation.valid
                      ? "All 10 steps pass validation"
                      : `${allValidation.errors.length} validation issue(s) must be fixed first`
                  }
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  {saving ? "Saving..." : "Finish & Save"}
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              ) : (
                <Button onClick={nextStep} disabled={saving} size="sm">
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              )}
            </div>
          </div>
          <BuilderContextPanel />
        </div>
      </AppShell>
      {kbPanelOpen ? (
        <KnowledgePanel
          open={kbPanelOpen}
          onClose={() => setKbPanelOpen(false)}
          context={wizardSteps[currentStep - 1]?.title}
        />
      ) : null}
    </>
  );
}

export default function BuilderPage() {
  return (
    <Suspense fallback={<BuilderSkeleton />}>
      <BuilderWorkspace />
    </Suspense>
  );
}
