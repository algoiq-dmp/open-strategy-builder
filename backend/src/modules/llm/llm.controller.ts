import { Controller, Post, Body, Headers, UseGuards, Res, HttpCode } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { LlmService } from './llm.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { ExecutePromptDto, GenerateLegsDto, ChatDto, StreamChatDto, AdjustStrategyDto, EntryRulesDto, RiskRulesDto, GenerateStrategyDefinitionDto } from './dto/llm.dto';

@ApiTags('llm')
@Controller('llm')
@UseGuards(AuthGuard('jwt'))
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  private getLlmConfig(@Headers() headers: Record<string, string>) {
    const provider = headers['x-llm-provider'];
    if (!provider) return undefined;
    return { apiKey: undefined, baseURL: undefined, model: undefined, provider };
  }

  @Post('generate')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Generate LLM text from a prompt' })
  generateText(
    @Body() dto: ExecutePromptDto,
    @Headers() headers: Record<string, string>,
  ) {
    return this.llmService.generateText(dto, this.getLlmConfig(headers));
  }

  @Post('strategy')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Generate a strategy definition via LLM' })
  generateStrategy(
    @Body() body: GenerateStrategyDefinitionDto,
    @Headers() headers: Record<string, string>,
  ) {
    return this.llmService.generateStrategyDefinition(body, this.getLlmConfig(headers));
  }

  @Post('adjust')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Adjust an existing strategy via LLM' })
  adjustStrategy(
    @Body() dto: AdjustStrategyDto,
    @Headers() headers: Record<string, string>,
  ) {
    return this.llmService.adjustStrategy(dto.state, dto.type, this.getLlmConfig(headers));
  }

  @Post('entry-rules')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Generate entry rules via LLM' })
  generateEntryRules(
    @Body() dto: EntryRulesDto,
    @Headers() headers: Record<string, string>,
  ) {
    return this.llmService.generateEntryRules(dto.family, dto.market, dto.legs || [], this.getLlmConfig(headers));
  }

  @Post('risk-rules')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Generate risk rules via LLM' })
  generateRiskRules(
    @Body() dto: RiskRulesDto,
    @Headers() headers: Record<string, string>,
  ) {
    return this.llmService.generateRiskRules(dto.strategy, this.getLlmConfig(headers));
  }

  @Post('legs')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Generate strategy legs via LLM' })
  async generateLegs(
    @Body() dto: GenerateLegsDto,
    @Headers() headers: Record<string, string>,
  ) {
    const legs = await this.llmService.generateLegs(
      dto.familyId,
      dto.market,
      dto.riskProfile,
      dto.objective,
      this.getLlmConfig(headers),
    );
    return legs;
  }

  @Post('chat')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Chat with the LLM' })
  async chat(
    @Body() dto: ChatDto,
    @Headers() headers: Record<string, string>,
  ) {
    return this.llmService.chat(dto.messages, dto.system, this.getLlmConfig(headers));
  }

  @Post('chat/stream')
  @Roles('admin', 'trader', 'analyst')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stream chat responses from the LLM' })
  async chatStream(
    @Body() dto: StreamChatDto,
    @Headers() headers: Record<string, string>,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    let fullContent = '';
    let closed = false;

    const finish = () => {
      if (closed) return;
      closed = true;
      if (!res.writableEnded) res.end();
    };

    try {
      await this.llmService.chatStream(
        dto.messages,
        dto.system,
        this.getLlmConfig(headers),
        (chunk: string) => {
          if (closed) return;
          fullContent += chunk;
          res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
        },
        () => {
          if (closed) return;
          res.write(`data: ${JSON.stringify({ done: true, fullContent })}\n\n`);
          finish();
        },
      );
      if (!closed) {
        res.write(`data: ${JSON.stringify({ done: true, fullContent })}\n\n`);
      }
    } catch (error) {
      // Never let the exception filter try to serialise JSON onto a started
      // SSE stream, and always terminate the connection with an error frame.
      if (!closed) {
        const message = error instanceof Error ? error.message : 'LLM stream failed';
        res.write(
          `data: ${JSON.stringify({ error: message, done: true, fullContent })}\n\n`,
        );
      }
    } finally {
      finish();
    }
  }
}
