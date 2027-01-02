"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { AppShell } from "@/components/layout/app-shell";
import { PageInfo } from "@/components/layout";
import { WizardSidebar } from "@/components/builder/wizard-sidebar";
import { useStrategyStore } from "@/stores/strategy-store";
import { Button, Card, ConfirmDialog, StatusBadge, useToast } from "@/components/ui";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  FolderOpen,
  History,
  Layers,
  Lightbulb,
  Loader2,
  MoreHorizontal,
  Package,
  Plus,
  Save,
  Upload,
} from "lucide-react";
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
import builderStyles from "@/components/builder/builder-redesign.module.css";
import type { Strategy } from "@/types";

const STEP_HELP_TOPICS: Record<number, string> = {
  1: "family-selection",
  2: "leg-builder",
  3: "entry-rules",
  4: "strike-config",
  5: "hedging",
  6: "adjustments-concept",
  7: "risk-rules",
  8: "exit-strategies",
  9: "journal",
  10: "outputs",
};

const RECENT_STRATEGIES_KEY = "osf-builder-recent";

interface RecentStrategy {
  id: string;
  name: string;
  at: string;
}

// Sprint 4: heavy, interaction-only modules are split out of the first-load
// /builder bundle and imported on demand.
const KnowledgePanel = dynamic(
  () => import("@/components/builder/knowledge-panel").then((m) => ({ default: m.KnowledgePanel })),
  { ssr: false },
);

const LoadStrategyDialog = dynamic(
  () => import("@/components/builder/builder-dialogs").then((m) => ({ default: m.LoadStrategyDialog })),
  { ssr: false },
);

const SaveAsDialog = dynamic(
  () => import("@/components/builder/builder-dialogs").then((m) => ({ default: m.SaveAsDialog })),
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

function readRecentStrategies(): RecentStrategy[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STRATEGIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "string")
      .map((item) => ({
        id: String(item.id),
        name: typeof item.name === "string" && item.name.trim() ? item.name : "Untitled strategy",
        at: typeof item.at === "string" ? item.at : "",
      }))
      .slice(0, 8);
  } catch {
    return [];
  }
}

function formatRecentStrategyTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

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
  const [loadDialogOpen, setLoadDialogOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [newConfirmOpen, setNewConfirmOpen] = useState(false);
  const [recentStrategies, setRecentStrategies] = useState<RecentStrategy[]>([]);

  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef<string | null>(null);
  const savedSnapshotRef = useRef<string>(JSON.stringify(useStrategyStore.getState().strategy));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [compactTools, setCompactTools] = useState(false);
  const StepComponent = stepComponents[currentStep];
  const stepRegionRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedStepRef = useRef(currentStep);
  const latestStepRef = useRef(currentStep);
  latestStepRef.current = currentStep;
  const focusPendingRef = useRef(false);
  const recentDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const allValidation = useMemo(() => validateAllSteps(strategy), [strategy]);

  useEffect(() => {
    setRecentStrategies(readRecentStrategies());
  }, []);

  const recordRecentStrategy = useCallback((id: string, name: string) => {
    const entry: RecentStrategy = {
      id,
      name: name.trim() || "Untitled strategy",
      at: new Date().toISOString(),
    };
    setRecentStrategies((previous) => {
      const next = [entry, ...previous.filter((item) => item.id !== id)].slice(0, 8);
      try {
        window.localStorage.setItem(RECENT_STRATEGIES_KEY, JSON.stringify(next));
      } catch {
        /* storage full — ignore */
      }
      return next;
    });
  }, []);

  // Move keyboard focus into the active step region when the wizard step
  // changes. AnimatePresence mode="wait" mounts the incoming region only after
  // the previous region exits, so focus is applied on animation completion
  // (with a fallback timer) and never on the exiting node.
  useEffect(() => {
    if (lastFocusedStepRef.current === currentStep) return;
    lastFocusedStepRef.current = currentStep;
    focusPendingRef.current = true;
    const fallback = setTimeout(() => {
      if (focusPendingRef.current && latestStepRef.current === currentStep) {
        focusPendingRef.current = false;
        stepRegionRef.current?.focus({ preventScroll: true });
      }
    }, 800);
    return () => clearTimeout(fallback);
  }, [currentStep]);

  const focusStepRegion = () => {
    if (focusPendingRef.current && latestStepRef.current === currentStep) {
      focusPendingRef.current = false;
      stepRegionRef.current?.focus({ preventScroll: true });
    }
  };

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
        recordRecentStrategy(requestedId, String((row as { name?: string }).name ?? useStrategyStore.getState().strategy.info.name ?? ""));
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
  }, [requestedId, loadAttempt, loadStrategy, recordRecentStrategy]);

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

  const persistStrategy = useCallback(async (
    mode: "draft" | "finish" = "draft",
    options: { asNew?: boolean; overrideName?: string } = {},
  ): Promise<boolean> => {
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
    const overrideName = options.overrideName?.trim();
    const effectiveName = (overrideName ?? strategy.info.name).trim();
    if (!effectiveName) {
      setSaveError("Give the strategy a name before saving.");
      addToast({ type: "error", title: "Name required", message: "Add a strategy name in step 1 before saving." });
      goToStep(1);
      return false;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const payload = toStrategyPayload(strategy);
      if (overrideName) {
        (payload as { name: string }).name = overrideName;
      }
      // Save draft: an incomplete configuration is explicitly persisted and
      // labelled DRAFT (never claims completion/READY). Finish requires all 10
      // steps to pass validateAllSteps above.
      if (mode === "draft" || !allValidation.valid) {
        (payload as any).status = "DRAFT";
      }
      let strategyId = options.asNew ? null : savedStrategyId;
      if (strategyId) {
        await updateStrategy(strategyId, payload);
      } else {
        const created = await createStrategy(payload);
        // Mark as loaded so the new ?id= route does not reset the user to step 1.
        loadedRef.current = created.id;
        setSavedId(created.id);
        strategyId = created.id;
        router.replace(`/builder?id=${created.id}`);
      }
      if (overrideName && overrideName !== useStrategyStore.getState().strategy.info.name) {
        useStrategyStore.getState().updateStrategyInfo({ name: overrideName });
      }
      recordRecentStrategy(strategyId, effectiveName);

      if (!allValidation.valid || mode === "draft") {
        // Keep local status consistent with the DRAFT persisted above.
        if (strategy.status !== "DRAFT") {
          setStrategyStatus("DRAFT");
        }
      }
      const pkgVersion = (strategy.packageVersion || 0) + 1;
      const pkgPath = `/packages/${effectiveName.replace(/\s+/g, "-").toLowerCase() || "strategy"}-v${pkgVersion}`;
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
            ? `${effectiveName} was validated across all 10 steps and saved to the server.`
            : allValidation.valid
              ? `${effectiveName} was saved as a draft to the server.`
              : `${effectiveName} was saved as DRAFT with ${allValidation.errors.length} validation issue(s); finish validation before completing.`,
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
  }, [strategy, savedStrategyId, setSavedId, setStrategyStatus, setPackageMetadata, addToast, goToStep, router, setValidationErrors, recordRecentStrategy]);

  const handleSave = useCallback(async (): Promise<boolean> => persistStrategy("draft"), [persistStrategy]);

  const handleFinish = useCallback(async () => {
    const saved = await persistStrategy("finish");
    if (saved) router.push("/strategies");
  }, [persistStrategy, router]);

  const startNewStrategy = useCallback(() => {
    reset();
    loadedRef.current = "new";
    savedSnapshotRef.current = JSON.stringify(useStrategyStore.getState().strategy);
    useStrategyStore.getState().setSavedSnapshot(null);
    setHasUnsavedChanges(false);
    setSaveError(null);
    setValidationErrors([]);
    setNewConfirmOpen(false);
    router.replace("/builder");
  }, [reset, router, setValidationErrors]);

  const handleNewStrategy = useCallback(() => {
    if (hasUnsavedChanges) {
      setNewConfirmOpen(true);
      return;
    }
    startNewStrategy();
  }, [hasUnsavedChanges, startNewStrategy]);

  const handleLoadSelect = useCallback((id: string) => {
    setLoadDialogOpen(false);
    if (recentDetailsRef.current) recentDetailsRef.current.open = false;
    if (id === requestedId) {
      loadedRef.current = null;
      setLoadAttempt((n) => n + 1);
      return;
    }
    router.push(`/builder?id=${id}`);
  }, [requestedId, router]);

  const handleSaveAs = useCallback(async (name: string) => {
    const saved = await persistStrategy("draft", { asNew: true, overrideName: name });
    if (saved) setSaveAsOpen(false);
  }, [persistStrategy]);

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

  const isPublished = strategy.status !== "DRAFT";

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
      <details className="relative">
        <summary
          className="inline-flex h-7 cursor-pointer list-none items-center gap-1 rounded-md border border-border/60 bg-background/40 px-2 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted/50 [&::-webkit-details-marker]:hidden"
          title="Import a strategy package ZIP or export the current strategy package"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Import / Export
          <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
        </summary>
        <div className="absolute right-0 top-full z-[var(--z-popover)] mt-1 flex min-w-44 flex-col gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-xl">
          <button
            type="button"
            onClick={(e) => {
              const details = e.currentTarget.closest("details") as HTMLDetailsElement | null;
              if (details) details.open = false;
              fileInputRef.current?.click();
            }}
            disabled={importing}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {importing ? "Importing..." : "Import ZIP package"}
          </button>
          <button
            type="button"
            onClick={(e) => {
              const details = e.currentTarget.closest("details") as HTMLDetailsElement | null;
              if (details) details.open = false;
              void exportPackage();
            }}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted"
          >
            <Package className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Export strategy package
          </button>
        </div>
      </details>
      <Button
        onClick={() => setKbPanelOpen(!kbPanelOpen)}
        size="sm"
        variant={kbPanelOpen ? "default" : "ghost"}
        className="h-7 px-2 text-xs"
        title="Open the knowledge base panel"
        aria-label="Open knowledge base panel"
      >
        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </>
  );

  return (
    <>
      <AppShell pageContainerClassName="!p-0">
        <div
          data-testid="builder-workspace"
          className="flex h-[calc(100dvh-var(--header-h))] min-w-0 overflow-hidden bg-background"
        >
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div
              data-testid="builder-action-bar"
              className="sticky top-0 z-[var(--z-sticky)] shrink-0 border-b border-border/60 bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-primary/10 px-1.5 text-xs font-semibold text-primary">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Builder
                  </span>
                  <span
                    data-testid="builder-step-indicator"
                    className="inline-flex h-6 shrink-0 items-center rounded-md bg-primary/10 px-2 font-mono text-xs font-semibold text-primary"
                  >
                    {currentStep}/10
                  </span>
                  <h1 className="truncate text-sm font-semibold text-foreground">
                    {wizardSteps[currentStep - 1]?.title ?? "Strategy Builder"}
                  </h1>
                  <HelpTrigger topicId={STEP_HELP_TOPICS[currentStep] ?? "builder-overview"} />
                  <PageInfo
                    label="About this step"
                    description={
                      <>
                        {wizardSteps[currentStep - 1]?.description || wizardSteps[currentStep - 1]?.subtitle}
                        {" "}
                        Save draft stores the current configuration as DRAFT even when steps are incomplete; Finish &amp; Save (step 10) validates all 10 steps before handoff. Leaving with unsaved changes prompts before closing the tab.
                      </>
                    }
                  />
                  <span
                    data-testid="builder-status-pill"
                    title={`Strategy status: ${strategy.status}`}
                    className={
                      isPublished
                        ? "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-market-bullish/40 bg-market-bullish/10 px-1.5 text-xs font-medium text-market-bullish"
                        : "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-1.5 text-xs font-medium text-accent"
                    }
                  >
                    {isPublished ? "Published" : "Draft"}
                  </span>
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
                  <span
                    data-testid="builder-validation-summary"
                    title={
                      allValidation.valid
                        ? "All 10 steps pass validation."
                        : allValidation.errors.slice(0, 8).join("\n")
                    }
                    className={
                      allValidation.valid
                        ? "rounded border border-market-bullish/30 bg-market-bullish/10 px-1.5 py-0.5 text-xs text-market-bullish"
                        : "rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-xs text-accent"
                    }
                  >
                    {allValidation.valid
                      ? "All 10 steps valid"
                      : `${allValidation.errors.length} validation issue${allValidation.errors.length === 1 ? "" : "s"}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".zip"
                    className="hidden"
                    onChange={handleImport}
                  />
                  <Button
                    onClick={handleNewStrategy}
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    title="New Strategy — start a fresh draft"
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    New Strategy
                  </Button>
                  <Button
                    onClick={() => setLoadDialogOpen(true)}
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    title="Load Existing Strategy from the Strategy Bank"
                    aria-label="Load Existing Strategy"
                  >
                    <FolderOpen className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    Load
                  </Button>
                  <Button
                    onClick={() => void handleSave()}
                    disabled={saving}
                    size="sm"
                    variant="default"
                    className="h-7 px-2 text-xs"
                    title="Save the current configuration as a draft (incomplete steps allowed)"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" aria-hidden="true" />
                    ) : (
                      <Save className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                    )}
                    {saving ? "Saving..." : "Save draft"}
                  </Button>
                  <Button
                    onClick={() => setSaveAsOpen(true)}
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    title="Save As / Duplicate — create a new strategy from this configuration"
                    aria-label="Save As / Duplicate Strategy"
                  >
                    <CopyPlus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    Save As
                  </Button>

                  <details ref={recentDetailsRef} className="relative">
                    <summary
                      className="inline-flex h-7 cursor-pointer list-none items-center gap-1 rounded-md border border-border/60 bg-background/40 px-2 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted/50 [&::-webkit-details-marker]:hidden"
                      title="Recent Strategies"
                      aria-label="Recent Strategies"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      Recent
                      <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                    </summary>
                    <div className="absolute right-0 top-full z-[var(--z-popover)] mt-1 flex max-h-72 min-w-56 flex-col gap-0.5 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-xl">
                      {recentStrategies.length === 0 ? (
                        <p className="px-2 py-1.5 text-xs text-muted-foreground">
                          No recent strategies yet. Saved and loaded strategies appear here.
                        </p>
                      ) : (
                        recentStrategies.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleLoadSelect(item.id)}
                            className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted"
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {formatRecentStrategyTime(item.at)}
                            </span>
                          </button>
                        ))
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (recentDetailsRef.current) recentDetailsRef.current.open = false;
                          setLoadDialogOpen(true);
                        }}
                        className="mt-0.5 flex items-center gap-1.5 rounded-md border-t border-border/50 px-2 py-1.5 text-left text-xs text-primary hover:bg-muted"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Browse all saved strategies…
                      </button>
                    </div>
                  </details>

                  {compactTools ? (
                    <details className="relative">
                      <summary className="inline-flex h-7 cursor-pointer list-none items-center gap-1 rounded-md border border-border px-2 text-xs text-foreground hover:bg-muted [&::-webkit-details-marker]:hidden">
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        More
                      </summary>
                      <div className="absolute right-0 top-full z-[var(--z-popover)] mt-1 flex min-w-44 flex-col gap-1 rounded-md border border-border bg-popover p-1 shadow-xl">
                        {renderToolButtons()}
                      </div>
                    </details>
                  ) : (
                    <div className="flex items-center gap-1">{renderToolButtons()}</div>
                  )}
                </div>
              </div>

              <div className="border-t border-border/50 bg-background/40 px-2 py-1">
                <WizardSidebar />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              {loadError && (
                <div className="mb-3 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3" role="alert">
                  <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-destructive">Could not load this strategy</p>
                    <p className="mt-0.5 text-xs text-destructive">{loadError}</p>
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
                  className="mb-2"
                  role="alert"
                >
                  <div className="flex max-h-32 items-start gap-2 overflow-y-auto rounded-lg border border-destructive/30 bg-destructive/10 p-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-destructive">Please fix before continuing</p>
                      <ul className="ml-4 mt-0.5 list-disc space-y-0.5 text-meta text-destructive">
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
                      onAnimationComplete={focusStepRegion}
                      className={`${builderStyles.stepRegion} focus:outline-none`}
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
            </div>

            <div
              data-testid="builder-step-nav"
              className="sticky bottom-0 z-[var(--z-sticky)] flex shrink-0 items-center justify-between gap-2 border-t border-border bg-card/95 px-3 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-card/85"
            >
              <Button
                onClick={prevStep}
                disabled={currentStep === 1 || saving}
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                Previous
              </Button>
              <span className="hidden text-xs text-muted-foreground sm:inline" aria-live="polite">
                Step {currentStep} of 10 · {wizardSteps[currentStep - 1]?.title}
              </span>
              {currentStep === 10 ? (
                <Button
                  onClick={() => void handleFinish()}
                  disabled={saving}
                  size="sm"
                  className="h-7 px-2 text-xs"
                  title={
                    allValidation.valid
                      ? "All 10 steps pass validation"
                      : `${allValidation.errors.length} validation issue(s) must be fixed first`
                  }
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" aria-hidden="true" /> : null}
                  {saving ? "Saving..." : "Finish & Save"}
                  <ChevronRight className="h-3.5 w-3.5 ml-1" aria-hidden="true" />
                </Button>
              ) : (
                <Button onClick={nextStep} disabled={saving} size="sm" className="h-7 px-2 text-xs">
                  Next
                  <ChevronRight className="h-3.5 w-3.5 ml-1" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
          <BuilderContextPanel />
        </div>
      </AppShell>

      {loadDialogOpen ? (
        <LoadStrategyDialog
          open={loadDialogOpen}
          onClose={() => setLoadDialogOpen(false)}
          onSelect={handleLoadSelect}
          currentId={savedStrategyId}
          recent={recentStrategies}
        />
      ) : null}
      {saveAsOpen ? (
        <SaveAsDialog
          open={saveAsOpen}
          defaultName={`${strategy.info.name?.trim() || "Untitled strategy"} (Copy)`}
          busy={saving}
          onClose={() => setSaveAsOpen(false)}
          onConfirm={(name) => void handleSaveAs(name)}
        />
      ) : null}
      <ConfirmDialog
        open={newConfirmOpen}
        onClose={() => setNewConfirmOpen(false)}
        onConfirm={startNewStrategy}
        title="Start a new strategy?"
        message="The current unsaved changes in this draft will be discarded. Saved strategies in the Strategy Bank are not affected."
        confirmLabel="Discard and start new"
        variant="destructive"
      />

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
