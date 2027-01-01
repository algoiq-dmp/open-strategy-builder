import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  atrSeries,
  bollingerSeries,
  emaSeries,
  historicalVolatilitySeries,
  macdSeries,
  rsiSeries,
  smaSeries,
} from '../modules/rule-evaluator/indicators';

/**
 * Phase 3 shared indicator conformance vectors: Strategy Factory observe-only evaluator
 * must compute identical SMA/EMA/RSI/MACD/Bollinger/ATR/HV values as Kuber Alpha's
 * ObservationIndicatorEngine (same JSON fixture consumed by both test suites).
 */
describe('Phase 3 indicator conformance (KA <-> SF shared vectors)', () => {
  const vectorPath = path.resolve(process.cwd(), '..', 'docs', 'phase3', 'contracts', 'indicator-conformance-vectors.v1.json');
  const vectors = JSON.parse(fs.readFileSync(vectorPath, 'utf8'));

  it('matches every expected indicator value from the shared conformance fixture', () => {
    const p = vectors.parameters;
    const candles = vectors.candles as Array<{ open: number; high: number; low: number; close: number }>;
    const closes = candles.map((c) => c.close);
    const last = (series: Array<number | null>) => {
      for (let i = series.length - 1; i >= 0; i--) {
        if (series[i] !== null && Number.isFinite(series[i] as number)) return series[i] as number;
      }
      return null;
    };

    const macd = macdSeries(closes, p.macdFastPeriod, p.macdSlowPeriod, p.macdSignalPeriod);
    const bb = bollingerSeries(closes, p.bollingerPeriod, p.bollingerMultiplier);
    const actual: Record<string, number | null> = {
      sma: last(smaSeries(closes, p.smaPeriod)),
      ema: last(emaSeries(closes, p.emaPeriod)),
      rsi: last(rsiSeries(closes, p.rsiPeriod)),
      macd: last(macd.macd),
      macd_signal: last(macd.signal),
      macd_histogram: last(macd.histogram),
      bb_upper: last(bb.upper),
      bb_lower: last(bb.lower),
      bb_middle: last(bb.middle),
      atr: last(atrSeries(candles, p.atrPeriod)),
      hv: last(historicalVolatilitySeries(closes, p.hvPeriod, p.hvAnnualizationDays)),
    };

    for (const [key, expected] of Object.entries(vectors.expected as Record<string, number>)) {
      expect(actual[key], `${key} missing`).not.toBeNull();
      const tolerance = Math.max(0.001, Math.abs(expected) * 0.00001);
      expect(Math.abs((actual[key] as number) - expected)).toBeLessThanOrEqual(tolerance);
    }
  });
});
