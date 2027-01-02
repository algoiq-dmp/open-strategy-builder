import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { IntegrationSettingsService } from './integration-settings.service';

export class SaveKuberAlphaIntegrationDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  username?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  password?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serviceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  apiKey?: string;
}

@ApiTags('integration-settings')
@Controller('integration-settings')
export class IntegrationSettingsController {
  constructor(private readonly settings: IntegrationSettingsService) {}

  @Get('kuber-alpha')
  @Roles('admin')
  @ApiOperation({
    summary: 'Kuber Alpha integration settings status (masked; secrets are never returned)',
  })
  getKuberAlphaSettings() {
    return this.settings.getStatus();
  }

  @Put('kuber-alpha')
  @Roles('admin')
  @AuditLog({ action: 'update_kuber_alpha_integration', entity: 'integrationSettings' })
  @ApiOperation({
    summary: 'Save encrypted Kuber Alpha connection credentials and shared service API key',
  })
  saveKuberAlphaSettings(
    @Body() dto: SaveKuberAlphaIntegrationDto,
    @Req() req: any,
  ) {
    const actor =
      req?.user?.email || req?.user?.name || req?.user?.sub || 'admin';
    return this.settings.save(dto, actor);
  }

  @Post('kuber-alpha/handshake')
  @HttpCode(200)
  @Roles('admin')
  @AuditLog({ action: 'test_kuber_alpha_handshake', entity: 'integrationSettings' })
  @ApiOperation({
    summary:
      'Verify Kuber Alpha login, SF -> KA signed handshake and KA -> SF signed callback',
  })
  testKuberAlphaHandshake() {
    return this.settings.testHandshake();
  }
}
