export type SVLTestCategory =
  | "entry"
  | "target"
  | "stop-loss"
  | "exit"
  | "partial-exit"
  | "re-entry"
  | "hedge"
  | "trailing-stop"
  | "time-exit"
  | "greeks"
  | "risk"
  | "live-market";

export type Priority = "critical" | "high";

export interface SVLTestCase {
  id: string;
  category: SVLTestCategory;
  module: string;
  title: string;
  description: string;
  expectedBehavior: string[];
  priority: Priority;
  status: "pending" | "pass" | "fail" | "blocked";
  evidence: SVLEvidence;
}

export interface SVLEvidence {
  tickData: boolean;
  decisionLog: boolean;
  triggerLog: boolean;
  orderRequest: boolean;
  orderResponse: boolean;
  brokerAck: boolean;
  exchangeReport: boolean;
  positionSnapshot: boolean;
  pnlReconciliation: boolean;
  screenshot: boolean;
  alertRecord: boolean;
  apiLog: boolean;
  websocketLog: boolean;
  auditTrail: boolean;
}

export interface SVLModule {
  id: SVLTestCategory;
  title: string;
  icon: string;
  description: string;
  testCount: number;
  priority: Priority;
  requiredPassRate: number;
}

export interface SVLLiveReport {
  strategyName: string;
  version: string;
  testId: string;
  scenario: string;
  entryTime: string;
  entryPrice: string;
  target: string;
  stopLoss: string;
  exitTime: string;
  exitReason: string;
  slippage: string;
  latency: string;
  broker: string;
  result: "PASS" | "FAIL" | "WARNING";
}

export interface StrategyDigitalTwin {
  strategyHealthScore: number;
  deviationCount: number;
  slippageRating: "excellent" | "good" | "acceptable" | "poor";
  latencyRating: "excellent" | "good" | "acceptable" | "poor";
  issueClassification: {
    strategyLogic: number;
    brokerApi: number;
    exchange: number;
    infrastructure: number;
  };
  lastSyncTimestamp: string;
}
