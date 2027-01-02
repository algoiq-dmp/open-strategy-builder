import { BadRequestException, Body, Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { GaneshMarketDataService } from './market-data.service';
import { LakshmiLiveService } from './lakshmi-live.service';

/** Upper bound on concurrent SSE market-data streams (one per open browser tab). */
const MAX_LIVE_STREAM_CLIENTS = 64;

function parseOptionalNumber(value: string | undefined, name: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a finite number` });
  }
  return parsed;
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value === '') return defaultValue;
  if (['false', '0', 'no', 'off'].includes(value.toLowerCase())) return false;
  if (['true', '1', 'yes', 'on'].includes(value.toLowerCase())) return true;
  return defaultValue;
}

/**
 * Ganesh OHLC endpoint with validation/freshness gate.
 * Read-only. No orders, no strategy actions.
 */
@ApiTags('market-data')
@Controller('market-data')
export class MarketDataController {
  constructor(
    private readonly ganesh: GaneshMarketDataService,
    private readonly live: LakshmiLiveService,
  ) {}

  @Get('live/status')
  @SkipThrottle({ default: true })
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Lakshmi Algo WebSocket status (API v1.0 / wire protocol 2.2, token masked)' })
  liveStatus() {
    return this.live.getStatus();
  }

  @Get('live/ticks')
  @SkipThrottle({ default: true })
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Latest Level 1/2 ticks from the live Lakshmi Algo WebSocket feed' })
  liveTicks() {
    const ticks = this.live.getTicks();
    return { count: ticks.length, ticks };
  }

  @Get('live/quotes')
  @SkipThrottle({ default: true })
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Live index quotes mapped from the Lakshmi Algo WebSocket feed' })
  liveQuotes() {
    const quotes = this.live.getQuotes();
    return { count: quotes.length, quotes };
  }

  @Get('live/snapshot')
  @SkipThrottle({ default: true })
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Combined live feed status, quotes and latest ticks' })
  liveSnapshot() {
    return this.live.getSnapshot();
  }

  /**
   * Server-Sent Events stream of coalesced live snapshots (Sprint 4 realtime
   * push). Replaces the 1-second REST snapshot poll in the browser; the REST
   * snapshot endpoint stays available as the fallback path. Read-only.
   */
  @Get('live/stream')
  @SkipThrottle({ default: true })
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'SSE stream of coalesced live feed snapshots (read-only)' })
  liveStream(@Req() req: Request, @Res() res: Response) {
    const stats = this.live.getStreamStats() as { clients?: number };
    if ((stats.clients ?? 0) >= MAX_LIVE_STREAM_CLIENTS) {
      res.status(503).json({
        code: 'LIVE_STREAM_CAPACITY_REACHED',
        message: 'Too many concurrent live market streams; retry shortly.',
      });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    let cleaned = false;
    let unsubscribe = () => {};
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      unsubscribe();
    }
    const write = (event: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        cleanup();
      }
    };

    // Tell the browser how quickly to reconnect and push an immediate first
    // frame so the UI never waits for the first tick.
    if (!closed && !res.writableEnded) {
      try {
        res.write('retry: 2000\n\n');
      } catch {
        // connection already closed; cleanup below handles listener removal
      }
    }
    const initial = this.live.getSnapshot() as Record<string, unknown>;
    write('snapshot', {
      ...initial,
      sentAtUtc: new Date().toISOString(),
      streamSeq: 0,
    });
    if (closed) return;

    unsubscribe = this.live.subscribeStream((frame) => write('snapshot', frame));
    heartbeat = setInterval(() => {
      if (closed || res.writableEnded) return;
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        cleanup();
      }
    }, 15000);
    (heartbeat as any).unref?.();

    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  @Post('live/subscribe')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Subscribe/unsubscribe a token on the live Lakshmi Algo WebSocket feed' })
  liveSubscribe(@Body() body: unknown) {
    const result = this.live.subscribe(body);
    if (!result.ok) {
      throw new BadRequestException({ code: result.code, message: result.message });
    }
    return result;
  }

  @Post('live/options/atm-subscribe')
  @Roles('admin', 'trader')
  @ApiOperation({
    summary:
      'Resolve nearest-expiry ATM CE/PE tokens from Surya FO master and subscribe them on the live WebSocket feed',
  })
  async liveAtmOptions(@Body() body: Record<string, unknown> | undefined) {
    const result = await this.live.subscribeAtmOptions(body ?? {});
    if (!result.ok) {
      throw new BadRequestException({ code: result.code, message: result.message });
    }
    return result;
  }

  @Post('live/connect')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Request the live Lakshmi Algo WebSocket connection' })
  liveConnect() {
    this.live.connect();
    return this.live.getStatus();
  }

  @Post('live/disconnect')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Close the live Lakshmi Algo WebSocket connection' })
  liveDisconnect() {
    this.live.disconnect();
    return this.live.getStatus();
  }

  @Get('ganesh/status')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Ganesh client configuration status (no credentials returned)' })
  status() {
    return this.ganesh.status();
  }

  @Get('ganesh/ohlc')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({
    summary:
      'Fetch Ganesh OHLC with sequence/OHLC-integrity and freshness gate (fails closed on empty/stale/invalid data)',
  })
  async ohlc(@Query() query: Record<string, string | undefined>) {
    const tokenRaw = query.token;
    if (!tokenRaw) {
      throw new BadRequestException({ code: 'INVALID_QUERY', message: 'token is required' });
    }
    const token = Number(tokenRaw);
    if (!Number.isInteger(token) || token <= 0) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: 'token must be a positive integer',
      });
    }
    const from = parseOptionalNumber(query.from, 'from');
    const to = parseOptionalNumber(query.to, 'to');
    const lookbackMinutes = parseOptionalNumber(query.lookbackMinutes, 'lookbackMinutes');
    const pageSize = parseOptionalNumber(query.pageSize, 'pageSize');
    const maxPages = parseOptionalNumber(query.maxPages, 'maxPages');
    const maxAgeMinutes = parseOptionalNumber(query.maxAgeMinutes, 'maxAgeMinutes');
    const cursor = parseOptionalNumber(query.cursor, 'cursor');
    const algoIqToken = parseOptionalNumber(query.algoIqToken, 'algoIqToken');
    const requireFresh = parseBoolean(query.requireFresh, true);

    if (from !== undefined && to !== undefined && from >= to) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: 'from must be less than to',
      });
    }
    if (maxAgeMinutes !== undefined && maxAgeMinutes <= 0) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: 'maxAgeMinutes must be > 0',
      });
    }

    return this.ganesh.getOhlc({
      token,
      instrument: query.instrument || 'IXCM',
      bucketSize: query.bucketSize || '1 min',
      from,
      to,
      lookbackMinutes,
      cursor: cursor ?? null,
      pageSize,
      strategy: query.strategy,
      algoIqToken,
      requireFresh,
      maxAgeMs: maxAgeMinutes !== undefined ? Math.round(maxAgeMinutes * 60_000) : undefined,
      maxPages,
    });
  }
}
