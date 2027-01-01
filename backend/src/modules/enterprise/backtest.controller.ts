import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsPositive, IsString, MaxLength, Min } from 'class-validator';
import { Roles } from '../../common/decorators/roles.decorator';
import { BacktestService } from './backtest.service';

export class RunBacktestDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  strategyId?: string;

  @IsString()
  @MaxLength(20)
  startDate: string;

  @IsString()
  @MaxLength(20)
  endDate: string;

  @IsNumber()
  @IsPositive()
  initialCapital: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  positionSize?: number;

  @IsOptional()
  @IsIn(['LOTS', 'PERCENT_CAPITAL'])
  positionUnit?: 'LOTS' | 'PERCENT_CAPITAL';

  @IsOptional()
  @IsNumber()
  @Min(0)
  commissionPerLeg?: number;

  @IsOptional()
  @IsIn(['FLAT', 'PERCENT'])
  commissionType?: 'FLAT' | 'PERCENT';

  @IsOptional()
  @IsNumber()
  @Min(0)
  slippage?: number;

  @IsOptional()
  @IsIn(['POINTS', 'PERCENT'])
  slippageType?: 'POINTS' | 'PERCENT';

  @IsOptional()
  @IsString()
  dataSource?: 'mock' | 'api';
}

@ApiTags('backtest')
@Controller('backtest')
export class BacktestController {
  constructor(private readonly backtest: BacktestService) {}

  @Post(':strategyId')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({
    summary: 'Run a deterministic synthetic-path backtest for a strategy (not historical market data)',
  })
  run(@Param('strategyId') strategyId: string, @Body() dto: RunBacktestDto) {
    return this.backtest.run(strategyId || dto.strategyId || '', {
      strategyId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      initialCapital: dto.initialCapital,
      positionSize: dto.positionSize ?? 1,
      positionUnit: dto.positionUnit ?? 'LOTS',
      commissionPerLeg: dto.commissionPerLeg ?? 0,
      commissionType: dto.commissionType ?? 'FLAT',
      slippage: dto.slippage ?? 0,
      slippageType: dto.slippageType ?? 'POINTS',
      dataSource: dto.dataSource,
    });
  }
}
