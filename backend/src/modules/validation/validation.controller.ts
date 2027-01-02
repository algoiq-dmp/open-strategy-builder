import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ValidationService } from './validation.service';
import { ValidateStrategyDto } from './dto/validation.dto';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('validation')
@Controller('validation')
@UseGuards(AuthGuard('jwt'))
export class ValidationController {
  constructor(private readonly service: ValidationService) {}

  @Post()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Validate a strategy' })
  validate(@Body() dto: ValidateStrategyDto) {
    return this.service.validate(dto.strategy);
  }
}
