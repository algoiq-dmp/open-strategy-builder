import { IsString, IsOptional, IsInt, IsArray, MinLength } from 'class-validator';

export class CreateRoleDto {
  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  displayName: string;

  @IsOptional() @IsString()
  description?: string;

  @IsOptional() @IsInt()
  level?: number;

  @IsOptional() @IsArray() @IsString({ each: true })
  permissions?: string[];
}

export class UpdateRoleDto {
  @IsOptional() @IsString()
  displayName?: string;

  @IsOptional() @IsString()
  description?: string;

  @IsOptional() @IsInt()
  level?: number;

  @IsOptional() @IsArray() @IsString({ each: true })
  permissions?: string[];
}
