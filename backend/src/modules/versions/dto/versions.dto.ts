import { IsOptional, IsString } from 'class-validator';

export class CreateVersionDto {
  @IsOptional() @IsString()
  changes?: string;
}
