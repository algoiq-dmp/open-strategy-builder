import { IsString, IsUUID } from 'class-validator';

export class GenerateOutputsDto {
  @IsString()
  @IsUUID()
  strategyId: string;
}
