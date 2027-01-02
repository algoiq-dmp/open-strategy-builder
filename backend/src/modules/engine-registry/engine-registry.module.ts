import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { MarketDataModule } from '../market-data';
import { EngineConnectivityService } from './engine-connectivity.service';
import { EngineRegistryController } from './engine-registry.controller';
import { StrategyEngineResolverService } from './strategy-engine-resolver.service';

@Module({
  imports: [PrismaModule, MarketDataModule],
  controllers: [EngineRegistryController],
  providers: [EngineConnectivityService, StrategyEngineResolverService],
  exports: [EngineConnectivityService, StrategyEngineResolverService],
})
export class EngineRegistryModule {}
