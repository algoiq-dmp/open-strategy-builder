import { Controller, Post, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { OutputsService } from './outputs.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';

@ApiTags('outputs')
@Controller('outputs')
@UseGuards(AuthGuard('jwt'))
export class OutputsController {
  constructor(private readonly service: OutputsService) {}

  @Post('generate/:strategyId')
  @Roles('admin', 'trader')
  @AuditLog({ action: 'generate', entity: 'output' })
  @ApiOperation({ summary: 'Generate outputs for a strategy' })
  generate(@Param('strategyId') strategyId: string) {
    return this.service.generate(strategyId);
  }
}
