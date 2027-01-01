import { Module } from '@nestjs/common';
import { MetricsModule } from '../../common/metrics.service';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { BacktestController } from './backtest.controller';
import { BacktestService } from './backtest.service';
import { MonitoringController } from './monitoring.controller';

/**
 * Retained Strategy Factory system modules: synthetic strategy backtesting
 * (validation aid, not a trading engine) and system monitoring/metrics.
 */
@Module({
  imports: [MetricsModule, ReferenceDataModule],
  controllers: [MonitoringController, BacktestController],
  providers: [BacktestService],
})
export class EnterpriseModule {}
