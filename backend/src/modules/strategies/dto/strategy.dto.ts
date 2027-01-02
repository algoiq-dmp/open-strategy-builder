import { IsString, IsOptional, IsArray, IsObject, IsNumber, IsInt, Min, IsBoolean, ValidateNested, IsIn, IsDefined } from 'class-validator';
import { Type } from 'class-transformer';

const VALID_STATUSES = ['DRAFT', 'READY', 'ACTIVE', 'VALIDATING', 'DISABLED'];

export class UpdateStatusDto {
  @IsString()
  @IsIn(VALID_STATUSES, { message: `Status must be one of: ${VALID_STATUSES.join(', ')}` })
  status: string;
}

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

  @IsOptional() @IsArray() @IsString({ each: true })
  tags?: string[];

  @IsOptional() @IsObject()
  marketSelection?: any;

  // Eligibility is an array of rule objects; `@IsObject` would reject arrays.
  @IsOptional()
  eligibility?: any;

  @IsOptional() @IsObject()
  entryRules?: any;

  @IsOptional() @IsObject()
  strikeConfig?: any;

  @IsOptional() @IsObject()
  hedgeConfig?: any;

  @IsOptional() @IsObject()
  positionSizing?: any;

  // Adjustments are stored as an array of templates.
  @IsOptional() @IsArray()
  adjustments?: any;

  @IsOptional() @IsObject()
  stopLossConfig?: any;

  @IsOptional() @IsObject()
  riskPolicy?: any;

  /** Master Risk Governance mandatory seven-field versioned contract (v1.0). */
  @IsOptional() @IsObject()
  riskGovernance?: any;

  @IsOptional() @IsObject()
  adjustmentPlan?: any;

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

  @IsOptional() @IsString()
  packagePath?: string;

  @IsOptional() @IsNumber()
  packageVersion?: number;

  @IsOptional() @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateLegDto)
  legs?: CreateLegDto[];
}

export class UpdateStrategyDto extends CreateStrategyDto {
  @IsOptional() @IsIn(VALID_STATUSES)
  status?: string;
}

export class ValidateAdjustmentPlanDto {
  @IsDefined() @IsObject()
  adjustmentPlan: any;

  @IsOptional() @IsObject()
  riskPolicy?: any;
}

export class CreateLegDto {
  /** Stable client-generated leg id; keeps cross-leg targeting references valid. */
  @IsOptional() @IsString()
  id?: string;

  @IsOptional() @IsString()
  strategyId?: string;

  @IsOptional() @IsInt() @Min(1)
  legNumber?: number;

  @IsString() @IsIn(['BUY', 'SELL'])
  action: string;

  @IsString() @IsIn(['CE', 'PE', 'FUT'])
  side: string;

  @IsString() @IsIn(['ATM','ITM','OTM','DELTA','PREMIUM','EXPECTED_MOVE','PROBABILITY','AI','FIXED_PRICE','TARGET_CREDIT'])
  strikeMethod: string;

  @IsOptional() @IsInt() @Min(0)
  strikeDistance?: number;

  @IsOptional() @IsIn(['WEEKLY','MONTHLY','QUARTERLY'])
  expiry?: string;

  @IsOptional() @IsInt() @Min(1)
  quantity?: number;

  @IsOptional() @IsInt() @Min(1)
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

  @IsOptional() @IsIn(['TARGET_POINTS','TARGET_PERCENT','PREMIUM','THETA_CAPTURE','IV_CRUSH','TIME','TRAILING','PARTIAL','AI'])
  exitType?: string;

  @IsOptional() @IsNumber()
  exitValue?: number;

  @IsOptional() @IsNumber()
  exitPercentage?: number;

  @IsOptional() @IsInt() @Min(0)
  timeExit?: number;

  @IsOptional() @IsIn(['COMBINED_PREMIUM','LEG_PREMIUM','PREMIUM','ATR','VWAP','EMA','SMA','SUPERTREND','DELTA','GAMMA','THETA','PORTFOLIO','EMERGENCY','DYNAMIC'])
  stopType?: string;

  @IsOptional() @IsNumber()
  stopValue?: number;

  @IsOptional() @IsNumber()
  emergencyStop?: number;

  @IsOptional() @IsNumber()
  trailingStop?: number;
}

export class UpdateLegDto {
  @IsOptional() @IsInt() @Min(1)
  legNumber?: number;

  @IsOptional() @IsIn(['BUY','SELL'])
  action?: string;

  @IsOptional() @IsIn(['CE','PE','FUT'])
  side?: string;

  @IsOptional() @IsIn(['ATM','ITM','OTM','DELTA','PREMIUM','EXPECTED_MOVE','PROBABILITY','AI','FIXED_PRICE','TARGET_CREDIT'])
  strikeMethod?: string;

  @IsOptional() @IsInt() @Min(0)
  strikeDistance?: number;

  @IsOptional() @IsIn(['WEEKLY','MONTHLY','QUARTERLY'])
  expiry?: string;

  @IsOptional() @IsInt() @Min(1)
  quantity?: number;

  @IsOptional() @IsInt() @Min(1)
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

  @IsOptional() @IsIn(['TARGET_POINTS','TARGET_PERCENT','PREMIUM','THETA_CAPTURE','IV_CRUSH','TIME','TRAILING','PARTIAL','AI'])
  exitType?: string;

  @IsOptional() @IsNumber()
  exitValue?: number;

  @IsOptional() @IsNumber()
  exitPercentage?: number;

  @IsOptional() @IsInt() @Min(0)
  timeExit?: number;

  @IsOptional() @IsIn(['COMBINED_PREMIUM','LEG_PREMIUM','PREMIUM','ATR','VWAP','EMA','SMA','SUPERTREND','DELTA','GAMMA','THETA','PORTFOLIO','EMERGENCY','DYNAMIC'])
  stopType?: string;

  @IsOptional() @IsNumber()
  stopValue?: number;

  @IsOptional() @IsNumber()
  emergencyStop?: number;

  @IsOptional() @IsNumber()
  trailingStop?: number;
}
