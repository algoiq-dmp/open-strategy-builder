import { describe, it, expect } from 'vitest';
import {
  buildThrottlerOptions,
  isWebhookThrottledRoute,
  loadThrottleSettings,
} from '../common/throttle-config';

/**
 * Throttle settings. The provider webhook route was retired from Strategy
 * Factory in Stage 2, but the shared throttle configuration retains its
 * optional webhook bucket for future integration endpoints; these tests cover
 * the pure settings and metadata helpers.
 */

describe('throttle settings (Sprint 30)', () => {
  it('uses the documented defaults', () => {
    expect(loadThrottleSettings({})).toEqual({
      apiLimit: 60,
      apiTtlMs: 60000,
      webhookLimit: 600,
      webhookTtlMs: 60000,
    });
  });

  it('reads positive integer overrides and ignores invalid values', () => {
    expect(
      loadThrottleSettings({
        API_THROTTLE_LIMIT: '120',
        API_THROTTLE_TTL_MS: '30000',
        WEBHOOK_THROTTLE_LIMIT: '1200',
        WEBHOOK_THROTTLE_TTL_MS: '10000',
      }),
    ).toEqual({ apiLimit: 120, apiTtlMs: 30000, webhookLimit: 1200, webhookTtlMs: 10000 });

    expect(
      loadThrottleSettings({
        API_THROTTLE_LIMIT: '0',
        API_THROTTLE_TTL_MS: 'abc',
        WEBHOOK_THROTTLE_LIMIT: '-5',
        WEBHOOK_THROTTLE_TTL_MS: '1.5',
      }),
    ).toEqual({ apiLimit: 60, apiTtlMs: 60000, webhookLimit: 600, webhookTtlMs: 60000 });
  });

  it('builds named default and webhook buckets; only webhook-decorated handlers skip the default bucket', () => {
    const options = buildThrottlerOptions({});
    expect(options.map((option) => option.name)).toEqual(['default', 'webhook']);
    const defaultOption = options.find((option) => option.name === 'default')!;
    const webhookOption = options.find((option) => option.name === 'webhook')!;
    expect(defaultOption.skipIf).toBeUndefined();

    const plainContext = {
      getHandler: () => () => undefined,
      getClass: () => class {},
    } as any;
    expect(isWebhookThrottledRoute(plainContext)).toBe(false);
    expect(webhookOption.skipIf!(plainContext)).toBe(true);
    expect(defaultOption.limit).toBe(60);
    expect(webhookOption.limit).toBe(600);
  });
});
