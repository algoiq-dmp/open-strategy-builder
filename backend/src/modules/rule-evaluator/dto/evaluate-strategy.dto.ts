import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsObject, IsOptional } from 'class-validator';

export class EvaluateStrategyDto {
  @ApiProperty({
    description:
      'Market observation to evaluate the strategy against: price fields, optional candles, ' +
      'time/asOf, iv/hv/greeks/premium, explicit indicator values and (for stop/exit checks) ' +
      'positionPnl, positionPnlPct, highestPnl, elapsedMinutes.',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  observation!: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Persist the evaluation in the signal log (default true).',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  persist?: boolean;
}
