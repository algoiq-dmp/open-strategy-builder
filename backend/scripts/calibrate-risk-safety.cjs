/**
 * R-08 D-U11 riskPolicy + Strategy Testing safety-config calibration audit.
 *
 * Deterministic calibration pass over all saved strategy source JSON files:
 *   1. Re-derive the individual riskPolicy (D-U11) and compare with stored.
 *   2. Derive the individual testing safety configuration and validate it.
 *   3. Check calibrated invariants (stop loss present/positive, adjustment-loss
 *      threshold below final stop loss, permitted actions supported, safety
 *      max-loss aligned with the policy stop loss, entry window before exit
 *      deadline, duplicate protection on).
 *
 * Writes a machine-readable evidence JSON when --evidence <path> is passed and
 * prints a concise summary. Read-only by default; --apply rewrites the stored
 * source riskPolicy only if it differs from the derived conservative policy.
 *
 * Run: node backend/scripts/calibrate-risk-safety.cjs [--evidence <json>] [--apply]
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend');

require(path.join(BACKEND, 'node_modules', 'ts-node')).register({
  transpileOnly: true,
  compilerOptions: { module: 'commonjs', target: 'es2020', esModuleInterop: true },
});

const { deriveRiskPolicyFromStrategy, SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS } = require('./derive-risk-policy.cjs');
const { deriveDefaultSafetyConfig, validateSafetyConfig } = require('../src/modules/strategy-testing/safety-config.ts');

const SOURCE_DIRS = [
  path.join(ROOT, 'docs', 'historical-failure-intelligence', 'strategies'),
  path.join(ROOT, 'docs', 'master-testing', 'strategies'),
  path.join(BACKEND, 'prisma', 'demo-strategies'),
];

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stable(value[key]);
    return out;
  }
  return value;
}

function same(a, b) {
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}

function normalizeRowShape(source) {
  // Source JSON files use legacy short keys; DB rows use the canonical names.
  return {
    ...source,
    stopLossConfig: source.stopLossConfig ?? source.stopLoss ?? {},
    portfolioRules: source.portfolioRules ?? source.portfolio ?? {},
    positionSizing: source.positionSizing ?? source.position ?? {},
    marketSelection: source.marketSelection ?? source.market ?? {},
  };
}

function collectFiles() {
  const files = [];
  for (const dir of SOURCE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.strategy.json')).sort()) {
      files.push(path.join(dir, f));
    }
  }
  return files;
}

function calibrateStrategy(file) {
  const source = JSON.parse(fs.readFileSync(file, 'utf8'));
  const derivedPolicy = deriveRiskPolicyFromStrategy(source);
  const normalized = normalizeRowShape(source);
  const legs = Array.isArray(source.legs) ? source.legs : [];
  const safety = deriveDefaultSafetyConfig(normalized, legs, source.id);
  const safetyErrors = validateSafetyConfig(safety);
  const issues = [];

  if (!source.riskPolicy) issues.push('MISSING_RISK_POLICY');
  else if (!same(source.riskPolicy, derivedPolicy)) issues.push('RISK_POLICY_NOT_IN_SYNC_WITH_DERIVED_CALIBRATION');

  const stop = derivedPolicy.stopLoss;
  const adj = derivedPolicy.adjustment;
  const plan = source.adjustmentPlan && typeof source.adjustmentPlan === 'object' ? source.adjustmentPlan : null;
  const planTypes = new Set(
    (plan && plan.adjustmentRulesEnabled !== false && Array.isArray(plan.stages) ? plan.stages : [])
      .filter((stage) => stage && stage.enabled !== false && stage.template?.type)
      .map((stage) => String(stage.template.type).trim().toUpperCase()),
  );
  if (!stop.enabled) issues.push('STOP_LOSS_NOT_ENABLED');
  if (!(stop.maxLossAmount > 0)) issues.push('STOP_LOSS_MAX_LOSS_NOT_POSITIVE');
  if (stop.pnlThreshold !== -stop.maxLossAmount) issues.push('PNL_THRESHOLD_NOT_NEGATIVE_MAX_LOSS');
  if (stop.exitAllPositions !== true) issues.push('STOP_LOSS_MUST_EXIT_ALL_POSITIONS');
  if (!(stop.maxLossPercent >= 0 && stop.maxLossPercent <= 100)) issues.push('STOP_LOSS_PERCENT_OUT_OF_RANGE');

  if (adj.enabled) {
    if (!Array.isArray(adj.permittedAdjustmentTypes) || adj.permittedAdjustmentTypes.length === 0) issues.push('ADJUSTMENT_TYPES_EMPTY');
    for (const type of adj.permittedAdjustmentTypes ?? []) {
      if (!SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS.has(type) && !planTypes.has(String(type).toUpperCase())) {
        issues.push(`UNSUPPORTED_ADJUSTMENT_TYPE:${type}`);
      }
    }
    // Every enabled adjustment-plan stage template must be permitted so the
    // canonical validator's riskPolicy consistency check passes.
    for (const type of planTypes) {
      if (!(adj.permittedAdjustmentTypes ?? []).includes(type)) issues.push(`PLAN_TEMPLATE_NOT_PERMITTED:${type}`);
    }
    if (!(adj.maxAdjustmentCount >= 1)) issues.push('ADJUSTMENT_MAX_COUNT_NOT_POSITIVE');
    if (!(adj.adjustmentLossThreshold > 0 && adj.adjustmentLossThreshold < stop.maxLossAmount)) {
      issues.push('ADJUSTMENT_LOSS_THRESHOLD_NOT_BELOW_STOP_LOSS');
    }
    if (adj.permittedLossRange?.maxLoss !== adj.adjustmentLossThreshold) issues.push('ADJUSTMENT_LOSS_RANGE_MISMATCH');
  } else if (adj.adjustmentLossThreshold !== 0) {
    issues.push('DISABLED_ADJUSTMENT_MUST_HAVE_ZERO_LOSS_THRESHOLD');
  }

  for (const err of safetyErrors) issues.push(`SAFETY_CONFIG_INVALID:${err}`);
  if (safety.maxLossAmount !== stop.maxLossAmount) issues.push('SAFETY_MAX_LOSS_MISALIGNED_WITH_POLICY');
  if (!(safety.entryWindowStart < safety.entryWindowEnd)) issues.push('SAFETY_ENTRY_WINDOW_INVALID');
  if (safety.exitDeadline < safety.entryWindowEnd) issues.push('SAFETY_EXIT_DEADLINE_BEFORE_ENTRY_END');
  if (safety.duplicateProtection !== true) issues.push('DUPLICATE_PROTECTION_DISABLED');

  return {
    id: source.id,
    name: source.info?.name ?? source.name ?? source.id,
    file: path.relative(ROOT, file).replace(/\\/g, '/'),
    sourcePolicyInSync: Boolean(source.riskPolicy) && same(source.riskPolicy, derivedPolicy),
    stopLoss: {
      enabled: stop.enabled,
      maxLossAmount: stop.maxLossAmount,
      maxLossPercent: stop.maxLossPercent,
      pnlThreshold: stop.pnlThreshold,
    },
    adjustment: {
      enabled: adj.enabled,
      permittedAdjustmentTypes: adj.permittedAdjustmentTypes,
      maxAdjustmentCount: adj.maxAdjustmentCount,
      adjustmentLossThreshold: adj.adjustmentLossThreshold,
    },
    safety: {
      maxOpenPositions: safety.maxOpenPositions,
      maxEntries: safety.maxEntries,
      maxOrdersPerDay: safety.maxOrdersPerDay,
      maxQuantity: safety.maxQuantity,
      maxLossAmount: safety.maxLossAmount,
      entryWindowStart: safety.entryWindowStart,
      entryWindowEnd: safety.entryWindowEnd,
      exitDeadline: safety.exitDeadline,
      duplicateProtection: safety.duplicateProtection,
      maxDataAgeSeconds: safety.maxDataAgeSeconds,
    },
    issues,
    calibrated: issues.length === 0,
    derivedPolicy,
  };
}

function main() {
  const args = process.argv.slice(2);
  const evidenceIdx = args.indexOf('--evidence');
  const evidencePath = evidenceIdx >= 0 ? args[evidenceIdx + 1] : null;
  const apply = args.includes('--apply');
  const files = collectFiles();
  const results = files.map(calibrateStrategy);
  let applied = 0;
  if (apply) {
    for (const r of results) {
      if (r.calibrated || r.sourcePolicyInSync) continue;
      const file = path.join(ROOT, r.file);
      const source = JSON.parse(fs.readFileSync(file, 'utf8'));
      source.riskPolicy = r.derivedPolicy;
      fs.writeFileSync(file, JSON.stringify(source, null, 2) + '\n', 'utf8');
      applied += 1;
    }
  }
  const summary = {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    mode: 'DETERMINISTIC_CALIBRATION_AUDIT',
    note: 'Conservative D-U11 riskPolicy and per-strategy safety-config calibration derived from each strategy configuration. Not a profitability claim and not a substitute for approved-venue paper/backtest evidence.',
    totalStrategies: results.length,
    calibrated: results.filter((r) => r.calibrated).length,
    uncalibrated: results.filter((r) => !r.calibrated).length,
    stopLossEnabled: results.filter((r) => r.stopLoss.enabled).length,
    adjustmentEnabled: results.filter((r) => r.adjustment.enabled).length,
    adjustmentDisabled: results.filter((r) => !r.adjustment.enabled).length,
    distinctStopLossValues: Array.from(new Set(results.map((r) => r.stopLoss.maxLossAmount))).sort((a, b) => a - b),
    allowedAdjustmentTypes: Array.from(new Set(results.flatMap((r) => r.adjustment.permittedAdjustmentTypes))),
    applied,
    results: results.map(({ derivedPolicy, ...rest }) => rest),
  };
  if (evidencePath) {
    const out = path.resolve(ROOT, evidencePath);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }
  console.log(JSON.stringify({ ...summary, results: summary.results.map((r) => ({ id: r.id, calibrated: r.calibrated, issues: r.issues })) }, null, 2));
}

main();
