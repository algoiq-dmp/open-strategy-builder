import { GaneshCandle } from './ganesh.client';

/**
 * Pure freshness/quality gate for Ganesh OHLC candles.
 *
 * Validation order:
 *   1. non-empty
 *   2. numeric/non-NaN OHLC + timestamp
 *   3. OHLC invariants (High >= max(Open, Close), Low <= min(Open, Close))
 *   4. strictly ascending timestamps, no duplicates
 *   5. timestamp not significantly in the future
 *   6. freshness relative to `now` and `maxAgeMs`
 *
 * A failed gate returns `fresh: false` and one or more issue codes; callers
 * must not silently use stale or invalid data.
 */

export interface GaneshFreshnessPolicy {
  maxAgeMs: number;
  now?: number;
  /** Default 60s tolerance for clock skew. */
  maxFutureSkewMs?: number;
}

export type GaneshFreshnessStatus = 'FRESH' | 'STALE' | 'EMPTY' | 'INVALID';

export interface GaneshFreshnessResult {
  status: GaneshFreshnessStatus;
  fresh: boolean;
  candleCount: number;
  latestTimestamp: number | null;
  ageMs: number | null;
  maxAgeMs: number;
  checkedAt: string;
  issues: string[];
}

export function evaluateGaneshFreshness(
  candles: GaneshCandle[],
  policy: GaneshFreshnessPolicy,
): GaneshFreshnessResult {
  const now = policy.now ?? Date.now();
  const maxAgeMs = Number.isFinite(policy.maxAgeMs) && policy.maxAgeMs > 0 ? policy.maxAgeMs : 15 * 60_000;
  const maxFutureSkewMs =
    Number.isFinite(policy.maxFutureSkewMs) && (policy.maxFutureSkewMs as number) >= 0
      ? (policy.maxFutureSkewMs as number)
      : 60_000;
  const issues: string[] = [];
  const checkedAt = new Date(now).toISOString();

  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      status: 'EMPTY',
      fresh: false,
      candleCount: 0,
      latestTimestamp: null,
      ageMs: null,
      maxAgeMs,
      checkedAt,
      issues: ['GANESH_DATA_EMPTY'],
    };
  }

  let invalid = false;
  const seen = new Set<number>();
  let previousTimestamp: number | null = null;
  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i];
    if (!candle || typeof candle !== 'object') {
      invalid = true;
      issues.push(`GANESH_DATA_INVALID: candle[${i}] is not an object`);
      continue;
    }
    const fields: Array<[string, number]> = [
      ['timestamp', candle.timestamp],
      ['open', candle.open],
      ['high', candle.high],
      ['low', candle.low],
      ['close', candle.close],
    ];
    for (const [name, value] of fields) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        invalid = true;
        issues.push(`GANESH_DATA_INVALID: candle[${i}].${name} is not finite`);
      }
    }
    if (typeof candle.timestamp !== 'number' || !Number.isFinite(candle.timestamp) || candle.timestamp <= 0) {
      invalid = true;
      issues.push(`GANESH_DATA_INVALID: candle[${i}].timestamp is invalid`);
    } else {
      if (seen.has(candle.timestamp)) {
        invalid = true;
        issues.push(`GANESH_DATA_DUPLICATE: duplicate timestamp ${candle.timestamp}`);
      }
      seen.add(candle.timestamp);
      if (previousTimestamp !== null && candle.timestamp <= previousTimestamp) {
        invalid = true;
        if (candle.timestamp < previousTimestamp) {
          issues.push(`GANESH_DATA_OUT_OF_ORDER: timestamp ${candle.timestamp} after ${previousTimestamp}`);
        }
      }
      previousTimestamp = candle.timestamp;
    }
    if (
      Number.isFinite(candle.high) &&
      Number.isFinite(candle.low) &&
      Number.isFinite(candle.open) &&
      Number.isFinite(candle.close)
    ) {
      if (
        candle.high < Math.max(candle.open, candle.close) ||
        candle.low > Math.min(candle.open, candle.close) ||
        candle.low > candle.high
      ) {
        invalid = true;
        issues.push(`GANESH_DATA_INVALID: OHLC invariant failed at timestamp ${candle.timestamp}`);
      }
    }
  }

  const latest = candles[candles.length - 1];
  const latestTimestamp =
    latest && typeof latest.timestamp === 'number' && Number.isFinite(latest.timestamp)
      ? latest.timestamp
      : null;
  const ageMs = latestTimestamp === null ? null : now - latestTimestamp;

  if (ageMs !== null && ageMs < 0 && -ageMs > maxFutureSkewMs) {
    invalid = true;
    issues.push(`GANESH_TIMESTAMP_FUTURE: latest candle is ${-ageMs} ms in the future`);
  }

  if (invalid) {
    return {
      status: 'INVALID',
      fresh: false,
      candleCount: candles.length,
      latestTimestamp,
      ageMs,
      maxAgeMs,
      checkedAt,
      issues,
    };
  }

  if (ageMs !== null && ageMs > maxAgeMs) {
    return {
      status: 'STALE',
      fresh: false,
      candleCount: candles.length,
      latestTimestamp,
      ageMs,
      maxAgeMs,
      checkedAt,
      issues: [
        `GANESH_DATA_STALE: latest candle age ${ageMs} ms exceeds maxAgeMs ${maxAgeMs}`,
      ],
    };
  }

  return {
    status: 'FRESH',
    fresh: true,
    candleCount: candles.length,
    latestTimestamp,
    ageMs,
    maxAgeMs,
    checkedAt,
    issues: [],
  };
}
