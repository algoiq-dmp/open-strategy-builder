import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { CredentialVaultService } from './credential-vault.service';
import { ExternalMappingService } from './external-mapping.service';
import { ExternalSourceService } from './external-source.service';
import { ExternalSourcesController } from './external-source.controller';
import { AalapProviderAdapter } from './provider-adapters/aalap-provider-adapter';
import { HttpProviderAdapter } from './provider-adapters/http-provider-adapter';
import { PROVIDER_ADAPTER } from './provider-adapters/provider-adapter';
import { ProviderAdapterRouter } from './provider-adapter.router';
import { ProviderContextService } from './provider-context.service';
import { RuleTemplateService } from './rule-template.service';
import { RuleTemplatesController } from './rule-templates.controller';

/**
 * External source CONFIGURATION (Stage 2 scope):
 * credentials, connection tests, catalog discovery, the configure-once rule
 * templates and source+strategy mappings.
 *
 * Runtime signal ingestion, strategy instances and execution handoff were
 * retired from Strategy Factory — Kuber Alpha owns the signal gateway,
 * instances and all trading activity.
 */
@Module({
  imports: [PrismaModule],
  controllers: [ExternalSourcesController, RuleTemplatesController],
  providers: [
    CredentialVaultService,
    HttpProviderAdapter,
    AalapProviderAdapter,
    ProviderAdapterRouter,
    { provide: PROVIDER_ADAPTER, useExisting: ProviderAdapterRouter },
    ProviderContextService,
    ExternalSourceService,
    ExternalMappingService,
    RuleTemplateService,
  ],
  exports: [
    CredentialVaultService,
    AalapProviderAdapter,
    ProviderAdapterRouter,
    ProviderContextService,
    ExternalSourceService,
    ExternalMappingService,
    RuleTemplateService,
  ],
})
export class ExternalSourceModule {}
