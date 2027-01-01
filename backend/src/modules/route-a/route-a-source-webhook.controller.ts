import {
  Controller,
  HttpCode,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { WebhookRoute } from '../../common/throttle-config';
import { RouteASourceIntakeService } from './route-a-source-intake.service';

/**
 * Public provider webhook for Route A source intake (Sprint 4).
 * Signature is verified inside the service using the source's sealed webhook
 * secret (HMAC-SHA256 or provider shared-secret header). Uses the dedicated
 * webhook throttle bucket, not the interactive API bucket.
 */
@ApiTags('external-sources')
@Controller('external-sources')
export class RouteASourceWebhookController {
  constructor(private readonly intake: RouteASourceIntakeService) {}

  @Public()
  @Post(':id/webhook')
  @HttpCode(200)
  @SkipThrottle({ default: true })
  @WebhookRoute()
  @ApiOperation({ summary: 'Signed provider webhook intake for Route A (after signature verification)' })
  webhook(@Param('id') id: string, @Req() request: RawBodyRequest<Request>) {
    const rawBody =
      request.rawBody ??
      Buffer.from(
        typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {}),
        'utf8',
      );
    const remoteIp = request.ip ?? (request.socket as any)?.remoteAddress ?? null;
    return this.intake.ingestWebhook(
      id,
      rawBody,
      (request.headers ?? {}) as Record<string, unknown>,
      remoteIp,
    );
  }
}
