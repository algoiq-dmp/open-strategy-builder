import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BaseStrategyStatus, CreationMode, ExternalAuthType } from '@prisma/client';

const STRING = { message: 'must be a string' };

export class CreateExternalSourceDto {
  @IsString(STRING)
  @MaxLength(120)
  name: string;

  @IsString(STRING)
  @MaxLength(60)
  provider: string;

  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true, require_tld: false },
    { message: 'apiBaseUrl must be an absolute http(s) URL' },
  )
  apiBaseUrl: string;

  @IsEnum(ExternalAuthType, {
    message: `authType must be one of: ${Object.values(ExternalAuthType).join(', ')}`,
  })
  authType: ExternalAuthType;

  /** Secrets. Sealed by the credential vault and never returned or logged. */
  @IsOptional()
  @IsObject()
  credentials?: Record<string, unknown>;

  @IsOptional()
  @IsString(STRING)
  clientId?: string;

  @IsOptional()
  @IsString(STRING)
  username?: string;

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class UpdateExternalSourceDto {
  @IsOptional()
  @IsString(STRING)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(60)
  provider?: string;

  @IsOptional()
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true, require_tld: false },
    { message: 'apiBaseUrl must be an absolute http(s) URL' },
  )
  apiBaseUrl?: string;

  @IsOptional()
  @IsEnum(ExternalAuthType)
  authType?: ExternalAuthType;

  @IsOptional()
  @IsString(STRING)
  clientId?: string | null;

  @IsOptional()
  @IsString(STRING)
  username?: string | null;

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class RotateCredentialsDto {
  @IsObject()
  credentials: Record<string, unknown>;
}

export class SetSourceEnabledDto {
  @IsBoolean()
  enabled: boolean;
}

export class UpdateExternalSourceRouteABindingDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(128)
  sourceId?: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(32)
  sourceType?: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(16)
  ownerSubLogin?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  strategyAllowlist?: string[];

  @IsOptional()
  @IsBoolean()
  paperTestSource?: boolean;

  @IsOptional()
  @IsBoolean()
  pollingEnabled?: boolean;

  @IsOptional()
  @IsObject()
  executionDefaults?: Record<string, unknown>;
}

export class CreateRuleTemplateDto {
  @IsOptional()
  @IsString(STRING)
  @MaxLength(80)
  templateCode?: string;

  @IsString(STRING)
  @MaxLength(160)
  name: string;

  @IsOptional()
  @IsString(STRING)
  description?: string;

  @IsOptional()
  @IsString(STRING)
  sourceId?: string;

  @IsOptional()
  @IsString(STRING)
  externalStrategyId?: string;

  @IsOptional()
  @IsString(STRING)
  baseStrategyId?: string;

  @IsOptional()
  @IsString(STRING)
  baseStrategyVersion?: string;

  @IsOptional()
  @IsEnum(CreationMode)
  creationMode?: CreationMode;

  @IsOptional()
  @IsEnum(BaseStrategyStatus)
  status?: BaseStrategyStatus;

  @IsObject()
  riskConfig: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRuleTemplateDto {
  @IsOptional()
  @IsString(STRING)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString(STRING)
  description?: string;

  @IsOptional()
  @IsEnum(BaseStrategyStatus)
  status?: BaseStrategyStatus;

  @IsOptional()
  @IsObject()
  riskConfig?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(500)
  changeNote?: string;

  @IsOptional()
  @IsString(STRING)
  baseStrategyId?: string | null;

  @IsOptional()
  @IsString(STRING)
  baseStrategyVersion?: string | null;
}

export class BindMappingDto {
  @IsString(STRING)
  externalStrategyId: string;

  @IsString(STRING)
  ruleTemplateId: string;
}

export class IngestSignalDto {
  /**
   * The provider payload, passed through verbatim. The adapter reads it using
   * the field paths configured on the connection; it is never mutated.
   */
  @IsDefined()
  payload: unknown;
}

// ---- Sprint 32: manual/AI strategy execution launch & exit ----

export class LaunchStrategyLegDto {
  @IsInt()
  @Min(1)
  legNumber: number;

  @IsNumber()
  @Min(0.0001)
  strike: number;

  @IsString(STRING)
  @MaxLength(40)
  expiry: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  lots?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  lotSize?: number;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(60)
  token?: string;

  @IsOptional()
  @IsIn(["MARKET", "LIMIT", "market", "limit"])
  orderType?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  limitPrice?: number;
}

export class LaunchStrategyDto {
  @IsString(STRING)
  @MaxLength(80)
  strategyId: string;

  @IsString(STRING)
  @MaxLength(80)
  instrument: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(80)
  underlying?: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(24)
  exchange?: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(24)
  segment?: string;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(24)
  tradingDate?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LaunchStrategyLegDto)
  legs: LaunchStrategyLegDto[];

  @IsOptional()
  @IsString(STRING)
  @MaxLength(120)
  idempotencyKey?: string;
}

export class ExitStrategyInstanceDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  legNumber?: number;

  @IsOptional()
  @IsString(STRING)
  @MaxLength(120)
  idempotencyKey?: string;
}
