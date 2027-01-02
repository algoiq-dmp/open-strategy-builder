import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateAiSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsIn(['auto', 'en', 'hi', 'gu'])
  language?: 'auto' | 'en' | 'hi' | 'gu';
}

export class AiMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message: string;
}

export class AiApprovalDto {
  @IsString()
  generationId: string;

  @IsIn(['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'])
  decision: 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  /** Explicit operator acknowledgement of audit warnings (missing exit rule, default quantity, assumption mismatch). */
  @IsOptional()
  @IsBoolean()
  acknowledgeWarnings?: boolean;
}

export class AiSaveDto {
  @IsOptional()
  @IsString()
  generationId?: string;
}
