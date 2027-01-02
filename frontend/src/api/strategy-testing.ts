import { apiGet, apiPatch, apiPost, apiPut, resolveApiBase } from "./client";
import { parseContentDispositionFilename } from "@/lib/download-filename";
import type { BuilderReadinessBand, BuilderReadinessResult } from "@/lib/strategy-builder-readiness";

export type ReleaseStatus = "BLOCKED" | "TESTING" | "PAPER_APPROVED" | "LIVE_APPROVED";

export interface SafetyConfigRow {
  strategyId?: string;
  maxOpenPositions: number;
  maxEntries: number;
  maxOrdersPerDay: number;
  maxQuantity: number;
  maxLossAmount: number;
  maxRetries: number;
  cooldownSeconds: number;
  entryWindowStart: string;
  entryWindowEnd: string;
  exitDeadline: string;
  reentryRule?: Record<string, unknown> | null;
  duplicateProtection: boolean;
  maxDataAgeSeconds: number;
  maxOrderFrequencyPerMinute: number;
  circuitBreakerThreshold: number;
  emergencyStopped?: boolean;
  emergencyReason?: string | null;
  emergencyBy?: string | null;
  emergencyAt?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface TestingCounts {
  total: number;
  passed: number;
  failed: number;
  pending: number;
  criticalFailures?: number;
}

export interface ModuleSummaryRow {
  module: string;
  label: string;
  total: number;
  passed: number;
  failed: number;
  pending: number;
  percentage: number;
}

export interface TestCaseRow {
  id?: string;
  testCaseId: string;
  module: string;
  title: string;
  scenario: string;
  severity: string;
  status: string;
  initialState?: unknown;
  inputData?: unknown;
  expectedBehavior: string;
  actualBehavior: string;
  errorDetails?: string | null;
  executionLog?: Record<string, unknown> | null;
  developer?: string;
  testedAt?: string;
}

export interface TestReportRow {
  id: string;
  strategyId: string;
  runId: string;
  format: string;
  version: number;
  reportVersion: string;
  fileName: string;
  path: string;
  sha256: string;
  sizeBytes: number;
  generatedAt: string;
  immutable: boolean;
}

export interface BugRow {
  id: string;
  strategyId: string;
  testCaseId?: string | null;
  title: string;
  description?: string | null;
  severity: string;
  status: string;
  resolutionNotes?: string | null;
  foundInRunId?: string | null;
  resolvedInRunId?: string | null;
  createdBy?: string | null;
  resolvedBy?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface DailyCheckItemRow {
  key: string;
  label: string;
  critical: boolean;
  passed: boolean;
  detail: string;
  errorLog: string | null;
  correctiveAction: string | null;
  responsibleRole: string;
}

export interface DailyCheckRow {
  id?: string;
  strategyId?: string;
  checkDate: string;
  status: string;
  passedCount: number;
  totalCount: number;
  criticalFailedCount: number;
  activationAllowed: boolean;
  score: number;
  items: DailyCheckItemRow[];
  executedBy?: string;
  createdAt?: string;
}

export interface ApprovalRow {
  id: string;
  strategyId: string;
  strategyVersion: string;
  configHash: string;
  runId?: string | null;
  releaseStatus: ReleaseStatus;
  developerSignoffBy?: string | null;
  developerSignoffAt?: string | null;
  qaApprovedBy?: string | null;
  qaApprovedAt?: string | null;
  paperTradingVerifiedAt?: string | null;
  paperTradingVerifiedBy?: string | null;
  releaseApprovedBy?: string | null;
  releaseApprovedAt?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
  strategyName?: string | null;
}

export interface RunSummaryRow {
  id: string;
  strategyVersion: string;
  trigger: string;
  scope: string;
  releaseStatus: ReleaseStatus;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  pendingTests: number;
  criticalFailures: number;
  healthScore: number;
  startedAt: string;
  completedAt?: string | null;
  configHash: string;
  rawHealthScore?: number;
  highFailures?: number;
  criticalSafetyOverride?: boolean;
  moduleSummary?: ModuleSummaryRow[];
  safetyResult?: Record<string, unknown> | null;
  metrics?: Record<string, unknown> | null;
}

export interface SafetyCalibrationSummary {
  score: number;
  points: number;
  breakdown: Array<{
    key: string;
    label: string;
    weight: number;
    percent: number;
    earned: number;
  }>;
}

export interface StrategyOverviewRow {
  strategyId: string;
  name: string;
  family?: string | null;
  version: string;
  strategyStatus?: string | null;
  folder: string;
  healthScore: number;
  runHealthScore?: number;
  rawHealthScore: number;
  criticalSafetyOverride: boolean;
  /** Critical override from the latest test run itself (vs. display override from daily/BLOCKED). */
  runCriticalSafetyOverride?: boolean;
  releaseStatus: ReleaseStatus;
  latestRunId?: string | null;
  latestRunAt?: string | null;
  latestScope?: string | null;
  latestConfigHashMatches: boolean;
  counts: TestingCounts;
  modules: ModuleSummaryRow[];
  safetyResult?: Record<string, unknown> | null;
  safetyCalibration?: SafetyCalibrationSummary | null;
  /** Phase 3 server-side config-only Builder readiness (runtime trade evidence unavailable server-side). */
  builderReadiness?: BuilderReadinessResult | null;
  loopPreventionPassed: boolean;
  dailyCheck?: { id: string; checkDate: string; status: string; passedCount: number; totalCount: number; activationAllowed: boolean; criticalFailedCount: number } | null;
  openBugs: number;
  openCriticalBugs: number;
  emergencyStopped: boolean;
  latestReports: TestReportRow[];
  blockers: string[];
  /** Current-config-hash approval row (developer/QA/paper/live timestamps and actors). */
  approval?: ApprovalRow | null;
}

export interface BuilderReadinessOverviewSummary {
  average: number;
  min: number;
  max: number;
  byBand: Record<BuilderReadinessBand, number>;
  kavachAverage: number;
  adjustmentAverage: number;
  runtimeEvidenceUnavailable: number;
  runtimeEvidenceNote: string;
}

export interface TestingOverview {
  generatedAt: string;
  builderReadinessSummary?: BuilderReadinessOverviewSummary | null;
  totals: {
    strategies: number;
    tested: number;
    blocked: number;
    testing: number;
    paperApproved: number;
    liveApproved: number;
    failedStrategies: number;
    openBugs: number;
    openCriticalBugs: number;
    emergencyStopped: number;
    notTested: number;
    averageHealth: number;
  };
  strategies: StrategyOverviewRow[];
  failedStrategies: StrategyOverviewRow[];
  loopDetection: Array<{
    strategyId: string;
    name: string;
    releaseStatus: ReleaseStatus;
    loopPreventionPassed: boolean;
    abnormalSignals: string[];
    details: Record<string, unknown>;
  }>;
  bugs: BugRow[];
  recentReports: Array<TestReportRow & { strategyName?: string | null }>;
  approvals: ApprovalRow[];
  masterControl: {
    failedStrategies: Array<Record<string, unknown>>;
    loopAnomalies: Array<Record<string, unknown>>;
    openBugs: BugRow[];
    reports: TestReportRow[];
    approvals: ApprovalRow[];
  };
}

export interface StrategyTestingDashboard {
  strategy: {
    id: string;
    name: string;
    family?: string | null;
    version: string;
    status: string;
    description?: string | null;
    objective?: string | null;
    riskProfile?: string | null;
    updatedAt: string;
    legsCount: number;
    enabledLegs: number;
    folder: string;
  };
  configHash: string;
  safetyConfig: SafetyConfigRow;
  latestConfigHashMatches: boolean;
  releaseStatus: ReleaseStatus;
  currentHealthScore: number;
  currentHealthOverride: boolean;
  eligibility: { status: ReleaseStatus; blockers: string[] };
  latestRun: (RunSummaryRow & {
    health?: { rawScore: number; healthScore: number; criticalOverride: boolean; breakdown: Array<{ key: string; label: string; weight: number; earned: number; percent: number }> };
    testCases?: TestCaseRow[];
    moduleSummary?: ModuleSummaryRow[];
    safetyResult?: Record<string, unknown> | null;
    metrics?: Record<string, unknown> | null;
    environment?: Record<string, unknown> | null;
    completedAt?: string | null;
    rawHealthScore?: number;
    criticalSafetyOverride?: boolean;
  }) | null;
  previousRun?: RunSummaryRow | null;
  runs: RunSummaryRow[];
  dailyCheck: DailyCheckRow | null;
  dailyChecks: DailyCheckRow[];
  bugs: BugRow[];
  openBugs: BugRow[];
  approvals: ApprovalRow[];
  approval: ApprovalRow | null;
  approvalHistory: ApprovalRow[];
  reports: TestReportRow[];
  versionHistory: Array<Record<string, unknown>>;
}

export interface TestRunResult {
  summary: {
    runId: string;
    releaseStatus: ReleaseStatus;
    totalTests: number;
    passedTests: number;
    failedTests: number;
    pendingTests: number;
    criticalFailures: number;
    highFailures: number;
    healthScore: number;
    rawHealthScore: number;
    criticalOverride: boolean;
    blockers: string[];
    reports: Array<{ id: string; format: string; version: number; fileName: string }>;
  };
  testCases?: TestCaseRow[];
  health?: Record<string, unknown>;
  safetyResult?: Record<string, unknown>;
  moduleSummary?: ModuleSummaryRow[];
  metrics?: Record<string, unknown>;
}

const BASE = "/strategy-testing";

export const StrategyTestingService = {
  overview: () => apiGet<TestingOverview>(`${BASE}/overview`, { timeout: 15000 }),
  dashboard: (strategyId: string) => apiGet<StrategyTestingDashboard>(`${BASE}/strategies/${strategyId}`, { timeout: 15000 }),
  updateSafetyConfig: (strategyId: string, payload: Partial<SafetyConfigRow>) =>
    apiPut<{ safetyConfig: SafetyConfigRow; regressionRun?: unknown }>(`${BASE}/strategies/${strategyId}/safety-config`, payload, { timeout: 30000 }),
  testAll: (strategyId: string) => apiPost<TestRunResult>(`${BASE}/strategies/${strategyId}/test-all`, {}, { timeout: 120000 }),
  runRegression: (strategyId: string) => apiPost<TestRunResult>(`${BASE}/strategies/${strategyId}/regression`, {}, { timeout: 120000 }),
  testAllStrategies: (payload: { strategyIds?: string[]; concurrency?: number } = {}) =>
    apiPost<{ total: number; succeeded: number; failed: number; concurrency: number; results: Array<{ strategyId: string; ok: boolean; summary?: TestRunResult["summary"]; error?: string }> }>(`${BASE}/test-all`, payload, { timeout: 180000 }),
  morningCheck: (strategyId: string) => apiPost<DailyCheckRow>(`${BASE}/strategies/${strategyId}/morning-check`, {}, { timeout: 30000 }),
  morningChecks: (payload: { strategyIds?: string[] } = {}) =>
    apiPost<{ total: number; passed: number; failed: number; results: Array<{ strategyId: string; ok: boolean; check?: DailyCheckRow; error?: string }> }>(`${BASE}/morning-checks`, payload, { timeout: 120000 }),
  morningCheckHistory: (strategyId: string, date?: string) =>
    apiGet<DailyCheckRow[]>(`${BASE}/strategies/${strategyId}/morning-checks${date ? `?date=${encodeURIComponent(date)}` : ""}`, { timeout: 15000 }),
  runDetail: (runId: string) => apiGet<Record<string, unknown>>(`${BASE}/runs/${runId}`, { timeout: 15000 }),
  reports: (strategyId: string) => apiGet<TestReportRow[]>(`${BASE}/strategies/${strategyId}/reports`, { timeout: 15000 }),
  regenerateReports: (strategyId: string) => apiPost<{ runId: string; reports: TestReportRow[] }>(`${BASE}/strategies/${strategyId}/reports`, {}, { timeout: 30000 }),
  bugs: (strategyId: string, status?: string) => apiGet<BugRow[]>(`${BASE}/strategies/${strategyId}/bugs${status ? `?status=${encodeURIComponent(status)}` : ""}`, { timeout: 15000 }),
  createBug: (strategyId: string, payload: { title: string; description?: string; severity?: string; testCaseId?: string }) =>
    apiPost<BugRow>(`${BASE}/strategies/${strategyId}/bugs`, payload, { timeout: 15000 }),
  resolveBug: (bugId: string, resolutionNotes?: string) =>
    apiPatch<{ bug: BugRow; verificationRun?: TestRunResult["summary"] }>(`${BASE}/bugs/${bugId}/resolve`, { resolutionNotes }, { timeout: 120000 }),
  approvalAction: (strategyId: string, action: string, notes?: string) =>
    apiPost<{ approval: ApprovalRow; releaseStatus: ReleaseStatus; blockers?: string[] }>(`${BASE}/strategies/${strategyId}/approval`, { action, notes }, { timeout: 30000 }),
  emergencyStop: (strategyId: string, reason?: string) =>
    apiPost<{ strategyId: string; emergencyStopped: boolean; releaseStatus: ReleaseStatus; at: string }>(`${BASE}/strategies/${strategyId}/emergency-stop`, { reason }, { timeout: 15000 }),
  emergencyReset: (strategyId: string) =>
    apiPost<{ strategyId: string; emergencyStopped: boolean }>(`${BASE}/strategies/${strategyId}/emergency-reset`, {}, { timeout: 15000 }),
  emergencyStopAll: (payload: { strategyIds?: string[]; reason?: string } = {}) =>
    apiPost<{ stopped: number; requested: number; results: Array<Record<string, unknown>> }>(`${BASE}/master-control/emergency-stop`, payload, { timeout: 60000 }),
  downloadReport: async (reportId: string, fallbackName = "Strategy_Test_Report"): Promise<{ blob: Blob; fileName: string }> => {
    const res = await fetch(`${resolveApiBase()}${BASE}/reports/${reportId}/download`, { credentials: "include" });
    if (!res.ok) {
      let message = `Download failed (${res.status})`;
      try {
        const body = await res.json();
        message = body?.message || message;
      } catch {
        // ignore non-JSON error body
      }
      throw new Error(message);
    }
    const disposition = res.headers.get("Content-Disposition") || res.headers.get("content-disposition") || "";
    return { blob: await res.blob(), fileName: parseContentDispositionFilename(disposition, fallbackName) };
  },
};
