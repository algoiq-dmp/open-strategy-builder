import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { CredentialVaultService } from '../external-source/credential-vault.service';
import { ExecutionServiceAuthService } from './execution-service-auth.service';
import { IntegrationServiceHandshakeController } from './integration-service-handshake.controller';
import { IntegrationSettingsController } from './integration-settings.controller';
import { IntegrationSettingsService } from './integration-settings.service';

/**
 * Encrypted server-side integration settings and signed service handshake,
 * shared by the strategy-sync / risk-governance paths. CredentialVaultService
 * is provided locally so this module can be imported without creating an
 * ExternalSourceModule cycle.
 */
@Module({
  imports: [PrismaModule],
  controllers: [IntegrationSettingsController, IntegrationServiceHandshakeController],
  providers: [CredentialVaultService, IntegrationSettingsService, ExecutionServiceAuthService],
  exports: [IntegrationSettingsService, ExecutionServiceAuthService],
})
export class IntegrationSettingsModule {}
