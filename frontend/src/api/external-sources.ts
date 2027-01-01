import { apiDelete, apiGet, apiPatch, apiPost } from "./client";

/**
 * Typed client for external-source CONFIGURATION (connections, catalog,
 * mappings) and rule templates. Runtime signals/instances were retired in Stage 2.
 *
 * The shapes here mirror the backend responses exactly; nothing is renamed in
 * the UI layer, so a contract change fails at the boundary rather than
 * silently rendering an empty cell.
 */

export type ExternalAuthType =
  | "API_KEY"
  | "JWT_LOGIN"
  | "OAUTH2_CLIENT_CREDENTIALS"
  | "BASIC"
  | "HMAC_WEBHOOK"
  | "NONE";

export type SourceStatus =
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "AUTH_FAILED"
  | "ERROR"
  | "DISABLED";

export type CreationMode = "EXTERNAL_SOURCE" | "MANUAL" | "AI_ASSISTED";

export type TemplateStatus =
  | "DRAFT"
  | "CONFIGURATION_PENDING"
  | "VALIDATION_PENDING"
  | "APPROVAL_PENDING"
  | "APPROVED"
  | "ACTIVE"
  | "PAUSED"
  | "DISABLED"
  | "ARCHIVED";

export type ProviderProfile = "GENERIC" | "AALAP";

export interface ProviderSettings {
  timeoutMs?: number;
  retryAttempts?: number;
  retryBackoffMs?: number;
  authTokenPath?: string;
  authHeader?: string;
  apiKeyHeader?: string;
  catalogComplete?: boolean;
  allowedExternalStrategyIds?: string[];
  /** Built-in connector profile. `AALAP` selects the documented Aalap connector. */
  providerProfile?: ProviderProfile;
  /** Sprint 4 — non-secret Route A binding stored on the source (secrets stay in the vault). */
  routeA?: {
    enabled?: boolean;
    sourceId?: string;
    sourceType?: string;
    ownerSubLogin?: string;
    strategyAllowlist?: string[];
    paperTestSource?: boolean;
    pollingEnabled?: boolean;
    executionDefaults?: Record<string, string>;
  };
  /** Options for the Aalap connector (providerProfile `AALAP` only). */
  aalap?: {
    bypassHeader?: string;
    userAgent?: string;
    signalDate?: string;
    pollClosedCalls?: boolean;
  };
  endpoints?: {
    auth?: { method?: "GET" | "POST"; path: string; itemsPath?: string };
    test?: { method?: "GET" | "POST"; path: string; itemsPath?: string };
    listStrategies?: { method?: "GET" | "POST"; path: string; itemsPath?: string };
    listSignals?: { method?: "GET" | "POST"; path: string; itemsPath?: string };
  };
  catalogMapping?: Record<string, string>;
  signalMapping?: Record<string, string>;
  webhook?: {
    mode?: "HMAC" | "SHARED_SECRET";
    secretHeader?: string;
    signatureHeader?: string;
    timestampHeader?: string;
    toleranceSeconds?: number;
    requireSignature?: boolean;
  };
}

export interface ExternalSource {
  id: string;
  name: string;
  provider: string;
  apiBaseUrl: string;
  authType: ExternalAuthType;
  clientId: string | null;
  username: string | null;
  settings: ProviderSettings;
  status: SourceStatus;
  isEnabled: boolean;
  lastSuccessAt: string | null;
  lastSyncAt: string | null;
  lastErrorAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  credential: {
    configured: boolean;
    keyVersion: number | null;
    rotatedAt: string | null;
    rotationDue: boolean | null;
  };
  catalogSize?: number;
  mappedStrategies?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSourceInput {
  name: string;
  provider: string;
  apiBaseUrl: string;
  authType: ExternalAuthType;
  credentials?: Record<string, string>;
  clientId?: string;
  username?: string;
  settings?: ProviderSettings;
  isEnabled?: boolean;
}

export interface UpdateSourceInput {
  name?: string;
  provider?: string;
  apiBaseUrl?: string;
  authType?: ExternalAuthType;
  clientId?: string | null;
  username?: string | null;
  settings?: ProviderSettings;
  isEnabled?: boolean;
}

export interface TestConnectionResult {
  ok: boolean;
  message: string;
  code?: string;
  statusCode?: number;
  latencyMs?: number;
  checkedAt: string;
  source: ExternalSource;
}

export interface SyncCatalogResult {
  sourceId: string;
  created: number;
  updated: number;
  retired: number;
  complete: boolean;
  strategies: Array<{ externalStrategyId: string; name: string; isTradable: boolean }>;
  syncedAt: string;
}

export interface CatalogEntry {
  id: string;
  externalStrategyId: string;
  name: string;
  description: string | null;
  strategyType: string | null;
  legStructure: unknown;
  providerStatus: string | null;
  isTradable: boolean;
  providerUpdatedAt: string | null;
  lastSyncedAt: string;
  firstSeenAt: string;
  ruleTemplateId: string | null;
  isMapped: boolean;
}

export interface RiskConfig {
  overallStopLoss?: number;
  overallTarget?: number;
  legStopLoss?: number;
  legTarget?: number;
  trailingStopLoss?: number;
  quantityMultiplier?: number;
  capitalAllocation?: number;
  maxDailyLoss?: number;
  maxOpenPositions?: number;
  maxCapital?: number;
  maxLots?: number;
  maxQuantityPerLeg?: number;
  allowedInstruments?: string[];
  instanceIdPrefix?: string;
  /** Sprint 30/32 — template execution defaults applied only when provider omits them. */
  executionPolicy?: {
    defaultOrderType?: "MARKET" | "LIMIT";
    stopLoss?: number;
    target?: number;
    transport?: "VEGA_TALKSTRATEGY" | "KUBER_ALPHA";
  };
  reEntryRules?: unknown;
  exitRules?: unknown;
  timeBasedExit?: unknown;
  squareOffRules?: unknown;
  [key: string]: unknown;
}

export interface RuleTemplate {
  id: string;
  templateCode: string;
  name: string;
  description: string | null;
  creationMode: CreationMode;
  sourceId: string | null;
  externalStrategyId: string | null;
  baseStrategyId: string | null;
  baseStrategyVersion: string | null;
  status: TemplateStatus;
  configVersion: number;
  riskConfig: RiskConfig;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  source?: { id: string; name: string; provider: string } | null;
  mappings?: Array<{
    id: string;
    sourceId: string;
    externalStrategyId: string;
    isActive: boolean;
  }>;
  validation?: { ok: boolean; errors: string[] };
  versions?: TemplateVersion[];
}

export interface TemplateVersion {
  id: string;
  version: number;
  name: string | null;
  riskConfig: RiskConfig;
  changeNote: string | null;
  createdAt: string;
}

export interface CreateTemplateInput {
  templateCode?: string;
  name: string;
  description?: string;
  sourceId?: string;
  externalStrategyId?: string;
  baseStrategyId?: string;
  baseStrategyVersion?: string;
  creationMode?: CreationMode;
  status?: TemplateStatus;
  riskConfig: RiskConfig;
  isActive?: boolean;
}

export interface UpdateTemplateInput {
  name?: string;
  description?: string;
  status?: TemplateStatus;
  riskConfig?: RiskConfig;
  isActive?: boolean;
  changeNote?: string;
  baseStrategyId?: string | null;
  baseStrategyVersion?: string | null;
}

export interface SourceRouteABindingResponse {
  sourceConnectionId: string;
  provider: string;
  status: string;
  isEnabled: boolean;
  binding: {
    enabled: boolean;
    sourceId: string;
    sourceType: string;
    ownerSubLogin: string;
    strategyAllowlist: string[];
    paperTestSource: boolean;
    pollingEnabled: boolean;
    executionDefaults: {
      exchange?: string;
      segment?: string;
      orderType?: string;
      product?: string;
      validity?: string;
    };
  };
}

export interface ExternalMapping {
  id: string;
  sourceId: string;
  externalStrategyId: string;
  isActive: boolean;
  mappedAt: string;
  updatedAt: string;
  catalog: {
    id: string;
    externalStrategyId: string;
    name: string;
    isTradable: boolean;
    providerStatus: string | null;
  };
  ruleTemplate: {
    id: string;
    templateCode: string;
    name: string;
    status: TemplateStatus;
    configVersion: number;
    isActive: boolean;
  };
  source: { id: string; name: string; provider: string };
}

// ---- External sources ----

export function listExternalSources() {
  return apiGet<ExternalSource[]>("/external-sources");
}

export function getExternalSource(id: string) {
  return apiGet<ExternalSource>(`/external-sources/${id}`);
}

export function createExternalSource(input: CreateSourceInput) {
  return apiPost<ExternalSource>("/external-sources", input);
}

export function updateExternalSource(id: string, input: UpdateSourceInput) {
  return apiPatch<ExternalSource>(`/external-sources/${id}`, input);
}

export function deleteExternalSource(id: string) {
  return apiDelete<{ deleted: true; id: string }>(`/external-sources/${id}`);
}

export function rotateSourceCredentials(id: string, credentials: Record<string, string>) {
  return apiPost<ExternalSource>(`/external-sources/${id}/credentials`, { credentials });
}

export function setSourceEnabled(id: string, enabled: boolean) {
  return apiPost<ExternalSource>(`/external-sources/${id}/enabled`, { enabled });
}

export function testSourceConnection(id: string) {
  return apiPost<TestConnectionResult>(`/external-sources/${id}/test-connection`);
}

export function syncSourceCatalog(id: string) {
  return apiPost<SyncCatalogResult>(`/external-sources/${id}/sync`);
}

export function getSourceCatalog(id: string, onlyTradable = false) {
  return apiGet<CatalogEntry[]>(
    `/external-sources/${id}/catalog${onlyTradable ? "?onlyTradable=true" : ""}`,
  );
}

export function listSourceMappings(id: string) {
  return apiGet<ExternalMapping[]>(`/external-sources/${id}/mappings`);
}

export function bindSourceMapping(
  sourceId: string,
  input: { externalStrategyId: string; ruleTemplateId: string },
) {
  return apiPost<{
    mapping: { id: string; sourceId: string; externalStrategyId: string; ruleTemplateId: string };
    template: { id: string; templateCode: string; name: string };
  }>(`/external-sources/${sourceId}/mappings`, input);
}

export function unbindSourceMapping(sourceId: string, mappingId: string) {
  return apiDelete(`/external-sources/${sourceId}/mappings/${mappingId}`);
}

/** Sprint 4/6 — read the non-secret Route A source binding (credentials remain sealed). */
export function getSourceRouteABinding(id: string) {
  return apiGet<SourceRouteABindingResponse>(`/external-sources/${id}/route-a`);
}

// Runtime signal ingestion / polling was retired in Stage 2: Strategy Factory
// has no live trading, positions or trade/signal import; runtime ingestion
// belongs exclusively to Kuber Alpha.

// ---- Rule templates ----

export function listRuleTemplates(filters: {
  sourceId?: string;
  externalStrategyId?: string;
  creationMode?: CreationMode;
  isActive?: boolean;
  baseStrategyId?: string;
} = {}) {
  const params = new URLSearchParams();
  if (filters.sourceId) params.set("sourceId", filters.sourceId);
  if (filters.externalStrategyId) params.set("externalStrategyId", filters.externalStrategyId);
  if (filters.creationMode) params.set("creationMode", filters.creationMode);
  if (filters.isActive !== undefined) params.set("isActive", String(filters.isActive));
  if (filters.baseStrategyId) params.set("baseStrategyId", filters.baseStrategyId);
  const query = params.toString();
  return apiGet<RuleTemplate[]>(`/rule-templates${query ? `?${query}` : ""}`);
}

export function getRuleTemplate(id: string) {
  return apiGet<RuleTemplate>(`/rule-templates/${id}`);
}

export function createRuleTemplate(input: CreateTemplateInput) {
  return apiPost<RuleTemplate>("/rule-templates", input);
}

export function updateRuleTemplate(id: string, input: UpdateTemplateInput) {
  return apiPatch<RuleTemplate>(`/rule-templates/${id}`, input);
}

export function listRuleTemplateVersions(id: string) {
  return apiGet<TemplateVersion[]>(`/rule-templates/${id}/versions`);
}

export function activateRuleTemplate(id: string) {
  return apiPost<RuleTemplate>(`/rule-templates/${id}/activate`);
}

export function deactivateRuleTemplate(id: string) {
  return apiPost<RuleTemplate>(`/rule-templates/${id}/deactivate`);
}
