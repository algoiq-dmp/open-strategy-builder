/**
 * Pure technical-indicator math for the observe-only rule evaluator.
 *
 * Every series function returns an array aligned with the input (same length)
 * where `null` marks positions where the indicator is not defined yet (not
 * enough history). No external data and no I/O: deterministic functions of the
 * supplied series, so every evaluation is reproducible and testable.
 */

export type Series = Array<number | null>;

export interface CandleLike {
  open: number;
  high: number;
  low: number;
  close: number;
}

export const INDICATOR_DEFAULTS = {
  smaPeriod: 20,
  emaPeriod: 20,
  rsiPeriod: 14,
  macdFast: 12,
  macdSlow: 26,
  macdSignal: 9,
  bbPeriod: 20,
  bbStdDev: 2,
  atrPeriod: 14,
  hvPeriod: 20,
  tradingDaysPerYear: 252,
} as const;

function cleanPeriod(value: number | undefined, fallback: number, min = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(500, Math.max(min, Math.floor(value)));
}

function finiteSeries(values: number[]): number[] {
  return values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN));
}

/** Simple moving average. */
export function smaSeries(values: number[], periodInput?: number): Series {
  const period = cleanPeriod(periodInput, INDICATOR_DEFAULTS.smaPeriod);
  const out: Series = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Exponential moving average, seeded with the SMA of the first `period` values. */
export function emaSeries(values: number[], periodInput?: number): Series {
  const period = cleanPeriod(periodInput, INDICATOR_DEFAULTS.emaPeriod);
  const out: Series = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i++) seed += values[i];
  let prev = seed / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = (values[i] - prev) * k + prev;
    out[i] = prev;
  }
  return out;
}

/** RSI from Wilder averages; flat market (no gain, no loss) reads 50. */
function rsiFromAverages(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

/** Wilder's RSI (0..100). */
export function rsiSeries(values: number[], periodInput?: number): Series {
  const period = cleanPeriod(periodInput, INDICATOR_DEFAULTS.rsiPeriod, 1);
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change >= 0) avgGain += change;
    else avgLoss += -change;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = rsiFromAverages(avgGain, avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = rsiFromAverages(avgGain, avgLoss);
  }
  return out;
}

/** MACD line (fast EMA − slow EMA). */
export function macdSeries(
  values: number[],
  fastInput?: number,
  slowInput?: number,
  signalInput?: number,
): { macd: Series; signal: Series; histogram: Series } {
  const fast = cleanPeriod(fastInput, INDICATOR_DEFAULTS.macdFast, 2);
  const slow = cleanPeriod(slowInput, INDICATOR_DEFAULTS.macdSlow, 2);
  const signalPeriod = cleanPeriod(signalInput, INDICATOR_DEFAULTS.macdSignal, 1);
  const emaFast = emaSeries(values, fast);
  const emaSlow = emaSeries(values, slow);
  const macd: Series = values.map((_, i) =>
    emaFast[i] !== null && emaSlow[i] !== null ? (emaFast[i] as number) - (emaSlow[i] as number) : null,
  );

  // Signal line: EMA over the contiguous run of defined MACD points.
  const firstDefined = macd.findIndex((v) => v !== null);
  const signal: Series = new Array(values.length).fill(null);
  const histogram: Series = new Array(values.length).fill(null);
  if (firstDefined >= 0) {
    const run = macd.slice(firstDefined).map((v) => v as number);
    const emaRun = emaSeries(run, signalPeriod);
    for (let j = 0; j < emaRun.length; j++) {
      if (emaRun[j] !== null) {
        signal[firstDefined + j] = emaRun[j];
        histogram[firstDefined + j] = (macd[firstDefined + j] as number) - (emaRun[j] as number);
      }
    }
  }
  return { macd, signal, histogram };
}

/** Bollinger Bands (population standard deviation). */
export function bollingerSeries(
  values: number[],
  periodInput?: number,
  stdDevInput?: number,
): { upper: Series; middle: Series; lower: Series } {
  const period = cleanPeriod(periodInput, INDICATOR_DEFAULTS.bbPeriod, 1);
  const stdMult =
    typeof stdDevInput === 'number' && Number.isFinite(stdDevInput) && stdDevInput > 0
      ? stdDevInput
      : INDICATOR_DEFAULTS.bbStdDev;
  const middle = smaSeries(values, period);
  const upper: Series = new Array(values.length).fill(null);
  const lower: Series = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const mean = middle[i];
    if (mean === null) continue;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (values[j] - mean) ** 2;
    const sd = Math.sqrt(variance / period);
    upper[i] = mean + stdMult * sd;
    lower[i] = mean - stdMult * sd;
  }
  return { upper, middle, lower };
}

/** Wilder's Average True Range. First value appears at index `period`. */
export function atrSeries(candles: CandleLike[], periodInput?: number): Series {
  const period = cleanPeriod(periodInput, INDICATOR_DEFAULTS.atrPeriod, 1);
  const out: Series = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const tr: number[] = new Array(candles.length).fill(0);
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  }
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let prevAtr = sum / period;
  out[period] = prevAtr;
  for (let i = period + 1; i < candles.length; i++) {
    prevAtr = (prevAtr * (period - 1) + tr[i]) / period;
    out[i] = prevAtr;
  }
  return out;
}

/**
 * Annualised historical volatility in percent, from log returns of closes
 * (rolling population standard deviation × √tradingDays × 100).
 */
export function historicalVolatilitySeries(
  closes: number[],
  periodInput?: number,
  tradingDaysInput?: number,
): Series {
  const period = cleanPeriod(periodInput, INDICATOR_DEFAULTS.hvPeriod, 2);
  const tradingDays = cleanPeriod(tradingDaysInput, INDICATOR_DEFAULTS.tradingDaysPerYear, 1);
  const out: Series = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  const returns: number[] = new Array(closes.length).fill(0);
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) returns[i] = Math.log(closes[i] / closes[i - 1]);
  }
  for (let i = period; i < closes.length; i++) {
    let mean = 0;
    for (let j = i - period + 1; j <= i; j++) mean += returns[j];
    mean /= period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (returns[j] - mean) ** 2;
    const sd = Math.sqrt(variance / period);
    out[i] = sd * Math.sqrt(tradingDays) * 100;
  }
  return out;
}

/** Last and second-to-last defined values of a series. */
export function lastTwo(series: Series): { current: number | null; previous: number | null } {
  let current: number | null = null;
  let previous: number | null = null;
  for (let i = series.length - 1; i >= 0; i--) {
    const v = series[i];
    if (v === null || !Number.isFinite(v)) continue;
    if (current === null) current = v;
    else {
      previous = v;
      break;
    }
  }
  return { current, previous };
}

/** Exposed for tests / future callers: whether a numeric series has any NaN. */
export function hasInvalidNumbers(values: number[]): boolean {
  return finiteSeries(values).some((v) => Number.isNaN(v));
}
