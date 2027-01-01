import { IsString, IsOptional, IsArray, IsObject, IsIn } from 'class-validator';

export class CreateSessionDto {
  @IsString()
  title: string;

  @IsOptional() @IsString()
  inputType?: string;

  @IsOptional() @IsString()
  inputRaw?: string;

  @IsOptional() @IsString()
  aiModel?: string;

  @IsOptional() @IsString()
  aiProvider?: string;
}

export class UpdateSessionDto {
  @IsOptional() @IsString()
  title?: string;

  @IsOptional() @IsString()
  status?: string;

  @IsOptional() @IsObject()
  generatedStrategy?: Record<string, unknown>;

  @IsOptional() @IsString()
  packagePath?: string;
}

export class SendMessageDto {
  @IsString()
  content: string;

  @IsOptional() @IsString()
  role?: string;

  @IsOptional()
  @IsIn(['QUESTION', 'ANSWER', 'SYSTEM', 'ERROR', 'INFO'])
  messageType?: string;

  @IsOptional() @IsObject()
  metadata?: Record<string, unknown>;
}

export class CreateKnowledgeEntryDto {
  @IsString()
  title: string;

  @IsString()
  category: string;

  @IsString()
  content: string;

  @IsOptional() @IsArray()
  tags?: string[];

  @IsOptional() @IsString()
  source?: string;

  @IsOptional() @IsString()
  sourceSessionId?: string;
}

export class UpdateRequirementDto {
  @IsOptional() @IsString()
  value?: string;

  @IsOptional() @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED'], { message: 'Status must be one of: OPEN, IN_PROGRESS, RESOLVED' })
  @IsString()
  status?: string;
}

export class SaveCompiledExecutionDto {
  @IsOptional() @IsString()
  configId?: string;

  @IsString()
  name: string;

  @IsOptional() @IsString()
  family?: string;

  @IsOptional() @IsString()
  hash?: string;

  @IsObject()
  payload: Record<string, unknown>;
}
