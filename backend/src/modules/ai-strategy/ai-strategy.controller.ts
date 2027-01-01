import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AiStrategyService } from './ai-strategy.service';
import {
  AiApprovalDto,
  AiMessageDto,
  AiSaveDto,
  CreateAiSessionDto,
} from './dto/ai-strategy.dto';

/**
 * Sprint 24 — Part 11 AI Strategy Builder endpoints.
 *
 * Conversations are private to their owner (admin can view all). Chatting and
 * validation are open to analysts; recording an approval and saving the
 * strategy require trader or higher, matching the strategy-write role.
 * Nothing here can place an order or activate live trading.
 */
@ApiTags('ai-strategy')
@Controller('ai-strategy')
export class AiStrategyController {
  constructor(private readonly service: AiStrategyService) {}

  @Post('sessions')
  @Roles('admin', 'trader', 'analyst')
  @AuditLog({ action: 'start_session', entity: 'aiStrategy' })
  @ApiOperation({ summary: 'Start a new AI strategy-building conversation' })
  createSession(
    @Body() dto: CreateAiSessionDto,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.createSession(userId, dto);
  }

  @Get('sessions')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List AI strategy sessions (own; admin sees all)' })
  listSessions(
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.listSessions(userId, role === 'admin');
  }

  @Get('sessions/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get one session with messages, draft, live preview and validation' })
  getSession(
    @Param('id') id: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.getSession(id, userId, role);
  }

  @Post('sessions/:id/requirement')
  @Roles('admin', 'trader', 'analyst')
  @AuditLog({ action: 'submit_requirement', entity: 'aiStrategy' })
  @ApiOperation({ summary: 'Submit a natural-language requirement' })
  submitRequirement(
    @Param('id') id: string,
    @Body() dto: AiMessageDto,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.submitMessage(id, userId, role, dto);
  }

  @Post('sessions/:id/clarification')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Answer a clarification question (same pipeline, remembers the conversation)' })
  answerClarification(
    @Param('id') id: string,
    @Body() dto: AiMessageDto,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.submitMessage(id, userId, role, dto);
  }

  /**
   * Sprint 36 — upload a strategy-details file/image (multipart form field
   * `file`, max 8 MB). Text/PDF/DOCX/image OCR is extracted server-side and
   * processed as user-provided details; any remaining mandatory fields still
   * become pending questions before a strategy is built.
   */
  @Post('sessions/:id/attachments')
  @Roles('admin', 'trader', 'analyst')
  @AuditLog({ action: 'upload_attachment', entity: 'aiStrategy' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }))
  @ApiOperation({
    summary:
      'Upload a strategy-details file (txt/md/csv/json/yaml/pdf/docx) or image (PNG/JPG/WEBP/BMP/TIFF OCR) to the conversation',
  })
  uploadAttachment(
    @Param('id') id: string,
    @UploadedFile() file: any,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('file is required (multipart form field "file")');
    }
    return this.service.addAttachment(id, userId, role, {
      buffer: file.buffer,
      filename: file.originalname || file.filename || 'upload',
      mimetype: file.mimetype,
      size: file.size,
    });
  }

  @Delete('sessions/:id/attachments/:attachmentId')
  @Roles('admin', 'trader', 'analyst')
  @AuditLog({ action: 'delete_attachment', entity: 'aiStrategy' })
  @ApiOperation({ summary: 'Remove an uploaded attachment reference from a conversation' })
  removeAttachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.removeAttachment(id, attachmentId, userId, role);
  }

  @Post('sessions/:id/generate')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Generate (or refresh) the structured configuration from the current draft' })
  generate(
    @Param('id') id: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.generateConfiguration(id, userId, role);
  }

  @Post('sessions/:id/validate')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Deterministically validate the current requirement/configuration' })
  validate(
    @Param('id') id: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.validateConfiguration(id, userId, role);
  }

  @Post('sessions/:id/explain')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Explain the generated configuration in simple language' })
  explain(
    @Param('id') id: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    const result = this.service.explainSession(id, userId, role);
    return result;
  }

  @Post('sessions/:id/approval')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'record_approval', entity: 'aiStrategy' })
  @ApiOperation({ summary: 'Record an explicit approval decision for the latest configuration' })
  approval(
    @Param('id') id: string,
    @Body() dto: AiApprovalDto,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.submitApproval(id, { id: userId, role }, dto);
  }

  @Post('sessions/:id/save')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'save_strategy', entity: 'aiStrategy' })
  @ApiOperation({
    summary: 'Save the approved configuration as a DRAFT strategy + AI_ASSISTED rule template (never live)',
  })
  save(
    @Param('id') id: string,
    @Body() dto: AiSaveDto,
    @CurrentUser('sub') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.service.saveStrategy(id, { id: userId, role }, dto ?? {});
  }
}
