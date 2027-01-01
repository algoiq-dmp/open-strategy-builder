import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  StrategyDocumentation,
  TestCase,
  ChecklistItem,
  TriggerValidation,
  ReleaseCertificate,
  PaperTradingResult,
  GoLiveGate,
  TestStatus,
  CertificationPhase,
  ApprovalRole,
} from "@/data/strategy-factory/certification/types";

interface CertificationState {
  documentation: StrategyDocumentation | null;
  phases: Record<CertificationPhase, { status: "locked" | "in-progress" | "completed"; completedAt?: string }>;
  functionalChecklist: ChecklistItem[];
  triggerMatrix: TriggerValidation[];
  alertChecklist: ChecklistItem[];
  orderMgmtChecklist: ChecklistItem[];
  riskChecklist: ChecklistItem[];
  marketScenarios: TestCase[];
  apiChecklist: ChecklistItem[];
  brokerChecklist: ChecklistItem[];
  uatScenarios: TestCase[];
  paperTrading: PaperTradingResult | null;
  livePilot: { completed: boolean; days: number; notes: string };
  certificate: ReleaseCertificate | null;
  goLiveGate: GoLiveGate;
  currentPhase: CertificationPhase;

  setDocumentation: (doc: StrategyDocumentation) => void;
  updatePhaseStatus: (phase: CertificationPhase, status: "locked" | "in-progress" | "completed") => void;
  updateChecklistItem: (list: string, id: string, status: TestStatus, notes?: string) => void;
  updateTriggerValidation: (triggerName: string, field: keyof TriggerValidation, value: TestStatus) => void;
  updateTestCase: (testId: string, status: TestStatus, actualResult?: string, evidence?: string) => void;
  initializeChecklists: (data: {
    functionalChecklist: ChecklistItem[];
    triggerMatrix: TriggerValidation[];
    alertChecklist: ChecklistItem[];
    orderMgmtChecklist: ChecklistItem[];
    riskChecklist: ChecklistItem[];
    apiChecklist: ChecklistItem[];
    brokerChecklist: ChecklistItem[];
    uatScenarios: TestCase[];
    marketScenarios: TestCase[];
  }) => void;
  setPaperTrading: (result: PaperTradingResult) => void;
  setLivePilot: (data: { completed: boolean; days: number; notes: string }) => void;
  setCertificate: (cert: ReleaseCertificate) => void;
  setApproval: (role: ApprovalRole, approved: boolean, name: string) => void;
  setGoLiveGate: (gate: Partial<GoLiveGate>) => void;
  calculateReadiness: () => number;
  refreshGoLiveGate: () => void;
  getPhaseProgress: (phase: CertificationPhase) => { total: number; passed: number; failed: number; pct: number };
  reset: () => void;
}

const initialPhases: Record<CertificationPhase, { status: "locked" | "in-progress" | "completed"; completedAt?: string }> = {
  documentation: { status: "locked" },
  functional: { status: "locked" },
  triggers: { status: "locked" },
  alerts: { status: "locked" },
  "order-mgmt": { status: "locked" },
  risk: { status: "locked" },
  logic: { status: "locked" },
  api: { status: "locked" },
  broker: { status: "locked" },
  uat: { status: "locked" },
  "paper-trading": { status: "locked" },
  "live-pilot": { status: "locked" },
  production: { status: "locked" },
};

export const TRIGGER_VALIDATION_FIELDS = [
  "conditionMet",
  "triggerFired",
  "orderSent",
  "executionSuccess",
  "retryHandled",
  "duplicatePrevented",
] as const;

export function isTriggerValidationComplete(
  trigger: Pick<TriggerValidation, (typeof TRIGGER_VALIDATION_FIELDS)[number]>,
): boolean {
  return TRIGGER_VALIDATION_FIELDS.every((field) => trigger[field] === "pass");
}

function computeGoLiveGate(state: any): GoLiveGate {
  const goLive = { ...state.goLiveGate };
  goLive.functionalTests.passed = state.functionalChecklist.filter((i: any) => i.status === "pass").length;
  goLive.riskTests.passed = state.riskChecklist.filter((i: any) => i.status === "pass").length;
  goLive.orderMgmt.passed = state.orderMgmtChecklist.filter((i: any) => i.status === "pass").length;
  goLive.triggerValidation.passed = state.triggerMatrix.filter((t: TriggerValidation) =>
    isTriggerValidationComplete(t),
  ).length;
  goLive.alertValidation.passed = state.alertChecklist.filter((i: any) => i.status === "pass").length;
  goLive.uat.passed = state.uatScenarios.filter((i: any) => i.status === "pass").length;
  goLive.paperTrading = state.paperTrading !== null;
  goLive.livePilot = state.livePilot.completed;
  return goLive;
}

export const useCertificationStore = create<CertificationState>()(
  persist(
    (set, get) => ({
      documentation: null,
      phases: { ...initialPhases },
      functionalChecklist: [],
      triggerMatrix: [],
      alertChecklist: [],
      orderMgmtChecklist: [],
      riskChecklist: [],
      marketScenarios: [],
      apiChecklist: [],
      brokerChecklist: [],
      uatScenarios: [],
      paperTrading: null,
      livePilot: { completed: false, days: 0, notes: "" },
      certificate: null,
      goLiveGate: {
        functionalTests: { required: 16, passed: 0 },
        criticalTests: { required: 0, passed: 0 },
        riskTests: { required: 12, passed: 0 },
        orderMgmt: { required: 14, passed: 0 },
        triggerValidation: { required: 23, passed: 0 },
        alertValidation: { required: 17, passed: 0 },
        uat: { required: 100, passed: 0 },
        paperTrading: false,
        livePilot: false,
        riskTeamApproval: false,
        qaApproval: false,
        productOwnerApproval: false,
        complianceApproval: false,
        ctoApproval: false,
      },
      currentPhase: "documentation",

      setDocumentation: (doc) => {
        set({ documentation: doc });
        const phases = { ...get().phases };
        phases.documentation = { status: "completed", completedAt: new Date().toISOString() };
        phases.functional = { status: "in-progress" };
        set({ phases, currentPhase: "functional" });
      },

      updatePhaseStatus: (phase, status) => {
        const phases = { ...get().phases };
        phases[phase] = { status, completedAt: status === "completed" ? new Date().toISOString() : undefined };
        set({ phases });
      },

      updateChecklistItem: (list, id, status, notes) => {
        set((state) => {
          const listMap: Record<string, ChecklistItem[]> = {
            functional: state.functionalChecklist,
            alerts: state.alertChecklist,
            orderMgmt: state.orderMgmtChecklist,
            risk: state.riskChecklist,
            api: state.apiChecklist,
            broker: state.brokerChecklist,
          };
          const items = listMap[list];
          if (!items) return state;
          const updated = items.map((item) =>
            item.id === id ? { ...item, status, notes: notes || item.notes } : item
          );
          return { [list + "Checklist"]: updated } as any;
        });
        get().refreshGoLiveGate();
      },

      updateTriggerValidation: (triggerName, field, value) => {
        set((state) => ({
          triggerMatrix: state.triggerMatrix.map((t) =>
            t.triggerName === triggerName ? { ...t, [field]: value } : t
          ),
        }));
        get().refreshGoLiveGate();
      },

      updateTestCase: (testId, status, actualResult, evidence) => {
        set((state) => ({
          uatScenarios: state.uatScenarios.map((tc) =>
            tc.id === testId ? { ...tc, status, actualResult, evidence } : tc
          ),
          marketScenarios: state.marketScenarios.map((tc) =>
            tc.id === testId ? { ...tc, status, actualResult, evidence } : tc
          ),
        }));
        get().refreshGoLiveGate();
      },

      initializeChecklists: (data) => {
        set((state) => {
          const next = { ...state, ...data };
          return { ...data, goLiveGate: computeGoLiveGate(next) };
        });
      },

      setPaperTrading: (result) => set({ paperTrading: result }),
      setLivePilot: (data) => set({ livePilot: data }),
      setCertificate: (cert) => set({ certificate: cert }),

      setApproval: (role, approved, name) => {
        set((state) => {
          if (!state.certificate) return state;
          const approvals = state.certificate.approvals.map((a) =>
            a.role === role ? { ...a, approved, name, date: new Date().toISOString() } : a
          );
          return { certificate: { ...state.certificate, approvals } };
        });
      },

      setGoLiveGate: (gate) => set((state) => ({ goLiveGate: { ...state.goLiveGate, ...gate } })),

      calculateReadiness: () => {
        // Pure calculation: must not call set() from render paths (BUG-36).
        const state = get();
        const allItems = [
          ...state.functionalChecklist,
          ...state.alertChecklist,
          ...state.orderMgmtChecklist,
          ...state.riskChecklist,
          ...state.apiChecklist,
          ...state.brokerChecklist,
        ];
        const total = allItems.length;
        const passed = allItems.filter((i) => i.status === "pass").length;
        return Math.round((passed / Math.max(total, 1)) * 100);
      },

      refreshGoLiveGate: () => {
        set({ goLiveGate: computeGoLiveGate(get()) });
      },

      getPhaseProgress: (phase) => {
        const state = get();
        const map: Record<string, ChecklistItem[] | TestCase[]> = {
          functional: state.functionalChecklist,
          triggers: state.triggerMatrix.map((t) => {
            const complete = isTriggerValidationComplete(t);
            const failed = TRIGGER_VALIDATION_FIELDS.some((field) => t[field] === "fail" || t[field] === "blocked");
            const status: TestStatus = complete ? "pass" : failed ? "fail" : "pending";
            return {
              id: t.triggerName,
              category: "Triggers",
              label: t.triggerName,
              description: "",
              status,
            };
          }),
          alerts: state.alertChecklist,
          "order-mgmt": state.orderMgmtChecklist,
          risk: state.riskChecklist,
          logic: state.marketScenarios,
          api: state.apiChecklist,
          broker: state.brokerChecklist,
          uat: state.uatScenarios,
          "paper-trading": state.paperTrading ? [{ id: "pt", category: "", label: "", description: "", status: "pass" as TestStatus }] : [],
          "live-pilot": state.livePilot.completed ? [{ id: "lp", category: "", label: "", description: "", status: "pass" as TestStatus }] : [],
          production: state.certificate ? [{ id: "cert", category: "", label: "", description: "", status: "pass" as TestStatus }] : [],
          documentation: state.documentation ? [{ id: "doc", category: "", label: "", description: "", status: "pass" as TestStatus }] : [],
        };
        const items = map[phase] || [];
        const total = items.length;
        const passed = items.filter((i) => i.status === "pass").length;
        const failed = items.filter((i) => i.status === "fail").length;
        return { total, passed, failed, pct: total ? Math.round((passed / total) * 100) : 0 };
      },

      reset: () =>
        set({
          documentation: null,
          phases: { ...initialPhases },
          functionalChecklist: [],
          triggerMatrix: [],
          alertChecklist: [],
          orderMgmtChecklist: [],
          riskChecklist: [],
          marketScenarios: [],
          apiChecklist: [],
          brokerChecklist: [],
          uatScenarios: [],
          paperTrading: null,
          livePilot: { completed: false, days: 0, notes: "" },
          certificate: null,
          goLiveGate: {
            functionalTests: { required: 16, passed: 0 },
            criticalTests: { required: 0, passed: 0 },
            riskTests: { required: 12, passed: 0 },
            orderMgmt: { required: 14, passed: 0 },
            triggerValidation: { required: 23, passed: 0 },
            alertValidation: { required: 17, passed: 0 },
            uat: { required: 100, passed: 0 },
            paperTrading: false,
            livePilot: false,
            riskTeamApproval: false,
            qaApproval: false,
            productOwnerApproval: false,
            complianceApproval: false,
            ctoApproval: false,
          },
          currentPhase: "documentation",
        }),
    }),
    {
      name: "strategy-factory-certification",
      // Sprint 6: avoid SSR/localStorage hydration mismatches on public pages.
      skipHydration: true,
      partialize: (state) => ({
        documentation: state.documentation,
        phases: state.phases,
        functionalChecklist: state.functionalChecklist,
        triggerMatrix: state.triggerMatrix,
        alertChecklist: state.alertChecklist,
        orderMgmtChecklist: state.orderMgmtChecklist,
        riskChecklist: state.riskChecklist,
        marketScenarios: state.marketScenarios,
        apiChecklist: state.apiChecklist,
        brokerChecklist: state.brokerChecklist,
        uatScenarios: state.uatScenarios,
        paperTrading: state.paperTrading,
        livePilot: state.livePilot,
        certificate: state.certificate,
        goLiveGate: state.goLiveGate,
        currentPhase: state.currentPhase,
      }),
    }
  )
);
