/**
 * Kavach adjustment-plan calibration library (PURE, deterministic, no I/O / network).
 *
 * Backtests price-trigger offsets on historical 1-minute underlying candles
 * (Ganesh NIFTY IXCM token 4 or offline fixtures) and derives conservative
 * calibrated levels / template strike distances / recovery boundaries for the
 * canonical Kavach adjustmentPlan (docs/kavach-adjustment/KAVACH_ADJUSTMENT_CONFIGURATION_SCHEMA.md).
 *
 * Scope + honest limits:
 *   - Only UNDERLYING PRICE thresholds can be calibrated from 1-minute candles.
 *   - Historical option Greeks/delta are NOT available in this environment, so
 *     delta thresholds (trigger.delta and riskPolicy.adjustment.deltaAdjustmentThreshold)
 *     are never changed. The status DELTA_CALIBRATION_STATUS is always recorded.
 *   - Stages with only conditions (time / gamma / days_to_expiry / premium /
 *     indicator / volatility) are left unchanged.
 *   - Values remain research starting points; owner review/backtest with richer
 *     data (multi-week/multi-month 1-minute history + option chain Greeks) is still
 *     required before live use.
 *
 * Methodology (documented determinism):
 *   1. Sessions (IST UTC+5:30 trading days) are sorted; each session gets
 *      Wilder ATR14 from its 1-minute candles (first TR = high-low; Wilder
 *      smoothing seeded with the mean of the first `period` TRs).
 *   2. Candidate k grid (default 0.5..3.0 step 0.25) multiplies each session's
 *      ATR14 to place simulated trigger levels relative to the session anchor
 *      (default: session open; optionally prior session close).
 *   3. A trigger is a candle CLOSE crossing the level (previous close <= level
 *      and close > level for ABOVE; mirror for BELOW). EITHER evaluates both
 *      boundaries symmetrically around the anchor. Only crossings with a full
 *      forward horizon H=15 one-minute candles remaining are counted.
 *   4. Per trigger:
 *        absForwardMove = |close[i+H] - close[i]|
 *        adverseMove (MAE vs trigger direction) =
 *          ABOVE: max(0, entry - min(low[i..i+H]))
 *          BELOW: max(0, max(high[i..i+H]) - entry)
 *        whipsaw = close reverses across the level within the next 5 candles.
 *   5. Candidate score (higher is better, all components bounded):
 *        triggersPerDay = triggers / sessionCount
 *        freqScore = 1 when 1 <= triggersPerDay <= 4
 *                    triggersPerDay / 1 when below target
 *                    4 / triggersPerDay when above target
 *        moveRatio = avgAbsForwardMove / meanSessionAtr
 *        moveScore = min(1, moveRatio / 2)          // >= 2x ATR move gets full credit
 *        whipsawRate = whipsaws / max(1, triggers)
 *        whipsawPenalty = 1 - 0.5 * whipsawRate     // at most 50% penalty
 *        score = freqScore * (0.5 + 0.5 * moveScore) * whipsawPenalty
 *      Target frequency balances meaningful forward moves against 1..4 triggers/day.
 *      Ties: higher score, then smaller distance from target frequency center (2.5),
 *      then smaller k. Scores are rounded to 12 decimals before comparison so the
 *      selection is bit-stable across runs.
 *   6. Selected offset = k * meanSessionAtr (rounded to `tick`, default 0.05).
 *      Absolute levels are placed around `referenceSpot`:
 *        ABOVE  -> upperLimit = roundTick(ref + offset)
 *        BELOW  -> lowerLimit = roundTick(ref - offset)
 *        EITHER -> both symmetric levels
 *      with a guard that ABOVE stays above reference and BELOW below reference.
 *   7. Recovery afterCompletion.price boundaries (conservative wider re-arm band):
 *        upper = roundTick((selected upper ?? ref) + 0.5 * meanAtr)
 *        lower = roundTick((selected lower ?? ref) - 0.5 * meanAtr)
 *      Existing non-null boundaries are overwritten and reported (before/after).
 *   8. Template strike selections with method OTM/ITM/STRIKE_DISTANCE and
 *      distance null/0 derive:
 *        distance = max(strikeStep, round((meanAtr * 1.5) / strikeStep) * strikeStep)
 *      ATM/FIXED/DELTA are never changed; template type/lots/direction untouched.
 */

const DEFAULT_OFFSET_GRID = Object.freeze([0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0]);
const DEFAULT_FORWARD_HORIZON = 15;
const DEFAULT_WHIPSAW_WINDOW = 5;
const DEFAULT_TARGET_MIN_TRIGGERS_PER_DAY = 1;
const DEFAULT_TARGET_MAX_TRIGGERS_PER_DAY = 4;
const DEFAULT_TICK = 0.05;
const DEFAULT_STRIKE_STEP = 50;
const DEFAULT_TZ_OFFSET_MINUTES = 330; // IST (UTC+5:30)
const DEFAULT_ATR_PERIOD = 14;
const DEFAULT_STRIKE_DISTANCE_ATR_MULTIPLIER = 1.5;
const RECOVERY_ATR_BUFFER_MULTIPLIER = 0.5;
const DELTA_CALIBRATION_STATUS = 'UNAVAILABLE_HISTORICAL_OPTION_GREEKS_RETAINED';

function normalizeNumber(value, decimals = 10) {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function toFinite(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function roundToTick(value, tick) {
  const t = toFinite(tick);
  if (!(t > 0)) return normalizeNumber(value);
  return normalizeNumber(Math.round(value / t) * t);
}

function cloneJson(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function percentile(values, p) {
  const list = Array.isArray(values)
    ? values.map(Number).filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
    : [];
  if (list.length === 0) return null;
  const clamped = Math.min(100, Math.max(0, Number(p)));
  if (list.length === 1) return list[0];
  const rank = (clamped / 100) * (list.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return list[lower];
  const weight = rank - lower;
  return normalizeNumber(list[lower] + (list[upper] - list[lower]) * weight);
}

function computePercentiles(values, points = [5, 25, 50, 75, 95]) {
  const out = {};
  for (const p of points) out[`p${p}`] = percentile(values, p);
  return out;
}

function sessionDateIst(timestamp, tzOffsetMinutes = DEFAULT_TZ_OFFSET_MINUTES) {
  const offsetMs = tzOffsetMinutes * 60 * 1000;
  return new Date(timestamp + offsetMs).toISOString().slice(0, 10);
}

function normalizeCandles(candles) {
  if (!Array.isArray(candles)) return [];
  const out = [];
  for (const raw of candles) {
    if (!raw || typeof raw !== 'object') continue;
    const timestamp = toFinite(raw.timestamp);
    const open = toFinite(raw.open);
    const high = toFinite(raw.high);
    const low = toFinite(raw.low);
    const close = toFinite(raw.close);
    if (timestamp === null || open === null || high === null || low === null || close === null) continue;
    out.push({ timestamp, open, high, low, close });
  }
  out.sort((a, b) => a.timestamp - b.timestamp);
  return out;
}

/**
 * Normalize flexible session input into [{ date, candles }] sorted by date.
 * Accepts:
 *   - [{ date?, candles: [...] }]
 *   - [[candles...], ...]
 *   - flat [{ timestamp, open, high, low, close }, ...] grouped by IST date
 */
function normalizeSessions(input, options = {}) {
  const tzOffsetMinutes = toFinite(options.tzOffsetMinutes) ?? DEFAULT_TZ_OFFSET_MINUTES;
  if (!Array.isArray(input) || input.length === 0) return [];
  if (input[0] && typeof input[0] === 'object' && !Array.isArray(input[0]) && Array.isArray(input[0].candles)) {
    const sessions = [];
    for (const item of input) {
      const candles = normalizeCandles(item.candles);
      if (candles.length === 0) continue;
      const date =
        typeof item.date === 'string' && item.date
          ? item.date
          : sessionDateIst(candles[0].timestamp, tzOffsetMinutes);
      sessions.push({ date, candles });
    }
    sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return sessions;
  }
  if (Array.isArray(input[0])) {
    const sessions = [];
    input.forEach((group, index) => {
      const candles = normalizeCandles(group);
      if (candles.length === 0) return;
      sessions.push({
        date: sessionDateIst(candles[0].timestamp, tzOffsetMinutes) || `session-${index + 1}`,
        candles,
      });
    });
    sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return sessions;
  }
  // Flat candles array
  const candles = normalizeCandles(input);
  const byDate = new Map();
  for (const candle of candles) {
    const date = sessionDateIst(candle.timestamp, tzOffsetMinutes);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(candle);
  }
  return Array.from(byDate.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, list]) => ({ date, candles: list }));
}

/**
 * Wilder ATR over a candle sequence.
 * TR[0] = high-low; TR[i] = max(high-low, |high-prevClose|, |low-prevClose|).
 * If candles <= period: simple average of all TRs.
 * Otherwise seed = mean of first `period` TRs, then Wilder smoothing.
 */
function computeAtr(candles, period = DEFAULT_ATR_PERIOD) {
  const list = normalizeCandles(candles);
  const p = Math.max(1, Math.floor(toFinite(period) ?? DEFAULT_ATR_PERIOD));
  if (list.length === 0) return 0;
  const trs = [];
  let prevClose = null;
  for (const candle of list) {
    const tr =
      prevClose === null
        ? candle.high - candle.low
        : Math.max(candle.high - candle.low, Math.abs(candle.high - prevClose), Math.abs(candle.low - prevClose));
    trs.push(tr);
    prevClose = candle.close;
  }
  if (trs.length <= p) {
    return normalizeNumber(trs.reduce((a, b) => a + b, 0) / trs.length);
  }
  let atr = trs.slice(0, p).reduce((a, b) => a + b, 0) / p;
  for (let i = p; i < trs.length; i += 1) {
    atr = (atr * (p - 1) + trs[i]) / p;
  }
  return normalizeNumber(atr);
}

function computeSingleSessionStats(session, options = {}) {
  const period = toFinite(options.atrPeriod) ?? DEFAULT_ATR_PERIOD;
  const candles = normalizeCandles(session.candles);
  if (candles.length === 0) return null;
  const first = candles[0];
  const last = candles[candles.length - 1];
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const closes = candles.map((c) => c.close);
  const typicalPrices = candles.map((c) => (c.high + c.low + c.close) / 3);
  const high = Math.max(...highs);
  const low = Math.min(...lows);
  const vwap = typicalPrices.reduce((a, b) => a + b, 0) / typicalPrices.length;
  const logReturns = [];
  for (let i = 1; i < closes.length; i += 1) {
    if (closes[i - 1] > 0 && closes[i] > 0) logReturns.push(Math.log(closes[i] / closes[i - 1]));
  }
  const meanReturn = logReturns.length
    ? logReturns.reduce((a, b) => a + b, 0) / logReturns.length
    : 0;
  const variance = logReturns.length
    ? logReturns.reduce((a, b) => a + (b - meanReturn) ** 2, 0) / logReturns.length
    : 0;
  const returnStdDev = Math.sqrt(variance);
  const minuteBarsPerYear = 375 * 252;
  return {
    date: session.date,
    candleCount: candles.length,
    firstTimestamp: first.timestamp,
    lastTimestamp: last.timestamp,
    open: first.open,
    firstClose: first.close,
    lastClose: last.close,
    close: last.close,
    high,
    low,
    dailyRange: normalizeNumber(high - low),
    atr14: computeAtr(candles, period),
    vwap: normalizeNumber(vwap),
    returnStdDev: normalizeNumber(returnStdDev, 12),
    realizedVolatilityPercent: normalizeNumber(returnStdDev * Math.sqrt(minuteBarsPerYear) * 100, 4),
    rangePercent: normalizeNumber(first.open > 0 ? ((high - low) / first.open) * 100 : 0, 4),
    closePercentiles: computePercentiles(closes),
  };
}

/**
 * Per-session stats for 1-minute candles (grouped by IST trading day).
 * Returns an array sorted by session date.
 */
function computeSessionStats(candlesOrSessions, options = {}) {
  const sessions = normalizeSessions(candlesOrSessions, options);
  const out = [];
  for (const session of sessions) {
    const stats = computeSingleSessionStats(session, options);
    if (stats) out.push(stats);
  }
  return out;
}

function meanOf(values) {
  const valid = values.map(Number).filter((v) => Number.isFinite(v));
  if (valid.length === 0) return 0;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function buildPriceEvents(sessions, direction, k, options) {
  const horizon = Math.max(1, Math.floor(toFinite(options.forwardHorizon) ?? DEFAULT_FORWARD_HORIZON));
  const whipsawWindow = Math.max(1, Math.floor(toFinite(options.whipsawWindow) ?? DEFAULT_WHIPSAW_WINDOW));
  const anchorMode = options.anchorMode === 'prior_close' ? 'prior_close' : 'session_open';
  const atrByDate = options.atrByDate;
  const meanAtr = options.meanAtr;
  const events = [];
  sessions.forEach((session, sessionIndex) => {
    const candles = session.candles;
    const sessionAtr = toFinite(atrByDate.get(session.date)) ?? meanAtr;
    if (!(sessionAtr > 0) || candles.length < horizon + 2) return;
    let anchor;
    if (anchorMode === 'prior_close') {
      const prev = sessions[sessionIndex - 1];
      anchor = prev && prev.candles.length ? prev.candles[prev.candles.length - 1].close : candles[0].open;
    } else {
      anchor = candles[0].open;
    }
    const offset = k * sessionAtr;
    const sides =
      direction === 'ABOVE'
        ? [{ side: 'ABOVE', level: anchor + offset }]
        : direction === 'BELOW'
          ? [{ side: 'BELOW', level: anchor - offset }]
          : [
              { side: 'ABOVE', level: anchor + offset },
              { side: 'BELOW', level: anchor - offset },
            ];
    for (const { side, level } of sides) {
      let previousClose = candles[0].close;
      for (let i = 1; i < candles.length; i += 1) {
        const entryPrice = candles[i].close;
        const crossed =
          side === 'ABOVE'
            ? previousClose <= level && entryPrice > level
            : previousClose >= level && entryPrice < level;
        previousClose = entryPrice;
        if (!crossed) continue;
        if (i + horizon >= candles.length) continue;
        const forwardClose = candles[i + horizon].close;
        const absForwardMove = Math.abs(forwardClose - entryPrice);
        let adverseMove;
        let favorableMove;
        if (side === 'ABOVE') {
          let minLow = Infinity;
          let maxHigh = -Infinity;
          for (let j = i; j <= i + horizon; j += 1) {
            if (candles[j].low < minLow) minLow = candles[j].low;
            if (candles[j].high > maxHigh) maxHigh = candles[j].high;
          }
          adverseMove = Math.max(0, entryPrice - minLow);
          favorableMove = Math.max(0, maxHigh - entryPrice);
        } else {
          let maxHigh = -Infinity;
          let minLow = Infinity;
          for (let j = i; j <= i + horizon; j += 1) {
            if (candles[j].high > maxHigh) maxHigh = candles[j].high;
            if (candles[j].low < minLow) minLow = candles[j].low;
          }
          adverseMove = Math.max(0, maxHigh - entryPrice);
          favorableMove = Math.max(0, entryPrice - minLow);
        }
        let whipsaw = false;
        const whipEnd = Math.min(candles.length - 1, i + whipsawWindow);
        for (let j = i + 1; j <= whipEnd; j += 1) {
          if (side === 'ABOVE' ? candles[j].close < level : candles[j].close > level) {
            whipsaw = true;
            break;
          }
        }
        const triggerTimestamp =
          typeof candles[i].timestamp === 'number' ? sessionDateIst(candles[i].timestamp) + 'T' + new Date(candles[i].timestamp + (options.tzOffsetMinutes ?? DEFAULT_TZ_OFFSET_MINUTES) * 60000).toISOString().slice(11, 16) : null;
        events.push({
          sessionDate: session.date,
          side,
          level: normalizeNumber(level),
          barIndex: i,
          entryPrice,
          forwardClose,
          absForwardMove: normalizeNumber(absForwardMove),
          adverseMove: normalizeNumber(adverseMove),
          favorableMove: normalizeNumber(favorableMove),
          whipsaw,
          triggerTimestamp,
        });
      }
    }
  });
  return events;
}

function evaluateCandidate(params) {
  const {
    sessions,
    direction,
    k,
    atrByDate,
    meanAtr,
    targetMin,
    targetMax,
    forwardHorizon,
    whipsawWindow,
    anchorMode,
    tzOffsetMinutes,
  } = params;
  const events = buildPriceEvents(sessions, direction, k, {
    atrByDate,
    meanAtr,
    forwardHorizon,
    whipsawWindow,
    anchorMode,
    tzOffsetMinutes,
  });
  const triggerCount = events.length;
  const triggersPerDay = sessions.length > 0 ? triggerCount / sessions.length : 0;
  const avgAbsForwardMove = meanOf(events.map((e) => e.absForwardMove));
  const avgAdverseMove = meanOf(events.map((e) => e.adverseMove));
  const avgFavorableMove = meanOf(events.map((e) => e.favorableMove));
  const whipsawCount = events.filter((e) => e.whipsaw).length;
  const whipsawRate = triggerCount > 0 ? whipsawCount / triggerCount : 0;
  const perDayCounts = {};
  for (const session of sessions) perDayCounts[session.date] = 0;
  for (const event of events) perDayCounts[event.sessionDate] = (perDayCounts[event.sessionDate] || 0) + 1;

  let freqScore;
  if (triggersPerDay >= targetMin && triggersPerDay <= targetMax) freqScore = 1;
  else if (triggersPerDay < targetMin) freqScore = targetMin > 0 ? triggersPerDay / targetMin : 1;
  else freqScore = triggersPerDay > 0 ? targetMax / triggersPerDay : 0;

  const moveRatio = meanAtr > 0 ? avgAbsForwardMove / meanAtr : 0;
  const moveScore = Math.min(1, moveRatio / 2);
  const whipsawPenalty = 1 - 0.5 * whipsawRate;
  const score = normalizeNumber(freqScore * (0.5 + 0.5 * moveScore) * whipsawPenalty, 12);

  return {
    k,
    triggers: triggerCount,
    triggersPerDay: normalizeNumber(triggersPerDay, 6),
    perDayCounts,
    avgAbsForwardMove: normalizeNumber(avgAbsForwardMove, 6),
    avgAdverseMove: normalizeNumber(avgAdverseMove, 6),
    avgFavorableMove: normalizeNumber(avgFavorableMove, 6),
    whipsawCount,
    whipsawRate: normalizeNumber(whipsawRate, 6),
    moveRatio: normalizeNumber(moveRatio, 6),
    freqScore: normalizeNumber(freqScore, 12),
    moveScore: normalizeNumber(moveScore, 12),
    whipsawPenalty: normalizeNumber(whipsawPenalty, 12),
    score,
  };
}

/**
 * Backtest price-trigger offsets k * session ATR relative to each session
 * anchor and select the best offset for the requested direction.
 *
 * Returns status 'NO_DATA' with unchanged selection when no usable sessions
 * exist (caller must leave the plan untouched).
 */
function calibratePriceThreshold(input = {}) {
  const directionRaw = String(input.direction || '').trim().toUpperCase();
  const direction = ['ABOVE', 'BELOW', 'EITHER'].includes(directionRaw) ? directionRaw : null;
  if (!direction) throw new Error(`Invalid direction "${input.direction}" (expected ABOVE, BELOW or EITHER)`);

  const sessions = normalizeSessions(input.sessions, input);
  const stats = computeSessionStats(sessions, input);
  const usableStats = stats.filter((s) => s.candleCount >= (toFinite(input.forwardHorizon) ?? DEFAULT_FORWARD_HORIZON) + 2);
  const usableDates = new Set(usableStats.map((s) => s.date));
  const usableSessions = sessions.filter((s) => usableDates.has(s.date));
  const meanAtr = meanOf(usableStats.map((s) => s.atr14));
  const atrByDate = new Map(usableStats.map((s) => [s.date, s.atr14]));

  const tick = toFinite(input.tick) ?? DEFAULT_TICK;
  const strikeStep = toFinite(input.strikeStep) ?? DEFAULT_STRIKE_STEP;
  const forwardHorizon = Math.max(1, Math.floor(toFinite(input.forwardHorizon) ?? DEFAULT_FORWARD_HORIZON));
  const whipsawWindow = Math.max(1, Math.floor(toFinite(input.whipsawWindow) ?? DEFAULT_WHIPSAW_WINDOW));
  const targetMin = toFinite(input.targetMinTriggersPerDay) ?? DEFAULT_TARGET_MIN_TRIGGERS_PER_DAY;
  const targetMax = toFinite(input.targetMaxTriggersPerDay) ?? DEFAULT_TARGET_MAX_TRIGGERS_PER_DAY;
  const anchorMode = input.anchorMode === 'prior_close' ? 'prior_close' : 'session_open';
  const grid =
    Array.isArray(input.grid) && input.grid.length > 0
      ? input.grid.map(Number).filter((n) => Number.isFinite(n) && n > 0)
      : DEFAULT_OFFSET_GRID;
  const base = {
    direction,
    currentThreshold: toFinite(input.currentThreshold),
    strikeStep,
    tick,
    forwardHorizon,
    whipsawWindow,
    anchorMode,
    targetTriggersPerDay: { min: targetMin, max: targetMax },
    grid: [...grid],
  };

  if (usableSessions.length === 0 || !(meanAtr > 0)) {
    return {
      ...base,
      status: 'NO_DATA',
      reason: usableSessions.length === 0 ? 'NO_USABLE_HISTORICAL_SESSIONS' : 'ZERO_ATR',
      sessionStats: stats,
      sessionsUsed: usableSessions.length,
      atrMean: normalizeNumber(meanAtr),
      candidates: [],
      selected: null,
      selectedLevel: null,
      levels: { upperLimit: null, lowerLimit: null },
      referenceSpot: null,
      referenceSource: 'NONE',
    };
  }

  const candidates = grid.map((k) =>
    evaluateCandidate({
      sessions: usableSessions,
      direction,
      k,
      atrByDate,
      meanAtr,
      targetMin,
      targetMax,
      forwardHorizon,
      whipsawWindow,
      anchorMode,
      tzOffsetMinutes: input.tzOffsetMinutes,
    }),
  );

  const targetCenter = (targetMin + targetMax) / 2;
  const sorted = [...candidates].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const da = Math.abs(a.triggersPerDay - targetCenter);
    const db = Math.abs(b.triggersPerDay - targetCenter);
    if (da !== db) return da - db;
    return a.k - b.k;
  });
  const selectedCandidate = sorted[0];
  const selectedK = selectedCandidate.k;
  const offsetRaw = selectedK * meanAtr;
  const offsetRounded = Math.max(tick, roundToTick(offsetRaw, tick));

  let referenceSpot = toFinite(input.referenceSpot);
  let referenceSource = 'PROVIDED_REFERENCE';
  if (referenceSpot === null || !(referenceSpot > 0)) {
    const lastSession = usableSessions[usableSessions.length - 1];
    referenceSpot = lastSession.candles[lastSession.candles.length - 1].close;
    referenceSource = 'LAST_HISTORICAL_CLOSE';
  }

  let levels;
  if (direction === 'ABOVE') {
    let upper = roundToTick(referenceSpot + offsetRounded, tick);
    if (!(upper > referenceSpot)) upper = normalizeNumber(upper + tick);
    levels = { upperLimit: upper, lowerLimit: null };
  } else if (direction === 'BELOW') {
    let lower = roundToTick(referenceSpot - offsetRounded, tick);
    if (!(lower < referenceSpot)) lower = normalizeNumber(lower - tick);
    levels = { upperLimit: null, lowerLimit: lower };
  } else {
    let upper = roundToTick(referenceSpot + offsetRounded, tick);
    if (!(upper > referenceSpot)) upper = normalizeNumber(upper + tick);
    let lower = roundToTick(referenceSpot - offsetRounded, tick);
    if (!(lower < referenceSpot)) lower = normalizeNumber(lower - tick);
    levels = { upperLimit: upper, lowerLimit: lower };
  }

  const evidence = candidates.map((c) => ({ ...c, selected: c.k === selectedK }));
  return {
    ...base,
    status: 'OK',
    sessionStats: stats,
    sessionsUsed: usableSessions.length,
    atrMean: normalizeNumber(meanAtr),
    atrBySession: usableStats.map((s) => ({ date: s.date, atr14: s.atr14, open: s.open, close: s.close, dailyRange: s.dailyRange })),
    referenceSpot,
    referenceSource,
    candidates: evidence,
    selected: {
      ...selectedCandidate,
      offsetRaw: normalizeNumber(offsetRaw, 6),
      offsetRounded,
    },
    selectedLevel:
      direction === 'ABOVE'
        ? levels.upperLimit
        : direction === 'BELOW'
          ? levels.lowerLimit
          : { upperLimit: levels.upperLimit, lowerLimit: levels.lowerLimit },
    levels,
  };
}

/**
 * Conservative recovery afterCompletion.price band around a calibrated price trigger:
 *   upper = roundTick((upperLimit ?? referenceSpot) + 0.5 * ATR)
 *   lower = roundTick((lowerLimit ?? referenceSpot) - 0.5 * ATR)
 * Preserves an existing restrictedRange (passed through caller).
 */
function deriveRecoveryPriceBounds(input = {}) {
  const stagePrice = input.stagePrice && typeof input.stagePrice === 'object' ? input.stagePrice : {};
  const atr = toFinite(input.atr) ?? 0;
  const tick = toFinite(input.tick) ?? DEFAULT_TICK;
  let referenceSpot = toFinite(input.referenceSpot);
  if (referenceSpot === null) {
    if (toFinite(stagePrice.upperLimit) !== null && toFinite(stagePrice.lowerLimit) !== null) {
      referenceSpot = (stagePrice.upperLimit + stagePrice.lowerLimit) / 2;
    } else {
      referenceSpot = toFinite(stagePrice.upperLimit) ?? toFinite(stagePrice.lowerLimit) ?? 0;
    }
  }
  const upperBase = toFinite(stagePrice.upperLimit) ?? referenceSpot;
  const lowerBase = toFinite(stagePrice.lowerLimit) ?? referenceSpot;
  const buffer = Math.max(0, atr) * RECOVERY_ATR_BUFFER_MULTIPLIER;
  let upper = roundToTick(upperBase + buffer, tick);
  let lower = roundToTick(lowerBase - buffer, tick);
  if (lower > upper) {
    const swap = lower;
    lower = upper;
    upper = swap;
  }
  return {
    upperLimit: upper,
    lowerLimit: lower,
    restrictedRange: input.restrictedRange ?? null,
    referenceSpot: normalizeNumber(referenceSpot),
    atr: normalizeNumber(atr),
    buffer: normalizeNumber(buffer),
  };
}

function deriveStrikeDistance(atr, strikeStep = DEFAULT_STRIKE_STEP) {
  const step = toFinite(strikeStep) > 0 ? strikeStep : DEFAULT_STRIKE_STEP;
  const a = toFinite(atr);
  if (a === null || !(a > 0)) return step;
  const raw = a * DEFAULT_STRIKE_DISTANCE_ATR_MULTIPLIER;
  const steps = Math.round(raw / step);
  return normalizeNumber(Math.max(1, steps) * step);
}

/**
 * Calibrate template strike selections with method OTM/ITM/STRIKE_DISTANCE and
 * distance null/0. ATM/FIXED/DELTA untouched. Returns a cloned template + changes.
 */
function calibrateTemplateStrikeSelections(template, options = {}) {
  const cloned = cloneJson(template);
  const changes = [];
  if (!cloned || typeof cloned !== 'object') return { template: cloned, changes };
  const atr = options.atr;
  const strikeStep = toFinite(options.strikeStep) ?? DEFAULT_STRIKE_STEP;
  const distance = deriveStrikeDistance(atr, strikeStep);

  function maybeUpdate(selection, pathLabel) {
    if (!selection || typeof selection !== 'object') return;
    const method = String(selection.method || '').trim().toUpperCase();
    if (!['OTM', 'ITM', 'STRIKE_DISTANCE'].includes(method)) return;
    const currentDistance =
      selection.distance === null || selection.distance === undefined ? null : Number(selection.distance);
    const needsDistance = currentDistance === null || !Number.isFinite(currentDistance) || currentDistance === 0;
    if (!needsDistance) return;
    const before = selection.distance === undefined ? null : selection.distance;
    selection.distance = distance;
    changes.push({
      path: pathLabel,
      method,
      beforeDistance: before,
      afterDistance: distance,
      reason: 'ATR_EXPECTED_MOVE_ROUNDED_TO_STRIKE_STEP',
    });
  }

  const params = cloned.params && typeof cloned.params === 'object' ? cloned.params : null;
  if (!params) return { template: cloned, changes };
  for (const key of [
    'strikeSelection',
    'callStrikeSelection',
    'putStrikeSelection',
    'longStrikeSelection',
    'shortStrikeSelection',
  ]) {
    if (params[key]) maybeUpdate(params[key], `params.${key}`);
  }
  if (Array.isArray(params.legs)) {
    params.legs.forEach((leg, index) => {
      if (leg && leg.strikeSelection) {
        maybeUpdate(leg.strikeSelection, `params.legs[${index}].strikeSelection`);
      }
    });
  }
  return { template: cloned, changes };
}

/**
 * Pure end-to-end calibration of a cloned adjustmentPlan.
 * Never mutates the input. Does not change riskPolicy, template type, lots,
 * direction, conditions, delta triggers, stop-loss or adjustment permissions.
 */
function calibrateAdjustmentPlan(input = {}) {
  const originalPlan = input.plan;
  const clone = originalPlan && typeof originalPlan === 'object' ? cloneJson(originalPlan) : null;
  const tick = toFinite(input.tick) ?? DEFAULT_TICK;
  const strikeStep = toFinite(input.strikeStep) ?? DEFAULT_STRIKE_STEP;
  const sessions = normalizeSessions(input.sessions, input);
  const stats = computeSessionStats(sessions, input);

  if (!clone || !Array.isArray(clone.stages)) {
    return {
      status: 'NO_PLAN',
      changed: false,
      plan: clone,
      stageChanges: [],
      templateChanges: [],
      delta: DELTA_CALIBRATION_STATUS,
      deltaStatus: DELTA_CALIBRATION_STATUS,
      sessionStats: stats,
      atrMean: 0,
      priceCalibrations: [],
    };
  }
  if (sessions.length === 0) {
    return {
      status: 'NO_DATA',
      changed: false,
      plan: clone,
      stageChanges: [],
      templateChanges: [],
      delta: DELTA_CALIBRATION_STATUS,
      deltaStatus: DELTA_CALIBRATION_STATUS,
      sessionStats: [],
      atrMean: 0,
      priceCalibrations: [],
    };
  }

  const statsWithData = computeSessionStats(sessions, input);
  const atrMean = meanOf(statsWithData.map((s) => s.atr14));
  const stageChanges = [];
  const templateChanges = [];
  const priceCalibrations = [];
  let referenceSpot = toFinite(input.referenceSpot);
  let referenceSource = 'PROVIDED_REFERENCE';
  if (referenceSpot === null || !(referenceSpot > 0)) {
    const lastSession = sessions[sessions.length - 1];
    referenceSpot = lastSession.candles[lastSession.candles.length - 1].close;
    referenceSource = 'LAST_HISTORICAL_CLOSE';
  }

  clone.stages.forEach((stage, stageIndex) => {
    if (!stage || typeof stage !== 'object') return;
    if (stage.enabled === false) return;
    const trigger = stage.trigger && typeof stage.trigger === 'object' ? stage.trigger : null;
    const price = trigger && trigger.price && typeof trigger.price === 'object' ? trigger.price : null;

    if (price && price.enabled === true) {
      const direction = String(price.direction || '').trim().toUpperCase();
      if (['ABOVE', 'BELOW', 'EITHER'].includes(direction)) {
        const currentThreshold =
          direction === 'BELOW'
            ? toFinite(price.lowerLimit) ?? toFinite(price.upperLimit)
            : toFinite(price.upperLimit) ?? toFinite(price.lowerLimit);
        const calibration = calibratePriceThreshold({
          sessions,
          direction,
          currentThreshold: currentThreshold === null ? undefined : currentThreshold,
          referenceSpot,
          tick,
          strikeStep,
          grid: input.grid,
          forwardHorizon: input.forwardHorizon,
          whipsawWindow: input.whipsawWindow,
          anchorMode: input.anchorMode,
          targetMinTriggersPerDay: input.targetMinTriggersPerDay,
          targetMaxTriggersPerDay: input.targetMaxTriggersPerDay,
          tzOffsetMinutes: input.tzOffsetMinutes,
        });
        priceCalibrations.push({
          stageId: stage.stageId,
          direction,
          status: calibration.status,
          selectedK: calibration.selected ? calibration.selected.k : null,
          selectedOffsetRaw: calibration.selected ? calibration.selected.offsetRaw : null,
          selectedOffsetRounded: calibration.selected ? calibration.selected.offsetRounded : null,
          levels: calibration.levels,
          referenceSpot,
          referenceSource,
          atrMean: calibration.atrMean,
          candidates: calibration.candidates,
        });
        if (calibration.status === 'OK') {
          const beforePrice = cloneJson(price);
          const beforeRecovery = stage.recovery && stage.recovery.afterCompletion && stage.recovery.afterCompletion.price
            ? cloneJson(stage.recovery.afterCompletion.price)
            : null;
          if (direction === 'ABOVE') {
            price.upperLimit = calibration.levels.upperLimit;
          } else if (direction === 'BELOW') {
            price.lowerLimit = calibration.levels.lowerLimit;
          } else {
            price.upperLimit = calibration.levels.upperLimit;
            price.lowerLimit = calibration.levels.lowerLimit;
          }
          const recoveryBounds = deriveRecoveryPriceBounds({
            stagePrice: price,
            referenceSpot,
            atr: calibration.atrMean,
            tick,
            restrictedRange: beforeRecovery ? beforeRecovery.restrictedRange ?? null : null,
          });
          if (!stage.recovery || typeof stage.recovery !== 'object') stage.recovery = {};
          if (!stage.recovery.afterCompletion || typeof stage.recovery.afterCompletion !== 'object') {
            stage.recovery.afterCompletion = {
              delta: { upperLimit: null, lowerLimit: null, restrictedRange: null },
              price: { upperLimit: null, lowerLimit: null, restrictedRange: null },
            };
          }
          if (!stage.recovery.afterCompletion.price || typeof stage.recovery.afterCompletion.price !== 'object') {
            stage.recovery.afterCompletion.price = {
              upperLimit: null,
              lowerLimit: null,
              restrictedRange: null,
            };
          }
          stage.recovery.afterCompletion.price.upperLimit = recoveryBounds.upperLimit;
          stage.recovery.afterCompletion.price.lowerLimit = recoveryBounds.lowerLimit;
          stage.recovery.afterCompletion.price.restrictedRange = recoveryBounds.restrictedRange;
          const afterRecovery = cloneJson(stage.recovery.afterCompletion.price);
          stageChanges.push({
            stageId: stage.stageId || `stage-${stageIndex + 1}`,
            name: stage.name || null,
            direction,
            fields: ['trigger.price', 'recovery.afterCompletion.price'],
            price: { before: beforePrice, after: cloneJson(price) },
            recoveryPrice: {
              before: beforeRecovery,
              after: afterRecovery,
              overwrittenExistingNonEmpty: Boolean(
                beforeRecovery &&
                  (beforeRecovery.upperLimit !== null ||
                    beforeRecovery.lowerLimit !== null ||
                    beforeRecovery.restrictedRange !== null),
              ),
            },
            calibration: {
              selectedK: calibration.selected.k,
              selectedOffsetRaw: calibration.selected.offsetRaw,
              selectedOffsetRounded: calibration.selected.offsetRounded,
              triggersPerDay: calibration.selected.triggersPerDay,
              avgAbsForwardMove: calibration.selected.avgAbsForwardMove,
              avgAdverseMove: calibration.selected.avgAdverseMove,
              whipsawRate: calibration.selected.whipsawRate,
              score: calibration.selected.score,
            },
          });
        }
      }
    }

    if (stage.template && typeof stage.template === 'object') {
      const templateResult = calibrateTemplateStrikeSelections(stage.template, {
        atr: atrMean,
        strikeStep,
      });
      if (templateResult.changes.length > 0) {
        stage.template = templateResult.template;
        for (const change of templateResult.changes) {
          templateChanges.push({
            stageId: stage.stageId || `stage-${stageIndex + 1}`,
            templateType: stage.template.type || null,
            ...change,
          });
        }
      }
    }
  });

  const changed = stableJson(originalPlan) !== stableJson(clone);
  return {
    status: stageChanges.length > 0 || templateChanges.length > 0 ? 'OK' : 'NO_PRICE_OR_TEMPLATE_CHANGES',
    changed,
    plan: clone,
    stageChanges,
    templateChanges,
    delta: DELTA_CALIBRATION_STATUS,
    deltaStatus: DELTA_CALIBRATION_STATUS,
    sessionStats: statsWithData,
    atrMean: normalizeNumber(atrMean),
    referenceSpot,
    referenceSource,
    priceCalibrations,
  };
}

module.exports = {
  DEFAULT_OFFSET_GRID,
  DEFAULT_FORWARD_HORIZON,
  DEFAULT_WHIPSAW_WINDOW,
  DEFAULT_TARGET_MIN_TRIGGERS_PER_DAY,
  DEFAULT_TARGET_MAX_TRIGGERS_PER_DAY,
  DEFAULT_TICK,
  DEFAULT_STRIKE_STEP,
  DEFAULT_TZ_OFFSET_MINUTES,
  DEFAULT_ATR_PERIOD,
  RECOVERY_ATR_BUFFER_MULTIPLIER,
  DELTA_CALIBRATION_STATUS,
  normalizeNumber,
  roundToTick,
  cloneJson,
  stableJson,
  percentile,
  computePercentiles,
  sessionDateIst,
  normalizeSessions,
  computeAtr,
  computeSessionStats,
  calibratePriceThreshold,
  deriveRecoveryPriceBounds,
  deriveStrikeDistance,
  calibrateTemplateStrikeSelections,
  calibrateAdjustmentPlan,
};
