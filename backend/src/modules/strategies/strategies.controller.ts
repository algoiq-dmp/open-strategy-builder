import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { StrategiesService } from './strategies.service';
import { CreateStrategyDto, UpdateStrategyDto, CreateLegDto, UpdateLegDto } from './dto/strategy.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('strategies')
export class StrategiesController {
  constructor(private readonly service: StrategiesService) {}

  // ---- Family Templates (must be before :id routes) ----

  @Get('families')
  getFamilies() {
    return this.service.getFamilies();
  }

  @Get('families/:family/defaults')
  getFamilyDefaults(@Param('family') family: string) {
    return this.service.getFamilyDefaults(family);
  }

  // ---- Strategy CRUD ----

  @UseGuards(AuthGuard('jwt'))
  @Get()
  findAll(@Query() params: { status?: string; search?: string; market?: string }) {
    return this.service.findAll(params);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post()
  create(@Body() dto: CreateStrategyDto, @CurrentUser('sub') userId?: string) {
    return this.service.create({ ...dto, ownerId: userId });
  }

  @UseGuards(AuthGuard('jwt'))
  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateStrategyDto) {
    return this.service.update(id, dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Roles('admin', 'trader')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':id/duplicate')
  duplicate(@Param('id') id: string) {
    return this.service.duplicate(id);
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body('status') status: string) {
    return this.service.updateStatus(id, status);
  }

  // ---- Leg CRUD ----

  @Get(':id/legs')
  findAllLegs(@Param('id') strategyId: string) {
    return this.service.findAllLegs(strategyId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':id/legs')
  createLeg(@Param('id') strategyId: string, @Body() dto: CreateLegDto) {
    return this.service.createLeg(strategyId, dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Put(':id/legs/:legId')
  updateLeg(@Param('id') strategyId: string, @Param('legId') legId: string, @Body() dto: UpdateLegDto) {
    return this.service.updateLeg(strategyId, legId, dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete(':id/legs/:legId')
  removeLeg(@Param('id') strategyId: string, @Param('legId') legId: string) {
    return this.service.removeLeg(strategyId, legId);
  }

  @UseGuards(AuthGuard('jwt'))
  @Put(':id/legs')
  replaceAllLegs(@Param('id') strategyId: string, @Body() legs: CreateLegDto[]) {
    return this.service.replaceAllLegs(strategyId, legs);
  }
}
