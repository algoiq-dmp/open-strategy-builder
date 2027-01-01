import { Module } from '@nestjs/common';
import { StrategySyncController } from './strategy-sync.controller';
import { StrategySyncService } from './strategy-sync.service';

@Module({
  controllers: [StrategySyncController],
  providers: [StrategySyncService],
  exports: [StrategySyncService],
})
export class StrategySyncModule {}
