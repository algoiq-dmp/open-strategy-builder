import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNumber, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * Live observe-only evaluation request. Uses the current Lakshmi Algo
 * WebSocket snapshot (index quote + optionally a live option quote) to build
 * the market observation; Greeks/IV not present in the feed remain missing and
 * are reported honestly by the evaluator.
 */
export class EvaluateLiveStrategyDto {
  @ApiPropertyOptional({ description: 'Underlying symbol to evaluate (defaults to the strategy market index, e.g. NIFTY).' })
  @IsOptional()
  @IsString()
  underlying?: string;

  @ApiPropertyOptional({ description: 'Specific live option token to use for optionPremium (optional).' })
  @IsOptional()
  @IsString()
  token?: string;

  @ApiPropertyOptional({ description: 'Preferred option side when selecting a live ATM option quote.', enum: ['CE', 'PE'] })
  @IsOptional()
  @IsIn(['CE', 'PE'])
  side?: 'CE' | 'PE';

  @ApiPropertyOptional({ description: 'Override days_to_expiry (otherwise derived from selected option expiry).' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(400)
  daysToExpiry?: number;

  @ApiPropertyOptional({ description: 'Allow evaluation on a stale live quote (diagnostics only; default false).' })
  @IsOptional()
  @IsBoolean()
  allowStale?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  positionPnl?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  positionPnlPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  highestPnl?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  elapsedMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  entryPremium?: number;

  @ApiPropertyOptional({ description: 'Optional indicator periods (same shape as observation.indicatorSettings).' })
  @IsOptional()
  @IsObject()
  indicatorSettings?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Persist the evaluation in the signal log (default true).', default: true })
  @IsOptional()
  @IsBoolean()
  persist?: boolean;
}
