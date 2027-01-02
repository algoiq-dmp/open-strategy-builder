import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { CredentialVaultService } from '../external-source/credential-vault.service';
import { IntegrationSettingsModule } from '../integration-settings/integration-settings.module';
import { StrategySyncModule } from '../strategy-sync/strategy-sync.module';
import { ConnectivityDocumentationService } from './connectivity-documentation.service';
import { ConnectivityController } from './connectivity.controller';
import { ConnectivityService } from './connectivity.service';
import { ConnectivityStore } from './connectivity.store';

/**
 * Algo IQ Universal Engine Connectivity, API Identity & Security Framework
 * (Strategy Factory side). Additive: it introduces identity/key/connection
 * management, signed handshake/heartbeat/recovery and Screener provenance
 * without changing existing strategy execution/risk workflows.
 */
@Module({
  imports: [PrismaModule, StrategySyncModule, IntegrationSettingsModule],
  controllers: [ConnectivityController],
  providers: [
    CredentialVaultService,
    ConnectivityStore,
    ConnectivityService,
    ConnectivityDocumentationService,
  ],
  exports: [ConnectivityStore, ConnectivityService, ConnectivityDocumentationService],
})
export class ConnectivityModule {}
