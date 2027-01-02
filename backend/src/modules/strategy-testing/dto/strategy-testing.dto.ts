import { Allow, IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateSafetyConfigDto {
  @IsOptional() @Allow() maxOpenPositions?: number;
  @IsOptional() @Allow() maxEntries?: number;
  @IsOptional() @Allow() maxOrdersPerDay?: number;
  @IsOptional() @Allow() maxQuantity?: number;
  @IsOptional() @Allow() maxLossAmount?: number;
  @IsOptional() @Allow() maxRetries?: number;
  @IsOptional() @Allow() cooldownSeconds?: number;
  @IsOptional() @IsString() entryWindowStart?: string;
  @IsOptional() @IsString() entryWindowEnd?: string;
  @IsOptional() @IsString() exitDeadline?: string;
  @IsOptional() @Allow() reentryRule?: Record<string, unknown> | null;
  @IsOptional() @Allow() duplicateProtection?: boolean;
  @IsOptional() @Allow() maxDataAgeSeconds?: number;
  @IsOptional() @Allow() maxOrderFrequencyPerMinute?: number;
  @IsOptional() @Allow() circuitBreakerThreshold?: number;
  // emergencyStopped is intentionally NOT writable here; use the dedicated
  // emergency-stop / emergency-reset endpoints with their audit trail.
}

export class RunStrategyTestsDto {
  @IsOptional()
  @IsIn(['ALL', 'CONFIGURATION', 'FUNCTIONAL', 'SCENARIO', 'LOOP_PREVENTION', 'STRESS_REGRESSION', 'AFFECTED'])
  scope?: string;

  @IsOptional()
  @IsString()
  trigger?: string;
}

export class RunAllStrategiesDto {
  @IsOptional()
  @IsArray()
  strategyIds?: string[];

  @IsOptional()
  @Allow()
  concurrency?: number;

  @IsOptional()
  @IsString()
  trigger?: string;
}

export class MorningChecksDto {
  @IsOptional()
  @IsArray()
  strategyIds?: string[];
}

export class CreateBugDto {
  @IsString()
  @MaxLength(240)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @IsOptional()
  @IsString()
  severity?: string;

  @IsOptional()
  @IsString()
  testCaseId?: string;
}

export class ResolveBugDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  resolutionNotes?: string;
}

export class ApprovalActionDto {
  @IsString()
  action: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class EmergencyStopDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsArray()
  strategyIds?: string[];
}
