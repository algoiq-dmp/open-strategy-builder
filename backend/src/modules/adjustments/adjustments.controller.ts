import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AdjustmentsService } from './adjustments.service';
import { CreateAdjustmentDto, UpdateAdjustmentDto, ReorderAdjustmentsDto } from './dto/adjustments.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';

@ApiTags('adjustments')
@Controller('adjustments')
@UseGuards(AuthGuard('jwt'))
export class AdjustmentsController {
  constructor(private readonly service: AdjustmentsService) {}

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List all adjustments' })
  findAll() { return this.service.findAll(); }

  @Get(':id')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get an adjustment by ID' })
  findOne(@Param('id') id: string) { return this.service.findOne(id); }

  @Post()
  @Roles('admin', 'trader')
  @AuditLog({ action: 'create', entity: 'adjustment' })
  @ApiOperation({ summary: 'Create a new adjustment' })
  create(@Body() dto: CreateAdjustmentDto) { return this.service.create(dto as unknown as Record<string, unknown>); }

  @Put(':id')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'update', entity: 'adjustment' })
  @ApiOperation({ summary: 'Update an adjustment' })
  update(@Param('id') id: string, @Body() dto: UpdateAdjustmentDto) { return this.service.update(id, dto as unknown as Record<string, unknown>); }

  @Delete(':id')
  @Roles('admin')
  @AuditLog({ action: 'delete', entity: 'adjustment' })
  @ApiOperation({ summary: 'Delete an adjustment' })
  remove(@Param('id') id: string) { return this.service.remove(id); }

  @Post('reorder')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'reorder', entity: 'adjustment' })
  @ApiOperation({ summary: 'Reorder adjustments' })
  reorder(@Body() dto: ReorderAdjustmentsDto) { return this.service.reorder(dto.ids); }
}
