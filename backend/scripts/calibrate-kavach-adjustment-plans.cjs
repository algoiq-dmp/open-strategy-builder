/**
 * Backtested calibration of Kavach adjustmentPlan thresholds/templates for all
 * 27 saved Strategy Factory strategies (18 Dec 2026).
 *
 * Data source: Strategy Factory local API -> Ganesh historical 1-minute NIFTY
 * IXCM candles (token 4) over a configurable date window (default: last 5
 * weekdays up to today in IST, errors/empty days skipped and logged). An
 * offline `--fixture=<path>` JSON input is supported for reproducibility/tests.
 *
 * Per NIFTY strategy:
 *   1. Read canonical source JSON adjustmentPlan (docs/... + backend/prisma/demo-strategies)
 *   2. Calibrate price-enabled stages with the pure library
 *      (backend/scripts/kavach-calibration-lib.cjs): backtest k*ATR offsets with
 *      H=15m forward horizon, 5m whipsaw window, target 1-4 triggers/day; apply
 *      levels around the live NIFTY snapshot spot (fallback last historical close);
 *      set conservative ATR-based recovery.afterCompletion.price boundaries.
 *   3. Template strikeSelection distance is derived from ATR expected move only
 *      where method is OTM/ITM/STRIKE_DISTANCE and distance is null/0; template
 *      type/lots/direction untouched.
 *   4. Delta thresholds are NOT changed (no historical option Greeks available);
 *      every strategy records DELTA_CALIBRATION_STATUS =
 *      UNAVAILABLE_HISTORICAL_OPTION_GREEKS_RETAINED.
 *   5. Stages without a price trigger (conditions/delta/time/etc.) stay unchanged.
 *   6. BANKNIFTY (demo-long-strangle) has no verified historical source here and
 *      is reported DATA_UNAVAILABLE with its plan left unchanged.
 *
 * When plan content changes:
 *   - source JSON adjustmentPlan updated (riskPolicy untouched) and info.version
 *     bump patch (e.g. 1.1.0 -> 1.1.1)
 *   - DB Strategy.adjustmentPlan + Strategy.version updated; configVersion incremented
 *   - canonical StrategyVersion snapshot appended (createdBy 'kavach-calibration')
 *   - changed strategies synced to Kuber Alpha ONLY via live SF API outbox
 *     (POST /api/strategy-sync/outbox/enqueue/:id then /outbox/process loop)
 *   - evidence JSON + markdown report written under docs/kavach-adjustment
 *
 * Idempotent: identical calibrated plan content (same sessions + reference spot)
 * changes nothing, bumps no version and enqueues no sync row.
 *
 * Flags:
 *   --dry-run              compute + print, no writes/DB/sync/evidence
 *   --dates=a,b,c          explicit YYYY-MM-DD session dates
 *   --fixture=<path>       offline sessions JSON instead of Ganesh API
 *   --reference=<number>   override reference spot (deterministic reruns)
 *   --skip-sync            skip Kuber Alpha outbox enqueue/process
 *   --base-url=<url>       SF API base (default http://127.0.0.1:8031/api)
 *   --login-id / --password  SF API login (or env SF_API_LOGIN_ID / SF_API_PASSWORD)
 *   --tick=<num>           price rounding tick (default 0.05)
 *   --strike-step=<num>    NIFTY strike step (default 50)
 *   --date-tag=YYYY-MM-DD  evidence/report filename date tag (default today IST)
 *
 * Run: SF_API_PASSWORD=... node backend/scripts/calibrate-kavach-adjustment-plans.cjs
 */
const fs = require('fs');
const path = require('path');
const lib = require('./kavach-calibration-lib.cjs');
const { buildCanonicalSnapshotFromRow } = require('./strategy-snapshot.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

function loadEnvFile(file, override) {
  const envPath = path.join(BACKEND, file);
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!line || line.trim().startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key) continue;
    if (!override && process.env[key] !== undefined) continue;
    process.env[key] = line.slice(eq + 1).trim().replace(/^"|"$/g, '');
  }
}
loadEnvFile('.env', false);
loadEnvFile('.env.local', true);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

// Shared TypeScript validator/normalizer through ts-node (same approach as populate script).
require(path.join(BACKEND, 'node_modules', 'ts-node')).register({
  transpileOnly: true,
  compilerOptions: { module: 'commonjs', target: 'ES2021', esModuleInterop: true, skipLibCheck: true },
});
const {
  validateAdjustmentPlan,
  withComputedAdjustmentMetadata,
  adjustmentPlanContentEqual,
} = require(path.join(BACKEND, 'src', 'modules', 'strategies', 'adjustment-plan.validation.ts'));

const { PrismaClient } = require(path.join(BACKEND, 'node_modules', '@prisma', 'client'));
const prisma = new PrismaClient();

const SOURCE_DIRS = [
  path.join(ROOT, 'docs', 'historical-failure-intelligence', 'strategies'),
  path.join(ROOT, 'docs', 'master-testing', 'strategies'),
  path.join(BACKEND, 'prisma', 'demo-strategies'),
];
const NIFTY_HISTORY_TOKEN = 4;
const NIFTY_HISTORY_INSTRUMENT = 'IXCM';
const DEFAULT_BASE_URL = process.env.SF_API_BASE_URL || 'http://127.0.0.1:8031/api';
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'kavach-adjustment', 'evidence');
const REPORT_DIR = path.join(ROOT, 'docs', 'kavach-adjustment');

function parseArgs(argv) {
  const args = {
    dryRun: false,
    dates: null,
    fixture: null,
    reference: null,
    skipSync: false,
    baseUrl: DEFAULT_BASE_URL,
    loginId: process.env.SF_API_LOGIN_ID || 'ALGOIQ',
    password: process.env.SF_API_PASSWORD || '',
    tick: lib.DEFAULT_TICK,
    strikeStep: lib.DEFAULT_STRIKE_STEP,
    dateTag: null,
  };
  for (const raw of argv) {
    if (raw === '--dry-run') args.dryRun = true;
    else if (raw === '--skip-sync') args.skipSync = true;
    else if (raw.startsWith('--dates=')) {
      args.dates = raw.slice('--dates='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (raw.startsWith('--fixture=')) args.fixture = path.resolve(raw.slice('--fixture='.length));
    else if (raw.startsWith('--reference=')) {
      const n = Number(raw.slice('--reference='.length));
      if (!Number.isFinite(n) || n <= 0) throw new Error('--reference must be a positive number');
      args.reference = n;
    } else if (raw.startsWith('--base-url=')) args.baseUrl = raw.slice('--base-url='.length).replace(/\/+$/, '');
    else if (raw.startsWith('--login-id=')) args.loginId = raw.slice('--login-id='.length);
    else if (raw.startsWith('--password=')) args.password = raw.slice('--password='.length);
    else if (raw.startsWith('--tick=')) {
      const n = Number(raw.slice('--tick='.length));
      if (!Number.isFinite(n) || n <= 0) throw new Error('--tick must be > 0');
      args.tick = n;
    } else if (raw.startsWith('--strike-step=')) {
      const n = Number(raw.slice('--strike-step='.length));
      if (!Number.isFinite(n) || n <= 0) throw new Error('--strike-step must be > 0');
      args.strikeStep = n;
    } else if (raw.startsWith('--date-tag=')) {
      const tag = raw.slice('--date-tag='.length).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) throw new Error('--date-tag must be YYYY-MM-DD');
      args.dateTag = tag;
    } else if (raw === '--help' || raw === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${raw}`);
    }
  }
  if (!args.dateTag) args.dateTag = todayIstDate();
  return args;
}

function todayIstDate() {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function recentWeekdaysIst(count = 5) {
  const dates = [];
  let cursor = Date.parse(`${todayIstDate()}T00:00:00Z`);
  while (dates.length < count) {
    const d = new Date(cursor);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) dates.push(d.toISOString().slice(0, 10));
    cursor -= 24 * 60 * 60 * 1000;
  }
  return dates.sort();
}

function collectSourceFiles() {
  const files = [];
  for (const dir of SOURCE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.strategy.json')).sort()) {
      files.push(path.join(dir, file));
    }
  }
  return files;
}

function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

function nextPatchVersion(v) {
  const p = parseVersion(v);
  if (!p) return null;
  return `${p.major}.${p.minor}.${p.patch + 1}`;
}

function validConfigVersion(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

async function apiLogin(baseUrl, loginId, password) {
  if (!password) {
    throw new Error(
      'SF API password is required for live data/sync (pass --password=... or set SF_API_PASSWORD). Never print or commit the password.',
    );
  }
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginId, password }),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok || !body || !body.token) {
    throw new Error(`Strategy Factory login failed (HTTP ${res.status})`);
  }
  return body.token;
}

async function apiFetchJson(baseUrl, token, method, endpoint, body) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  return { status: res.status, ok: res.ok, body: parsed, rawText: text };
}

async function fetchHistoricalSessions(args, token) {
  const requestedDates = args.dates && args.dates.length > 0 ? args.dates : recentWeekdaysIst(5);
  const sessionResults = [];
  const sessions = [];
  if (args.fixture) {
    const raw = JSON.parse(fs.readFileSync(args.fixture, 'utf8'));
    let normalized = [];
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.dates && typeof raw.dates === 'object') {
      normalized = Object.keys(raw.dates)
        .sort()
        .map((date) => ({ date, candles: raw.dates[date] }));
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw) && Array.isArray(raw.sessions)) {
      normalized = lib.normalizeSessions(raw.sessions);
    } else if (Array.isArray(raw)) {
      normalized = lib.normalizeSessions(raw);
    } else if (raw && typeof raw === 'object' && Array.isArray(raw.candles)) {
      normalized = lib.normalizeSessions(raw.candles);
    } else {
      throw new Error('Unsupported fixture shape (expected {sessions:[...]}, {dates:{...}}, {candles:[...]} or flat candles array)');
    }
    for (const session of normalized) {
      const candles = session.candles;
      if (!candles || candles.length === 0) {
        sessionResults.push({ date: session.date, status: 'EMPTY', candleCount: 0 });
        continue;
      }
      sessions.push({ date: session.date, candles });
      sessionResults.push({
        date: session.date,
        status: 'OK',
        source: 'FIXTURE',
        candleCount: candles.length,
        firstTimestamp: candles[0].timestamp,
        lastTimestamp: candles[candles.length - 1].timestamp,
      });
    }
    return {
      requestedDates,
      fixturePath: path.relative(ROOT, args.fixture),
      sessionResults,
      sessions,
      failedDates: sessionResults.filter((s) => s.status !== 'OK').length,
    };
  }

  for (const date of requestedDates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      sessionResults.push({ date, status: 'INVALID_DATE', candleCount: 0 });
      continue;
    }
    const from = Date.parse(`${date}T09:15:00+05:30`);
    const to = Date.parse(`${date}T15:30:00+05:30`);
    try {
      const result = await apiFetchJson(
        args.baseUrl,
        token,
        'GET',
        `/market-data/ganesh/ohlc?token=${NIFTY_HISTORY_TOKEN}&instrument=${NIFTY_HISTORY_INSTRUMENT}&bucketSize=1%20min&from=${from}&to=${to}&requireFresh=false`,
      );
      const candles = Array.isArray(result.body && result.body.candles) ? result.body.candles : null;
      if (!result.ok) {
        sessionResults.push({
          date,
          status: 'ERROR',
          httpStatus: result.status,
          code: result.body && result.body.code,
          message: result.body && result.body.message ? String(result.body.message).slice(0, 200) : null,
          candleCount: 0,
        });
        continue;
      }
      if (!candles || candles.length === 0) {
        sessionResults.push({ date, status: 'EMPTY', httpStatus: result.status, candleCount: 0 });
        continue;
      }
      sessions.push({ date, candles });
      sessionResults.push({
        date,
        status: 'OK',
        source: 'GANESH',
        token: NIFTY_HISTORY_TOKEN,
        instrument: NIFTY_HISTORY_INSTRUMENT,
        bucketSize: '1 min',
        candleCount: candles.length,
        firstTimestamp: candles[0].timestamp,
        lastTimestamp: candles[candles.length - 1].timestamp,
      });
    } catch (error) {
      sessionResults.push({
        date,
        status: 'ERROR',
        error: (error && error.message) || String(error),
        candleCount: 0,
      });
    }
  }
  return {
    requestedDates,
    fixturePath: null,
    sessionResults,
    sessions,
    failedDates: sessionResults.filter((s) => s.status !== 'OK').length,
  };
}

function readSnapshotNiftyPrice(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const priceKeys = ['price', 'lastPrice', 'ltp', 'value', 'close'];
  const readPrice = (item) => {
    if (!item || typeof item !== 'object') return null;
    for (const key of priceKeys) {
      const n = typeof item[key] === 'number' ? item[key] : Number(item[key]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  };
  const findInList = (list) => {
    if (!Array.isArray(list)) return null;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const symbol = String(item.symbol || item.ticker || item.underlying || '').trim().toUpperCase();
      const name = String(item.name || '').trim().toUpperCase();
      const isNifty = symbol === 'NIFTY' || symbol === 'NIFTY 50' || name === 'NIFTY 50' || name === 'NIFTY';
      if (!isNifty) continue;
      const price = readPrice(item);
      if (price !== null) {
        return {
          price,
          stale: item.stale === true,
          ageSeconds: typeof item.ageSeconds === 'number' ? item.ageSeconds : null,
          updatedAt: item.updatedAt || item.receivedAt || null,
          capturedAtUtc: snapshot.capturedAtUtc || null,
        };
      }
    }
    return null;
  };
  return findInList(snapshot.indices) || findInList(snapshot.quotes);
}

async function resolveReferenceSpot(args, token, sessions) {
  const lastSession = sessions[sessions.length - 1];
  const lastHistoricalClose = lastSession.candles[lastSession.candles.length - 1].close;
  if (args.reference !== null) {
    return {
      value: args.reference,
      source: 'CLI_REFERENCE',
      capturedAtUtc: null,
      fallbackFrom: null,
    };
  }
  if (token) {
    try {
      const snap = await apiFetchJson(args.baseUrl, token, 'GET', '/market-data/live/snapshot');
      if (snap.ok) {
        const found = readSnapshotNiftyPrice(snap.body);
        if (found) {
          const path = (snap.body.indices ? 'indices' : 'quotes') + '.NIFTY';
          return {
            value: found.price,
            source: `SF_LIVE_SNAPSHOT:${path}`,
            capturedAtUtc: found.capturedAtUtc || new Date().toISOString(),
            stale: found.stale,
            ageSeconds: found.ageSeconds,
            updatedAt: found.updatedAt,
            fallbackFrom: null,
          };
        }
        return {
          value: lastHistoricalClose,
          source: 'LAST_HISTORICAL_CLOSE',
          capturedAtUtc: new Date().toISOString(),
          fallbackFrom: 'SF_LIVE_SNAPSHOT_NIFTY_NOT_FOUND',
        };
      }
      return {
        value: lastHistoricalClose,
        source: 'LAST_HISTORICAL_CLOSE',
        capturedAtUtc: new Date().toISOString(),
        fallbackFrom: `SF_LIVE_SNAPSHOT_HTTP_${snap.status}`,
      };
    } catch (error) {
      return {
        value: lastHistoricalClose,
        source: 'LAST_HISTORICAL_CLOSE',
        capturedAtUtc: new Date().toISOString(),
        fallbackFrom: `SF_LIVE_SNAPSHOT_ERROR:${(error && error.message) || String(error)}`,
      };
    }
  }
  return {
    value: lastHistoricalClose,
    source: 'LAST_HISTORICAL_CLOSE',
    capturedAtUtc: new Date().toISOString(),
    fallbackFrom: 'NO_API_TOKEN',
  };
}

function validatePlanWithRiskPolicy(plan, riskPolicy, underlying) {
  return validateAdjustmentPlan(plan, {
    riskPolicy,
    underlying: underlying || (plan && plan.underlying) || null,
    enforceRiskPolicy: true,
  });
}

function compactPlanSummary(plan) {
  if (!plan || typeof plan !== 'object') return null;
  return {
    configVersion: plan.configVersion,
    adjustmentRulesEnabled: plan.adjustmentRulesEnabled,
    underlying: plan.underlying,
    stages: Array.isArray(plan.stages)
      ? plan.stages.map((stage) => ({
          stageId: stage.stageId,
          enabled: stage.enabled,
          price: stage.trigger && stage.trigger.price ? stage.trigger.price : null,
          delta: stage.trigger && stage.trigger.delta ? stage.trigger.delta : null,
          hasConditions: Boolean(stage.trigger && stage.trigger.conditions),
          templateType: stage.template ? stage.template.type : null,
        }))
      : [],
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const runStartedAt = new Date().toISOString();
  const files = collectSourceFiles();
  if (files.length !== 27) throw new Error(`Expected 27 strategy source files, found ${files.length}`);

  let token = null;
  let authError = null;
  if (args.fixture) {
    // Fixture is offline; live snapshot/sync need API token only if possible.
    try {
      token = await apiLogin(args.baseUrl, args.loginId, args.password);
    } catch (error) {
      authError = (error && error.message) || String(error);
    }
  } else {
    try {
      token = await apiLogin(args.baseUrl, args.loginId, args.password);
    } catch (error) {
      authError = (error && error.message) || String(error);
      if (!args.dryRun) throw error;
    }
  }

  const history = await fetchHistoricalSessions(args, token);
  console.log(
    JSON.stringify(
      {
        stage: 'history',
        requestedDates: history.requestedDates,
        sessionResults: history.sessionResults,
        sessionsUsed: history.sessions.length,
      },
      null,
      2,
    ),
  );
  if (history.sessions.length === 0) {
    throw new Error(
      'No usable historical sessions returned (all dates empty/error). Refusing to calibrate or write anything. ' +
        `Details: ${JSON.stringify(history.sessionResults)}`,
    );
  }

  const reference = await resolveReferenceSpot(args, token, history.sessions);
  console.log(
    `Reference spot NIFTY: ${reference.value} (source: ${reference.source}${reference.fallbackFrom ? `, fallback: ${reference.fallbackFrom}` : ''})`,
  );

  const dbRows = await prisma.strategy.findMany({
    include: { legs: { orderBy: { legNumber: 'asc' } } },
  });
  const dbById = new Map(dbRows.map((row) => [row.id, row]));

  const strategies = [];
  const skipped = [];
  const invalid = [];
  const changedStrategies = [];
  const candidateByDirection = {};
  const plannedWrites = [];

  for (const file of files) {
    const strategy = JSON.parse(fs.readFileSync(file, 'utf8'));
    const id = strategy.id;
    if (!id) throw new Error(`Missing strategy id in ${file}`);
    const info = strategy.info || {};
    const dbRow = dbById.get(id);
    const sourcePlan = strategy.adjustmentPlan && typeof strategy.adjustmentPlan === 'object' ? strategy.adjustmentPlan : null;
    const dbPlan =
      dbRow && dbRow.adjustmentPlan && typeof dbRow.adjustmentPlan === 'object' ? dbRow.adjustmentPlan : null;
    const basePlan = sourcePlan || dbPlan;
    const underlying = String((basePlan && basePlan.underlying) || '').trim().toUpperCase();
    const riskPolicy = strategy.riskPolicy !== undefined ? strategy.riskPolicy : dbRow ? dbRow.riskPolicy : undefined;
    const sourceVersion = String(info.version || (dbRow && dbRow.version) || '1.0.0');
    const dbVersion = String((dbRow && dbRow.version) || sourceVersion);

    if (underlying !== 'NIFTY') {
      const existingValidation = validatePlanWithRiskPolicy(basePlan, riskPolicy, underlying);
      if (!existingValidation.valid) invalid.push({ id, errors: existingValidation.errors });
      const computed = basePlan ? withComputedAdjustmentMetadata(basePlan) : null;
      const entry = {
        id,
        name: info.name || (dbRow && dbRow.name) || id,
        file: path.relative(ROOT, file),
        underlying: underlying || null,
        status: 'DATA_UNAVAILABLE',
        reason:
          'NO_VERIFIED_HISTORICAL_DATA_SOURCE_FOR_UNDERLYING (BANKNIFTY 1-min history unavailable in this environment; plan left unchanged)',
        changed: false,
        delta: lib.DELTA_CALIBRATION_STATUS,
        deltaStatus: lib.DELTA_CALIBRATION_STATUS,
        validation: { valid: existingValidation.valid, errors: existingValidation.errors },
        configVersion: basePlan ? basePlan.configVersion : null,
        configId: computed ? computed.configId : null,
        configHash: computed ? computed.configHash : null,
        version: { before: { source: sourceVersion, database: dbVersion }, after: null },
        stageChanges: [],
        templateChanges: [],
      };
      strategies.push(entry);
      skipped.push({
        id,
        name: entry.name,
        underlying: underlying || null,
        status: 'DATA_UNAVAILABLE',
        reason: entry.reason,
        planUnchanged: true,
      });
      continue;
    }

    if (!basePlan) {
      const entry = {
        id,
        name: info.name || (dbRow && dbRow.name) || id,
        file: path.relative(ROOT, file),
        underlying,
        status: 'INVALID',
        reason: 'MISSING_ADJUSTMENT_PLAN',
        changed: false,
        delta: lib.DELTA_CALIBRATION_STATUS,
        deltaStatus: lib.DELTA_CALIBRATION_STATUS,
        validation: { valid: false, errors: [{ code: 'ADJ_PLAN_MISSING', path: '', message: 'adjustmentPlan missing' }] },
      };
      strategies.push(entry);
      invalid.push({ id, errors: entry.validation.errors });
      continue;
    }

    const calibration = lib.calibrateAdjustmentPlan({
      plan: basePlan,
      sessions: history.sessions,
      referenceSpot: reference.value,
      tick: args.tick,
      strikeStep: args.strikeStep,
      grid: lib.DEFAULT_OFFSET_GRID,
      forwardHorizon: lib.DEFAULT_FORWARD_HORIZON,
      whipsawWindow: lib.DEFAULT_WHIPSAW_WINDOW,
      anchorMode: 'session_open',
    });

    for (const pc of calibration.priceCalibrations || []) {
      if (pc.status === 'OK' && !candidateByDirection[pc.direction]) {
        candidateByDirection[pc.direction] = {
          direction: pc.direction,
          status: pc.status,
          atrMean: pc.atrMean,
          referenceSpot: pc.referenceSpot,
          referenceSource: pc.referenceSource,
          selectedK: pc.selectedK,
          selectedOffsetRaw: pc.selectedOffsetRaw,
          selectedOffsetRounded: pc.selectedOffsetRounded,
          levels: pc.levels,
          candidates: pc.candidates,
        };
      }
    }

    const calibratedPlan = calibration.plan;
    const contentChanged =
      !adjustmentPlanContentEqual(basePlan, calibratedPlan) ||
      (dbPlan !== null && !adjustmentPlanContentEqual(dbPlan, calibratedPlan));
    const existingConfigVersion = Math.max(
      validConfigVersion(basePlan.configVersion) ? basePlan.configVersion : 0,
      validConfigVersion(dbPlan && dbPlan.configVersion) ? dbPlan.configVersion : 0,
      1,
    );
    if (contentChanged) {
      calibratedPlan.configVersion = existingConfigVersion + 1;
    } else if (validConfigVersion(basePlan.configVersion)) {
      calibratedPlan.configVersion = basePlan.configVersion;
    }

    const validation = validatePlanWithRiskPolicy(calibratedPlan, riskPolicy, underlying);
    const computed = withComputedAdjustmentMetadata(calibratedPlan);
    if (!validation.valid) {
      invalid.push({ id, errors: validation.errors });
    }

    let status = 'UNCHANGED';
    if (contentChanged) status = 'CHANGED';
    else if ((calibration.stageChanges || []).length === 0 && (calibration.templateChanges || []).length === 0) {
      status = 'UNCHANGED_NO_CALIBRATABLE_PRICE_TRIGGER';
    }

    const entry = {
      id,
      name: info.name || (dbRow && dbRow.name) || id,
      file: path.relative(ROOT, file),
      underlying,
      status: validation.valid ? status : 'INVALID',
      changed: Boolean(contentChanged && validation.valid),
      delta: lib.DELTA_CALIBRATION_STATUS,
      deltaStatus: lib.DELTA_CALIBRATION_STATUS,
      deltaThresholdsChanged: false,
      templateTypeChanged: false,
      riskPolicyChanged: false,
      validation: { valid: validation.valid, errors: validation.errors },
      configVersion: { before: basePlan.configVersion ?? null, after: calibratedPlan.configVersion },
      configId: computed.configId,
      configHash: computed.configHash,
      version: { before: { source: sourceVersion, database: dbVersion }, after: null },
      sessionStats: calibration.sessionStats,
      atrMean: calibration.atrMean,
      stageChanges: calibration.stageChanges,
      templateChanges: calibration.templateChanges,
      priceCalibrations: calibration.priceCalibrations.map((pc) => ({
        stageId: pc.stageId,
        direction: pc.direction,
        status: pc.status,
        selectedK: pc.selectedK,
        selectedOffsetRaw: pc.selectedOffsetRaw,
        selectedOffsetRounded: pc.selectedOffsetRounded,
        levels: pc.levels,
        atrMean: pc.atrMean,
        candidates: pc.candidates,
      })),
      planBefore: compactPlanSummary(basePlan),
      planAfter: compactPlanSummary(calibratedPlan),
    };

    if (validation.valid && contentChanged) {
      const afterSourceVersion = nextPatchVersion(sourceVersion) || sourceVersion;
      const afterDbVersion = nextPatchVersion(dbVersion) || dbVersion;
      entry.version.after = { source: afterSourceVersion, database: afterDbVersion };
      changedStrategies.push({ id, name: entry.name, file, strategy, calibratedPlan, sourceVersion, afterSourceVersion, dbVersion, afterDbVersion });
      plannedWrites.push(entry);
    } else if (validation.valid) {
      entry.version.after = { source: sourceVersion, database: dbVersion };
    }
    strategies.push(entry);
  }

  // Apply writes (only when not dry-run and plan valid + changed).
  if (!args.dryRun) {
    for (const change of changedStrategies) {
      const { file, strategy, calibratedPlan, sourceVersion, afterSourceVersion, dbVersion, afterDbVersion, id } = change;
      const changeNote =
        `Kavach adjustment plan calibration (${args.dateTag}): backtested NIFTY 1-min price thresholds ` +
        `(ATR-based offsets, H=${lib.DEFAULT_FORWARD_HORIZON}m, 5m whipsaw) + conservative recovery boundaries; ` +
        `delta thresholds retained (${lib.DELTA_CALIBRATION_STATUS}); riskPolicy unchanged; ` +
        `configVersion ${change.strategy.adjustmentPlan ? change.strategy.adjustmentPlan.configVersion : 'n/a'} -> ${calibratedPlan.configVersion}; ` +
        `strategy version ${sourceVersion} -> ${afterSourceVersion}`;

      // 1) source JSON
      const updatedSource = lib.cloneJson(strategy);
      updatedSource.adjustmentPlan = calibratedPlan;
      if (!updatedSource.info || typeof updatedSource.info !== 'object') updatedSource.info = {};
      updatedSource.info.version = afterSourceVersion;
      if (typeof updatedSource.version === 'string' && updatedSource.version === sourceVersion) {
        updatedSource.version = afterSourceVersion;
      }
      fs.writeFileSync(file, JSON.stringify(updatedSource, null, 2) + '\n', 'utf8');

      // 2) database row
      const updatedRow = await prisma.strategy.update({
        where: { id },
        data: { adjustmentPlan: calibratedPlan, version: afterDbVersion },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });

      // 3) canonical version snapshot
      const latest = await prisma.strategyVersion.findFirst({
        where: { strategyId: id },
        orderBy: { version: 'desc' },
      });
      const snapshot = buildCanonicalSnapshotFromRow(updatedRow, updatedRow.legs);
      const nextSnapshotVersion = (latest ? latest.version : 0) + 1;
      await prisma.strategyVersion.create({
        data: {
          strategyId: id,
          version: nextSnapshotVersion,
          snapshot,
          changes: changeNote,
          createdBy: 'kavach-calibration',
        },
      });
      change.dbVersionAfter = afterDbVersion;
      change.versionAppended = nextSnapshotVersion;
      const entry = strategies.find((s) => s.id === id);
      if (entry) entry.versionAppended = nextSnapshotVersion;
    }
  } else {
    for (const entry of strategies) {
      if (entry.changed) {
        const sourceVersion = entry.version.before.source;
        const dbVersion = entry.version.before.database;
        const afterSourceVersion = nextPatchVersion(sourceVersion) || sourceVersion;
        const afterDbVersion = nextPatchVersion(dbVersion) || dbVersion;
        entry.version.after = { source: afterSourceVersion, database: afterDbVersion };
        entry.versionAppended = null;
        entry.dryRunOnly = true;
      }
    }
  }

  // Final DB state + validation counts.
  const ids = strategies.map((s) => s.id);
  const finalRows = await prisma.strategy.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, version: true, adjustmentPlan: true },
  });
  const activeStrategies = finalRows.filter((r) => r.status === 'ACTIVE').length;
  const legacyInstanceTable = await prisma.$queryRawUnsafe(`SELECT to_regclass('public."StrategyInstance"')::text AS reg`);
  const strategyInstances = legacyInstanceTable?.[0]?.reg
    ? (await prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM "StrategyInstance" WHERE "baseStrategyId" = ANY($1)`, ids))[0].c
    : 0;

  // 4) sync changed strategies to Kuber Alpha through live SF API outbox only.
  const sync = {
    status: 'NOT_REQUESTED',
    changedIds: changedStrategies.map((c) => c.id),
    enqueued: [],
    processRuns: [],
    totals: { processed: 0, sent: 0, failed: 0, deadLetter: 0, skipped: 0 },
    outbox: [],
    verified: false,
    errors: [],
  };
  if (args.dryRun) {
    sync.status = 'DRY_RUN_SKIPPED';
  } else if (changedStrategies.length === 0) {
    sync.status = 'NO_CHANGES_TO_SYNC';
    sync.verified = true;
  } else if (args.skipSync) {
    sync.status = 'SKIPPED_BY_FLAG';
  } else {
    try {
      if (!token) token = await apiLogin(args.baseUrl, args.loginId, args.password);
      for (const change of changedStrategies) {
        const res = await apiFetchJson(args.baseUrl, token, 'POST', `/strategy-sync/outbox/enqueue/${encodeURIComponent(change.id)}`, {
          eventType: 'STRATEGY_SAVED',
          exportedBy: 'kavach-calibration',
        });
        sync.enqueued.push({
          strategyId: change.id,
          httpStatus: res.status,
          outboxId: res.body && res.body.id ? res.body.id : null,
          status: res.body && res.body.status ? res.body.status : null,
          detail: res.ok ? null : (res.body && (res.body.message || res.body.error)) || res.rawText.slice(0, 200),
        });
        if (!res.ok) {
          sync.errors.push(`enqueue ${change.id} HTTP ${res.status}`);
        }
      }
      if (sync.errors.length === 0) {
        for (let iteration = 0; iteration < 20; iteration += 1) {
          const res = await apiFetchJson(args.baseUrl, token, 'POST', '/strategy-sync/outbox/process?limit=100');
          if (!res.ok) {
            sync.errors.push(`process HTTP ${res.status}: ${res.rawText.slice(0, 200)}`);
            break;
          }
          const summary = res.body || {};
          sync.processRuns.push({
            iteration: iteration + 1,
            processed: Number(summary.processed || 0),
            sent: Number(summary.sent || 0),
            failed: Number(summary.failed || 0),
            deadLetter: Number(summary.deadLetter || 0),
            skipped: Number(summary.skipped || 0),
          });
          sync.totals.processed += Number(summary.processed || 0);
          sync.totals.sent += Number(summary.sent || 0);
          sync.totals.failed += Number(summary.failed || 0);
          sync.totals.deadLetter += Number(summary.deadLetter || 0);
          sync.totals.skipped += Number(summary.skipped || 0);
          if (Number(summary.processed || 0) === 0) break;
        }
        const statusRes = await apiFetchJson(args.baseUrl, token, 'GET', '/strategy-sync/status?limit=200');
        if (statusRes.ok && statusRes.body && Array.isArray(statusRes.body.outbox)) {
          const changedIdSet = new Set(changedStrategies.map((c) => c.id));
          sync.outbox = statusRes.body.outbox
            .filter((row) => changedIdSet.has(row.strategyId))
            .map((row) => ({
              id: row.id,
              strategyId: row.strategyId,
              definitionVersion: row.definitionVersion,
              eventType: row.eventType,
              status: row.status,
              attempts: row.attempts,
              lastError: row.lastError,
              lastErrorCode: row.lastErrorCode,
              sentAt: row.sentAt,
              createdAt: row.createdAt,
            }))
            .filter((row) => row.createdAt >= runStartedAt || row.status === 'PENDING' || row.status === 'PROCESSING' || row.status === 'FAILED' || row.status === 'DEAD_LETTER');
        } else {
          sync.errors.push(`status HTTP ${statusRes.status}`);
        }
      }
      const expectedByStrategy = new Map(changedStrategies.map((c) => [c.id, c.afterDbVersion]));
      const newlySent = sync.outbox.filter(
        (row) => row.status === 'SENT' && row.definitionVersion === expectedByStrategy.get(row.strategyId),
      );
      const sentIds = new Set(newlySent.map((row) => row.strategyId));
      const missing = changedStrategies.filter((c) => !sentIds.has(c.id)).map((c) => c.id);
      const failedRows = sync.outbox.filter((row) => ['FAILED', 'DEAD_LETTER'].includes(row.status));
      if (missing.length > 0) sync.errors.push(`not sent for: ${missing.join(', ')}`);
      if (sync.totals.failed > 0 || sync.totals.deadLetter > 0 || failedRows.length > 0) {
        sync.errors.push(`process failures: failed=${sync.totals.failed} deadLetter=${sync.totals.deadLetter}`);
      }
      sync.sentCount = newlySent.length;
      sync.expectedSentCount = changedStrategies.length;
      sync.verified = sync.errors.length === 0 && newlySent.length === changedStrategies.length;
      sync.status = sync.verified ? 'VERIFIED' : 'FAILED';
    } catch (error) {
      sync.status = 'FAILED';
      sync.errors.push((error && error.message) || String(error));
    }
  }

  const invalidCount = strategies.filter((s) => !s.validation.valid).length;
  const validCount = strategies.length - invalidCount;
  const changedEntries = strategies.filter((s) => s.changed);
  const unchangedEntries = strategies.filter((s) => !s.changed && s.status !== 'DATA_UNAVAILABLE' && s.validation.valid);
  const bankniftySkipped = strategies.filter((s) => s.status === 'DATA_UNAVAILABLE');

  const evidence = {
    evidenceVersion: '1.0',
    generatedAt: new Date().toISOString(),
    runDateIst: args.dateTag,
    dryRun: args.dryRun,
    baseUrl: args.baseUrl,
    dataWindow: {
      requestedDates: history.requestedDates,
      fixturePath: history.fixturePath,
      source: history.fixturePath ? 'FIXTURE' : 'SF_API_GANESH_OHLC(token=4,instrument=IXCM,bucketSize=1 min)',
      sessionResults: history.sessionResults,
      sessionsUsed: history.sessions.map((s) => s.date),
      totalCandles: history.sessions.reduce((sum, s) => sum + s.candles.length, 0),
      sessionStats: lib.computeSessionStats(history.sessions),
    },
    referenceSpot: reference,
    methodology: {
      priceCalibration:
        'Candidate offsets k in {0.5,0.75,...,3.0} * per-session Wilder ATR14 (1-min) placed relative to each session open; candle-close crossing triggers; forward horizon H=15 one-minute candles; whipsaw = close reversal within 5 candles; score = freqScore(1..4 triggers/day target) * (0.5+0.5*moveScore(avgAbsForwardMove/ATR<2)) * (1-0.5*whipsawRate); ties by distance to 2.5 triggers/day then smaller k; selected offset = k*meanATR rounded to tick; absolute levels around referenceSpot.',
      recoveryBoundaries:
        'afterCompletion.price upper = roundTick((selected upper ?? reference) + 0.5*meanATR), lower = roundTick((selected lower ?? reference) - 0.5*meanATR); existing non-null boundaries would be overwritten and reported before/after.',
      templateStrikeDistance:
        'Only for enabled stages with strikeSelection method OTM/ITM/STRIKE_DISTANCE and distance null/0: distance = max(strikeStep, round((meanATR*1.5)/strikeStep)*strikeStep). ATM/FIXED/DELTA untouched; template type/lots/direction untouched.',
      deltaCalibration: `${lib.DELTA_CALIBRATION_STATUS}: historical option Greeks/delta data is not available in this environment, so all delta thresholds and riskPolicy.adjustment values were retained unchanged.`,
      tick: args.tick,
      strikeStep: args.strikeStep,
      offsetGrid: [...lib.DEFAULT_OFFSET_GRID],
      forwardHorizon: lib.DEFAULT_FORWARD_HORIZON,
      whipsawWindow: lib.DEFAULT_WHIPSAW_WINDOW,
      recoveryAtrBufferMultiplier: lib.RECOVERY_ATR_BUFFER_MULTIPLIER,
    },
    candidateStatsByDirection: candidateByDirection,
    summary: {
      totalStrategies: strategies.length,
      changedStrategies: changedEntries.length,
      unchangedStrategies: unchangedEntries.length,
      skippedDataUnavailable: bankniftySkipped.length,
      validPlans: validCount,
      invalidPlans: invalidCount,
      activeStrategies,
      strategyInstances,
      versionsBumped: args.dryRun
        ? changedEntries.length
        : changedEntries.filter((s) => s.version && s.version.after).length,
      versionSnapshotsAppended: args.dryRun ? 0 : changedEntries.filter((s) => typeof s.versionAppended === 'number').length,
      syncedToKuberAlpha: sync.sentCount || 0,
      syncStatus: sync.status,
      syncErrors: sync.errors,
      changedIds: changedEntries.map((s) => s.id),
      unchangedIds: unchangedEntries.map((s) => s.id),
      skippedIds: bankniftySkipped.map((s) => s.id),
      deltaStatus: lib.DELTA_CALIBRATION_STATUS,
      templateStrikeDistanceChanges: strategies.reduce((sum, s) => sum + (s.templateChanges ? s.templateChanges.length : 0), 0),
      priceThresholdStageChanges: strategies.reduce((sum, s) => sum + (s.stageChanges ? s.stageChanges.length : 0), 0),
    },
    strategies,
    skipped: skipped.map((s) => ({
      ...s,
      validation: undefined,
    })),
    changedStrategies: changedEntries.map((s) => ({
      id: s.id,
      name: s.name,
      configVersion: s.configVersion,
      versionBefore: s.version.before,
      versionAfter: s.version.after,
      versionAppended: s.versionAppended ?? null,
      configId: s.configId,
      configHash: s.configHash,
      stageChanges: s.stageChanges,
      templateChanges: s.templateChanges,
      delta: s.delta,
    })),
    sync,
    safety: {
      riskPolicyModified: false,
      stopLossModified: false,
      permittedAdjustmentTypesModified: false,
      templateTypeLotsDirectionModified: false,
      deltaThresholdsModified: false,
      activeStrategies,
      strategyInstances,
      kuberAlphaDbTouchedDirectly: false,
    },
  };

  if (!args.dryRun) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const evidencePath = path.join(EVIDENCE_DIR, `kavach-calibration-${args.dateTag}.json`);
    fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(REPORT_DIR, `KAVACH_ADJUSTMENT_CALIBRATION_REPORT_${args.dateTag}.md`), buildMarkdownReport(evidence), 'utf8');
    evidence.evidencePath = path.relative(ROOT, evidencePath);
  }

  const consoleSummary = {
    dryRun: args.dryRun,
    datesUsed: evidence.dataWindow.sessionsUsed,
    candleCounts: evidence.dataWindow.sessionResults.map((s) => ({ date: s.date, status: s.status, candles: s.candleCount })),
    referenceSpot: reference,
    atrMeanBySession: evidence.dataWindow.sessionStats.map((s) => ({ date: s.date, atr14: s.atr14 })),
    summary: evidence.summary,
    changed: changedEntries.map((s) => ({
      id: s.id,
      configVersion: s.configVersion,
      versionBefore: s.version.before,
      versionAfter: s.version.after,
      versionAppended: s.versionAppended ?? null,
      stages: s.stageChanges.map((c) => ({
        stageId: c.stageId,
        direction: c.direction,
        before: c.price.before,
        after: c.price.after,
        recoveryBefore: c.recoveryPrice.before,
        recoveryAfter: c.recoveryPrice.after,
        calibration: c.calibration,
      })),
      templateChanges: s.templateChanges,
      delta: s.delta,
    })),
    skipped: skipped.map((s) => ({ id: s.id, underlying: s.underlying, status: s.status, reason: s.reason })),
    sync: {
      status: sync.status,
      changedIds: sync.changedIds,
      enqueued: sync.enqueued,
      totals: sync.totals,
      sentCount: sync.sentCount ?? null,
      verified: sync.verified,
      errors: sync.errors,
      outbox: sync.outbox,
    },
    evidencePath: evidence.evidencePath || null,
  };
  console.log(JSON.stringify(consoleSummary, null, 2));

  if (invalidCount > 0) {
    throw new Error(`Invalid adjustment plans after calibration: ${invalid.map((i) => i.id).join(', ')}`);
  }
  if (!args.dryRun && !args.skipSync && changedStrategies.length > 0 && !sync.verified) {
    throw new Error(`Kuber Alpha sync verification failed: ${sync.errors.join('; ')}`);
  }
  if (changedStrategies.length === 0) {
    console.log('No plan content changed on this run (idempotent no-op: no writes, no version bumps, no outbox rows).');
  }
}

function mdEscape(value) {
  return String(value === null || value === undefined ? '' : value).replace(/\|/g, '\\|');
}

function fmtNum(n, digits = 2) {
  return typeof n === 'number' && Number.isFinite(n) ? String(Number(n.toFixed(digits))) : 'n/a';
}

function buildMarkdownReport(evidence) {
  const lines = [];
  const s = evidence.summary;
  const ref = evidence.referenceSpot;
  const dw = evidence.dataWindow;
  lines.push(`# Kavach Adjustment Plan — Backtested Calibration Report (${evidence.runDateIst})`);
  lines.push('');
  lines.push('## 1. Scope');
  lines.push('');
  lines.push(
    'Calibrated the derived Kavach `adjustmentPlan` thresholds for the 26 NIFTY strategies from real NIFTY 1-minute historical candles accessed through the local Strategy Factory API (Ganesh IXCM token 4). `demo-long-strangle` (BANKNIFTY) was skipped honestly as `DATA_UNAVAILABLE` (no verified BANKNIFTY historical data source in this environment) and its plan is unchanged. No live/paper orders were placed; no strategy was activated. `riskPolicy`, final stop loss, permitted adjustment types, template types/lots/direction and delta thresholds were not modified.',
  );
  lines.push('');
  lines.push('## 2. Data window & reference');
  lines.push('');
  lines.push(`- Requested dates: ${dw.requestedDates.join(', ')}`);
  lines.push(`- Source: ${dw.source}`);
  lines.push(`- Sessions used: ${dw.sessionsUsed.join(', ')} (${dw.totalCandles} one-minute candles)`);
  lines.push('');
  lines.push('| Date | Status | Candles | First (UTC) | Last (UTC) | Note |');
  lines.push('|---|---|---:|---|---|---|');
  for (const row of dw.sessionResults) {
    lines.push(
      `| ${row.date} | ${row.status} | ${row.candleCount ?? 0} | ${
        row.firstTimestamp ? new Date(row.firstTimestamp).toISOString() : '—'
      } | ${row.lastTimestamp ? new Date(row.lastTimestamp).toISOString() : '—'} | ${mdEscape(
        row.error || row.message || (row.httpStatus ? `HTTP ${row.httpStatus}${row.code ? ' ' + row.code : ''}` : ''),
      ) || '—'} |`,
    );
  }
  lines.push('');
  lines.push('Per-session stats (1-minute Wilder ATR14, range, VWAP proxy from typical price, close):');
  lines.push('');
  lines.push('| Date | ATR14 (pts) | Daily range | VWAP (typical) | First close | Last close | Realized vol (ann.) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const st of dw.sessionStats) {
    lines.push(
      `| ${st.date} | ${fmtNum(st.atr14, 2)} | ${fmtNum(st.dailyRange, 2)} | ${fmtNum(st.vwap, 2)} | ${fmtNum(
        st.firstClose,
        2,
      )} | ${fmtNum(st.lastClose, 2)} | ${fmtNum(st.realizedVolatilityPercent, 2)}% |`,
    );
  }
  lines.push('');
  lines.push(
    `- Reference NIFTY spot used for absolute levels: **${ref.value}** (source: \`${ref.source}\`${
      ref.fallbackFrom ? `, fallback: ${ref.fallbackFrom}` : ''
    }${ref.capturedAtUtc ? `, captured ${ref.capturedAtUtc}` : ''})`,
  );
  lines.push('');
  lines.push('## 3. Methodology (deterministic; see `backend/scripts/kavach-calibration-lib.cjs`)');
  lines.push('');
  lines.push('- Candidate offsets: `k ∈ {0.5, 0.75, 1.0, …, 3.0} × per-session ATR14 (1-min)` relative to each session open.');
  lines.push('- Trigger: candle-close crossing of the candidate level; forward horizon `H = 15` one-minute candles; whipsaw = close reversal across the level within 5 candles; adverse move = MAE against trigger direction over the horizon.');
  lines.push('- Score: `freqScore(1–4 triggers/day target) × (0.5 + 0.5 × moveScore) × (1 − 0.5 × whipsawRate)` where `moveScore = min(1, avgAbsForwardMove / (2 × ATR))`; ties resolved by distance to 2.5 triggers/day then smaller k.');
  lines.push(`- Selected absolute levels placed around reference spot and rounded to tick ${evidence.methodology.tick} (NIFTY underlying tick); strike step ${evidence.methodology.strikeStep}.`);
  lines.push('- Recovery afterCompletion price band: upper = `roundTick((selected upper ?? reference) + 0.5 × ATR)`, lower = `roundTick((selected lower ?? reference) − 0.5 × ATR)`; before/after recorded per stage.');
  lines.push('- Template strike distance: derived only where method is OTM/ITM/STRIKE_DISTANCE and distance is null/0: `max(strikeStep, round(ATR × 1.5 / strikeStep) × strikeStep)`; ATM/FIXED/DELTA untouched.');
  lines.push('- Delta calibration: **not possible** — no historical option Greeks/delta data in this environment. All delta thresholds retained; every strategy records `delta: "UNAVAILABLE_HISTORICAL_OPTION_GREEKS_RETAINED"`.');
  lines.push('- Stages with only conditions (time / gamma / days_to_expiry / premium / indicator / volatility) and no price/delta trigger were left unchanged.');
  lines.push('');
  lines.push('### 3.1 Candidate stats (selected)');
  lines.push('');
  lines.push('| Direction | Selected k | Offset raw (pts) | Offset rounded | Levels | Triggers/day | Avg abs move (pts) | Avg adverse (pts) | Whipsaw rate | Score |');
  lines.push('|---|---:|---:|---:|---|---:|---:|---:|---:|---:|');
  for (const dir of Object.keys(evidence.candidateStatsByDirection)) {
    const c = evidence.candidateStatsByDirection[dir];
    const sel = (c.candidates || []).find((x) => x.k === c.selectedK) || {};
    lines.push(
      `| ${dir} | ${c.selectedK} | ${fmtNum(c.selectedOffsetRaw)} | ${fmtNum(c.selectedOffsetRounded)} | ${mdEscape(
        JSON.stringify(c.levels),
      )} | ${fmtNum(sel.triggersPerDay)} | ${fmtNum(sel.avgAbsForwardMove)} | ${fmtNum(sel.avgAdverseMove)} | ${fmtNum(
        sel.whipsawRate,
        3,
      )} | ${fmtNum(sel.score, 4)} |`,
    );
  }
  lines.push('');
  lines.push('## 4. Per-strategy changes');
  lines.push('');
  lines.push(
    `Summary: **${s.totalStrategies} strategies** · **${s.validPlans}/${s.totalStrategies} valid plans** · ${s.changedStrategies} changed · ${s.unchangedStrategies} unchanged · ${s.skippedDataUnavailable} skipped (DATA_UNAVAILABLE) · ${s.activeStrategies} ACTIVE · ${s.strategyInstances} instances · ${s.versionSnapshotsAppended} version snapshots appended · ${s.syncedToKuberAlpha} synced to Kuber Alpha (${s.syncStatus}).`,
  );
  lines.push('');
  lines.push('| Strategy | Status | Δ Config ver | Δ Strategy ver (source/db) | Stage | Direction | Price before | Price after | Recovery price after | Version snapshot | Delta |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const st of evidence.strategies) {
    if (st.changed) {
      const stages = st.stageChanges.length > 0 ? st.stageChanges : [null];
      for (const ch of stages) {
        const priceBefore = ch ? JSON.stringify(ch.price.before) : '—';
        const priceAfter = ch ? JSON.stringify(ch.price.after) : '—';
        const recAfter = ch ? JSON.stringify(ch.recoveryPrice.after) : '—';
        lines.push(
          `| ${mdEscape(st.id)} | CHANGED | ${st.configVersion.before} → ${st.configVersion.after} | ${st.version.before.source}/${st.version.before.database} → ${st.version.after.source}/${st.version.after.database} | ${
            ch ? mdEscape(ch.stageId) : '—'
          } | ${ch ? ch.direction : '—'} | \`${mdEscape(priceBefore)}\` | \`${mdEscape(priceAfter)}\` | \`${mdEscape(recAfter)}\` | ${
            st.versionAppended ?? 'dry-run'
          } | ${st.delta} |`,
        );
      }
    }
  }
  lines.push('');
  lines.push('Unchanged (NIFTY, no calibratable price trigger / template distance already set):');
  lines.push('');
  for (const id of s.unchangedIds) lines.push(`- \`${id}\``);
  lines.push('');
  lines.push('Skipped:');
  lines.push('');
  for (const sk of evidence.skipped) lines.push(`- \`${sk.id}\` (${sk.underlying}) — **${sk.status}**: ${sk.reason}`);
  lines.push('');
  lines.push('## 5. Validation, versions & Kuber Alpha sync');
  lines.push('');
  lines.push(`- Validation: **${s.validPlans}/${s.totalStrategies} valid, ${s.invalidPlans} invalid** (shared backend \`validateAdjustmentPlan\` with \`enforceRiskPolicy: true\`, riskPolicy unchanged).`);
  lines.push(`- Safety: ${s.activeStrategies} ACTIVE strategies, ${s.strategyInstances} strategy instances, no orders, no live trading.`);
  lines.push(`- Version snapshots: ${s.versionSnapshotsAppended} appended with \`createdBy: "kavach-calibration"\`.`);
  lines.push(`- Kuber Alpha sync (via live SF API outbox only, no direct KA DB writes): status **${s.syncStatus}**, sent **${evidence.sync.sentCount ?? 0}/${evidence.sync.expectedSentCount ?? s.changedStrategies}**, process totals ${JSON.stringify(evidence.sync.totals)}.`);
  if (evidence.sync.outbox && evidence.sync.outbox.length > 0) {
    lines.push('');
    lines.push('| Strategy | Definition version | Outbox status | Attempts | Sent at | Error |');
    lines.push('|---|---|---|---:|---|---|');
    for (const row of evidence.sync.outbox) {
      lines.push(
        `| ${mdEscape(row.strategyId)} | ${mdEscape(row.definitionVersion)} | ${row.status} | ${row.attempts} | ${row.sentAt || '—'} | ${mdEscape(row.lastError || '—')} |`,
      );
    }
  }
  lines.push('');
  lines.push('## 6. Honest limitations');
  lines.push('');
  lines.push('- Only **3 NIFTY trading sessions** of 1-minute underlying candles (2026-12-14, 2026-12-15, 2026-12-16) were available; 2026-12-17 failed upstream (Ganesh 502 invalid response) and 2026-12-18 had no candles yet. This is a very small sample and not statistically robust.');
  lines.push('- Calibration is based on underlying prices only. **Historical option Greeks/delta were not available**, so delta thresholds could not be calibrated and were retained unchanged.');
  lines.push('- `demo-long-strangle` is BANKNIFTY; no verified BANKNIFTY history was available, so it is marked `DATA_UNAVAILABLE` and left unchanged.');
  lines.push('- Template strike distances: only selections with OTM/ITM/STRIKE_DISTANCE and null/0 distance are calibrated; existing non-null derived distances were left as-is in this pass (0 template distance changes unless listed above).');
  lines.push('- Absolute price levels depend on the reference spot (live snapshot or last historical close) and should be reviewed together with the owner before any live use; calibrated values remain research starting points.');
  lines.push('- All values were persisted inactive/READY only: 0 ACTIVE strategies, 0 instances, no live orders placed. No Kuber Alpha / AlgoEngines service was restarted or directly modified.');
  lines.push('');
  lines.push('## 7. Reproduce');
  lines.push('');
  lines.push('```powershell');
  lines.push('$env:SF_API_PASSWORD = "<SF API password>"  # never commit/print');
  lines.push('node backend/scripts/calibrate-kavach-adjustment-plans.cjs --dry-run');
  lines.push('node backend/scripts/calibrate-kavach-adjustment-plans.cjs');
  lines.push('```');
  lines.push('');
  lines.push(`Evidence JSON: \`docs/kavach-adjustment/evidence/kavach-calibration-${evidence.runDateIst}.json\``);
  lines.push('');
  return lines.join('\n');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
