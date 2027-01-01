import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpException,
  Optional,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { ExecutionServiceAuthService } from './execution-service-auth.service';
import { ServiceHandshakeDto } from './dto/service-handshake.dto';
import { IntegrationSettingsService } from './integration-settings.service';

/**
 * Signed service handshake used by Kuber Alpha Settings and by the Strategy
 * Factory -> Kuber Alpha Settings test. No business side effects, no orders.
 *
 * Relocated from the retired `execution` module while preserving the exact
 * public path (`POST /api/execution/service/handshake`) and HMAC contract so
 * existing Kuber Alpha callbacks keep working.
 */
@ApiTags('integration-settings')
@Controller('execution')
export class IntegrationServiceHandshakeController {
  constructor(
    private readonly serviceAuth: ExecutionServiceAuthService,
    @Optional() private readonly integrationSettings?: IntegrationSettingsService,
  ) {}

  @Public()
  @Post('service/handshake')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Verify a signed service handshake (optional signed callback to Kuber Alpha)',
  })
  async serviceHandshake(
    @Req() request: RawBodyRequest<Request>,
    @Body() dto: ServiceHandshakeDto,
    @Headers() headers: Record<string, unknown>,
  ) {
    const rawBody =
      request.rawBody ?? Buffer.from(JSON.stringify(dto ?? {}), 'utf8');
    const path = (
      request.originalUrl ??
      request.url ??
      '/api/execution/service/handshake'
    ).split('?')[0];
    const verification = await this.serviceAuth.verify({
      method: request.method ?? 'POST',
      path,
      rawBody,
      headers: request.headers as Record<string, unknown>,
    });
    if (!verification.ok) {
      throw new HttpException(
        { code: verification.code, message: verification.message },
        verification.status ?? 401,
      );
    }
    const headerServiceId = headers['x-service-id'];
    const verifiedServiceId =
      (Array.isArray(headerServiceId) ? headerServiceId[0] : headerServiceId) ??
      null;
    let callback: Record<string, unknown> | null = null;
    if (dto?.verifyCallback === true) {
      if (!this.integrationSettings) {
        callback = {
          ok: false,
          status: 0,
          serviceId: null,
          latencyMs: 0,
          message: 'Strategy Factory integration settings are unavailable',
        };
      } else {
        const result = await this.integrationSettings.callKuberAlphaHandshake(false);
        callback = {
          ok: result.ok,
          status: result.status,
          serviceId: result.verifiedServiceId,
          latencyMs: result.latencyMs,
          message: result.message,
        };
      }
    }
    return {
      ok: callback ? callback.ok === true : true,
      service: 'strategy-factory',
      verifiedServiceId,
      handshakeId: randomUUID().replace(/-/g, ''),
      timestampUtc: new Date().toISOString(),
      callback,
    };
  }
}
