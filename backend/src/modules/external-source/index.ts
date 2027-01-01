export { ExternalSourceModule } from './external-source.module';

export { CredentialVaultService, CredentialVaultError } from './credential-vault.service';
export type { SealedCredential, VaultKeyRing } from './credential-vault.service';
export {
  envelopeKeyVersion,
  fingerprintSecret,
  isSealedCredential,
  loadVaultKeyRing,
  redactSecrets,
  VAULT_ENVELOPE_PREFIX,
} from './credential-vault.service';

export { ExternalSourceService } from './external-source.service';
export type {
  CreateExternalSourceInput,
  PublicExternalSource,
  SyncCatalogResult,
  UpdateExternalSourceInput,
} from './external-source.service';

export { ExternalMappingService } from './external-mapping.service';
export type { MappingResolution } from './external-mapping.service';

export { RuleTemplateService, MAPPABLE_TEMPLATE_STATUSES } from './rule-template.service';
export type { CreateRuleTemplateInput, UpdateRuleTemplateInput } from './rule-template.service';

export {
  applyExecutionPolicyToLegs,
  assertRiskConfig,
  deriveInstancePrefix,
  normalizeOrderType,
  normalizeTransport,
  readExecutionPolicy,
  readRiskLimits,
  snapshotRuleConfig,
  validateRiskConfig,
} from './risk-config';
export type {
  ExecutionDefaultOrderType,
  ExecutionPolicy,
  RiskConfigValidation,
  RiskLimits,
  TemplateExecutionTransport,
} from './risk-config';

export { validateProviderSettings, readProviderSettings } from './provider-settings';

export { HttpProviderAdapter } from './provider-adapters/http-provider-adapter';
export {
  AalapProviderAdapter,
  AALAP_DEFAULT_PATHS,
  AALAP_DEFAULT_USER_AGENT,
  todayInIndia,
} from './provider-adapters/aalap-provider-adapter';
export { ProviderAdapterRouter } from './provider-adapter.router';
export { PROVIDER_ADAPTER, ProviderContractError } from './provider-adapters/provider-adapter';
export type {
  AalapProviderSettings,
  ExternalProviderAdapter,
  ProviderAdapter,
  ProviderCatalogResult,
  ProviderConnectionResult,
  ProviderContext,
  ProviderCredentials,
  ProviderSettings,
  ProviderSignalEnvelope,
  ProviderSignalLeg,
  ProviderStrategy,
} from './provider-adapters/provider-adapter';
