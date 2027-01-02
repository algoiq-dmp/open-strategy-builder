import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { GaneshCandle, GaneshClient, GaneshError } from './ganesh.client';
import {
  GaneshFreshnessResult,
  evaluateGaneshFreshness,
} from './ganesh-freshness.gate';

export interface GaneshOhlcInput {
  token: number;
  instrument?: string;
  bucketSize?: string;
  from?: number;
  to?: number;
  lookbackMinutes?: number;
  cursor?: number | null;
  pageSize?: number;
  strategy?: string;
  algoIqToken?: number;
  requireFresh?: boolean;
  maxAgeMs?: number;
  maxPages?: number;
}

export interface GaneshValidatedOhlc {
  source: 'GANESH';
  request: {
    token: number;
    instrument: string;
    bucketSize: string;
    from: number;
    to: number;
    pageSize: number;
  };
  pages: number;
  candles: GaneshCandle[];
  freshness: GaneshFreshnessResult;
  usedInDecision: boolean;
}

/**
 * Ganesh-backed market-data service with a fail-closed freshness/data-quality
 * gate. It only reads OHLC data; no orders/strategies are touched.
 */
@Injectable()
export class GaneshMarketDataService {
  constructor(private readonly client: GaneshClient) {}

  status() {
    return {
      engine: 'ganesh',
      ...this.client.status(),
      readOnly: true,
    };
  }

  async getOhlc(input: GaneshOhlcInput): Promise<GaneshValidatedOhlc> {
    const now = Date.now();
    const to = input.to ?? now;
    const lookbackMinutes = input.lookbackMinutes ?? 60;
    const from =
      input.from ??
      to - Math.max(1, lookbackMinutes) * 60_000;
    const bucketSize = input.bucketSize ?? '1 min';
    const instrument = input.instrument ?? 'IXCM';
    const pageSize = input.pageSize ?? 500;
    const requireFresh = input.requireFresh ?? true;
    const maxAgeMs = input.maxAgeMs ?? this.client.defaultMaxAgeMs;

    try {
      const result = await this.client.getOhlc(
        {
          token: input.token,
          instrument,
          bucketSize,
          from,
          to,
          cursor: input.cursor ?? null,
          pageSize,
          strategy: input.strategy ?? 'STRATEGY_FACTORY',
          algoIqToken: input.algoIqToken ?? 0,
        },
        { maxPages: input.maxPages },
      );

      const freshness = evaluateGaneshFreshness(result.candles, {
        now,
        maxAgeMs,
      });

      if (freshness.status === 'INVALID') {
        throw new HttpException(
          {
            code: 'GANESH_DATA_INVALID',
            message: 'Ganesh OHLC data failed integrity validation',
            freshness,
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      if (requireFresh && freshness.status !== 'FRESH') {
        throw new HttpException(
          {
            code: freshness.status === 'EMPTY' ? 'GANESH_DATA_EMPTY' : 'GANESH_DATA_STALE',
            message:
              freshness.status === 'EMPTY'
                ? 'Ganesh returned no candles for the requested range'
                : 'Ganesh OHLC data is stale; freshness gate blocked the request',
            freshness,
          },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      return {
        source: 'GANESH',
        request: {
          token: input.token,
          instrument,
          bucketSize,
          from,
          to,
          pageSize,
        },
        pages: result.pages,
        candles: result.candles,
        freshness,
        usedInDecision: false,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof GaneshError) {
        throw this.toHttpException(error);
      }
      throw error;
    }
  }

  private toHttpException(error: GaneshError): HttpException {
    const status =
      error.code === 'GANESH_INVALID_REQUEST'
        ? HttpStatus.BAD_REQUEST
        : error.code === 'GANESH_CONFIG_INVALID'
          ? HttpStatus.SERVICE_UNAVAILABLE
          : error.code === 'GANESH_UNREACHABLE' || error.code === 'GANESH_TIMEOUT'
            ? HttpStatus.SERVICE_UNAVAILABLE
            : HttpStatus.BAD_GATEWAY;
    return new HttpException(
      {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
        ...(error.statusCode ? { upstreamStatus: error.statusCode } : {}),
      },
      status,
    );
  }
}
