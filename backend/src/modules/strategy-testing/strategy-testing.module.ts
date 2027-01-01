import { Module } from '@nestjs/common';
import { IntegrationSettingsModule } from '../integration-settings/integration-settings.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { RouteAModule } from '../route-a/route-a.module';
import { StrategyTestingController } from './strategy-testing.controller';
import { StrategyTestingService } from './strategy-testing.service';

@Module({
  imports: [MarketDataModule, IntegrationSettingsModule, RouteAModule],
  controllers: [StrategyTestingController],
  providers: [StrategyTestingService],
  exports: [StrategyTestingService],
})
export class StrategyTestingModule {}
