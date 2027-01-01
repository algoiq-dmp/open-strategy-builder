import { BadRequestException } from '@nestjs/common';
import {
  INDICATOR_DEFAULTS,
  atrSeries,
  bollingerSeries,
  emaSeries,
  historicalVolatilitySeries,
  lastTwo,
  macdSeries,
  rsiSeries,
  smaSeries,
} from './indicators';
import {
  FieldReference,
  IndicatorSettings,
  MarketObservationInput,
  MetricSource,
  ObservationCandle,
  PreviousValuesInput,
  ResolvedMetrics,
  RuleField,
} from './rule-evaluator.types';

/** The complete rule-field vocabulary (matches the builder's rule validator). */
export const RULE_FIELDS: RuleField[] = [
  'price',
  'open',
  'high',
  'low',
  'close',
  'time',
  'day_of_week',
  'days_to_expiry',
  'option_premium',
  'premium_pct',
  'iv_percentile',
  'delta',
  'gamma',
  'theta',
  'vega',
  'rsi',
  'ema',
  'sma',
  'macd',
  'bb_upper',
  'bb_lower',
  'iv',
  'hv',
  'iv_hv_ratio',
  'atr',
];

/** Fields that may be used as the comparison target of a rule (`value: "price"` etc.). */
export const FIELD_REFERENCES: FieldReference[] = ['open', 'high', 'low', 'close', 'price', 'ema', 'sma'];

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

/** "HH:MM" (or "HH:MM:SS") → minutes since midnight, or null. */
export function parseTimeMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Current wall-clock time and weekday (0=Sunday) in exchange time (Asia/Kolkata). */
export function exchangeClock(date: Date): { time: string; dayOfWeek: number; date: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  let hour = get('hour');
  if (hour === '24') hour = '00';
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayOfWeek = Math.max(0, weekdays.indexOf(get('weekday')));
  return {
    time: `${hour.padStart(2, '0')}:${get('minute')}`,
    dayOfWeek,
    date: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

function normalizeTimeString(value: unknown): string | undefined {
  const minutes = parseTimeMinutes(value);
  if (minutes === null) return undefined;
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Validates and normalises the optional candle series. */
export function parseCandles(raw: unknown): ObservationCandle[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new BadRequestException('observation.candles must be an array of OHLC candles');
  }
  return raw.map((item, index) => {
    if (!isPlainObject(item)) {
      throw new BadRequestException(`observation.candles[${index}] must be an object`);
    }
    const open = num(item.open);
    const high = num(item.high);
    const low = num(item.low);
    const close = num(item.close);
    if (open === undefined || high === undefined || low === undefined || close === undefined) {
      throw new BadRequestException(
        `observation.candles[${index}] requires numeric open, high, low and close`,
      );
    }
    const volume = num(item.volume);
    return {
      open,
      high,
      low,
      close,
      ...(volume !== undefined ? { volume } : {}),
      ...(item.timestamp !== undefined ? { timestamp: item.timestamp as string | number } : {}),
    };
  });
}

function resolveSettings(raw: unknown): Required<IndicatorSettings> {
  const s = isPlainObject(raw) ? (raw as IndicatorSettings) : {};
  const pick = (value: unknown, fallback: number, min = 1) => {
    const n = num(value);
    if (n === undefined) return fallback;
    return Math.min(500, Math.max(min, Math.floor(n)));
  };
  return {
    smaPeriod: pick(s.smaPeriod, INDICATOR_DEFAULTS.smaPeriod),
    emaPeriod: pick(s.emaPeriod, INDICATOR_DEFAULTS.emaPeriod),
    rsiPeriod: pick(s.rsiPeriod, INDICATOR_DEFAULTS.rsiPeriod),
    macdFast: pick(s.macdFast, INDICATOR_DEFAULTS.macdFast, 2),
    macdSlow: pick(s.macdSlow, INDICATOR_DEFAULTS.macdSlow, 2),
    macdSignal: pick(s.macdSignal, INDICATOR_DEFAULTS.macdSignal),
    bbPeriod: pick(s.bbPeriod, INDICATOR_DEFAULTS.bbPeriod),
    bbStdDev: (() => {
      const n = num(s.bbStdDev);
      return n !== undefined && n > 0 ? n : INDICATOR_DEFAULTS.bbStdDev;
    })(),
    atrPeriod: pick(s.atrPeriod, INDICATOR_DEFAULTS.atrPeriod),
    hvPeriod: pick(s.hvPeriod, INDICATOR_DEFAULTS.hvPeriod, 2),
    tradingDaysPerYear: pick(s.tradingDaysPerYear, INDICATOR_DEFAULTS.tradingDaysPerYear),
  };
}

/**
 * Turns a market observation into the resolved rule-field values.
 *
 * Precedence per field: explicit observation input > value computed from
 * candles > derived. Every value records where it came from (source), and
 * fields that could not be resolved are listed in `missing`.
 */
export function resolveObservationMetrics(
  input: MarketObservationInput | Record<string, unknown> | null | undefined,
  now: Date = new Date(),
): ResolvedMetrics {
  if (input !== undefined && input !== null && !isPlainObject(input)) {
    throw new BadRequestException('observation must be a JSON object');
  }
  const obs = (input ?? {}) as Record<string, unknown>;
  const candles = parseCandles(obs.candles);
  const settings = resolveSettings(obs.indicatorSettings);

  const values: Partial<Record<RuleField, number | string>> = {};
  const sources: Partial<Record<RuleField, MetricSource>> = {};
  const previous: Partial<Record<RuleField, number>> = {};

  const setValue = (field: RuleField, value: number | string | undefined, source: MetricSource) => {
    if (value === undefined) return;
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    values[field] = value;
    sources[field] = source;
  };
  const setPrevious = (field: RuleField, value: number | null | undefined) => {
    if (value !== null && value !== undefined && Number.isFinite(value)) previous[field] = value;
  };

  // 1. Values computed from candles (lowest precedence above derived calendar).
  if (candles.length > 0) {
    const last = candles[candles.length - 1];
    const prevCandle = candles.length > 1 ? candles[candles.length - 2] : undefined;
    setValue('price', last.close, 'DERIVED');
    setValue('open', last.open, 'DERIVED');
    setValue('high', last.high, 'DERIVED');
    setValue('low', last.low, 'DERIVED');
    setValue('close', last.close, 'DERIVED');
    if (prevCandle) {
      setPrevious('price', prevCandle.close);
      setPrevious('open', prevCandle.open);
      setPrevious('high', prevCandle.high);
      setPrevious('low', prevCandle.low);
      setPrevious('close', prevCandle.close);
    }

    const closes = candles.map((c) => c.close);

    const sma = lastTwo(smaSeries(closes, settings.smaPeriod));
    setValue('sma', sma.current ?? undefined, 'COMPUTED');
    setPrevious('sma', sma.previous);

    const ema = lastTwo(emaSeries(closes, settings.emaPeriod));
    setValue('ema', ema.current ?? undefined, 'COMPUTED');
    setPrevious('ema', ema.previous);

    const rsi = lastTwo(rsiSeries(closes, settings.rsiPeriod));
    setValue('rsi', rsi.current ?? undefined, 'COMPUTED');
    setPrevious('rsi', rsi.previous);

    const macd = lastTwo(
      macdSeries(closes, settings.macdFast, settings.macdSlow, settings.macdSignal).macd,
    );
    setValue('macd', macd.current ?? undefined, 'COMPUTED');
    setPrevious('macd', macd.previous);

    const bb = bollingerSeries(closes, settings.bbPeriod, settings.bbStdDev);
    const bbUpper = lastTwo(bb.upper);
    const bbLower = lastTwo(bb.lower);
    setValue('bb_upper', bbUpper.current ?? undefined, 'COMPUTED');
    setValue('bb_lower', bbLower.current ?? undefined, 'COMPUTED');
    setPrevious('bb_upper', bbUpper.previous);
    setPrevious('bb_lower', bbLower.previous);

    const atr = lastTwo(atrSeries(candles, settings.atrPeriod));
    setValue('atr', atr.current ?? undefined, 'COMPUTED');

    const hv = lastTwo(
      historicalVolatilitySeries(closes, settings.hvPeriod, settings.tradingDaysPerYear),
    );
    setValue('hv', hv.current ?? undefined, 'COMPUTED');
  }

  // 2. Explicit observation inputs win over computed values.
  setValue('price', num(obs.price), 'INPUT');
  setValue('open', num(obs.open), 'INPUT');
  setValue('high', num(obs.high), 'INPUT');
  setValue('low', num(obs.low), 'INPUT');
  setValue('close', num(obs.close), 'INPUT');
  setValue('option_premium', num(obs.optionPremium), 'INPUT');
  setValue('iv_percentile', num(obs.ivPercentile), 'INPUT');
  setValue('delta', num(obs.delta), 'INPUT');
  setValue('gamma', num(obs.gamma), 'INPUT');
  setValue('theta', num(obs.theta), 'INPUT');
  setValue('vega', num(obs.vega), 'INPUT');
  setValue('iv', num(obs.iv), 'INPUT');
  setValue('hv', num(obs.hv), 'INPUT');
  setValue('rsi', num(obs.rsi), 'INPUT');
  setValue('ema', num(obs.ema), 'INPUT');
  setValue('sma', num(obs.sma), 'INPUT');
  setValue('macd', num(obs.macd), 'INPUT');
  setValue('bb_upper', num(obs.bbUpper), 'INPUT');
  setValue('bb_lower', num(obs.bbLower), 'INPUT');
  setValue('atr', num(obs.atr), 'INPUT');
  setValue('days_to_expiry', num(obs.daysToExpiry), 'INPUT');

  // 3. Calendar: explicit input, otherwise derived from asOf (or now) in IST.
  const asOfRaw = typeof obs.asOf === 'string' ? new Date(obs.asOf) : null;
  const asOfDate = asOfRaw && !Number.isNaN(asOfRaw.getTime()) ? asOfRaw : now;
  const clock = exchangeClock(asOfDate);

  const explicitTime = normalizeTimeString(obs.time);
  if (explicitTime) setValue('time', explicitTime, 'INPUT');
  else setValue('time', clock.time, 'DERIVED');

  const explicitDow = num(obs.dayOfWeek);
  if (explicitDow !== undefined) setValue('day_of_week', explicitDow, 'INPUT');
  else setValue('day_of_week', clock.dayOfWeek, 'DERIVED');

  // 4. Derived ratios.
  const premiumPct = num(obs.premiumPct);
  if (premiumPct !== undefined) {
    setValue('premium_pct', premiumPct, 'INPUT');
  } else {
    const optionPremium = num(obs.optionPremium);
    const entryPremium = num(obs.entryPremium);
    if (optionPremium !== undefined && entryPremium !== undefined && entryPremium !== 0) {
      setValue('premium_pct', ((optionPremium - entryPremium) / entryPremium) * 100, 'COMPUTED');
    }
  }

  const ivValue = values.iv;
  const hvValue = values.hv;
  if (typeof ivValue === 'number' && typeof hvValue === 'number' && hvValue !== 0) {
    setValue('iv_hv_ratio', ivValue / hvValue, 'COMPUTED');
  }

  // 5. Explicit previous-bar overrides.
  if (isPlainObject(obs.previous)) {
    const prevInput = obs.previous as PreviousValuesInput;
    setPrevious('price', num(prevInput.price));
    setPrevious('open', num(prevInput.open));
    setPrevious('high', num(prevInput.high));
    setPrevious('low', num(prevInput.low));
    setPrevious('close', num(prevInput.close));
    setPrevious('ema', num(prevInput.ema));
    setPrevious('sma', num(prevInput.sma));
    setPrevious('rsi', num(prevInput.rsi));
    setPrevious('macd', num(prevInput.macd));
    setPrevious('bb_upper', num(prevInput.bbUpper));
    setPrevious('bb_lower', num(prevInput.bbLower));
  }

  const missing = RULE_FIELDS.filter((field) => values[field] === undefined);

  return { values, sources, previous, missing };
}

/** Position/context values used by stop-loss and exit evaluation. */
export interface PositionContext {
  positionPnl?: number;
  positionPnlPct?: number;
  highestPnl?: number;
  elapsedMinutes?: number;
}

export function resolvePositionContext(obs: Record<string, unknown>): PositionContext {
  return {
    positionPnl: num(obs.positionPnl),
    positionPnlPct: num(obs.positionPnlPct),
    highestPnl: num(obs.highestPnl),
    elapsedMinutes: num(obs.elapsedMinutes),
  };
}

/** The asOf timestamp of an observation (echoed back in results/logs). */
export function resolveAsOf(obs: Record<string, unknown>, now: Date = new Date()): Date {
  const raw = typeof obs.asOf === 'string' ? new Date(obs.asOf) : null;
  return raw && !Number.isNaN(raw.getTime()) ? raw : now;
}
