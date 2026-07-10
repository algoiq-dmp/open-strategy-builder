import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  Strategy, StrategyInfo, MarketSelection, MarketEligibilityRule,
  EntryRules, StrikeConfig, HedgeConfig, PositionSizing,
  AdjustmentTemplate, StopLossConfig, ExitConfig, PortfolioRules,
  TradeJournalTemplate, ValidationResult, GeneratedOutput, AuditEntry,
  OptionLeg, StrategyFamily, LegRelationship, WidthConfig,
} from "@/types";

interface StrategyState {
  currentStep: number;
  strategy: Strategy;
  savedStrategyId: string | null;
  validation: ValidationResult | null;
  outputs: GeneratedOutput | null;
  auditLog: AuditEntry[];
  isLoading: boolean;

  setCurrentStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (step: number) => void;

  updateStrategyInfo: (info: Partial<StrategyInfo>) => void;
  updateMarket: (market: Partial<MarketSelection>) => void;
  updateEligibility: (rules: MarketEligibilityRule[]) => void;
  updateEntryRules: (rules: Partial<EntryRules>) => void;
  updateStrike: (strike: Partial<StrikeConfig>) => void;
  updateHedge: (hedge: Partial<HedgeConfig>) => void;
  updatePosition: (position: Partial<PositionSizing>) => void;
  updateAdjustments: (adjustments: AdjustmentTemplate[]) => void;
  updateStopLoss: (stopLoss: Partial<StopLossConfig>) => void;
  updateExit: (exit: Partial<ExitConfig>) => void;
  updatePortfolio: (portfolio: Partial<PortfolioRules>) => void;
  updateJournal: (journal: Partial<TradeJournalTemplate>) => void;

  // New leg methods
  setFamily: (family: StrategyFamily) => void;
  setLegs: (legs: OptionLeg[]) => void;
  updateLeg: (index: number, leg: Partial<OptionLeg>) => void;
  addLeg: () => void;
  removeLeg: (index: number) => void;
  setLegRelationship: (rel: Partial<LegRelationship>) => void;
  setWidthConfig: (width: Partial<WidthConfig>) => void;

  setValidation: (validation: ValidationResult | null) => void;
  setOutputs: (outputs: GeneratedOutput | null) => void;
  addAuditEntry: (entry: AuditEntry) => void;
  setLoading: (loading: boolean) => void;
  reset: () => void;

  // Save/Load
  loadStrategy: (strategy: Strategy) => void;
  setSavedId: (id: string) => void;
}

const defaultStrategy: Strategy = {
  id: crypto.randomUUID?.(),
  info: {
    name: "", description: "", family: "CUSTOM", version: "1.0.0",
    owner: "", tags: [], riskProfile: "MEDIUM", objective: "", notes: "",
  },
  market: {
    indices: [], stocks: [], expiry: ["WEEKLY"],
    tradingHours: { start: "09:15", end: "15:30" }, customSessions: [],
  },
  eligibility: [],
  legs: [],
  entryRules: { groups: [], maxRules: 50 },
  strike: { type: "ATM", offset: 0, dynamicRecalculation: false, parameters: {} },
  hedge: { type: "NONE", distance: 0, premium: 0, lots: 0, replacement: false, rehedgeRules: [{ id: "root", operator: "AND", rules: [], enabled: true, priority: 1 }], parameters: {} },
  position: { unit: "LOTS", value: 1, minLots: 1, maxLots: 100, multiplier: 1, confidenceMultiplier: false, maxPosition: 0 },
  adjustments: [],
  stopLoss: { type: "COMBINED_PREMIUM", enabled: false, value: 0, initialStop: 0, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: { id: "conditional", operator: "AND", rules: [], enabled: true, priority: 1 }, emergencyStop: 0, parameters: {} },
  exit: { type: "TARGET_POINTS", enabled: false, value: 0, percentage: 100, trailingActivation: 0, trailDistance: 0, partialExit: [], timeExit: 0, parameters: {} },
  portfolio: { maxMargin: 0, maxCapital: 0, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: { id: "disable-rules", operator: "AND", rules: [], enabled: true, priority: 1 } },
  journal: { captureLegDetails: true, captureMarketSnapshot: true, captureGreeks: true, capturePremium: true, captureStrikes: true, captureEntry: true, captureAdjustments: true, captureExit: true, capturePnL: true, captureExecutionCost: true, captureSlippage: true, captureMargin: true, enableAINotes: true, enableOperatorNotes: true, enableLessonsLearned: true, autoJournalAdjustments: true, autoJournalLegEvents: true, customFields: [] },
  legRelationship: { type: "INDEPENDENT", enabled: false, targetLegIds: [], parameters: {} },
  widthConfig: { type: "FIXED", value: 0, enabled: false },
  status: "DRAFT",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  version: 1,
  tags: [],
};

export const useStrategyStore = create<StrategyState>()(
  persist(
    (set, get) => ({
      currentStep: 1,
      strategy: { ...defaultStrategy },
      savedStrategyId: null,
      validation: null,
      outputs: null,
      auditLog: [],
      isLoading: false,

      setCurrentStep: (step) => set({ currentStep: step }),

      nextStep: () => {
        const { currentStep } = get();
        if (currentStep < 10) {
          set({ currentStep: currentStep + 1 });
          get().addAuditEntry({
            id: crypto.randomUUID?.(),
            action: "NAVIGATE", field: "step",
            oldValue: String(currentStep), newValue: String(currentStep + 1),
            timestamp: new Date().toISOString(), userId: "current-user",
          });
        }
      },

      prevStep: () => {
        const { currentStep } = get();
        if (currentStep > 1) set({ currentStep: currentStep - 1 });
      },

      goToStep: (step) => {
        if (step >= 1 && step <= 10) set({ currentStep: step });
      },

      updateStrategyInfo: (info) =>
        set((state) => ({ strategy: { ...state.strategy, info: { ...state.strategy.info, ...info }, updatedAt: new Date().toISOString() } })),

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

      updateStopLoss: (stopLoss) =>
        set((state) => ({ strategy: { ...state.strategy, stopLoss: { ...state.strategy.stopLoss, ...stopLoss }, updatedAt: new Date().toISOString() } })),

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
        set((state) => ({ strategy: { ...state.strategy, legs, updatedAt: new Date().toISOString() } })),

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
            id: `leg-${Date.now()}`,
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
        set((state) => ({
          strategy: {
            ...state.strategy,
            legs: state.strategy.legs.filter((_, i) => i !== index).map((leg, i) => ({ ...leg, legNumber: i + 1 })),
            updatedAt: new Date().toISOString(),
          },
        })),

      setLegRelationship: (rel) =>
        set((state) => ({ strategy: { ...state.strategy, legRelationship: { ...state.strategy.legRelationship, ...rel }, updatedAt: new Date().toISOString() } })),

      setWidthConfig: (width) =>
        set((state) => ({ strategy: { ...state.strategy, widthConfig: { ...state.strategy.widthConfig, ...width }, updatedAt: new Date().toISOString() } })),

      setValidation: (validation) => set({ validation }),
      setOutputs: (outputs) => set({ outputs }),
      addAuditEntry: (entry) => set((state) => ({ auditLog: [...state.auditLog, entry] })),
      setLoading: (loading) => set({ isLoading: loading }),
      reset: () => set({ strategy: { ...defaultStrategy }, savedStrategyId: null, validation: null, outputs: null, auditLog: [] }),

      // Save/Load
      loadStrategy: (strategy) =>
        set({ strategy, savedStrategyId: strategy.id || null, currentStep: 1, validation: null, outputs: null }),
      setSavedId: (id) => set({ savedStrategyId: id }),
    }),
    {
      name: "osf-strategy-store",
      partialize: (state) => ({
        strategy: state.strategy,
        savedStrategyId: state.savedStrategyId,
        currentStep: state.currentStep,
        auditLog: state.auditLog.slice(-50),
      }),
    },
  ),
);
