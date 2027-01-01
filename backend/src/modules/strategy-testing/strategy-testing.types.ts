/**
 * Strategy Quality & Safety Testing Framework — shared types.
 *
 * Everything in this module is deterministic and additive: existing strategy
 * authoring, canonical export, validation and Kuber Alpha boundaries are
 * unchanged. The framework executes real rule evaluation and a real order
 * safety state-machine against each strategy's own configuration.
 */

export const TESTING_MODULES = [
  'CONFIGURATION',
  'FUNCTIONAL',
  'SCENARIO',
  'LOOP_PREVENTION',
  'STRESS_REGRESSION',
  'DOCUMENTATION',
] as const;

export type TestingModule = (typeof TESTING_MODULES)[number];

export type TestSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type TestStatus = 'PASS' | 'FAIL' | 'PENDING' | 'SKIPPED';

export type ReleaseStatus = 'BLOCKED' | 'TESTING' | 'PAPER_APPROVED' | 'LIVE_APPROVED';

export type TestScope = 'ALL' | 'CONFIGURATION' | 'FUNCTIONAL' | 'SCENARIO' | 'LOOP_PREVENTION' | 'STRESS_REGRESSION' | 'AFFECTED';

export type TestTrigger =
  | 'INITIAL'
  | 'MANUAL'
  | 'ONE_CLICK_TEST_ALL'
  | 'TEST_ALL_STRATEGIES'
  | 'CHANGE_REGRESSION'
  | 'BUG_FIX_REGRESSION'
  | 'VERSION_CHANGE';

export interface SafetyConfigData {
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
  reentryRule: Record<string, unknown> | null;
  duplicateProtection: boolean;
  maxDataAgeSeconds: number;
  maxOrderFrequencyPerMinute: number;
  circuitBreakerThreshold: number;
  emergencyStopped?: boolean;
  emergencyReason?: string | null;
  emergencyBy?: string | null;
  emergencyAt?: string | Date | null;
  updatedBy?: string | null;
  updatedAt?: string | Date;
}

export interface SafetyCalibrationComponent {
  key: 'protectiveControls' | 'riskBudget' | 'controlStrength' | 'quantityCalibration' | 'orderCapacity';
  label: string;
  weight: number;
  percent: number;
  earned: number;
}

export interface SafetyCalibrationResult {
  score: number;
  points: number;
  breakdown: SafetyCalibrationComponent[];
}

export interface TestCaseResult {
  testCaseId: string;
  module: TestingModule;
  title: string;
  scenario: string;
  severity: TestSeverity;
  status: TestStatus;
  initialState: Record<string, unknown>;
  inputData: Record<string, unknown>;
  expectedBehavior: string;
  actualBehavior: string;
  errorDetails: string | null;
  executionLog: Record<string, unknown>;
  developer: string;
  testedAt: string;
}

export interface ModuleSummary {
  module: TestingModule;
  label: string;
  total: number;
  passed: number;
  failed: number;
  pending: number;
  percentage: number;
}

export interface SafetySuiteResult {
  loopPreventionPassed: boolean;
  duplicateOrderPreventionPassed: boolean;
  repeatedEntryControlled: boolean;
  repeatedExitControlled: boolean;
  reentryControlled: boolean;
  brokerTimeoutReconciled: boolean;
  restartRecoveryPassed: boolean;
  simultaneousSignalsControlled: boolean;
  staleDataBlocked: boolean;
  disconnectedDataBlocked: boolean;
  stoppedStrategyBlocked: boolean;
  disabledStrategyBlocked: boolean;
  positionMismatchBlocked: boolean;
  quantityValidationPassed: boolean;
  maxOrdersEnforced: boolean;
  cooldownEnforced: boolean;
  circuitBreakerPassed: boolean;
  maxLossEnforced: boolean;
  exitDeadlineEnforced: boolean;
  reentryRuleEnforced: boolean;
  details: Record<string, unknown>;
}

export interface HealthComponents {
  functionalCorrectness: number; // weight 20
  executionSafety: number; // weight 25
  scenarioTesting: number; // weight 15
  brokerDataConnectivity: number; // weight 15
  regressionStability: number; // weight 10
  latencyPerformance: number; // weight 10
  documentationCompliance: number; // weight 5
}

export interface HealthScoreResult {
  rawScore: number;
  healthScore: number;
  criticalOverride: boolean;
  breakdown: Array<{
    key: keyof HealthComponents;
    label: string;
    weight: number;
    earned: number;
    percent: number;
  }>;
}

export interface SuiteMetrics {
  executionLatencyMs: { avg: number; p50: number; p95: number; p99: number; max: number; samples: number };
  scenarioCount: number;
  stressTicks: number;
  memoryDeltaMb: number;
  brokerProbeMode: 'CONTROLLED_SIMULATION' | 'LIVE_PROBE';
}

export interface SuiteRunResult {
  testCases: TestCaseResult[];
  moduleSummary: ModuleSummary[];
  counts: { total: number; passed: number; failed: number; pending: number };
  criticalFailures: number;
  highFailures: number;
  safetyResult: SafetySuiteResult;
  metrics: SuiteMetrics;
  health: HealthScoreResult;
  environment: Record<string, unknown>;
  startedAt: string;
  completedAt: string;
}

export interface DailyChecklistItem {
  key: string;
  label: string;
  critical: boolean;
  passed: boolean;
  detail: string;
  errorLog: string | null;
  correctiveAction: string | null;
  responsibleRole: string;
}

export interface DailyChecklistOutcome {
  strategyId: string;
  checkDate: string;
  status: 'PASSED' | 'FAILED';
  passedCount: number;
  totalCount: number;
  criticalFailedCount: number;
  activationAllowed: boolean;
  score: number;
  items: DailyChecklistItem[];
}

export interface DailyCheckProbes {
  strategyConfigLoaded: boolean;
  strategyIdVersionVerified: boolean;
  marketDataConnected: boolean;
  marketDataTimestampMs: number | null;
  marketDataDetail?: string;
  brokerApiConnected: boolean;
  brokerDetail?: string;
  kuberAlphaConnected: boolean;
  kuberAlphaDetail?: string;
  vegaProcessorConnected: boolean;
  vegaDetail?: string;
  /** Explicit error code from the read-only Kuber Alpha Vega boundary probe (fail-closed). */
  vegaProbeErrorCode?: string;
  openPositionsReconciled: boolean;
  pendingOrdersReconciled: boolean;
  previousDayChecked: boolean;
  openPositionsDetail?: string;
  pendingOrdersDetail?: string;
  previousDayDetail?: string;
  quantityLotValidated: boolean;
  riskLimitsLoaded: boolean;
  entryExitConditionsValidated: boolean;
  duplicateProtectionActive: boolean;
  loopPreventionSelfTestPassed: boolean;
  tradingTimeRestrictionsValidated: boolean;
  emergencyStopOperational: boolean;
  logsAndAlertsOperational: boolean;
  unresolvedCriticalBugs: number;
  approvalStatusVerified: boolean;
  approvalDetail?: string;
  nowMs?: number;
}

export interface ReportFacts {
  strategy: Record<string, any>;
  legs: Array<Record<string, any>>;
  safety: SafetyConfigData;
  run: Record<string, any>;
  testCases: TestCaseResult[];
  safetyResult: SafetySuiteResult;
  health: HealthScoreResult;
  metrics: SuiteMetrics;
  bugs: Array<Record<string, any>>;
  approval: Record<string, any> | null;
  dailyCheck: Record<string, any> | null;
  environment: Record<string, unknown>;
  generatedAt: string;
  reportVersion: string;
  versionHistory: Array<Record<string, unknown>>;
  /** Real browser screenshot capture manifest for the report repository. */
  screenshots?: {
    enabled: boolean;
    reason?: string;
    screenshots: Array<{
      name: string;
      fileName: string;
      route: string;
      status: 'CAPTURED' | 'FAILED' | 'SKIPPED';
      bytes?: number;
      sha256?: string;
      width?: number;
      height?: number;
      error?: string;
    }>;
  } | null;
}
