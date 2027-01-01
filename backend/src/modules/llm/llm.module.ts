import { Module } from '@nestjs/common';
import { LlmService } from './llm.service';
import { LlmController } from './llm.controller';
import { LlmGatewayService } from './llm-gateway.service';

@Module({
  controllers: [LlmController],
  providers: [LlmService, LlmGatewayService],
  exports: [LlmService, LlmGatewayService],
})
export class LlmModule {}
