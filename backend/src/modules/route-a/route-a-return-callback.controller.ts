import {
  Controller,
  HttpCode,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { WebhookRoute } from '../../common/throttle-config';
import { RouteAReturnService } from './route-a-return.service';

/**
 * Signed Route A return-event callback from Kuber Alpha / Main Kuber Alpha.
 * Path is frozen: POST /api/integration/kuber-alpha/route-a/return-events.
 * Raw body is preserved for HMAC verification; no cookie/JWT auth.
 */
@ApiTags('route-a')
@Controller('integration/kuber-alpha/route-a')
export class RouteAReturnCallbackController {
  constructor(private readonly returns: RouteAReturnService) {}

  @Public()
  @Post('return-events')
  @HttpCode(200)
  @SkipThrottle({ default: true })
  @WebhookRoute()
  @ApiOperation({ summary: 'Signed Kuber Alpha Route A return-event callback (at-least-once, deduped)' })
  returnEvent(@Req() request: RawBodyRequest<Request>) {
    const rawBody =
      request.rawBody ??
      Buffer.from(
        typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {}),
        'utf8',
      );
    return this.returns.handleReturnEvent(
      rawBody,
      (request.headers ?? {}) as Record<string, unknown>,
    );
  }
}
