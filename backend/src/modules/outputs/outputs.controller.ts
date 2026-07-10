import { Controller, Get, Post, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { OutputsService } from './outputs.service';

@Controller('outputs')
@UseGuards(AuthGuard('jwt'))
export class OutputsController {
  constructor(private readonly service: OutputsService) {}

  @Post('generate/:strategyId')
  generate(@Param('strategyId') strategyId: string) {
    return this.service.generate(strategyId);
  }
}
