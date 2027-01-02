export type TestStatus = "pass" | "fail" | "warning" | "pending" | "blocked";
export type CertificationPhase = "documentation" | "functional" | "triggers" | "alerts" | "order-mgmt" | "risk" | "logic" | "api" | "broker" | "uat" | "paper-trading" | "live-pilot" | "production";
export type ApprovalRole = "strategy-owner" | "qa-lead" | "risk-team" | "compliance" | "cto" | "product-owner";

export interface TestCase {
  id: string;
  category: string;
  description: string;
  expectedResult: string;
  actualResult?: string;
  status: TestStatus;
  evidence?: string;
  notes?: string;
  severity: "critical" | "high" | "medium" | "low";
}

export interface ChecklistItem {
  id: string;
  category: string;
  label: string;
  description: string;
  status: TestStatus;
  notes?: string;
}

export interface TriggerValidation {
  triggerName: string;
  conditionMet: TestStatus;
  triggerFired: TestStatus;
  orderSent: TestStatus;
  executionSuccess: TestStatus;
  retryHandled: TestStatus;
  duplicatePrevented: TestStatus;
}

export interface StrategyDocumentation {
  strategyName: string;
  version: string;
  buildNumber?: string;
  gitCommitId?: string;
  owner: string;
  businessObjective: string;
  marketType: "Intraday" | "Positional" | "Expiry" | "Monthly" | "Multi";
  instruments: string[];
  entryLogic: string;
  exitLogic: string;
  riskLogic: string;
  hedgingLogic: string;
  capitalAllocation: number;
  expectedROI: number;
  maxDrawdown: number;
  knownLimitations: string;
}

export interface ReleaseCertificate {
  strategyName: string;
  version: string;
  buildNumber: string;
  gitCommitId: string;
  releaseDate: string;
  environment: "development" | "staging" | "production";
  brokerVersion: string;
  apiVersion: string;
  tester: string;
  qaLead: string;
  strategyOwner: string;
  riskApproval: boolean;
  complianceApproval: boolean;
  uatApproval: boolean;
  liveApproval: boolean;
  totalTestCases: number;
  passed: number;
  failed: number;
  blocked: number;
  passPercentage: number;
  codeCoverage: number;
  performanceScore: number;
  riskScore: number;
  readinessScore: number;
  finalRecommendation: "Approved" | "Rejected" | "Conditional";
  approvals: { role: ApprovalRole; name: string; approved: boolean; date?: string; }[];
  digitalSignature: string;
}

export interface PaperTradingResult {
  tradingDays: number;
  bullishDays: number;
  bearishDays: number;
  sidewaysDays: number;
  expiryDays: number;
  highIVDays: number;
  lowIVDays: number;
  winRate: number;
  roi: number;
  drawdown: number;
  sharpeRatio: number;
  maxConsecutiveLosses: number;
  profitFactor: number;
  averageTrade: number;
  slippage: number;
}

export interface GoLiveGate {
  functionalTests: { required: number; passed: number; };
  criticalTests: { required: number; passed: number; };
  riskTests: { required: number; passed: number; };
  orderMgmt: { required: number; passed: number; };
  triggerValidation: { required: number; passed: number; };
  alertValidation: { required: number; passed: number; };
  uat: { required: number; passed: number; };
  paperTrading: boolean;
  livePilot: boolean;
  riskTeamApproval: boolean;
  qaApproval: boolean;
  productOwnerApproval: boolean;
  complianceApproval: boolean;
  ctoApproval: boolean;
}
