import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BaseStrategyStatus, CreationMode } from '@prisma/client';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateRuleTemplateDto, UpdateRuleTemplateDto } from './dto/external-source.dto';
import { RuleTemplateService } from './rule-template.service';

/**
 * Sprint 22 — Part 11 strategy-configuration endpoints.
 *
 * A rule template is the reusable configuration the user authors once. Editing
 * it appends a configuration version; it never rewrites an open instance.
 */

@ApiTags('rule-templates')
@Controller('rule-templates')
export class RuleTemplatesController {
  constructor(private readonly templates: RuleTemplateService) {}

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List reusable rule templates' })
  list(
    @Query('sourceId') sourceId?: string,
    @Query('externalStrategyId') externalStrategyId?: string,
    @Query('creationMode') creationMode?: CreationMode,
    @Query('isActive') isActive?: string,
    @Query('baseStrategyId') baseStrategyId?: string,
  ) {
    return this.templates.list({
      sourceId,
      externalStrategyId,
      creationMode,
      isActive: isActive === undefined ? undefined : isActive === 'true' || isActive === '1',
      baseStrategyId,
    });
  }

  @Post()
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'ruleTemplate' })
  @ApiOperation({ summary: 'Create the reusable rule template for an external strategy' })
  create(@Body() dto: CreateRuleTemplateDto, @CurrentUser('sub') userId?: string) {
    return this.templates.create(dto, userId);
  }

  @Get(':id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get a rule template with its recent configuration versions' })
  findOne(@Param('id') id: string) {
    return this.templates.findOne(id);
  }

  @Patch(':id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update', entity: 'ruleTemplate' })
  @ApiOperation({ summary: 'Update a rule template; a risk change appends a new config version' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateRuleTemplateDto,
    @CurrentUser('sub') userId?: string,
  ) {
    return this.templates.update(id, dto, userId);
  }

  @Get(':id/versions')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List every saved configuration version of a rule template' })
  versions(@Param('id') id: string) {
    return this.templates.listVersions(id);
  }

  @Post(':id/activate')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'activate', entity: 'ruleTemplate' })
  @ApiOperation({ summary: 'Activate a template so new signals may bind to it' })
  activate(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.templates.update(
      id,
      { isActive: true, status: BaseStrategyStatus.ACTIVE },
      userId,
    );
  }

  @Post(':id/deactivate')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'deactivate', entity: 'ruleTemplate' })
  @ApiOperation({ summary: 'Deactivate a template without touching open instances' })
  deactivate(@Param('id') id: string, @CurrentUser('sub') userId?: string) {
    return this.templates.setActive(id, false, userId);
  }
}
