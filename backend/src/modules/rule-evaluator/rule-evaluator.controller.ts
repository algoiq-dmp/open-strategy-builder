import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { EvaluateLiveStrategyDto } from './dto/evaluate-live-strategy.dto';
import { EvaluateStrategyDto } from './dto/evaluate-strategy.dto';
import { RuleEvaluationService } from './rule-evaluation.service';
import { parseClampedInt } from '../../common/query-params';

/**
 * Observe-only Strategy Rule Evaluation API (BUG-01 / master-testing condition 1).
 *
 * Every route is read/compute/append-log only. There is no endpoint here that
 * creates a strategy instance, forwards an instruction or touches execution.
 */
@ApiTags('rule-evaluator')
@Controller('rule-evaluator')
export class RuleEvaluatorController {
  constructor(private readonly service: RuleEvaluationService) {}

  @Post('strategies/:strategyId/evaluate')
  @Roles('admin', 'trader', 'analyst')
  @AuditLog({ action: 'evaluate_strategy', entity: 'ruleEvaluation' })
  @ApiOperation({
    summary:
      'Evaluate a saved strategy against a market observation (observe only — logs the would-be signal, executes nothing)',
  })
  evaluate(
    @Param('strategyId') strategyId: string,
    @Body() dto: EvaluateStrategyDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.evaluateStrategy(strategyId, dto.observation, {
      userId,
      source: 'API',
      persist: dto.persist !== false,
    });
  }

  @Post('strategies/:strategyId/evaluate-live')
  @Roles('admin', 'trader', 'analyst')
  @AuditLog({ action: 'evaluate_strategy_live', entity: 'ruleEvaluation' })
  @ApiOperation({
    summary:
      'Observe-only evaluation against the current live Lakshmi Algo WebSocket quote/option snapshot (fails closed when stale/disconnected; executes nothing)',
  })
  evaluateLive(
    @Param('strategyId') strategyId: string,
    @Body() dto: EvaluateLiveStrategyDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.evaluateStrategyLive(strategyId, dto as any, {
      userId,
      source: 'LIVE_OBSERVE_ONLY',
    });
  }

  @Get('strategies/:strategyId/evaluations')
  @Roles('admin', 'trader', 'analyst', 'viewer')
  @ApiOperation({ summary: 'List recent observe-only evaluations (signal log) for a strategy' })
  listEvaluations(@Param('strategyId') strategyId: string, @Query('limit') limit?: string) {
    return this.service.listEvaluations(strategyId, parseClampedInt(limit, { name: 'limit', defaultValue: 25, min: 1, max: 200 }));
  }

  @Get('evaluations/:id')
  @Roles('admin', 'trader', 'analyst', 'viewer')
  @ApiOperation({ summary: 'Get one persisted evaluation with its full trace' })
  getEvaluation(@Param('id') id: string) {
    return this.service.getEvaluation(id);
  }

  @Get('capabilities')
  @Roles('admin', 'trader', 'analyst', 'viewer')
  @ApiOperation({ summary: 'Supported rule fields, operators, indicator defaults and semantics' })
  capabilities() {
    return this.service.capabilities();
  }
}
