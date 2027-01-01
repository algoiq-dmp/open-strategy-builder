import { IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';

export class RemediateVersionConflictsDto {
  @IsOptional()
  @IsBoolean()
  apply?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  strategyIds?: string[];
}
