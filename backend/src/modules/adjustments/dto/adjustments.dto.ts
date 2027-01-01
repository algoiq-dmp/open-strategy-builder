import { IsString, IsOptional, IsObject, IsArray, IsInt, IsBoolean, MinLength } from 'class-validator';

export class CreateAdjustmentDto {
  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  type: string;

  @IsOptional() @IsString()
  description?: string;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsString()
  @MinLength(1)
  action: string;

  @IsOptional() @IsInt()
  priority?: number;

  @IsOptional() @IsInt()
  maxExecutions?: number;

  @IsOptional() @IsInt()
  coolingPeriod?: number;

  @IsOptional() @IsArray() @IsString({ each: true })
  dependencies?: string[];

  @IsOptional() @IsObject()
  trigger?: Record<string, unknown>;

  @IsOptional() @IsObject()
  conditions?: Record<string, unknown>;

  @IsOptional() @IsObject()
  actionParams?: Record<string, unknown>;

  @IsOptional() @IsString()
  target?: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  targetLegIds?: string[];

  @IsOptional() @IsInt()
  executionOrder?: number;
}

export class UpdateAdjustmentDto {
  @IsOptional() @IsString()
  name?: string;

  @IsOptional() @IsString()
  type?: string;

  @IsOptional() @IsString()
  description?: string;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsOptional() @IsString()
  action?: string;

  @IsOptional() @IsInt()
  priority?: number;

  @IsOptional() @IsInt()
  maxExecutions?: number;

  @IsOptional() @IsInt()
  coolingPeriod?: number;

  @IsOptional() @IsArray() @IsString({ each: true })
  dependencies?: string[];

  @IsOptional() @IsObject()
  trigger?: Record<string, unknown>;

  @IsOptional() @IsObject()
  conditions?: Record<string, unknown>;

  @IsOptional() @IsObject()
  actionParams?: Record<string, unknown>;

  @IsOptional() @IsString()
  target?: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  targetLegIds?: string[];

  @IsOptional() @IsInt()
  executionOrder?: number;
}

export class ReorderAdjustmentsDto {
  @IsArray() @IsString({ each: true })
  ids: string[];
}
