import { Module } from '@nestjs/common';
import { StrategiesController } from './strategies.controller';
import { StrategiesService } from './strategies.service';
import { CanonicalStrategyExporter } from './canonical-strategy.exporter';
import { StrategySyncModule } from '../strategy-sync/strategy-sync.module';
import { StrategyTestingModule } from '../strategy-testing/strategy-testing.module';
import { RiskGovernanceModule } from '../risk-governance/risk-governance.module';
import { RouteAModule } from '../route-a/route-a.module';

@Module({
  imports: [StrategySyncModule, StrategyTestingModule, RiskGovernanceModule, RouteAModule],
  controllers: [StrategiesController],
  providers: [StrategiesService, CanonicalStrategyExporter],
  exports: [StrategiesService, CanonicalStrategyExporter],
})
export class StrategiesModule {}
