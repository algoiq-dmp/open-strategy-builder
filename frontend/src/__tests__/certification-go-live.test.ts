import { describe, it, expect, beforeEach } from "vitest";
import {
  useCertificationStore,
  isTriggerValidationComplete,
  TRIGGER_VALIDATION_FIELDS,
} from "@/stores/certification/certification-store";
import type { TriggerValidation } from "@/data/strategy-factory/certification/types";

const allPass: TriggerValidation = {
  triggerName: "Price > 25000",
  conditionMet: "pass",
  triggerFired: "pass",
  orderSent: "pass",
  executionSuccess: "pass",
  retryHandled: "pass",
  duplicatePrevented: "pass",
};

describe("Certification trigger validation and go-live gate", () => {
  beforeEach(() => {
    useCertificationStore.getState().reset();
  });

  it("requires all six trigger result fields to pass (ignores triggerName)", () => {
    expect(TRIGGER_VALIDATION_FIELDS).toHaveLength(6);
    expect(isTriggerValidationComplete(allPass)).toBe(true);
    for (const field of TRIGGER_VALIDATION_FIELDS) {
      expect(isTriggerValidationComplete({ ...allPass, [field]: "pending" })).toBe(false);
      expect(isTriggerValidationComplete({ ...allPass, [field]: "fail" })).toBe(false);
    }
  });

  it("reports trigger phase progress and Go-Live trigger gate count", () => {
    const store = useCertificationStore.getState();
    store.initializeChecklists({
      functionalChecklist: [],
      triggerMatrix: [allPass, { ...allPass, triggerName: "Spot", orderSent: "pending" }],
      alertChecklist: [],
      orderMgmtChecklist: [],
      riskChecklist: [],
      apiChecklist: [],
      brokerChecklist: [],
      uatScenarios: [],
      marketScenarios: [],
    });
    const state = useCertificationStore.getState();
    const progress = state.getPhaseProgress("triggers");
    expect(progress).toMatchObject({ total: 2, passed: 1, failed: 0, pct: 50 });
    expect(state.goLiveGate.triggerValidation.passed).toBe(1);
  });

  it("initializes every checklist dataset and reports per-phase progress", () => {
    const store = useCertificationStore.getState();
    store.initializeChecklists({
      functionalChecklist: [
        { id: "f1", category: "FUNC", label: "Functional 1", description: "d", status: "pass" },
        { id: "f2", category: "FUNC", label: "Functional 2", description: "d", status: "fail" },
      ],
      triggerMatrix: [allPass],
      alertChecklist: [{ id: "a1", category: "ALERT", label: "Alert 1", description: "d", status: "pass" }],
      orderMgmtChecklist: [{ id: "o1", category: "OMS", label: "Order 1", description: "d", status: "pending" }],
      riskChecklist: [{ id: "r1", category: "RISK", label: "Risk 1", description: "d", status: "pass" }],
      apiChecklist: [],
      brokerChecklist: [],
      uatScenarios: [],
      marketScenarios: [],
    });
    const state = useCertificationStore.getState();
    expect(state.functionalChecklist).toHaveLength(2);
    expect(state.alertChecklist).toHaveLength(1);
    expect(state.orderMgmtChecklist).toHaveLength(1);
    expect(state.riskChecklist).toHaveLength(1);
    expect(state.getPhaseProgress("functional")).toMatchObject({ total: 2, passed: 1, failed: 1, pct: 50 });
    expect(state.goLiveGate.functionalTests).toMatchObject({ passed: 1 });
    expect(state.goLiveGate.alertValidation).toMatchObject({ passed: 1 });
    expect(state.goLiveGate.triggerValidation).toMatchObject({ passed: 1 });
  });

  it("allows approval sign-off gates to be recorded and reachable", () => {
    useCertificationStore.getState().setGoLiveGate({
      riskTeamApproval: true,
      qaApproval: true,
      productOwnerApproval: true,
      complianceApproval: true,
      ctoApproval: true,
    });
    const gate = useCertificationStore.getState().goLiveGate;
    expect(gate.riskTeamApproval).toBe(true);
    expect(gate.qaApproval).toBe(true);
    expect(gate.productOwnerApproval).toBe(true);
    expect(gate.complianceApproval).toBe(true);
    expect(gate.ctoApproval).toBe(true);
  });
});
