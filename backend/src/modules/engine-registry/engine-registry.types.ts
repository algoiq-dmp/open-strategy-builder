/**
 * Engine Registry types — Phase 2 of the multi-engine Strategy Factory plan.
 *
 * The registry stores verified metadata only. Live connectivity is always
 * computed by the connectivity service at request time; it is never persisted
 * as a permanent capability claim.
 */

export type EngineId =
  | 'ganesh'
  | 'surya'
  | 'suchak'
  | 'talkdelta'
  | 'talkoptions'
  | 'greeks'
  | 'aalap'
  | 'kuber-alpha'
  | 'vega'
  | 'kavach'
  | 'lakshmi'
  | 'garuda';

export type EngineCategory =
  | 'MARKET_DATA'
  | 'REFERENCE_DATA'
  | 'ANALYTICS'
  | 'SIGNAL_SOURCE'
  | 'ORCHESTRATION'
  | 'EXECUTION'
  | 'REALTIME_FEED'
  | 'RISK';

export type EngineCapability =
  | 'ohlc'
  | 'instrument-master'
  | 'indicator-calculation'
  | 'portfolio-analytics'
  | 'options-analytics'
  | 'greeks-calculation'
  | 'trading-signals'
  | 'strategy-orchestration'
  | 'order-execution'
  | 'realtime-market-feed'
  | 'risk-monitoring'
  | 'adjustment-rules'
  | 'margin-intelligence'
  | 'tick-distribution';

export type CapabilityEvidence =
  | 'DOCUMENTED_API'
  | 'SOURCE_INSPECTION'
  | 'ROUTE_INVENTORY'
  | 'CONTRACT_ONLY';

export type EngineIntegrationStatus = 'INTEGRATED' | 'PARTIAL' | 'NOT_INTEGRATED';

export interface EngineConnectivityMetadata {
  /** Transport / protocol used to reach the engine. */
  method: string;
  /** Documented base URL (may be localhost in the vendor document). */
  documentedBaseUrl: string | null;
  /** Auth scheme exactly as documented. */
  auth: string;
  /** Environment variables read by Strategy Factory probes. */
  env: string[];
  /** Read-only endpoint used by the probe, when one exists. */
  probeEndpoint: string | null;
  requestSchema: string;
  responseSchema: string;
}

export interface EngineIntegrationMetadata {
  status: EngineIntegrationStatus;
  /** Files inside Strategy Factory that actually reference this engine. */
  codePaths: string[];
  notes: string;
}

export interface EngineDescriptor {
  id: EngineId;
  name: string;
  category: EngineCategory;
  purpose: string;
  capabilities: EngineCapability[];
  capabilityEvidence: CapabilityEvidence;
  supportedOperations: string[];
  apiEndpoints: string[];
  documentation: string[];
  connectivity: EngineConnectivityMetadata;
  inputData: string[];
  outputData: string[];
  instruments: string;
  frequency: string;
  errorCodes: string[];
  timeoutBehavior: string;
  retryMechanism: string;
  version: string;
  dependencies: string[];
  integration: EngineIntegrationMetadata;
}

export type EngineConnectivityStatus =
  | 'READY'
  | 'DEGRADED'
  | 'BLOCKED_CONFIG'
  | 'BLOCKED_AUTH'
  | 'UNREACHABLE'
  | 'NOT_IMPLEMENTED';

export interface ConnectivityCheckStep {
  name: string;
  ok: boolean;
  status?: number | null;
  latencyMs?: number;
  detail: string;
}

export interface EngineConnectivityResult {
  engineId: EngineId;
  engineName: string;
  checkedAt: string;
  status: EngineConnectivityStatus;
  reachable: boolean;
  authenticated: boolean;
  /** True only when the probe actually used Strategy Factory environment configuration. */
  configured: boolean;
  baseUrl: string | null;
  latencyMs: number | null;
  detail: string;
  checks: ConnectivityCheckStep[];
}

export interface EngineRegistryOverview {
  generatedAt: string;
  summary: {
    totalEngines: number;
    integrated: number;
    partial: number;
    notIntegrated: number;
  };
  engines: EngineDescriptor[];
  /**
   * Engines found in the wider Algo IQ estate / AlgoEngines source tree that
   * are not yet registered as executable Strategy Factory dependencies.
   */
  discoveredNotRegistered: Array<{
    name: string;
    source: string;
    status: 'DISCOVERED_SOURCE_ONLY';
  }>;
}
