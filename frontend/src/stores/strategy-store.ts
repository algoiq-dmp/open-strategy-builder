import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  Strategy, StrategyInfo, MarketSelection, MarketEligibilityRule,
  EntryRules, StrikeConfig, HedgeConfig, PositionSizing,
  AdjustmentTemplate, StopLossConfig, ExitConfig, PortfolioRules,
  TradeJournalTemplate, ValidationResult, GeneratedOutput, AuditEntry,
  OptionLeg, StrategyFamily, LegRelationship, WidthConfig, RiskManagementPolicy,
  KavachAdjustmentPlan, RiskGovernanceContract,
} from "@/types";
import { validateStep } from "@/lib/validation";
import { createDefaultRiskPolicy, createDefaultStrategy } from "@/lib/strategy-defaults";
import { createDefaultAdjustmentPlan } from "@/lib/kavach-adjustment";
import { normalizeDomainStrategy } from "@/lib/strategy-mapper";
import { uuid } from "@/lib/utils";

const STRATEGY_STORE_PERSIST_VERSION = 3;

export interface StrategyState {
  currentStep: number;
  strategy: Strategy;
  savedStrategyId: string | null;
  /** JSON snapshot of the last server-saved/loaded strategy for dirty tracking. */
  savedSnapshot: string | null;
  validation: ValidationResult | null;
  validationErrors: string[];
  outputs: GeneratedOutput | null;
  auditLog: AuditEntry[];
  isLoading: boolean;
  knowledgeBase: string;

  setCurrentStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (step: number) => void;

  updateStrategyInfo: (info: Partial<StrategyInfo>) => void;
  setStrategyStatus: (status: Strategy["status"]) => void;
  updateMarket: (market: Partial<MarketSelection>) => void;
  updateEligibility: (rules: MarketEligibilityRule[]) => void;
  updateEntryRules: (rules: Partial<EntryRules>) => void;
  updateStrike: (strike: Partial<StrikeConfig>) => void;
  updateHedge: (hedge: Partial<HedgeConfig>) => void;
  updatePosition: (position: Partial<PositionSizing>) => void;
  updateAdjustments: (adjustments: AdjustmentTemplate[]) => void;
  reorderAdjustments: (fromIndex: number, toIndex: number) => void;
  updateStopLoss: (stopLoss: Partial<StopLossConfig>) => void;
  updateRiskPolicy: (policy: Partial<RiskManagementPolicy>) => void;
  updateRiskGovernance: (governance: Partial<RiskGovernanceContract>) => void;
  setRiskGovernance: (governance: RiskGovernanceContract | undefined) => void;
  updateAdjustmentPlan: (plan: Partial<KavachAdjustmentPlan>) => void;
  updateExit: (exit: Partial<ExitConfig>) => void;
  updatePortfolio: (portfolio: Partial<PortfolioRules>) => void;
  updateJournal: (journal: Partial<TradeJournalTemplate>) => void;

  // New leg methods
  setFamily: (family: StrategyFamily) => void;
  setLegs: (legs: OptionLeg[]) => void;
  updateLeg: (index: number, leg: Partial<OptionLeg>) => void;
  addLeg: () => void;
  removeLeg: (index: number) => void;
  reorderLegs: (fromIndex: number, toIndex: number) => void;
  setLegRelationship: (rel: Partial<LegRelationship>) => void;
  setWidthConfig: (width: Partial<WidthConfig>) => void;

  setValidation: (validation: ValidationResult | null) => void;
  setValidationErrors: (errors: string[]) => void;
  setOutputs: (outputs: GeneratedOutput | null) => void;
  addAuditEntry: (entry: AuditEntry) => void;
  setLoading: (loading: boolean) => void;
  reset: () => void;

  // Save/Load
  loadStrategy: (strategy: Strategy, options?: { markSaved?: boolean }) => void;
  setSavedId: (id: string) => void;
  setSavedSnapshot: (snapshot: string | null) => void;
  appendKnowledgeBase: (entry: string) => void;
  setPackageMetadata: (path: string, version: number) => void;
}

/**
 * Drop target ids that point at legs that no longer exist. Prevents dangling
 * per-leg targeting after a leg is removed or a family re-seeds the legs.
 */
function purgeLegTargets(strategy: Strategy, validLegIds: string[]): Strategy {
  const valid = new Set(validLegIds);
  const keep = (ids: string[] | undefined) => (ids ?? []).filter((id) => valid.has(id));
  const legRelationship = { ...strategy.legRelationship, targetLegIds: keep(strategy.legRelationship.targetLegIds) };
  if (legRelationship.primaryLegId && !valid.has(legRelationship.primaryLegId)) {
    delete legRelationship.primaryLegId;
  }
  const widthConfig = { ...strategy.widthConfig };
  if (widthConfig.referenceLegId && !valid.has(widthConfig.referenceLegId)) {
    delete widthConfig.referenceLegId;
  }
  return {
    ...strategy,
    strike: { ...strategy.strike, targetLegIds: keep(strategy.strike.targetLegIds) },
    hedge: { ...strategy.hedge, targetLegIds: keep(strategy.hedge.targetLegIds) },
    exit: { ...strategy.exit, targetLegIds: keep(strategy.exit.targetLegIds) },
    legRelationship,
    widthConfig,
    adjustments: strategy.adjustments.map((adjustment) => ({
      ...adjustment,
      targetLegIds: keep(adjustment.targetLegIds),
    })),
  };
}

export const useStrategyStore = create<StrategyState>()(
  persist(
    (set, get) => ({
      currentStep: 1,
      strategy: createDefaultStrategy(),
      savedStrategyId: null,
      savedSnapshot: null,
      validation: null,
      validationErrors: [],
      outputs: null,
      auditLog: [],
      isLoading: false,
      knowledgeBase: "",

      setCurrentStep: (step) => set({ currentStep: step }),

      nextStep: () => {
        const { currentStep, strategy } = get();
        const { valid, errors } = validateStep(currentStep, strategy);
        if (!valid) {
          set({ validationErrors: errors });
          return;
        }
        set({ validationErrors: [] });
        if (currentStep < 10) {
          set({ currentStep: currentStep + 1 });
          get().addAuditEntry({
            id: uuid(),
            action: "NAVIGATE", field: "step",
            oldValue: String(currentStep), newValue: String(currentStep + 1),
            timestamp: new Date().toISOString(), userId: "current-user",
          });
        }
      },

      prevStep: () => {
        const { currentStep } = get();
        if (currentStep > 1) {
          set({ validationErrors: [], currentStep: currentStep - 1 });
        }
      },

      goToStep: (step) => {
        if (step >= 1 && step <= 10) set({ currentStep: step, validationErrors: [] });
      },

      updateStrategyInfo: (info) =>
        set((state) => ({ strategy: { ...state.strategy, info: { ...state.strategy.info, ...info }, updatedAt: new Date().toISOString() } })),

      setStrategyStatus: (status) =>
        set((state) => ({ strategy: { ...state.strategy, status, updatedAt: new Date().toISOString() } })),

      updateMarket: (market) =>
        set((state) => ({ strategy: { ...state.strategy, market: { ...state.strategy.market, ...market }, updatedAt: new Date().toISOString() } })),

      updateEligibility: (rules) =>
        set((state) => ({ strategy: { ...state.strategy, eligibility: rules, updatedAt: new Date().toISOString() } })),

      updateEntryRules: (rules) =>
        set((state) => ({ strategy: { ...state.strategy, entryRules: { ...state.strategy.entryRules, ...rules }, updatedAt: new Date().toISOString() } })),

      updateStrike: (strike) =>
        set((state) => ({ strategy: { ...state.strategy, strike: { ...state.strategy.strike, ...strike }, updatedAt: new Date().toISOString() } })),

      updateHedge: (hedge) =>
        set((state) => ({ strategy: { ...state.strategy, hedge: { ...state.strategy.hedge, ...hedge }, updatedAt: new Date().toISOString() } })),

      updatePosition: (position) =>
        set((state) => ({ strategy: { ...state.strategy, position: { ...state.strategy.position, ...position }, updatedAt: new Date().toISOString() } })),

      updateAdjustments: (adjustments) =>
        set((state) => ({ strategy: { ...state.strategy, adjustments, updatedAt: new Date().toISOString() } })),
      reorderAdjustments: (fromIndex, toIndex) =>
        set((state) => {
          const newAdj = [...state.strategy.adjustments];
          const [moved] = newAdj.splice(fromIndex, 1);
          newAdj.splice(toIndex, 0, moved);
          return { strategy: { ...state.strategy, adjustments: newAdj, updatedAt: new Date().toISOString() } };
        }),

      updateStopLoss: (stopLoss) =>
        set((state) => ({ strategy: { ...state.strategy, stopLoss: { ...state.strategy.stopLoss, ...stopLoss }, updatedAt: new Date().toISOString() } })),

      updateRiskPolicy: (policy) =>
        set((state) => {
          const current = state.strategy.riskPolicy ?? createDefaultRiskPolicy();
          const next: RiskManagementPolicy = {
            ...current,
            ...policy,
            stopLoss: policy.stopLoss ? { ...current.stopLoss, ...policy.stopLoss } : current.stopLoss,
            adjustment: policy.adjustment ? { ...current.adjustment, ...policy.adjustment } : current.adjustment,
          };
          return { strategy: { ...state.strategy, riskPolicy: next, updatedAt: new Date().toISOString() } };
        }),

      updateRiskGovernance: (governance) =>
        set((state) => {
          const current = state.strategy.riskGovernance;
          if (!current) {
            return {
              strategy: {
                ...state.strategy,
                riskGovernance: { ...(governance as RiskGovernanceContract) },
                updatedAt: new Date().toISOString(),
              } as Strategy,
            };
          }
          const next: RiskGovernanceContract = {
            ...current,
            ...governance,
            aggregateRisk: governance.aggregateRisk
              ? { ...current.aggregateRisk, ...governance.aggregateRisk }
              : current.aggregateRisk,
            exceptionCeiling: governance.exceptionCeiling
              ? { ...current.exceptionCeiling, ...governance.exceptionCeiling }
              : current.exceptionCeiling,
            policyReference: governance.policyReference
              ? { ...current.policyReference, ...governance.policyReference }
              : current.policyReference,
            lastUpdatedAt: new Date().toISOString(),
          };
          return { strategy: { ...state.strategy, riskGovernance: next, updatedAt: new Date().toISOString() } };
        }),

      setRiskGovernance: (governance) =>
        set((state) => ({
          strategy: { ...state.strategy, riskGovernance: governance, updatedAt: new Date().toISOString() },
        })),

      updateAdjustmentPlan: (plan) =>
        set((state) => {
          const current: KavachAdjustmentPlan = state.strategy.adjustmentPlan ?? createDefaultAdjustmentPlan();
          const next: KavachAdjustmentPlan = {
            ...current,
            ...plan,
            tradingSession: plan.tradingSession
              ? { ...current.tradingSession, ...plan.tradingSession }
              : current.tradingSession,
            monitoring: plan.monitoring
              ? { ...current.monitoring, ...plan.monitoring }
              : current.monitoring,
            stages: plan.stages !== undefined ? plan.stages : current.stages,
          };
          return { strategy: { ...state.strategy, adjustmentPlan: next, updatedAt: new Date().toISOString() } };
        }),

      updateExit: (exit) =>
        set((state) => ({ strategy: { ...state.strategy, exit: { ...state.strategy.exit, ...exit }, updatedAt: new Date().toISOString() } })),

      updatePortfolio: (portfolio) =>
        set((state) => ({ strategy: { ...state.strategy, portfolio: { ...state.strategy.portfolio, ...portfolio }, updatedAt: new Date().toISOString() } })),

      updateJournal: (journal) =>
        set((state) => ({ strategy: { ...state.strategy, journal: { ...state.strategy.journal, ...journal }, updatedAt: new Date().toISOString() } })),

      // Leg methods
      setFamily: (family) =>
        set((state) => ({ strategy: { ...state.strategy, info: { ...state.strategy.info, family }, updatedAt: new Date().toISOString() } })),

      setLegs: (legs) =>
        set((state) => ({
          strategy: {
            ...purgeLegTargets(state.strategy, legs.map((leg) => leg.id)),
            legs,
            updatedAt: new Date().toISOString(),
          },
        })),

      updateLeg: (index, leg) =>
        set((state) => {
          const newLegs = [...state.strategy.legs];
          newLegs[index] = { ...newLegs[index], ...leg };
          return { strategy: { ...state.strategy, legs: newLegs, updatedAt: new Date().toISOString() } };
        }),

      addLeg: () =>
        set((state) => {
          const legNum = state.strategy.legs.length + 1;
          const newLeg: OptionLeg = {
            id: uuid(),
            legNumber: legNum,
            action: "BUY",
            side: "CE",
            strikeMethod: "ATM",
            strikeDistance: 0,
            expiry: "WEEKLY",
            quantity: 1,
            lotRatio: 1,
            hedgeEnabled: false,
            adjustmentAllowed: true,
            independentStop: false,
            independentExit: false,
            enabled: true,
          };
          return { strategy: { ...state.strategy, legs: [...state.strategy.legs, newLeg], updatedAt: new Date().toISOString() } };
        }),

      removeLeg: (index) =>
        set((state) => {
          const legs = state.strategy.legs
            .filter((_, i) => i !== index)
            .map((leg, i) => ({ ...leg, legNumber: i + 1 }));
          const cleaned = purgeLegTargets(state.strategy, legs.map((leg) => leg.id));
          return {
            strategy: {
              ...cleaned,
              legs,
              updatedAt: new Date().toISOString(),
            },
          };
        }),

      reorderLegs: (fromIndex, toIndex) =>
        set((state) => {
          const newLegs = [...state.strategy.legs];
          const [moved] = newLegs.splice(fromIndex, 1);
          newLegs.splice(toIndex, 0, moved);
          return {
            strategy: {
              ...state.strategy,
              legs: newLegs.map((leg, i) => ({ ...leg, legNumber: i + 1 })),
              updatedAt: new Date().toISOString(),
            },
          };
        }),

      setLegRelationship: (rel) =>
        set((state) => ({ strategy: { ...state.strategy, legRelationship: { ...state.strategy.legRelationship, ...rel }, updatedAt: new Date().toISOString() } })),

      setWidthConfig: (width) =>
        set((state) => ({ strategy: { ...state.strategy, widthConfig: { ...state.strategy.widthConfig, ...width }, updatedAt: new Date().toISOString() } })),

      setValidation: (validation) => set({ validation }),
      setValidationErrors: (errors) => set({ validationErrors: errors }),
      setOutputs: (outputs) => set({ outputs }),
      addAuditEntry: (entry) => set((state) => ({ auditLog: [...state.auditLog, entry] })),
      setLoading: (loading) => set({ isLoading: loading }),
      reset: () =>
        set({
          currentStep: 1,
          strategy: createDefaultStrategy(),
          savedStrategyId: null,
          savedSnapshot: null,
          validation: null,
          validationErrors: [],
          outputs: null,
          auditLog: [],
          isLoading: false,
          knowledgeBase: "",
        }),

      // Save/Load
      loadStrategy: (strategy, options) => {
        const imported = Boolean((strategy as unknown as { __importedFromPackage?: boolean })?.__importedFromPackage);
        const normalized = normalizeDomainStrategy(strategy);
        const markSaved = !(options?.markSaved === false || imported);
        set({
          strategy: normalized,
          savedStrategyId: markSaved ? normalized.id || strategy.id || null : null,
          savedSnapshot: markSaved ? JSON.stringify(normalized) : null,
          currentStep: 1,
          validation: null,
          validationErrors: [],
          outputs: null,
          knowledgeBase: "",
        });
      },
      setSavedId: (id) =>
        set((state) => ({
          savedStrategyId: id,
          // Keep the local strategy id aligned with the server id after first
          // create so package/DNA outputs and navigation links never show the
          // transient client UUID.
          strategy:
            state.strategy.id === id ? state.strategy : { ...state.strategy, id },
        })),
      setSavedSnapshot: (snapshot) => set({ savedSnapshot: snapshot }),
      appendKnowledgeBase: (entry) =>
        set((state) => ({ knowledgeBase: state.knowledgeBase + "\n" + entry })),
      setPackageMetadata: (path, version) =>
        set((state) => ({ strategy: { ...state.strategy, packagePath: path, packageVersion: version } })),
    }),
    {
      name: "osf-strategy-store",
      version: STRATEGY_STORE_PERSIST_VERSION,
      migrate: (persistedState) => {
        const state = (persistedState ?? {}) as Partial<StrategyState>;
        return {
          ...state,
          strategy: normalizeDomainStrategy(state.strategy),
          savedStrategyId: typeof state.savedStrategyId === "string" ? state.savedStrategyId : null,
          savedSnapshot: typeof state.savedSnapshot === "string" ? state.savedSnapshot : null,
          currentStep: typeof state.currentStep === "number" ? state.currentStep : 1,
          auditLog: Array.isArray(state.auditLog) ? state.auditLog.slice(-50) : [],
          knowledgeBase: typeof state.knowledgeBase === "string" ? state.knowledgeBase : "",
          validationErrors: [],
        };
      },
      merge: (persistedState, currentState) => {
        const state = (persistedState ?? {}) as Partial<StrategyState>;
        return {
          ...currentState,
          ...state,
          strategy: normalizeDomainStrategy(state.strategy ?? currentState.strategy),
          savedStrategyId: typeof state.savedStrategyId === "string" ? state.savedStrategyId : currentState.savedStrategyId,
          savedSnapshot:
            typeof state.savedSnapshot === "string"
              ? state.savedSnapshot
              : state.savedSnapshot === null
                ? null
                : currentState.savedSnapshot,
          currentStep: typeof state.currentStep === "number" ? state.currentStep : currentState.currentStep,
          auditLog: Array.isArray(state.auditLog) ? state.auditLog.slice(-50) : currentState.auditLog,
          knowledgeBase: typeof state.knowledgeBase === "string" ? state.knowledgeBase : currentState.knowledgeBase,
          validationErrors: [],
        };
      },
      partialize: (state) => ({
        strategy: state.strategy,
        savedStrategyId: state.savedStrategyId,
        savedSnapshot: state.savedSnapshot,
        currentStep: state.currentStep,
        auditLog: state.auditLog.slice(-50),
        knowledgeBase: state.knowledgeBase,
        validationErrors: [],
      }),
    },
  ),
);
