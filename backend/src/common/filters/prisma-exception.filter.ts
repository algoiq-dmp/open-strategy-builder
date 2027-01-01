import { ExceptionFilter, Catch, ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

/**
 * Exception filter that catches Prisma Client known request errors
 * and translates them into consistent HTTP JSON responses.
 *
 * Supported Prisma error codes:
 *   P2002 — Unique constraint violation (409 Conflict)
 *   P2025 — Record not found (404 Not Found)
 *   P2003 — Foreign key constraint failed (400 Bad Request)
 *   P2014 — Required relation violation (400 Bad Request)
 *   P2016 — Query interpretation error (400 Bad Request)
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  /**
   * Handles a Prisma known request error and returns an appropriate HTTP response.
   * @param exception - The Prisma client error
   * @param host - The arguments host providing access to request/response
   */
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.BAD_REQUEST;
    let message = 'Database error';
    let code = 'DB_ERROR';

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

    response.status(status).json({
      success: false,
      statusCode: status,
      code,
      message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
