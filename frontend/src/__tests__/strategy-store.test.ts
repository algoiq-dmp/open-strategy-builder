import { describe, it, expect, beforeEach } from "vitest";
import { useStrategyStore } from "@/stores/strategy-store";

describe("Strategy Store", () => {
  beforeEach(() => {
    useStrategyStore.getState().reset();
  });

  it("should initialize with default values", () => {
    const state = useStrategyStore.getState();
    expect(state.currentStep).toBe(1);
    expect(state.strategy).toBeDefined();
    expect(state.strategy.info.family).toBe("CUSTOM");
    expect(state.validation).toBeNull();
    expect(state.outputs).toBeNull();
  });

  it("should navigate steps within bounds", () => {
    const store = useStrategyStore.getState();
    // Set valid data for step 1 to pass validation
    store.updateStrategyInfo({ name: "Test", description: "Desc", family: "SHORT_STRADDLE", riskProfile: "MEDIUM", objective: "Theta capture" });
    store.nextStep();
    expect(useStrategyStore.getState().currentStep).toBe(2);
    store.goToStep(10);
    expect(useStrategyStore.getState().currentStep).toBe(10);
    store.nextStep();
    expect(useStrategyStore.getState().currentStep).toBe(10);
    store.prevStep();
    expect(useStrategyStore.getState().currentStep).toBe(9);
  });

  it("should update strategy info", () => {
    useStrategyStore.getState().updateStrategyInfo({ name: "Test Strategy", objective: "Theta capture" });
    const info = useStrategyStore.getState().strategy.info;
    expect(info.name).toBe("Test Strategy");
    expect(info.objective).toBe("Theta capture");
  });

  it("should manage legs (add/update/remove)", () => {
    const store = useStrategyStore.getState();
    store.setFamily("SHORT_STRADDLE");
    store.setLegs([
      { id: "1", legNumber: 1, action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, expiry: "WEEKLY", quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true },
      { id: "2", legNumber: 2, action: "SELL", side: "PE", strikeMethod: "ATM", strikeDistance: 0, expiry: "WEEKLY", quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true },
    ]);
    expect(useStrategyStore.getState().strategy.legs.length).toBe(2);

    useStrategyStore.getState().addLeg();
    expect(useStrategyStore.getState().strategy.legs.length).toBe(3);

    useStrategyStore.getState().updateLeg(0, { quantity: 5 });
    expect(useStrategyStore.getState().strategy.legs[0].quantity).toBe(5);

    useStrategyStore.getState().removeLeg(0);
    expect(useStrategyStore.getState().strategy.legs.length).toBe(2);
    expect(useStrategyStore.getState().strategy.legs[0].legNumber).toBe(1);
  });

  it("should set leg relationship and width config", () => {
    useStrategyStore.getState().setLegRelationship({ type: "SYMMETRICAL", enabled: true });
    expect(useStrategyStore.getState().strategy.legRelationship.type).toBe("SYMMETRICAL");

    useStrategyStore.getState().setWidthConfig({ type: "PERCENTAGE", value: 10 });
    expect(useStrategyStore.getState().strategy.widthConfig.value).toBe(10);
  });

  it("should update all module configs independently", () => {
    useStrategyStore.getState().updateMarket({ indices: ["NIFTY"] });
    useStrategyStore.getState().updateStrike({ type: "OTM", offset: 2 });
    useStrategyStore.getState().updateHedge({ type: "WING", distance: 500 });
    useStrategyStore.getState().updatePosition({ unit: "CONTRACTS" as any, value: 5 });
    useStrategyStore.getState().updateStopLoss({ type: "PERCENTAGE" as any, value: 25 });
    useStrategyStore.getState().updateExit({ type: "TARGET_POINTS", value: 100 });
    useStrategyStore.getState().updatePortfolio({ maxDelta: 1000, maxVega: 500 });
    useStrategyStore.getState().updateJournal({ captureEntry: true, captureExit: true });

    const s = useStrategyStore.getState().strategy;
    expect(s.market.indices).toContain("NIFTY");
    expect(s.strike.type).toBe("OTM");
    expect(s.hedge.type).toBe("WING");
    expect(s.position.unit).toBe("CONTRACTS");
    expect(s.stopLoss.type).toBe("PERCENTAGE");
    expect(s.exit.type).toBe("TARGET_POINTS");
    expect(s.portfolio.maxDelta).toBe(1000);
    expect(s.journal.captureEntry).toBe(true);
  });

  it("should load a strategy and clear validation", () => {
    const newStrategy = { ...useStrategyStore.getState().strategy, id: "test-123", info: { ...useStrategyStore.getState().strategy.info, name: "Loaded Strategy" } };
    useStrategyStore.getState().loadStrategy(newStrategy as any);
    expect(useStrategyStore.getState().strategy.info.name).toBe("Loaded Strategy");
    expect(useStrategyStore.getState().savedStrategyId).toBe("test-123");
  });

  it("syncs local strategy id with the server id and tracks saved snapshots (audit residual fixes)", () => {
    const store = useStrategyStore.getState();
    expect(store.strategy.id).not.toBe("server-1");
    store.setSavedId("server-1");
    const state = useStrategyStore.getState();
    expect(state.savedStrategyId).toBe("server-1");
    expect(state.strategy.id).toBe("server-1");

    const snapshot = JSON.stringify(state.strategy);
    state.setSavedSnapshot(snapshot);
    expect(useStrategyStore.getState().savedSnapshot).toBe(snapshot);

    const loaded = { ...state.strategy, id: "server-2", info: { ...state.strategy.info, name: "Loaded" } };
    useStrategyStore.getState().loadStrategy(loaded as any);
    expect(useStrategyStore.getState().savedStrategyId).toBe("server-2");
    expect(useStrategyStore.getState().savedSnapshot).toBe(
      JSON.stringify(useStrategyStore.getState().strategy),
    );
  });

  it("should reset to defaults", () => {
    useStrategyStore.getState().updateStrategyInfo({ name: "Temp" });
    useStrategyStore.getState().reset();
    expect(useStrategyStore.getState().strategy.info.name).toBe("");
    expect(useStrategyStore.getState().validation).toBeNull();
    expect(useStrategyStore.getState().savedStrategyId).toBeNull();
  });

  it("should clear the whole session on reset", () => {
    const store = useStrategyStore.getState();
    store.goToStep(7);
    store.setOutputs({ strategyDocument: "x" } as any);
    store.appendKnowledgeBase("kb block");
    store.setSavedId("saved-1");
    store.setValidationErrors(["bad"]);

    store.reset();

    const state = useStrategyStore.getState();
    expect(state.currentStep).toBe(1);
    expect(state.outputs).toBeNull();
    expect(state.knowledgeBase).toBe("");
    expect(state.savedStrategyId).toBeNull();
    expect(state.validationErrors).toEqual([]);
  });

  it("stores the first riskGovernance payload under strategy.riskGovernance, not at the root", () => {
    expect(useStrategyStore.getState().strategy.riskGovernance).toBeUndefined();
    useStrategyStore.getState().updateRiskGovernance({
      ownerUserId: "u1",
      clientId: "C1",
      standardRiskPercent: 1,
      maximumLoss: 10000,
    } as any);
    const strategy = useStrategyStore.getState().strategy as any;
    expect(strategy.riskGovernance).toMatchObject({
      ownerUserId: "u1",
      clientId: "C1",
      standardRiskPercent: 1,
      maximumLoss: 10000,
    });
    expect(strategy.ownerUserId).toBeUndefined();
    expect(strategy.standardRiskPercent).toBeUndefined();
    expect(strategy.maximumLoss).toBeUndefined();
  });

  it("should purge dangling target ids when a leg is removed", () => {
    const store = useStrategyStore.getState();
    const leg = (id: string, legNumber: number) => ({
      id, legNumber, action: "SELL" as const, side: "CE" as const, strikeMethod: "ATM" as const,
      strikeDistance: 0, expiry: "WEEKLY" as const, quantity: 1, lotRatio: 1,
      hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true,
    });
    store.setLegs([leg("leg-a", 1), leg("leg-b", 2)]);
    store.updateStrike({ targetLegIds: ["leg-a", "leg-b"] });
    store.updateHedge({ targetLegIds: ["leg-a"] });
    store.updateExit({ targetLegIds: ["leg-b"] });
    store.updateAdjustments([{
      id: "adj", name: "Roll", type: "PRICE", enabled: true,
      trigger: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
      conditions: { id: "c", operator: "AND", rules: [], enabled: true, priority: 1 },
      action: "SHIFT_ATM", actionParameters: {}, priority: 1, maxExecutions: 1, coolingPeriod: 0,
      dependencies: [], executionOrder: 1, description: "", target: "SELECTED_LEGS",
      targetLegIds: ["leg-a", "leg-b"],
    }]);

    store.removeLeg(0);

    const s = useStrategyStore.getState().strategy;
    expect(s.strike.targetLegIds).toEqual(["leg-b"]);
    expect(s.hedge.targetLegIds).toEqual([]);
    expect(s.exit.targetLegIds).toEqual(["leg-b"]);
    expect(s.adjustments[0].targetLegIds).toEqual(["leg-b"]);
  });
});
