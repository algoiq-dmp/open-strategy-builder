import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let code = 'INTERNAL_ERROR';
    let extra: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const r = res as Record<string, unknown>;
        const rawMessage = r.message;
        message = Array.isArray(rawMessage)
          ? rawMessage.join(', ')
          : typeof rawMessage === 'string'
            ? rawMessage
            : exception.message;
        code = typeof r.code === 'string' ? r.code : `HTTP_${status}`;
        // Preserve structured HttpException payloads (e.g. readiness `checks`,
        // validation `details`, `error`) without allowing them to override the
        // standard envelope fields.
        const { message: _m, code: _c, statusCode: _s, ...rest } = r;
        extra = rest;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // Keep Prisma mappings deterministic regardless of filter registration order.
      switch (exception.code) {
        case 'P2002':
          status = HttpStatus.CONFLICT;
          message = 'Resource already exists';
          code = 'DUPLICATE_RESOURCE';
          break;
        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          message = 'Resource not found';
          code = 'NOT_FOUND';
          break;
        case 'P2003':
          status = HttpStatus.BAD_REQUEST;
          message = 'Referenced resource does not exist';
          code = 'FOREIGN_KEY_ERROR';
          break;
        case 'P2014':
          status = HttpStatus.BAD_REQUEST;
          message = 'Required relation violation';
          code = 'RELATION_ERROR';
          break;
        case 'P2016':
          status = HttpStatus.BAD_REQUEST;
          message = 'Query interpretation error';
          code = 'QUERY_ERROR';
          break;
        default:
          status = HttpStatus.INTERNAL_SERVER_ERROR;
          message = 'Unexpected database error';
          code = `DB_${exception.code}`;
          this.logger.error(`Prisma error ${exception.code}: ${exception.message}`);
      }
    } else if (exception instanceof Error) {
      // Never leak internal error messages (Prisma validation/connection details)
      // to clients; log the full details server-side.
      code = 'INTERNAL_ERROR';
      this.logger.error(`Unhandled: ${exception.message}`, exception.stack);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      code,
      message,
      ...extra,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
