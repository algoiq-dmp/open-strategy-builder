import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface StrategyReport {
  strategyName: string;
  version: string;
  generatedAt: string;
  srd: string;
  sdd: string;
  functionalChecklist: string;
  triggerMatrix: string;
  alertChecklist: string;
  orderManagement: string;
  riskManagement: string;
  strategyLogic: string;
  apiTesting: string;
  brokerTesting: string;
  uatReport: string;
  paperTradingReport: string;
  livePilotReport: string;
  certificate: string;
  goLiveApproval: string;
  performanceBenchmark: string;
  postReleaseMonitoring: string;
  rollbackPlan: string;
  parameters: string;
}

interface ReportStoreState {
  reports: Record<string, StrategyReport>;
  saveReport: (name: string, report: StrategyReport) => void;
  deleteReport: (name: string) => void;
  getReport: (name: string) => StrategyReport | null;
}

export const useReportStore = create<ReportStoreState>()(
  persist(
    (set, get) => ({
      reports: {},
      saveReport: (name, report) =>
        set((s) => ({ reports: { ...s.reports, [name]: report } })),
      deleteReport: (name) => {
        const { [name]: _, ...rest } = get().reports;
        set({ reports: rest });
      },
      getReport: (name) => get().reports[name] || null,
    }),
    { name: "strategy-factory-reports", skipHydration: true }
  )
);
