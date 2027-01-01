import { Module } from '@nestjs/common';
import { GaneshClient } from './ganesh.client';
import { MarketDataController } from './market-data.controller';
import { GaneshMarketDataService } from './market-data.service';
import { LakshmiLiveService } from './lakshmi-live.service';

@Module({
  controllers: [MarketDataController],
  providers: [
    { provide: GaneshClient, useFactory: () => new GaneshClient() },
    GaneshMarketDataService,
    LakshmiLiveService,
  ],
  exports: [GaneshClient, GaneshMarketDataService, LakshmiLiveService],
})
export class MarketDataModule {}
