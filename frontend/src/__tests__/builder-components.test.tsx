import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import React from "react";

// Next.js app-router hooks are unavailable when components are rendered standalone.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

// Mock framer-motion - components use motion.div, AnimatePresence
vi.mock("framer-motion", () => {
  const createMotionComponent = (tag: string) => {
    const Comp = ({ children, ...props }: any) => {
      const { animate, initial, exit, transition, variants, whileHover, whileTap, layout, ...rest } = props;
      return React.createElement(tag, rest, children);
    };
    Comp.displayName = `motion.${tag}`;
    return Comp;
  };
  return {
    motion: {
      div: createMotionComponent("div"),
      span: createMotionComponent("span"),
    },
    AnimatePresence: ({ children }: any) => React.createElement(React.Fragment, null, children),
  };
});

// Mock crypto.randomUUID for the store
if (!globalThis.crypto?.randomUUID) {
  Object.defineProperty(globalThis, "crypto", {
    value: {
      randomUUID: () => `test-uuid-${Math.random().toString(36).slice(2, 9)}`,
    },
    writable: true,
    configurable: true,
  });
}

function makeDefaultStrategy() {
  return {
    id: "test-strategy-1",
    info: {
      name: "Test Strategy",
      description: "A test strategy",
      family: "SHORT_STRADDLE" as const,
      version: "1.0.0",
      owner: "Test",
      tags: [],
      riskProfile: "MEDIUM" as const,
      objective: "INCOME",
      notes: "",
    },
    market: {
      indices: ["NIFTY"],
      stocks: [],
      expiry: ["WEEKLY"],
      tradingHours: { start: "09:15", end: "15:30" },
      customSessions: [],
    },
    eligibility: [],
    legs: [
      {
        id: "leg-1", legNumber: 1, action: "SELL" as const, side: "CE" as const,
        strikeMethod: "ATM" as const, strikeDistance: 0, expiry: "WEEKLY" as const,
        quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
      {
        id: "leg-2", legNumber: 2, action: "SELL" as const, side: "PE" as const,
        strikeMethod: "ATM" as const, strikeDistance: 0, expiry: "WEEKLY" as const,
        quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true,
        independentStop: false, independentExit: false, enabled: true,
      },
    ],
    entryRules: { groups: [{ id: "root", operator: "AND" as const, rules: [], enabled: true, priority: 1 }], maxRules: 50 },
    strike: { type: "ATM" as const, offset: 0, dynamicRecalculation: false, target: "ENTIRE_PORTFOLIO" as const, targetLegIds: [], parameters: {} },
    hedge: { type: "NONE" as const, distance: 0, premium: 0, lots: 0, replacement: false, rehedgeRules: [], target: "ENTIRE_PORTFOLIO" as const, targetLegIds: [], parameters: {} },
    position: { unit: "LOTS" as const, value: 1, minLots: 1, maxLots: 100, multiplier: 1, confidenceMultiplier: false, maxPosition: 0 },
    adjustments: [],
    stopLoss: { type: "COMBINED_PREMIUM" as const, enabled: false, value: 0, initialStop: 0, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: { id: "c", operator: "AND" as const, rules: [], enabled: true, priority: 1 }, emergencyStop: 0, parameters: {} },
    exit: { type: "TARGET_POINTS" as const, enabled: false, value: 0, percentage: 100, trailingActivation: 0, trailDistance: 0, partialExit: [], timeExit: 0, target: "ENTIRE_PORTFOLIO" as const, targetLegIds: [], parameters: {} },
    portfolio: { maxMargin: 0, maxCapital: 50000, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: { id: "d", operator: "AND" as const, rules: [], enabled: true, priority: 1 } },
    journal: { captureLegDetails: true, captureMarketSnapshot: true, captureGreeks: true, capturePremium: true, captureStrikes: true, captureEntry: true, captureAdjustments: true, captureExit: true, capturePnL: true, captureExecutionCost: true, captureSlippage: true, captureMargin: true, enableAINotes: true, enableOperatorNotes: true, enableLessonsLearned: true, autoJournalAdjustments: true, autoJournalLegEvents: true, customFields: [] },
    legRelationship: { type: "INDEPENDENT" as const, enabled: false, targetLegIds: [], parameters: {} },
    widthConfig: { type: "FIXED" as const, value: 0, enabled: false },
    status: "DRAFT" as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    tags: [],
  };
}

const defaultStore = {
  currentStep: 1,
  strategy: makeDefaultStrategy(),
  savedStrategyId: null,
  validation: null,
  validationErrors: [] as string[],
  outputs: null as any,
  auditLog: [] as any[],
  isLoading: false,
  knowledgeBase: "",
  setCurrentStep: vi.fn(),
  nextStep: vi.fn(),
  prevStep: vi.fn(),
  goToStep: vi.fn(),
  updateStrategyInfo: vi.fn(),
  updateMarket: vi.fn(),
  updateEligibility: vi.fn(),
  updateEntryRules: vi.fn(),
  updateStrike: vi.fn(),
  updateHedge: vi.fn(),
  updatePosition: vi.fn(),
  updateAdjustments: vi.fn(),
  reorderAdjustments: vi.fn(),
  updateStopLoss: vi.fn(),
  updateRiskPolicy: vi.fn(),
  updateExit: vi.fn(),
  updatePortfolio: vi.fn(),
  updateJournal: vi.fn(),
  setFamily: vi.fn(),
  setLegs: vi.fn(),
  updateLeg: vi.fn(),
  addLeg: vi.fn(),
  removeLeg: vi.fn(),
  reorderLegs: vi.fn(),
  setLegRelationship: vi.fn(),
  setWidthConfig: vi.fn(),
  setValidation: vi.fn(),
  setValidationErrors: vi.fn(),
  setOutputs: vi.fn(),
  addAuditEntry: vi.fn(),
  setLoading: vi.fn(),
  reset: vi.fn(),
  loadStrategy: vi.fn(),
  setSavedId: vi.fn(),
  appendKnowledgeBase: vi.fn(),
  setPackageMetadata: vi.fn(),
};

let storeOverride: Partial<typeof defaultStore> = {};

const mockStoreFn = vi.fn((selector?: (store: typeof defaultStore) => unknown) => {
  const store = { ...defaultStore, ...storeOverride };
  return typeof selector === "function" ? selector(store) : store;
});
(mockStoreFn as any).getState = () => ({ ...defaultStore, ...storeOverride });

vi.mock("@/stores/strategy-store", () => ({
  useStrategyStore: mockStoreFn,
}));

vi.mock("@/services/llm-service", () => ({
  LLMService: {
    suggestStrategy: vi.fn(() => Promise.resolve(null)),
  },
}));

vi.mock("@/lib/strategy-compiler", () => ({
  compileStrategy: vi.fn(() =>
    Promise.resolve({
      success: true,
      errors: [],
      warnings: [],
      metadata: { strategyName: "Test", version: "1.0.0", compiledAt: new Date().toISOString(), packageHash: "abc", source: "package" },
      executionObject: { metadata: { name: "Test", family: "SHORT_STRADDLE" }, dna: { legCount: 2, hash: "abc123" }, steps: [] },
    })
  ),
}));

vi.mock("@/lib/strategy-package/package-generator", () => ({
  strategyPackageGenerator: { generate: vi.fn(() => ({})) },
}));

vi.mock("@/lib/strategy-package/zip-export", () => ({
  downloadStrategyPackage: vi.fn(),
}));

// Master Risk Governance section uses auth context + policy API.
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "test-user", name: "Test User", email: "test@example.com", role: "admin" },
    isAuthenticated: true,
    isLoading: false,
    hasRole: () => true,
    hasAccess: () => true,
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
  }),
}));

vi.mock("@/api/risk-governance", () => ({
  RiskGovernanceApi: {
    getPolicy: vi.fn(() => new Promise(() => {})),
    getStrategy: vi.fn(() => new Promise(() => {})),
  },
}));

// Steps that surface errors now use the shared toast context; tests render
// them standalone, so provide a no-op implementation.
vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return {
    ...actual,
    useToast: () => ({ addToast: vi.fn(), removeToast: vi.fn(), toasts: [] }),
  };
});

vi.mock("@/lib/strategy-families", () => ({
  strategyFamilies: [
    { id: "SHORT_STRADDLE", label: "Short Straddle", description: "Sell ATM CE + PE", icon: "straddle", supported: true, defaultLegs: [{ action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell CE" }, { action: "SELL", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell PE" }] },
    { id: "LONG_STRADDLE", label: "Long Straddle", description: "Buy ATM CE + PE", icon: "long-straddle", supported: true, defaultLegs: [{ action: "BUY", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Buy CE" }, { action: "BUY", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Buy PE" }] },
    { id: "SHORT_STRANGLE", label: "Short Strangle", description: "Sell OTM CE + OTM PE", icon: "strangle", supported: true, defaultLegs: [{ action: "SELL", side: "CE", strikeMethod: "OTM", strikeDistance: 1, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell OTM CE" }, { action: "SELL", side: "PE", strikeMethod: "OTM", strikeDistance: 1, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell OTM PE" }] },
    { id: "IRON_CONDOR", label: "Iron Condor", description: "Sell OTM + wing hedge", icon: "iron-condor", supported: true, defaultLegs: [] },
    { id: "IRON_FLY", label: "Iron Fly", description: "Balanced butterfly variant", icon: "iron-fly", supported: true, defaultLegs: [] },
    { id: "BUTTERFLY", label: "Butterfly", description: "Long-short-long spread", icon: "butterfly", supported: true, defaultLegs: [] },
    { id: "CUSTOM", label: "Custom", description: "Build from scratch", icon: "custom", supported: true, defaultLegs: [] },
  ],
  getDefaultLegsForFamily: vi.fn(() => []),
}));

vi.mock("@/lib/menu-data", () => ({
  wizardSteps: [
    { id: 1, title: "Strategy Family", subtitle: "", icon: "", description: "" },
    { id: 2, title: "Leg Builder", subtitle: "", icon: "", description: "" },
    { id: 3, title: "Entry Rules", subtitle: "", icon: "", description: "" },
    { id: 4, title: "Strike", subtitle: "", icon: "", description: "" },
    { id: 5, title: "Hedge", subtitle: "", icon: "", description: "" },
    { id: 6, title: "Adjustments", subtitle: "", icon: "", description: "" },
    { id: 7, title: "Risk Rules", subtitle: "", icon: "", description: "" },
    { id: 8, title: "Exit", subtitle: "", icon: "", description: "" },
    { id: 9, title: "Trade Journal", subtitle: "", icon: "", description: "" },
    { id: 10, title: "Outputs", subtitle: "", icon: "", description: "" },
  ],
}));

vi.mock("@/lib/strategy-package/generators/knowledge-base", () => ({
  generateKnowledgeBase: vi.fn(() => ({ content: "# KB\n" })),
}));

// ============================================================
// 1. FAMILY STEP
// ============================================================
describe("FamilyStep", () => {
  let FamilyStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/family-step");
    FamilyStep = mod.FamilyStep;
  });

  it("renders strategy family selection buttons", () => {
    render(<FamilyStep />);
    expect(screen.getByText("Strategy Family")).toBeInTheDocument();
    expect(screen.getByText("Short Straddle")).toBeInTheDocument();
    expect(screen.getByText("Iron Condor")).toBeInTheDocument();
    expect(screen.getByText("Custom")).toBeInTheDocument();
    expect(screen.getByText("Continue to Leg Builder")).toBeInTheDocument();
  });

  it("renders strategy detail form fields", () => {
    render(<FamilyStep />);
    expect(screen.getByLabelText("Strategy Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Owner / Desk")).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
  });

  it("shows risk profile buttons", () => {
    render(<FamilyStep />);
    expect(screen.getByText("LOW")).toBeInTheDocument();
    expect(screen.getByText("MEDIUM")).toBeInTheDocument();
    expect(screen.getByText("HIGH")).toBeInTheDocument();
    expect(screen.getByText("EXTREME")).toBeInTheDocument();
  });

  it("renders Market & Eligibility editor and updates market/eligibility (Phase 1)", () => {
    storeOverride = { strategy: { ...makeDefaultStrategy(), eligibility: [] } };
    render(<FamilyStep />);
    expect(screen.getByText("Market & Eligibility")).toBeInTheDocument();
    const nifty = screen.getByRole("button", { name: "NIFTY" });
    expect(nifty).toHaveAttribute("aria-pressed", "true");
    const banknifty = screen.getByRole("button", { name: "BANKNIFTY" });
    fireEvent.click(banknifty);
    expect(defaultStore.updateMarket).toHaveBeenCalledWith(expect.objectContaining({ indices: ["NIFTY", "BANKNIFTY"] }));
    const weekly = screen.getByRole("button", { name: "WEEKLY" });
    expect(weekly).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Add condition/i }));
    expect(defaultStore.updateEligibility).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ condition: "TRENDING", enabled: true, mandatory: false, priority: 1, confidence: 75 }),
    ]));
    storeOverride = {};
  });

  it("renders existing eligibility rules with controls and validates parameters JSON", () => {
    const strategy = makeDefaultStrategy();
    strategy.eligibility = [{
      id: "e1", condition: "IV_EXPANSION", enabled: true, mandatory: true,
      priority: 2, confidence: 70, parameters: { minIv: 14 },
    }] as any;
    storeOverride = { strategy };
    render(<FamilyStep />);
    expect(screen.getByLabelText("Condition 1")).toHaveValue("IV_EXPANSION");
    expect(screen.getByLabelText("Priority")).toHaveValue(2);
    expect(screen.getByLabelText("Confidence %")).toHaveValue(70);
    const params = screen.getByLabelText("Eligibility parameters JSON");
    fireEvent.change(params, { target: { value: '{"minIv": 16}' } });
    expect(defaultStore.updateEligibility).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ id: "e1", parameters: { minIv: 16 } }),
    ]));
    fireEvent.change(params, { target: { value: "{bad json" } });
    expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument();
    storeOverride = {};
  });
});

// ============================================================
// 2. LEG BUILDER STEP
// ============================================================
describe("LegBuilderStep", () => {
  let LegBuilderStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/leg-builder-step");
    LegBuilderStep = mod.LegBuilderStep;
  });

  it("renders with existing legs", () => {
    render(<LegBuilderStep />);
    expect(screen.getByText("Universal Leg Builder")).toBeInTheDocument();
    expect(screen.getByText("Continue to Entry Rules")).toBeInTheDocument();
  });

  it("shows current family name badge", () => {
    render(<LegBuilderStep />);
    expect(screen.getByText(/SHORT STRADDLE/)).toBeInTheDocument();
  });

  it("renders leg relationship section in details element", () => {
    render(<LegBuilderStep />);
    expect(screen.getByText("Leg Relationship & Width Management")).toBeInTheDocument();
    expect(screen.getByText("Relationship Type")).toBeInTheDocument();
  });

  it("renders per-leg advanced settings with strike, stop and exit controls (Phase 2)", () => {
    render(<LegBuilderStep />);
    expect(screen.getAllByText(/Advanced leg settings/).length).toBeGreaterThanOrEqual(1);
    const delta = screen.getByLabelText("Leg 1 delta");
    const premium = screen.getByLabelText("Leg 1 premium");
    const probability = screen.getByLabelText("Leg 1 probability");
    const fixed = screen.getByLabelText("Leg 1 fixed price");
    const targetCredit = screen.getByLabelText("Leg 1 target credit");
    const stopType = screen.getByLabelText("Leg 1 stop type");
    const stopValue = screen.getByLabelText("Leg 1 stop value");
    const emergency = screen.getByLabelText("Leg 1 emergency stop");
    const trailing = screen.getByLabelText("Leg 1 trailing stop");
    const exitType = screen.getByLabelText("Leg 1 exit type");
    const exitValue = screen.getByLabelText("Leg 1 exit value");
    const exitPct = screen.getByLabelText("Leg 1 exit percentage");
    const timeExit = screen.getByLabelText("Leg 1 time exit");

    fireEvent.change(delta, { target: { value: "0.55" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { delta: 0.55 });
    fireEvent.change(premium, { target: { value: "150" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { premium: 150 });
    fireEvent.change(probability, { target: { value: "60" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { probability: 60 });
    fireEvent.change(fixed, { target: { value: "24800" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { fixedPrice: 24800 });
    fireEvent.change(targetCredit, { target: { value: "25" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { targetCredit: 25 });
    fireEvent.change(stopType, { target: { value: "ATR" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { stopType: "ATR" });
    fireEvent.change(stopValue, { target: { value: "20" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { stopValue: 20 });
    fireEvent.change(emergency, { target: { value: "40" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { emergencyStop: 40 });
    fireEvent.change(trailing, { target: { value: "10" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { trailingStop: 10 });
    fireEvent.change(exitType, { target: { value: "TARGET_PERCENT" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { exitType: "TARGET_PERCENT" });
    fireEvent.change(exitValue, { target: { value: "35" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { exitValue: 35 });
    fireEvent.change(exitPct, { target: { value: "35" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { exitPercentage: 35 });
    fireEvent.change(timeExit, { target: { value: "30" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { timeExit: 30 });
  });

  it("offers all per-leg strike methods including DELTA/PREMIUM/PROBABILITY/AI", () => {
    render(<LegBuilderStep />);
    const card = screen.getByLabelText("Leg 1 delta").closest(".border-l-4");
    expect(card).toBeTruthy();
    const selects = Array.from(card!.querySelectorAll("select")) as HTMLSelectElement[];
    const strikeSelect = selects.find((select) => {
      const values = Array.from(select.options).map((o) => o.value);
      return values.includes("ATM") && values.includes("DELTA");
    });
    expect(strikeSelect).toBeTruthy();
    const options = Array.from(strikeSelect!.options).map((o) => o.value);
    expect(options).toEqual(expect.arrayContaining([
      "ATM", "OTM", "ITM", "FIXED_PRICE", "DELTA", "PREMIUM",
      "EXPECTED_MOVE", "PROBABILITY", "AI", "TARGET_CREDIT",
    ]));
  });
});

// ============================================================
// 3. ENTRY RULES STEP
// ============================================================
describe("EntryRulesStep", () => {
  let EntryRulesStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/entry-rules-step");
    EntryRulesStep = mod.EntryRulesStep;
  });

  it("renders entry rule builder header", () => {
    render(<EntryRulesStep />);
    expect(screen.getByText("Entry Rule Builder")).toBeInTheDocument();
    expect(screen.getByText("Continue to Strike Builder")).toBeInTheDocument();
  });

  it("shows category cards", () => {
    render(<EntryRulesStep />);
    expect(screen.getByText("Price")).toBeInTheDocument();
    expect(screen.getByText("Time")).toBeInTheDocument();
    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.getByText("Greeks")).toBeInTheDocument();
    expect(screen.getByText("Indicator")).toBeInTheDocument();
    expect(screen.getByText("Volatility")).toBeInTheDocument();
  });

  it("renders the root rule group", () => {
    render(<EntryRulesStep />);
    expect(screen.getByText("Root Group")).toBeInTheDocument();
  });

  it("advertises only the six deterministic categories and labels legacy unsupported categories (Phase 5)", () => {
    storeOverride = {};
    const first = render(<EntryRulesStep />);
    expect(screen.queryByRole("button", { name: "Add Probability rule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add AI rule" })).not.toBeInTheDocument();
    expect(screen.getByText(/Probability and AI are configured as strike\/leg parameters/)).toBeInTheDocument();
    first.unmount();

    const strategy = makeDefaultStrategy();
    strategy.entryRules = {
      maxRules: 50,
      groups: [{
        id: "root", operator: "AND", enabled: true, priority: 1,
        rules: [{ id: "legacy", category: "PROBABILITY" as any, field: "probability", operator: ">", value: 60, label: "Legacy probability rule" }],
      }],
    } as any;
    storeOverride = { strategy: strategy as any };
    defaultStore.updateEntryRules.mockClear();
    render(<EntryRulesStep />);
    const categorySelect = screen.getByLabelText("Rule category");
    expect(categorySelect).toHaveDisplayValue(/PROBABILITY \(unsupported\)/);
    fireEvent.change(categorySelect, { target: { value: "GREEKS" } });
    expect(defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].rules[0]).toMatchObject({
      category: "GREEKS", field: "delta", operator: ">", value: 0,
    });
    storeOverride = {};
  });

  it("adds a rule for every category card (click works, not just cursor styling)", () => {
    storeOverride = {};
    defaultStore.updateEntryRules.mockClear();
    render(<EntryRulesStep />);
    const categories = [
      ["Price", "PRICE", "price"],
      ["Time", "TIME", "time"],
      ["Premium", "PREMIUM", "option_premium"],
      ["Greeks", "GREEKS", "delta"],
      ["Indicator", "INDICATOR", "rsi"],
      ["Volatility", "VOLATILITY", "iv"],
    ] as const;
    for (const [label, category, field] of categories) {
      fireEvent.click(screen.getByRole("button", { name: `Add ${label} rule` }));
      const payload = defaultStore.updateEntryRules.mock.calls.at(-1)?.[0];
      expect(payload.groups[0].rules[0]).toMatchObject({ category, field });
      expect(payload.groups[0].rules[0].id).toBeTruthy();
    }
    expect(defaultStore.updateEntryRules).toHaveBeenCalledTimes(categories.length);
    const timePayload = defaultStore.updateEntryRules.mock.calls[1][0];
    expect(timePayload.groups[0].rules[0].value).toBe("09:15");
  });

  it("adds and deletes sub groups and exposes AND/OR/NOT plus root operator", () => {
    storeOverride = {};
    defaultStore.updateEntryRules.mockClear();
    render(<EntryRulesStep />);
    const rootOperator = screen.getByLabelText("Root group operator");
    expect(within(rootOperator).getByRole("option", { name: "NOT" })).toBeInTheDocument();
    fireEvent.change(rootOperator, { target: { value: "OR" } });
    expect(defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].operator).toBe("OR");

    fireEvent.click(screen.getByRole("button", { name: "Add sub group" }));
    const added = defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0];
    expect(added.rules).toHaveLength(1);
    expect(added.rules[0]).toMatchObject({ operator: "AND", rules: [] });
  });

  it("renders existing rules, edits category/field/operator/value, and deletes nested groups", () => {
    const strategy = makeDefaultStrategy();
    strategy.entryRules = {
      maxRules: 50,
      groups: [{
        id: "root", operator: "AND", enabled: true, priority: 1,
        rules: [
          { id: "r1", category: "PRICE", field: "price", operator: ">", value: 100, label: "Old" },
          { id: "g1", operator: "OR", enabled: true, priority: 1, rules: [] },
        ],
      }],
    } as any;
    storeOverride = { strategy: strategy as any };
    defaultStore.updateEntryRules.mockClear();
    render(<EntryRulesStep />);
    expect(screen.getByText("Sub Group (OR)")).toBeInTheDocument();
    expect(screen.getByLabelText("Rule value")).toHaveValue("100");

    fireEvent.change(screen.getByLabelText("Rule category"), { target: { value: "GREEKS" } });
    expect(defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].rules[0]).toMatchObject({
      category: "GREEKS", field: "delta", operator: ">", value: 0,
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete sub group" }));
    const afterDelete = defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].rules;
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe("r1");

    fireEvent.click(screen.getByRole("button", { name: "Delete rule" }));
    const afterRuleDelete = defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].rules;
    expect(afterRuleDelete).toHaveLength(1);
    expect(afterRuleDelete[0].id).toBe("g1");
    storeOverride = {};
  });

  it("keeps the rule label in sync when a rule value or field changes (audit fix)", () => {
    const strategy = makeDefaultStrategy();
    strategy.entryRules = {
      maxRules: 50,
      groups: [{
        id: "root", operator: "AND", enabled: true, priority: 1,
        rules: [{ id: "r1", category: "PRICE", field: "price", operator: ">", value: 100, label: "Old label" }],
      }],
    } as any;
    storeOverride = { strategy: strategy as any };
    defaultStore.updateEntryRules.mockClear();
    render(<EntryRulesStep />);
    fireEvent.change(screen.getByLabelText("Rule value"), { target: { value: "120" } });
    const afterValue = defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].rules[0];
    expect(afterValue).toMatchObject({ field: "price", operator: ">", value: "120" });
    expect(afterValue.label).toBe("Current Price > 120");
    fireEvent.change(screen.getByLabelText("Rule field"), { target: { value: "open" } });
    const afterField = defaultStore.updateEntryRules.mock.calls.at(-1)?.[0].groups[0].rules[0];
    expect(afterField).toMatchObject({ field: "open", operator: ">", value: 0 });
    expect(afterField.label).toBe("Open Price > 0");
    storeOverride = {};
  });

  it("enforces maxRules in the UI and disables add controls", () => {
    const strategy = makeDefaultStrategy();
    strategy.entryRules = {
      maxRules: 1,
      groups: [{
        id: "root", operator: "AND", enabled: true, priority: 1,
        rules: [{ id: "r1", category: "PRICE", field: "price", operator: ">", value: 100, label: "One" }],
      }],
    } as any;
    storeOverride = { strategy: strategy as any };
    defaultStore.updateEntryRules.mockClear();
    render(<EntryRulesStep />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Maximum of 1 entry rules reached/);
    expect(screen.getByRole("button", { name: "Add rule" })).toBeDisabled();
    const priceCard = screen.getByRole("button", { name: "Add Price rule" });
    expect(priceCard).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(priceCard);
    expect(defaultStore.updateEntryRules).not.toHaveBeenCalled();
    storeOverride = {};
  });
});

// ============================================================
// 4. STRIKE STEP
// ============================================================
describe("StrikeStep", () => {
  let StrikeStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/strike-step");
    StrikeStep = mod.StrikeStep;
  });

  it("renders strike selection options", () => {
    render(<StrikeStep />);
    expect(screen.getByText("Strike Builder")).toBeInTheDocument();
    expect(screen.getByText("Continue to Hedge Builder")).toBeInTheDocument();
  });

  it("displays strike type options", () => {
    render(<StrikeStep />);
    expect(screen.getByText("At-the-Money")).toBeInTheDocument();
    expect(screen.getByText("Out-of-the-Money")).toBeInTheDocument();
    expect(screen.getByText("Delta Based")).toBeInTheDocument();
  });

  it("renders strike parameters section", () => {
    render(<StrikeStep />);
    expect(screen.getByText("Strike Parameters")).toBeInTheDocument();
    expect(screen.getByText("Dynamic Recalculation")).toBeInTheDocument();
  });

  it("shows per-leg configuration when legs exist", () => {
    render(<StrikeStep />);
    expect(screen.getByText("Per-Leg Strike Configuration")).toBeInTheDocument();
    expect(screen.getByText("Leg #1")).toBeInTheDocument();
    expect(screen.getByText("Leg #2")).toBeInTheDocument();
  });

  it("offers all ten strike methods in the per-leg selector (audit fix)", () => {
    render(<StrikeStep />);
    const select = screen.getByLabelText("Leg 1 strike method");
    const options = within(select).getAllByRole("option").map((option) => (option as HTMLOptionElement).value);
    expect(options).toEqual([
      "ATM", "ITM", "OTM", "DELTA", "PREMIUM", "EXPECTED_MOVE",
      "PROBABILITY", "FIXED_PRICE", "TARGET_CREDIT", "AI",
    ]);
  });

  it("edits per-leg advanced strike fields inline in the strike step (audit residual fix)", () => {
    const strategy = makeDefaultStrategy();
    (strategy.legs[0] as any).strikeMethod = "DELTA";
    (strategy.legs[0] as any).delta = 0.3;
    storeOverride = { strategy };
    defaultStore.updateLeg.mockClear();
    render(<StrikeStep />);
    const deltaInput = screen.getByLabelText("Leg 1 strike delta");
    expect(deltaInput).toHaveValue(0.3);
    fireEvent.change(deltaInput, { target: { value: "0.45" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { delta: 0.45 });
    storeOverride = {};
  });

  it("includes Hedge Legs Only in the leg target selector (audit fix)", () => {
    render(<StrikeStep />);
    expect(screen.getByText("Hedge Legs Only")).toBeInTheDocument();
  });
});

// ============================================================
// 5. HEDGE STEP
// ============================================================
describe("HedgeStep", () => {
  let HedgeStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/hedge-step");
    HedgeStep = mod.HedgeStep;
  });

  it("renders hedge type selection", () => {
    render(<HedgeStep />);
    expect(screen.getByText("Hedge Builder")).toBeInTheDocument();
    expect(screen.getByText("Continue to Adjustment Studio")).toBeInTheDocument();
  });

  it("displays hedge options", () => {
    render(<HedgeStep />);
    expect(screen.getByText("No Hedge")).toBeInTheDocument();
    expect(screen.getByText("Wing Hedge")).toBeInTheDocument();
    expect(screen.getByText("Delta Hedge")).toBeInTheDocument();
  });

  it("renders per-leg hedge toggles", () => {
    render(<HedgeStep />);
    expect(screen.getByText("Per-Leg Hedge Toggle")).toBeInTheDocument();
    expect(screen.getAllByText(/Unhedged/).length).toBeGreaterThanOrEqual(1);
  });
});

// ============================================================
// 6. RISK RULES STEP
// ============================================================
describe("RiskRulesStep", () => {
  let RiskRulesStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/risk-rules-step");
    RiskRulesStep = mod.RiskRulesStep;
  });

  it("renders risk rules header", () => {
    render(<RiskRulesStep />);
    expect(screen.getByText("Risk Rules")).toBeInTheDocument();
    expect(screen.getByText("Continue to Exit Rules")).toBeInTheDocument();
  });

  it("shows stop loss configuration", () => {
    render(<RiskRulesStep />);
    expect(screen.getByText("Stop Loss")).toBeInTheDocument();
    expect(screen.getByText("Enable Stop Loss")).toBeInTheDocument();
    expect(screen.getByText("Stop Value")).toBeInTheDocument();
    expect(screen.getByText("Initial Stop")).toBeInTheDocument();
  });

  it("shows position sizing section", () => {
    render(<RiskRulesStep />);
    expect(screen.getByText("Position Sizing")).toBeInTheDocument();
    expect(screen.getByText("Min Lots")).toBeInTheDocument();
    expect(screen.getByText("Max Lots")).toBeInTheDocument();
  });

  it("offers EMA/SMA/SuperTrend stop-loss types (audit fix)", () => {
    render(<RiskRulesStep />);
    const options = within(screen.getByLabelText("Stop Loss Type"))
      .getAllByRole("option")
      .map((option) => (option as HTMLOptionElement).value);
    expect(options).toEqual(expect.arrayContaining(["EMA", "SMA", "SUPERTREND", "PREMIUM", "VWAP"]));
  });

  it("shows portfolio rules section", () => {
    render(<RiskRulesStep />);
    expect(screen.getByText("Portfolio Rules")).toBeInTheDocument();
    expect(screen.getByText("Max Margin (₹)")).toBeInTheDocument();
    expect(screen.getByText("Max Delta")).toBeInTheDocument();
  });

  it("renders strategy-specific final stop loss and independent adjustment policy (D-U11)", () => {
    render(<RiskRulesStep />);
    expect(screen.getByText("Final Strategy Stop Loss")).toBeInTheDocument();
    expect(screen.getByText("Strategy Adjustment Policy")).toBeInTheDocument();
    expect(screen.getByText("Enable Final Stop Loss")).toBeInTheDocument();
    expect(screen.getByText("Enable Adjustments")).toBeInTheDocument();
    expect(screen.getByText("Adjustment Loss Threshold (INR)")).toBeInTheDocument();
    expect(screen.getByText("Max Adjustment Count")).toBeInTheDocument();
    expect(screen.getByText("Permitted Adjustment Types (comma separated)")).toBeInTheDocument();
  });

  it("updates strategy-specific riskPolicy controls independently (D-U11)", () => {
    storeOverride = {};
    defaultStore.updateRiskPolicy.mockClear();
    render(<RiskRulesStep />);

    fireEvent.click(screen.getByLabelText("Enable Final Stop Loss"));
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      stopLoss: expect.objectContaining({ enabled: true, priority: "FINAL", exitAllPositions: true }),
    });

    fireEvent.change(screen.getByLabelText("Max Loss Amount (INR)"), { target: { value: "20000" } });
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      stopLoss: expect.objectContaining({ maxLossAmount: 20000 }),
    });

    fireEvent.change(screen.getByLabelText("P&L Threshold (INR)"), { target: { value: "-20000" } });
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      stopLoss: expect.objectContaining({ pnlThreshold: -20000 }),
    });

    fireEvent.click(screen.getByLabelText("Enable Adjustments"));
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      adjustment: expect.objectContaining({ enabled: true, postAdjustmentRiskValidation: true }),
    });

    fireEvent.change(screen.getByLabelText("Permitted Adjustment Types (comma separated)"), {
      target: { value: "TIGHTEN_STOP, EXIT_ALL" },
    });
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      adjustment: expect.objectContaining({ permittedAdjustmentTypes: ["TIGHTEN_STOP", "EXIT_ALL"] }),
    });

    fireEvent.change(screen.getByLabelText("Adjustment Loss Threshold (INR)"), { target: { value: "10000" } });
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      adjustment: expect.objectContaining({ adjustmentLossThreshold: 10000 }),
    });

    fireEvent.change(screen.getByLabelText("Max Adjustment Count"), { target: { value: "3" } });
    expect(defaultStore.updateRiskPolicy).toHaveBeenCalledWith({
      adjustment: expect.objectContaining({ maxAdjustmentCount: 3 }),
    });
  });
});

// ============================================================
// 7. EXIT STEP
// ============================================================
describe("ExitStep", () => {
  let ExitStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/exit-step");
    ExitStep = mod.ExitStep;
  });

  it("renders exit builder header", () => {
    render(<ExitStep />);
    expect(screen.getByText("Exit Builder")).toBeInTheDocument();
    expect(screen.getByText("Continue to Trade Journal")).toBeInTheDocument();
  });

  it("displays exit type options", () => {
    render(<ExitStep />);
    expect(screen.getByText("Target Points")).toBeInTheDocument();
    expect(screen.getByText("Target %")).toBeInTheDocument();
    expect(screen.getByText("Premium Based")).toBeInTheDocument();
    expect(screen.getByText("Theta Capture")).toBeInTheDocument();
    expect(screen.getByText("Trailing Exit")).toBeInTheDocument();
  });

  it("renders exit parameters", () => {
    render(<ExitStep />);
    expect(screen.getByText("Exit Parameters")).toBeInTheDocument();
    expect(screen.getByText("Target Value")).toBeInTheDocument();
    expect(screen.getByText("Exit Percentage (%)")).toBeInTheDocument();
    expect(screen.getByText("Time Exit (min)")).toBeInTheDocument();
  });

  it("shows per-leg exit configuration", () => {
    render(<ExitStep />);
    expect(screen.getByText("Per-Leg Exit Configuration")).toBeInTheDocument();
  });

  it("offers all exit types per leg and accepts decimal target values (audit fix)", () => {
    const strategy = makeDefaultStrategy();
    (strategy.legs[0] as any).independentExit = true;
    (strategy.legs[0] as any).exitType = "PARTIAL";
    storeOverride = { strategy };
    defaultStore.updateLeg.mockClear();
    defaultStore.updateExit.mockClear();
    render(<ExitStep />);
    const exitSelect = screen.getByLabelText("Leg 1 exit type");
    const options = within(exitSelect)
      .getAllByRole("option")
      .map((option) => (option as HTMLOptionElement).value);
    expect(options).toEqual(expect.arrayContaining(["THETA_CAPTURE", "IV_CRUSH", "PARTIAL", "AI"]));
    fireEvent.change(exitSelect, { target: { value: "IV_CRUSH" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { exitType: "IV_CRUSH" });

    fireEvent.change(screen.getByLabelText("Target Value"), { target: { value: "12.5" } });
    expect(defaultStore.updateExit).toHaveBeenCalledWith({ value: 12.5 });
    storeOverride = {};
  });

  it("edits per-leg exit percentage and time exit inline (audit residual fix)", () => {
    const strategy = makeDefaultStrategy();
    (strategy.legs[0] as any).independentExit = true;
    (strategy.legs[0] as any).exitType = "TARGET_PERCENT";
    (strategy.legs[0] as any).exitPercentage = 100;
    (strategy.legs[1] as any).independentExit = true;
    (strategy.legs[1] as any).exitType = "TIME";
    storeOverride = { strategy };
    defaultStore.updateLeg.mockClear();
    render(<ExitStep />);
    const pct = screen.getByLabelText("Leg 1 exit percentage");
    fireEvent.change(pct, { target: { value: "35.5" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(0, { exitPercentage: 35.5 });
    const minutes = screen.getByLabelText("Leg 2 time exit minutes");
    fireEvent.change(minutes, { target: { value: "45" } });
    expect(defaultStore.updateLeg).toHaveBeenCalledWith(1, { timeExit: 45 });
    storeOverride = {};
  });
});

// ============================================================
// 8. OUTPUTS STEP
// ============================================================
describe("OutputsStep", () => {
  let OutputsStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/outputs-step");
    OutputsStep = mod.OutputsStep;
  });

  it("renders generate outputs header as heading", () => {
    render(<OutputsStep />);
    const heading = screen.getByRole("heading", { name: "Generate Outputs" });
    expect(heading).toBeInTheDocument();
  });

  it("renders strategy definition package card", () => {
    render(<OutputsStep />);
    expect(screen.getByText("Strategy Definition Package")).toBeInTheDocument();
    expect(screen.getByText("10 outputs will be generated as a single package")).toBeInTheDocument();
  });

  it("renders Generate Outputs and ZIP buttons", () => {
    render(<OutputsStep />);
    const generateBtn = screen.getByRole("button", { name: /Generate Outputs/ });
    expect(generateBtn).toBeInTheDocument();
    expect(screen.getByText("Generate Complete Package (ZIP)")).toBeInTheDocument();
  });

  it("shows output items list", () => {
    render(<OutputsStep />);
    expect(screen.getByText("Strategy Definition Document")).toBeInTheDocument();
    expect(screen.getByText("Developer Logic Document")).toBeInTheDocument();
    expect(screen.getByText("Trade Plan")).toBeInTheDocument();
    expect(screen.getByText("Strategy State Machine")).toBeInTheDocument();
    expect(screen.getByText("Strategy JSON")).toBeInTheDocument();
    expect(screen.getByText("Strategy DNA")).toBeInTheDocument();
    expect(screen.getByText("Configuration Summary")).toBeInTheDocument();
  });

  it("warns and offers regeneration when generated outputs are stale after strategy edits (audit fix)", () => {
    const strategy = makeDefaultStrategy();
    const previous = makeDefaultStrategy();
    previous.info.name = "Old Strategy Name";
    storeOverride = {
      strategy,
      outputs: {
        strategyJSON: previous,
        strategyDocument: "# old",
        developerLogic: "",
        tradePlan: "",
        stateMachine: "",
        flowDiagram: "",
        strategyDNA: {},
        tradeJournalTemplate: "",
        configurationSummary: "",
        developerChecklist: "",
      },
    };
    render(<OutputsStep />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Outputs are out of date/);
    expect(screen.getByRole("button", { name: "Regenerate Outputs" })).toBeInTheDocument();
    storeOverride = {};
  });

  it("renders strategy compiler section when outputs are present", () => {
    storeOverride = {
      outputs: {
        strategyDocument: "# Doc\n",
        developerLogic: "# Logic\n",
        tradePlan: "# Plan\n",
        stateMachine: "# SM\n",
        flowDiagram: "# Flow\n",
        strategyJSON: {},
        strategyDNA: { strategyId: "x", version: 1, signature: "sig", hash: "0x0", components: {} as any, createdAt: "" },
        tradeJournalTemplate: "# Journal\n",
        configurationSummary: "# Config\n",
        developerChecklist: "# Checklist\n",
      },
    };

    render(<OutputsStep />);
    expect(screen.getByText("Strategy Compiler")).toBeInTheDocument();
    expect(screen.getByText("Compile Strategy")).toBeInTheDocument();

    storeOverride = {};
  });
});

// ============================================================
// 9. STRATEGY STORE MOCK VERIFICATION
// ============================================================
describe("AdjustmentsStep", () => {
  let AdjustmentsStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/adjustments-step");
    AdjustmentsStep = mod.AdjustmentsStep;
  });

  it("renders the adjustment reference and template controls", () => {
    render(<AdjustmentsStep />);
    expect(screen.getAllByText(/Adjustment/i).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Add Adjustment/i }));
    expect(defaultStore.updateAdjustments).toHaveBeenCalled();
    const addCalls = defaultStore.updateAdjustments.mock.calls;
    const created = addCalls[addCalls.length - 1]?.[0]?.[0];
    expect(created).toMatchObject({ action: "SHIFT_ATM", actionParameters: {}, dependencies: [], trigger: expect.objectContaining({ operator: "AND", rules: [] }) });
    expect(created.conditions).toEqual(created.trigger);
  });

  it("supports action catalog, custom action, parameters JSON, trigger sync and dependencies (Phase 3)", () => {
    const lastUpdate = () => {
      const calls = defaultStore.updateAdjustments.mock.calls;
      return calls[calls.length - 1]?.[0]?.[0];
    };
    const trigger = { id: "t1", operator: "AND", rules: [], enabled: true, priority: 1 };
    const strategy = makeDefaultStrategy();
    strategy.adjustments = [
      {
        id: "a1", name: "Adjust one", type: "PRICE", enabled: true,
        trigger, conditions: { ...trigger }, action: "SHIFT_ATM", actionParameters: { shiftSteps: 1 },
        priority: 1, maxExecutions: 2, coolingPeriod: 15, dependencies: [], executionOrder: 1,
        description: "", target: "SELECTED_LEGS", targetLegIds: [],
      },
      {
        id: "a2", name: "Adjust two", type: "TIME", enabled: true,
        trigger, conditions: { ...trigger }, action: "CUSTOM_LEGACY", actionParameters: {},
        priority: 2, maxExecutions: 1, coolingPeriod: 5, dependencies: ["a1"], executionOrder: 2,
        description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [],
      },
    ] as any;
    storeOverride = { strategy };
    render(<AdjustmentsStep />);

    const action1 = screen.getByLabelText("Adjustment 1 action");
    expect(action1).toHaveValue("SHIFT_ATM");
    fireEvent.change(action1, { target: { value: "ROLL_LEG" } });
    expect(lastUpdate()).toMatchObject({ action: "ROLL_LEG" });
    expect(lastUpdate()?.conditions).toEqual(trigger);

    fireEvent.change(action1, { target: { value: "__CUSTOM__" } });
    expect(lastUpdate()).toMatchObject({ action: "" });
    // existing custom action renders custom input directly
    expect(screen.getByLabelText("Adjustment 2 custom action")).toHaveValue("CUSTOM_LEGACY");

    const params = screen.getByLabelText("Adjustment 1 action parameters JSON");
    fireEvent.change(params, { target: { value: '{"shiftSteps":2,"direction":"DOWN"}' } });
    expect(lastUpdate()).toMatchObject({ actionParameters: { shiftSteps: 2, direction: "DOWN" } });
    fireEvent.change(params, { target: { value: "{bad" } });
    expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument();

    // Visual RuleGroupEditor is the default trigger editor; advanced JSON is opt-in.
    fireEvent.click(screen.getByLabelText("Adjustment 1 show trigger JSON"));
    const triggerEditor = screen.getByLabelText("Adjustment 1 trigger JSON");
    const nextTrigger = { operator: "OR", rules: [], enabled: true, priority: 2 };
    fireEvent.change(triggerEditor, { target: { value: JSON.stringify(nextTrigger) } });
    const last = lastUpdate();
    expect(last.trigger).toEqual(nextTrigger);
    expect(last.conditions).toEqual(nextTrigger);
    fireEvent.change(triggerEditor, { target: { value: JSON.stringify({ operator: "XOR", rules: [] }) } });
    expect(screen.getByText(/operator must be AND, OR or NOT/)).toBeInTheDocument();

    const depCheckbox = screen.getByLabelText("Adjustment 1 dependency Adjust two");
    expect(depCheckbox).not.toBeChecked();
    fireEvent.click(depCheckbox);
    expect(lastUpdate()?.dependencies).toEqual(["a2"]);
    expect(screen.getByLabelText("Adjustment 2 dependency Adjust one")).toBeChecked();
    storeOverride = {};
  });

  it("uses the visual rule-group editor by default for adjustment triggers (audit residual fix)", () => {
    const lastUpdate = () => {
      const calls = defaultStore.updateAdjustments.mock.calls;
      return calls[calls.length - 1]?.[0]?.[0];
    };
    const trigger = { id: "t1", operator: "AND", rules: [], enabled: true, priority: 1 };
    const strategy = makeDefaultStrategy();
    strategy.adjustments = [
      {
        id: "a1", name: "Adjust one", type: "PRICE", enabled: true,
        trigger, conditions: { ...trigger }, action: "SHIFT_ATM", actionParameters: {},
        priority: 1, maxExecutions: 2, coolingPeriod: 15, dependencies: [], executionOrder: 1,
        description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [],
      },
    ] as any;
    storeOverride = { strategy };
    defaultStore.updateAdjustments.mockClear();
    render(<AdjustmentsStep />);

    const group = screen.getByRole("group", { name: "Adjustment 1 trigger rules" });
    fireEvent.click(within(group).getByLabelText("Add rule"));
    const updated = lastUpdate();
    expect(updated.trigger.rules).toHaveLength(1);
    expect(updated.trigger.rules[0]).toMatchObject({ category: "PRICE", field: "price" });
    expect(updated.conditions).toEqual(updated.trigger);
    storeOverride = {};
  });
});

describe("JournalStep", () => {
  let JournalStep: any;

  beforeAll(async () => {
    const mod = await import("@/components/builder/steps/journal-step");
    JournalStep = mod.JournalStep;
  });

  it("renders journal capture toggles", () => {
    render(<JournalStep />);
    expect(screen.getAllByText(/Journal/i).length).toBeGreaterThan(0);
  });
});

describe("Phase 4 builder extras (strike/hedge/risk/journal)", () => {
  let StrikeStep: any;
  let HedgeStep: any;
  let RiskRulesStep: any;
  let JournalStep: any;

  beforeAll(async () => {
    StrikeStep = (await import("@/components/builder/steps/strike-step")).StrikeStep;
    HedgeStep = (await import("@/components/builder/steps/hedge-step")).HedgeStep;
    RiskRulesStep = (await import("@/components/builder/steps/risk-rules-step")).RiskRulesStep;
    JournalStep = (await import("@/components/builder/steps/journal-step")).JournalStep;
  });

  it("strike: fixed price/target credit options, expected move toggle and parameters JSON", () => {
    defaultStore.updateStrike.mockClear();
    render(<StrikeStep />);
    expect(screen.getAllByText("Fixed Price").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Target Credit").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Strike parameters (JSON object)")).toBeInTheDocument();
    const editor = screen.getByLabelText("Strike parameters JSON");
    fireEvent.change(editor, { target: { value: '{"strikeWindow":2,"fixedPrice":24800}' } });
    expect(defaultStore.updateStrike).toHaveBeenCalledWith({
      parameters: { strikeWindow: 2, fixedPrice: 24800 },
    });
    fireEvent.change(editor, { target: { value: "{bad" } });
    expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument();
    const callsBefore = defaultStore.updateStrike.mock.calls.length;
    fireEvent.change(editor, { target: { value: "[]" } });
    expect(screen.getByText(/Must be a JSON object/)).toBeInTheDocument();
    expect(defaultStore.updateStrike.mock.calls.length).toBe(callsBefore);
  });

  it("hedge: adds/edits/removes re-hedge rule groups and hedge parameters JSON", () => {
    defaultStore.updateHedge.mockClear();
    const first = render(<HedgeStep />);
    expect(screen.getByText(/Re-hedge Rules/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add re-hedge group/i }));
    expect(defaultStore.updateHedge).toHaveBeenCalledWith({
      rehedgeRules: [expect.objectContaining({ operator: "AND", rules: [] })],
    });
    const params = screen.getByLabelText("Hedge parameters JSON");
    fireEvent.change(params, { target: { value: '{"wingWidthPoints":100}' } });
    expect(defaultStore.updateHedge).toHaveBeenCalledWith({ parameters: { wingWidthPoints: 100 } });
    first.unmount();

    defaultStore.updateHedge.mockClear();
    const strategy = makeDefaultStrategy();
    strategy.hedge = {
      ...strategy.hedge,
      rehedgeRules: [{ id: "rh1", operator: "AND", rules: [], enabled: true, priority: 1 }],
    } as any;
    storeOverride = { strategy };
    render(<HedgeStep />);
    expect(screen.getByText("Re-hedge group 1")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Root group operator"), { target: { value: "OR" } });
    expect(defaultStore.updateHedge).toHaveBeenCalledWith({
      rehedgeRules: [expect.objectContaining({ id: "rh1", operator: "OR" })],
    });
    fireEvent.click(screen.getByLabelText("Remove re-hedge group 1"));
    expect(defaultStore.updateHedge).toHaveBeenCalledWith({ rehedgeRules: [] });
    storeOverride = {};
  });

  it("risk: exposes conditional stop/disable rule editors, extra position/portfolio fields and stop JSON", () => {
    defaultStore.updateStopLoss.mockClear();
    defaultStore.updatePosition.mockClear();
    defaultStore.updatePortfolio.mockClear();
    render(<RiskRulesStep />);
    expect(screen.getByText("Conditional stop rules")).toBeInTheDocument();
    expect(screen.getByText("Strategy disable rules")).toBeInTheDocument();
    const roots = screen.getAllByLabelText("Root group operator");
    expect(roots.length).toBe(2);
    const addRuleButtons = screen.getAllByLabelText("Add rule");
    fireEvent.click(addRuleButtons[0]);
    expect(defaultStore.updateStopLoss).toHaveBeenCalledWith({
      conditionalStop: expect.objectContaining({
        rules: expect.arrayContaining([expect.objectContaining({ field: "price" })]),
      }),
    });
    fireEvent.click(addRuleButtons[1]);
    expect(defaultStore.updatePortfolio).toHaveBeenCalledWith({
      strategyDisableRules: expect.objectContaining({
        rules: expect.arrayContaining([expect.objectContaining({ field: "price" })]),
      }),
    });

    const stopJson = screen.getByLabelText("Stop loss parameters JSON");
    fireEvent.change(stopJson, { target: { value: '{"atrPeriod":14}' } });
    expect(defaultStore.updateStopLoss).toHaveBeenCalledWith({ parameters: { atrPeriod: 14 } });

    fireEvent.change(screen.getByLabelText("Quantity multiplier"), { target: { value: "1.5" } });
    expect(defaultStore.updatePosition).toHaveBeenCalledWith({ multiplier: 1.5 });
    fireEvent.change(screen.getByLabelText("Hard max position"), { target: { value: "5" } });
    expect(defaultStore.updatePosition).toHaveBeenCalledWith({ maxPosition: 5 });
    fireEvent.change(screen.getByLabelText("Max capital"), { target: { value: "75000" } });
    expect(defaultStore.updatePortfolio).toHaveBeenCalledWith({ maxCapital: 75000 });
    fireEvent.change(screen.getByLabelText("Max positions"), { target: { value: "2" } });
    expect(defaultStore.updatePortfolio).toHaveBeenCalledWith({ maxPositions: 2 });
  });

  it("journal: leg details/auto leg events toggles and custom journal fields", () => {
    defaultStore.updateJournal.mockClear();
    const strategy = makeDefaultStrategy();
    strategy.journal.customFields = [{ name: "IV percentile", type: "number", required: true }] as any;
    storeOverride = { strategy };
    render(<JournalStep />);
    expect(screen.getByText("Custom Journal Fields")).toBeInTheDocument();
    expect(screen.getByText("Leg Details")).toBeInTheDocument();
    expect(screen.getByText("Auto Journal Leg Events")).toBeInTheDocument();

    const nameInput = screen.getByLabelText("Custom field 1 name");
    expect(nameInput).toHaveValue("IV percentile");
    fireEvent.change(nameInput, { target: { value: "IV rank" } });
    expect(defaultStore.updateJournal).toHaveBeenCalledWith({
      customFields: [{ name: "IV rank", type: "number", required: true }],
    });
    fireEvent.change(screen.getByLabelText("Custom field 1 type"), { target: { value: "string" } });
    expect(defaultStore.updateJournal).toHaveBeenCalledWith({
      customFields: [{ name: "IV percentile", type: "string", required: true }],
    });
    fireEvent.click(screen.getByRole("button", { name: /Add field/i }));
    expect(defaultStore.updateJournal).toHaveBeenCalledWith({
      customFields: expect.arrayContaining([expect.objectContaining({ name: "IV percentile" }), expect.objectContaining({ name: "" })]),
    });
    fireEvent.click(screen.getByLabelText("Remove custom field 1"));
    expect(defaultStore.updateJournal).toHaveBeenCalledWith({ customFields: [] });
    storeOverride = {};
  });
});

describe("Strategy Store Mock", () => {
  it("returns the mock store shape correctly", async () => {
    const { useStrategyStore } = await import("@/stores/strategy-store");
    const store = useStrategyStore();
    expect(store.strategy).toBeDefined();
    expect(store.strategy.info.name).toBe("Test Strategy");
    expect(store.strategy.legs).toHaveLength(2);
    expect(typeof store.nextStep).toBe("function");
    expect(typeof store.prevStep).toBe("function");
    expect(typeof store.updateStrategyInfo).toBe("function");
    expect(typeof store.addLeg).toBe("function");
    expect(typeof store.removeLeg).toBe("function");
    expect(typeof store.updateStopLoss).toBe("function");
    expect(typeof store.updateExit).toBe("function");
  });
});
