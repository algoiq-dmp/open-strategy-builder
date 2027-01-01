import { Controller, Get, Post, Put, Delete, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CompilerService } from './compiler.service';
import { parseClampedInt } from '../../common/query-params';
import { CreateSessionDto, UpdateSessionDto, SendMessageDto, CreateKnowledgeEntryDto, UpdateRequirementDto, SaveCompiledExecutionDto } from './dto/compiler.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';

@ApiTags('compiler')
@Controller('compiler')
@UseGuards(AuthGuard('jwt'))
export class CompilerController {
  constructor(private readonly service: CompilerService) {}

  // ---- Sessions ----

  @Get('sessions')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List compiler sessions' })
  listSessions(@CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.listSessions(user?.role === 'admin' ? undefined : user?.sub);
  }

  @Get('sessions/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get a compiler session by ID' })
  getSession(@Param('id') id: string, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.getSession(id, user);
  }

  @Post('sessions')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'session' })
  @ApiOperation({ summary: 'Create a new compiler session' })
  createSession(@Body() dto: CreateSessionDto, @CurrentUser('sub') userId?: string) {
    return this.service.createSession(dto, userId);
  }

  @Put('sessions/:id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update', entity: 'session' })
  @ApiOperation({ summary: 'Update a compiler session' })
  updateSession(@Param('id') id: string, @Body() dto: UpdateSessionDto, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.updateSession(id, dto, user);
  }

  @Delete('sessions/:id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'delete', entity: 'session' })
  @ApiOperation({ summary: 'Delete a compiler session' })
  deleteSession(@Param('id') id: string, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.deleteSession(id, user);
  }

  // ---- Messages ----

  @Get('sessions/:id/messages')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get messages for a compiler session' })
  getMessages(@Param('id') id: string, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.getMessages(id, user);
  }

  @Post('sessions/:id/messages')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'send_message', entity: 'session' })
  @ApiOperation({ summary: 'Send a message in a compiler session' })
  sendMessage(@Param('id') id: string, @Body() dto: SendMessageDto, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.sendMessage(id, dto, user);
  }

  // ---- Requirements ----

  @Get('sessions/:id/requirements')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get requirements for a compiler session' })
  getRequirements(@Param('id') id: string, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.getRequirements(id, user);
  }

  @Patch('requirements/:id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update_req', entity: 'requirement' })
  @ApiOperation({ summary: 'Update a requirement in a session' })
  updateRequirement(@Param('id') id: string, @Body() dto: UpdateRequirementDto, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.updateRequirement(id, dto.value, dto.status, user);
  }

  // ---- Knowledge ----

  @Get('knowledge')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List knowledge entries' })
  listKnowledge(@Query('category') category?: string) {
    return this.service.listKnowledge(category);
  }

  @Get('knowledge/search')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Search knowledge entries' })
  searchKnowledge(@Query('q') query: string) {
    return this.service.searchKnowledge(query);
  }

  @Get('knowledge/:id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get a knowledge entry by ID' })
  getKnowledge(@Param('id') id: string) {
    return this.service.getKnowledge(id);
  }

  @Post('knowledge')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'knowledge' })
  @ApiOperation({ summary: 'Create a new knowledge entry' })
  createKnowledge(@Body() dto: CreateKnowledgeEntryDto) {
    return this.service.createKnowledge(dto);
  }

  @Delete('knowledge/:id')
  @Roles('admin')
  @AuditLog({ action: 'delete', entity: 'knowledge' })
  @ApiOperation({ summary: 'Delete a knowledge entry' })
  deleteKnowledge(@Param('id') id: string) {
    return this.service.deleteKnowledge(id);
  }

  // ---- Compiled executions ----

  @Get('executions')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List persisted compiled execution objects' })
  listExecutions(@Query('limit') limit?: string) {
    return this.service.listCompiledExecutions(parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 300 }));
  }

  @Post('executions')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Persist a compiled execution object (upsert by configId)' })
  saveExecution(@Body() dto: SaveCompiledExecutionDto, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.saveCompiledExecution(dto, user);
  }

  @Delete('executions/:id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'delete', entity: 'compiledExecution' })
  @ApiOperation({ summary: 'Delete a persisted compiled execution object' })
  deleteExecution(@Param('id') id: string, @CurrentUser() user?: { sub?: string; role?: string }) {
    return this.service.deleteCompiledExecution(id, user);
  }

  // ---- Stats ----

  @Get('stats')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get compiler statistics' })
  getStats(@CurrentUser('sub') userId?: string) {
    return this.service.getStats(userId);
  }
}
