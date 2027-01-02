import { IsString, IsOptional, IsArray, IsNumber, IsObject, IsIn } from 'class-validator';

export class ExecutePromptDto {
  @IsString()
  prompt: string;

  @IsOptional() @IsString()
  system?: string;

  @IsOptional() @IsNumber()
  temperature?: number;

  @IsOptional() @IsNumber()
  maxTokens?: number;

  @IsOptional() @IsString()
  responseFormat?: 'text' | 'json_object';

  @IsOptional() @IsString()
  provider?: string;

  @IsOptional() @IsString()
  model?: string;
}

export class GenerateLegsDto {
  @IsString()
  familyId: string;

  @IsOptional() @IsString()
  market?: string;

  @IsOptional() @IsString()
  riskProfile?: string;

  @IsOptional() @IsString()
  objective?: string;

  @IsOptional() @IsObject()
  existingStrategy?: Record<string, unknown>;
}

export class ChatMessageDto {
  @IsString()
  role: string;

  @IsString()
  content: string;
}

export class ChatDto {
  @IsArray()
  @IsObject({ each: true })
  messages: ChatMessageDto[];

  @IsOptional() @IsString()
  system?: string;

  @IsOptional() @IsNumber()
  temperature?: number;

  @IsOptional() @IsNumber()
  maxTokens?: number;

  @IsOptional() @IsString()
  provider?: string;

  @IsOptional() @IsString()
  model?: string;
}

export class StreamChatDto {
  @IsArray()
  @IsObject({ each: true })
  messages: ChatMessageDto[];

  @IsOptional() @IsString()
  system?: string;

  @IsOptional() @IsNumber()
  temperature?: number;

  @IsOptional() @IsNumber()
  maxTokens?: number;

  @IsOptional() @IsString()
  provider?: string;

  @IsOptional() @IsString()
  model?: string;
}

export class AdjustStrategyDto {
  @IsObject()
  state: Record<string, unknown>;

  @IsString()
  type: string;
}

export class EntryRulesDto {
  @IsString()
  family: string;

  @IsString()
  market: string;

  @IsOptional() @IsArray()
  legs?: Record<string, unknown>[];
}

export class RiskRulesDto {
  @IsObject()
  strategy: Record<string, unknown>;
}

export class GenerateStrategyDefinitionDto {
  @IsString()
  family: string;

  @IsOptional() @IsString()
  market?: string;

  @IsOptional() @IsString()
  riskProfile?: string;

  @IsOptional() @IsString()
  objective?: string;

  @IsArray() @IsObject({ each: true })
  legs: Record<string, unknown>[];
}
