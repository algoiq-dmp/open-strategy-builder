import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { StrategySyncModule } from '../strategy-sync/strategy-sync.module';
import { RiskGovernanceController } from './risk-governance.controller';
import { RiskGovernanceService } from './risk-governance.service';

@Module({
  imports: [PrismaModule, StrategySyncModule],
  controllers: [RiskGovernanceController],
  providers: [RiskGovernanceService],
  exports: [RiskGovernanceService],
})
export class RiskGovernanceModule {}
