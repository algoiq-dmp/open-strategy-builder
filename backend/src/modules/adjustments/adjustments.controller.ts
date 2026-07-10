import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdjustmentsService } from './adjustments.service';

@Controller('adjustments')
@UseGuards(AuthGuard('jwt'))
export class AdjustmentsController {
  constructor(private readonly service: AdjustmentsService) {}

  @Get()
  findAll() { return this.service.findAll(); }

  @Get(':id')
  findOne(@Param('id') id: string) { return this.service.findOne(id); }

  @Post()
  create(@Body() dto: Record<string, unknown>) { return this.service.create(dto); }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: Record<string, unknown>) { return this.service.update(id, dto); }

  @Delete(':id')
  remove(@Param('id') id: string) { return this.service.remove(id); }

  @Post('reorder')
  reorder(@Body('ids') ids: string[]) { return this.service.reorder(ids); }
}
