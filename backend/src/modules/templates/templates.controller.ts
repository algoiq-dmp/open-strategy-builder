import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { TemplatesService } from './templates.service';
import { ListTemplatesQueryDto } from './dto/templates.dto';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('templates')
@Controller('templates')
@UseGuards(AuthGuard('jwt'))
export class TemplatesController {
  constructor(private readonly service: TemplatesService) {}

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List all templates' })
  findAll(@Query() query: ListTemplatesQueryDto) { return this.service.findAll(query.type); }

  @Get('library')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Get the template library' })
  getLibrary() { return this.service.getLibrary(); }
}
