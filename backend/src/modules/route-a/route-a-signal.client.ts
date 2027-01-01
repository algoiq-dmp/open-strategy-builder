import { Injectable } from '@nestjs/common';
import { buildServiceAuthHeaders } from '../../common/service-auth/service-auth';
import type { RouteAConfig } from './route-a.config';

export interface RouteASignalHttpOutcome {
  httpStatus: number | null;
  body: any | null;
  text: string;
  timedOut: boolean;
  networkError: string | null;
}

/**
 * Signed HTTP client for Main Kuber Alpha Route A signal intake/status.
 *
 * Uses the same service HMAC scheme as S6:
 *  X-Service-Id/Timestamp/Nonce/Signature over
 *  METHOD\nPATH\nsha256_hex(rawBody)\ntimestamp\nnonce.
 *
 * No JWT fallback, no Middleware/Vega/broker URLs. Caller controls timeouts and
 * must not blindly resend unknown outcomes.
 */
@Injectable()
export class RouteASignalClient {
  private buildHeaders(config: RouteAConfig, method: string, path: string, rawBody: string): Record<string, string> {
    if (!config.hasServiceSecret) throw new Error('ROUTE_A_SERVICE_SECRET_MISSING');
    return buildServiceAuthHeaders({
      method,
      path,
      rawBody,
      secret: config.serviceSecret,
      serviceId: config.serviceId,
    });
  }

  private async request(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<{ httpStatus: number | null; body: any | null; text: string; timedOut: boolean; networkError: string | null }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      const text = await response.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      return { httpStatus: response.status, body, text, timedOut: false, networkError: null };
    } catch (error) {
      const name = (error as Error)?.name;
      if (name === 'AbortError') {
        return {
          httpStatus: null,
          body: null,
          text: '',
          timedOut: true,
          networkError: `timeout after ${timeoutMs}ms`,
        };
      }
      return {
        httpStatus: null,
        body: null,
        text: '',
        timedOut: false,
        networkError: (error as Error)?.message || String(error),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async submitSignal(outbox: any, config: RouteAConfig): Promise<RouteASignalHttpOutcome> {
    const rawBody = JSON.stringify(outbox?.requestPayload ?? {});
    const path = config.signalPath;
    const headers = this.buildHeaders(config, 'POST', path, rawBody);
    return this.request(
      `${config.baseUrl}${path}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...headers,
          'Idempotency-Key': String(outbox.idempotencyKey),
          'X-Correlation-Id': String(outbox.correlationId),
        },
        body: rawBody,
      },
      config.timeoutMs,
    );
  }

  signalStatusPath(config: RouteAConfig, signalId: string): string {
    return config.statusPath.replace('{signalId}', encodeURIComponent(signalId));
  }

  async getSignalStatus(signalId: string, config: RouteAConfig): Promise<RouteASignalHttpOutcome> {
    const path = this.signalStatusPath(config, signalId);
    const headers = this.buildHeaders(config, 'GET', path, '');
    return this.request(
      `${config.baseUrl}${path}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...headers,
        },
      },
      config.timeoutMs,
    );
  }
}
