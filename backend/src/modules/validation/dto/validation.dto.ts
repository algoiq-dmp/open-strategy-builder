import { IsObject, IsNotEmpty } from 'class-validator';

export class ValidateStrategyDto {
  @IsObject()
  @IsNotEmpty()
  strategy: Record<string, unknown>;
}
