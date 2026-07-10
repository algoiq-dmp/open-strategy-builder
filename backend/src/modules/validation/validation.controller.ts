import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ValidationService } from './validation.service';

@Controller('validation')
@UseGuards(AuthGuard('jwt'))
export class ValidationController {
  constructor(private readonly service: ValidationService) {}

  @Post()
  validate(@Body() strategy: Record<string, unknown>) {
    return this.service.validate(strategy);
  }
}
