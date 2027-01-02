import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { RuleEvaluationService } from './rule-evaluation.service';
import { RuleEvaluatorController } from './rule-evaluator.controller';

/**
 * Observe-only Strategy Rule Evaluation Engine (BUG-01 / master-testing condition 1).
 *
 * Evaluates saved strategy rules against a supplied market observation and logs
 * the would-be signal. No dependency on the execution handoff, strategy
 * instances or orders exists in this module by design.
 */
@Module({
  imports: [PrismaModule, MarketDataModule],
  controllers: [RuleEvaluatorController],
  providers: [RuleEvaluationService],
  exports: [RuleEvaluationService],
})
export class RuleEvaluatorModule {}
