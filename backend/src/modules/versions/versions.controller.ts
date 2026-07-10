import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { VersionsService } from './versions.service';

@Controller('versions')
@UseGuards(AuthGuard('jwt'))
export class VersionsController {
  constructor(private readonly service: VersionsService) {}

  @Get(':strategyId')
  findVersions(@Param('strategyId') strategyId: string) {
    return this.service.findVersions(strategyId);
  }

  @Post(':strategyId')
  createVersion(@Param('strategyId') strategyId: string, @Body('changes') changes?: string) {
    return this.service.createVersion(strategyId, changes);
  }

  @Post('rollback/:strategyId/:versionId')
  rollback(@Param('strategyId') strategyId: string, @Param('versionId') versionId: string) {
    return this.service.rollback(strategyId, versionId);
  }
}
