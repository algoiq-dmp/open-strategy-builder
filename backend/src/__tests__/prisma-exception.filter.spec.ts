import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PrismaExceptionFilter } from '../common/filters/prisma-exception.filter';
import { Prisma } from '@prisma/client';
import { ArgumentsHost, HttpStatus } from '@nestjs/common';

describe('PrismaExceptionFilter', () => {
  let filter: PrismaExceptionFilter;

  const makeHost = (url: string) => {
    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const response = { status };
    const request = { url };
    return {
      switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }),
    } as unknown as ArgumentsHost;
  };

  beforeEach(() => {
    filter = new PrismaExceptionFilter();
  });

  const makeError = (code: string) => {
    return new Prisma.PrismaClientKnownRequestError('Test error', {
      code,
      clientVersion: '6.0.1',
    });
  };

  it('should return 409 Conflict for P2002 duplicate', () => {
    const host = makeHost('/api/strategies');
    filter.catch(makeError('P2002'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'DUPLICATE_RESOURCE', statusCode: 409 }),
    );
  });

  it('should return 404 Not Found for P2025 record not found', () => {
    const host = makeHost('/api/strategies/123');
    filter.catch(makeError('P2025'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'NOT_FOUND', statusCode: 404 }),
    );
  });

  it('should return 400 for P2003 foreign key error', () => {
    const host = makeHost('/api/adjustments');
    filter.catch(makeError('P2003'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'FOREIGN_KEY_ERROR' }),
    );
  });

  it('should return 400 for P2014 relation violation', () => {
    const host = makeHost('/api/strategies');
    filter.catch(makeError('P2014'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'RELATION_ERROR' }),
    );
  });

  it('should return 400 for P2016 query error', () => {
    const host = makeHost('/api/knowledge');
    filter.catch(makeError('P2016'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'QUERY_ERROR' }),
    );
  });

  it('should return 500 for unknown Prisma error codes', () => {
    const host = makeHost('/api/unknown');
    filter.catch(makeError('P9999'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'DB_P9999', statusCode: 500 }),
    );
  });

  it('should include path and timestamp in response', () => {
    const host = makeHost('/api/strategies');
    filter.catch(makeError('P2002'), host);
    const res = host.switchToHttp().getResponse();
    expect(res.status().json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        path: '/api/strategies',
        timestamp: expect.any(String),
      }),
    );
  });
});
