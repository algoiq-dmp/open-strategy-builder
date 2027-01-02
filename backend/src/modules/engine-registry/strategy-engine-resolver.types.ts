import {
  EngineCapability,
  EngineConnectivityResult,
  EngineConnectivityStatus,
  EngineId,
  EngineIntegrationStatus,
} from './engine-registry.types';

export type ResolverCapability = EngineCapability | 'unsupported';
export type RequirementStatus = 'SATISFIED' | 'UNSATISFIED' | 'NOT_CHECKED';

export interface StrategyEngineRequirement {
  capability: ResolverCapability;
  label: string;
  mandatory: boolean;
  reasons: string[];
  candidateEngineIds: EngineId[];
  preferenceOrder: EngineId[];
  selectedEngineId: EngineId | null;
  status: RequirementStatus;
  blockingReasons: string[];
}

export interface ResolvedEngineDependency {
  engineId: EngineId;
  engineName: string;
  requirement: 'REQUIRED' | 'OPTIONAL';
  capabilities: EngineCapability[];
  reasons: string[];
  integrationStatus: EngineIntegrationStatus;
  connectivityStatus: EngineConnectivityStatus | 'NOT_CHECKED';
  ready: boolean;
  blockingReasons: string[];
}

export interface StrategyDataValidation {
  engineId: EngineId;
  capability: EngineCapability | 'unsupported';
  ok: boolean;
  code: string | null;
  detail: string;
  checkedAt: string;
}

export interface StrategyEngineDependencyMap {
  strategyId: string;
  strategyName: string;
  strategyVersion: string | null;
  strategyFamily: string | null;
  strategyStatus: string | null;
  configHash: string;
  generatedAt: string;
  liveCheck: boolean;
  readinessEvaluated: boolean;
  includeExecution: boolean;
  requireLiveData: boolean;
  executionTransport: string;
  verdict: 'READY' | 'BLOCKED' | 'CONNECTIVITY_CHECK_REQUIRED';
  deployable: boolean;
  blockingReasons: string[];
  unresolved: Array<{ capability: 'unsupported'; reasons: string[] }>;
  requirements: StrategyEngineRequirement[];
  engines: ResolvedEngineDependency[];
  dataValidation?: StrategyDataValidation[];
}

export interface ResolverOptions {
  includeExecution?: boolean;
  requireLiveData?: boolean;
  env?: NodeJS.ProcessEnv;
  now?: Date;
}

export interface StrategyLike {
  id?: string;
  name?: string;
  version?: string;
  family?: string;
  status?: string;
  marketSelection?: unknown;
  market?: unknown;
  eligibility?: unknown;
  entryRules?: unknown;
  strikeConfig?: unknown;
  strike?: unknown;
  hedgeConfig?: unknown;
  hedge?: unknown;
  positionSizing?: unknown;
  position?: unknown;
  adjustments?: unknown;
  stopLossConfig?: unknown;
  stopLoss?: unknown;
  exitConfig?: unknown;
  exit?: unknown;
  portfolioRules?: unknown;
  portfolio?: unknown;
  journalConfig?: unknown;
  journal?: unknown;
  legRelationship?: unknown;
  widthConfig?: unknown;
  legs?: StrategyLegLike[];
  [key: string]: unknown;
}

export interface StrategyLegLike {
  id?: string;
  legNumber?: number;
  action?: string;
  side?: string;
  strikeMethod?: string;
  strikeDistance?: number;
  expiry?: string;
  quantity?: number;
  lotRatio?: number;
  enabled?: boolean;
  instrumentToken?: string | number | null;
  token?: string | number | null;
  fixedPrice?: number | null;
  delta?: number | null;
  premium?: number | null;
  probability?: number | null;
  expectedMove?: boolean | null;
  aiEnabled?: boolean | null;
  targetCredit?: number | null;
  stopType?: string | null;
  stopValue?: number | null;
  emergencyStop?: number | null;
  trailingStop?: number | null;
  independentStop?: boolean;
  exitType?: string | null;
  exitValue?: number | null;
  exitPercentage?: number | null;
  timeExit?: number | null;
  independentExit?: boolean;
  [key: string]: unknown;
}

export interface ResolverConnectivityMap {
  [engineId: string]: EngineConnectivityResult;
}
