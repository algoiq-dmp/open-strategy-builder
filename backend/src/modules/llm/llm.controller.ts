import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { LlmService } from './llm.service';

@Controller('llm')
@UseGuards(AuthGuard('jwt'))
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  @Post('generate')
  generateText(@Body('prompt') prompt: string, @Body('system') system?: string) {
    return this.llmService.generateText({ prompt, system });
  }

  @Post('strategy')
  generateStrategy(@Body() body: any) {
    return this.llmService.generateStrategyDefinition(body);
  }

  @Post('adjust')
  adjustStrategy(@Body('state') state: any, @Body('type') type: string) {
    return this.llmService.adjustStrategy(state, type);
  }

  @Post('entry-rules')
  generateEntryRules(@Body('family') family: string, @Body('market') market: string, @Body('legs') legs: any[]) {
    return this.llmService.generateEntryRules(family, market, legs);
  }

  @Post('risk-rules')
  generateRiskRules(@Body('strategy') strategy: any) {
    return this.llmService.generateRiskRules(strategy);
  }
}
