import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpsertRouteAMappingDto {
  @IsOptional()
  @IsString()
  @MaxLength(16)
  ownerSubLogin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  externalStrategyId?: string;
}

export class EnqueueCanonicalPushDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  exportedBy?: string;
}
