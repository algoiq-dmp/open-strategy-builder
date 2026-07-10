import { IsString, IsOptional, IsArray, IsObject, IsNumber, IsBoolean, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateStrategyDto {
  @IsString()
  name: string;

  @IsOptional() @IsString()
  description?: string;

  @IsOptional() @IsString()
  family?: string;

  @IsOptional() @IsString()
  category?: string;

  @IsOptional() @IsString()
  owner?: string;

  @IsOptional() @IsString()
  ownerId?: string;

  @IsOptional() @IsString()
  riskProfile?: string;

  @IsOptional() @IsString()
  objective?: string;

  @IsOptional() @IsString()
  notes?: string;

  @IsOptional() @IsArray()
  tags?: string[];

  @IsOptional() @IsObject()
  marketSelection?: any;

  @IsOptional() @IsObject()
  eligibility?: any;

  @IsOptional() @IsObject()
  entryRules?: any;

  @IsOptional() @IsObject()
  strikeConfig?: any;

  @IsOptional() @IsObject()
  hedgeConfig?: any;

  @IsOptional() @IsObject()
  positionSizing?: any;

  @IsOptional() @IsObject()
  adjustments?: any;

  @IsOptional() @IsObject()
  stopLossConfig?: any;

  @IsOptional() @IsObject()
  exitConfig?: any;

  @IsOptional() @IsObject()
  portfolioRules?: any;

  @IsOptional() @IsObject()
  journalConfig?: any;

  @IsOptional() @IsObject()
  legRelationship?: any;

  @IsOptional() @IsObject()
  widthConfig?: any;

  @IsOptional() @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateLegDto)
  legs?: CreateLegDto[];
}

export class UpdateStrategyDto extends CreateStrategyDto {
  @IsOptional() @IsString()
  status?: string;
}

export class CreateLegDto {
  @IsOptional() @IsString()
  strategyId?: string;

  @IsOptional() @IsNumber()
  legNumber?: number;

  @IsString()
  action: string;

  @IsString()
  side: string;

  @IsString()
  strikeMethod: string;

  @IsOptional() @IsNumber()
  strikeDistance?: number;

  @IsOptional() @IsString()
  expiry?: string;

  @IsOptional() @IsNumber()
  quantity?: number;

  @IsOptional() @IsNumber()
  lotRatio?: number;

  @IsOptional() @IsBoolean()
  hedgeEnabled?: boolean;

  @IsOptional() @IsBoolean()
  adjustmentAllowed?: boolean;

  @IsOptional() @IsBoolean()
  independentStop?: boolean;

  @IsOptional() @IsBoolean()
  independentExit?: boolean;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsOptional() @IsNumber()
  delta?: number;

  @IsOptional() @IsNumber()
  premium?: number;

  @IsOptional() @IsNumber()
  probability?: number;

  @IsOptional() @IsBoolean()
  expectedMove?: boolean;

  @IsOptional() @IsBoolean()
  aiEnabled?: boolean;

  @IsOptional() @IsNumber()
  fixedPrice?: number;

  @IsOptional() @IsNumber()
  targetCredit?: number;

  @IsOptional() @IsString()
  exitType?: string;

  @IsOptional() @IsNumber()
  exitValue?: number;

  @IsOptional() @IsNumber()
  exitPercentage?: number;

  @IsOptional() @IsNumber()
  timeExit?: number;

  @IsOptional() @IsString()
  stopType?: string;

  @IsOptional() @IsNumber()
  stopValue?: number;

  @IsOptional() @IsNumber()
  emergencyStop?: number;

  @IsOptional() @IsNumber()
  trailingStop?: number;
}

export class UpdateLegDto {
  @IsOptional() @IsNumber()
  legNumber?: number;

  @IsOptional() @IsString()
  action?: string;

  @IsOptional() @IsString()
  side?: string;

  @IsOptional() @IsString()
  strikeMethod?: string;

  @IsOptional() @IsNumber()
  strikeDistance?: number;

  @IsOptional() @IsString()
  expiry?: string;

  @IsOptional() @IsNumber()
  quantity?: number;

  @IsOptional() @IsNumber()
  lotRatio?: number;

  @IsOptional() @IsBoolean()
  hedgeEnabled?: boolean;

  @IsOptional() @IsBoolean()
  adjustmentAllowed?: boolean;

  @IsOptional() @IsBoolean()
  independentStop?: boolean;

  @IsOptional() @IsBoolean()
  independentExit?: boolean;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsOptional() @IsNumber()
  delta?: number;

  @IsOptional() @IsNumber()
  premium?: number;

  @IsOptional() @IsNumber()
  probability?: number;

  @IsOptional() @IsBoolean()
  expectedMove?: boolean;

  @IsOptional() @IsBoolean()
  aiEnabled?: boolean;

  @IsOptional() @IsNumber()
  fixedPrice?: number;

  @IsOptional() @IsNumber()
  targetCredit?: number;

  @IsOptional() @IsString()
  exitType?: string;

  @IsOptional() @IsNumber()
  exitValue?: number;

  @IsOptional() @IsNumber()
  exitPercentage?: number;

  @IsOptional() @IsNumber()
  timeExit?: number;

  @IsOptional() @IsString()
  stopType?: string;

  @IsOptional() @IsNumber()
  stopValue?: number;

  @IsOptional() @IsNumber()
  emergencyStop?: number;

  @IsOptional() @IsNumber()
  trailingStop?: number;
}
