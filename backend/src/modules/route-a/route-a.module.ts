import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { ExternalSourceModule } from '../external-source/external-source.module';
import { RouteACanonicalPushService } from './route-a-canonical-push.service';
import { RouteADashboardService } from './route-a-dashboard.service';
import { RouteAController } from './route-a.controller';
import { RouteASignalController } from './route-a-signal.controller';
import { RouteASignalClient } from './route-a-signal.client';
import { RouteASignalDispatchService } from './route-a-signal-dispatch.service';
import { RouteASignalEligibilityService } from './route-a-signal-eligibility.service';
import { RouteASignalProducerService } from './route-a-signal-producer.service';
import { RouteAReturnCallbackController } from './route-a-return-callback.controller';
import { RouteAReturnOpsController } from './route-a-return-ops.controller';
import { RouteAReturnService } from './route-a-return.service';
import { RouteASourceIntakeService } from './route-a-source-intake.service';
import { RouteASourceOpsController } from './route-a-source-ops.controller';
import { RouteASourceWebhookController } from './route-a-source-webhook.controller';

/**
 * Route A alignment module.
 *  - Sprint 1: S6 canonical strategy push + mapping/status.
 *  - Sprint 2: strict signal contract, eligibility gate, producer + signal outbox.
 *  - Sprint 3: signed Route A signal client, outbox worker and status reconciliation.
 *  - Sprint 4: external source binding, signed webhook/poll intake, replay ledger.
 *
 * Flags default OFF in route-a.config.ts; no execution/order/Vega path lives here.
 */
@Module({
  imports: [PrismaModule, ExternalSourceModule],
  controllers: [
    RouteAController,
    RouteASignalController,
    RouteASourceWebhookController,
    RouteASourceOpsController,
    RouteAReturnCallbackController,
    RouteAReturnOpsController,
  ],
  providers: [
    RouteACanonicalPushService,
    RouteADashboardService,
    RouteASignalEligibilityService,
    RouteASignalProducerService,
    RouteASignalClient,
    RouteASignalDispatchService,
    RouteASourceIntakeService,
    RouteAReturnService,
  ],
  exports: [
    RouteACanonicalPushService,
    RouteADashboardService,
    RouteASignalEligibilityService,
    RouteASignalProducerService,
    RouteASignalClient,
    RouteASignalDispatchService,
    RouteASourceIntakeService,
    RouteAReturnService,
  ],
})
export class RouteAModule {}
