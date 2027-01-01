import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { LlmModule } from '../llm/llm.module';
import { StrategyTestingModule } from '../strategy-testing/strategy-testing.module';
import { AiAttachmentService } from './ai-attachment.service';
import { AiStrategyController } from './ai-strategy.controller';
import { AiStrategyService } from './ai-strategy.service';
import { LocalStrategyInterpreter } from './local-strategy-interpreter';
import { LlmStrategyInterpreter } from './llm-strategy-interpreter';
import { StrategyInterpreterService } from './strategy-interpreter.service';

/**
 * Sprint 24 — Mode 3 (AI strategy builder) backend.
 *
 * Owns the conversation, interpretation, deterministic merge/validation, the
 * approval record and the save transaction. It reuses the canonical rule
 * template risk vocabulary and writes builder-compatible Strategy rows, so an
 * AI strategy is a normal Algo IQ strategy — not a separate engine.
 */
@Module({
  imports: [PrismaModule, LlmModule, StrategyTestingModule],
  controllers: [AiStrategyController],
  providers: [
    LocalStrategyInterpreter,
    LlmStrategyInterpreter,
    StrategyInterpreterService,
    AiAttachmentService,
    AiStrategyService,
  ],
  exports: [AiStrategyService, StrategyInterpreterService, LocalStrategyInterpreter],
})
export class AiStrategyModule {}
