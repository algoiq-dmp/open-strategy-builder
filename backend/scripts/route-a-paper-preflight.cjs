#!/usr/bin/env node
/*
 * Route A Sprint 8 PAPER E2E entry-gate preflight (fail-closed, local-only).
 *
 * Reads local env + compiled Route A config, verifies the PAPER enablement
 * preconditions and prints a secret-free JSON report. It NEVER enables flags,
 * calls external services, changes database state, activates a strategy or
 * places orders.
 *
 * Exit code 0 only when every internal PAPER precondition is present:
 *  - all five Route A flags enabled and valid for PAPER/non-production
 *  - ROUTE_A_CONTRACT_STATUS is SIGNED or PAPER_APPROVED
 *  - PAPER strategy allowlist and source IDs configured
 *  - callback secret present (ROUTE_A_RETURN_CALLBACK_SECRET dedicated recommended;
 *    KUBER_ALPHA_SERVICE_SECRET PAPER fallback allowed per Kuber Alpha alignment)
 *  - Main Kuber Alpha base URL + service secret configured
 *  - written PAPER sign-off reference (ROUTE_A_PAPER_SIGNOFF_REF) or
 *    docs/route-a/PAPER_E2E_SIGNOFF.json signedOff=true/environment=PAPER
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const BACKEND_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..');

for (const file of ['.env.local', '.env']) {
  const full = path.join(BACKEND_ROOT, file);
  if (fs.existsSync(full)) dotenv.config({ path: full });
}

let routeAConfig;
try {
  routeAConfig = require(path.join(BACKEND_ROOT, 'dist', 'modules', 'route-a', 'route-a.config.js'));
} catch (error) {
  console.log(
    JSON.stringify(
      {
        mode: 'PAPER_E2E_PREFLIGHT',
        readyForPaperE2E: false,
        blockers: ['DIST_NOT_BUILT: run npm run build in backend before preflight'],
        error: String(error && error.message ? error.message : error).slice(0, 200),
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

const { loadRouteAConfig, buildRouteAHealthReport } = routeAConfig;
const config = loadRouteAConfig(process.env);
const health = buildRouteAHealthReport(process.env);

const signoffRefConfigured = Boolean(String(process.env.ROUTE_A_PAPER_SIGNOFF_REF || '').trim());
const signoffFilePath = path.join(REPO_ROOT, 'docs', 'route-a', 'PAPER_E2E_SIGNOFF.json');
let signoffFilePresent = false;
let signoffFileValid = false;
if (fs.existsSync(signoffFilePath)) {
  signoffFilePresent = true;
  try {
    const parsed = JSON.parse(fs.readFileSync(signoffFilePath, 'utf8'));
    signoffFileValid =
      parsed &&
      parsed.signedOff === true &&
      String(parsed.environment || '').toUpperCase() === 'PAPER';
  } catch {
    signoffFileValid = false;
  }
}

const blockers = [];
const flagMap = {
  ROUTE_A_CANONICAL_PUSH_ENABLED: config.canonicalPushEnabled,
  ROUTE_A_SIGNAL_FEED_ENABLED: config.signalFeedEnabled,
  ROUTE_A_SOURCE_INTAKE_ENABLED: config.sourceIntakeEnabled,
  ROUTE_A_RETURN_CALLBACK_ENABLED: config.returnCallbackEnabled,
  ROUTE_A_RECONCILIATION_ENABLED: config.reconciliationEnabled,
};
const missingFlags = Object.entries(flagMap)
  .filter(([, enabled]) => !enabled)
  .map(([name]) => name);
if (missingFlags.length > 0) {
  blockers.push(`ROUTE_A_FLAGS_NOT_ALL_ENABLED: ${missingFlags.join(', ')}`);
}
for (const error of health.configurationErrors || []) blockers.push(error);
if (!config.baseUrl) blockers.push('KUBER_ALPHA_BASE_URL_MISSING');
if (!config.hasServiceSecret) blockers.push('KUBER_ALPHA_SERVICE_SECRET_MISSING');
if (!['SIGNED', 'PAPER_APPROVED'].includes(config.contractStatus)) {
  blockers.push(`ROUTE_A_CONTRACT_NOT_SIGNED: ROUTE_A_CONTRACT_STATUS is ${config.contractStatus}`);
}
if (config.paperStrategyAllowlist.length === 0) blockers.push('ROUTE_A_PAPER_STRATEGY_ALLOWLIST_EMPTY');
if (config.sourceIds.length === 0) blockers.push('ROUTE_A_SOURCE_IDS_EMPTY');
const warnings = [];
if (!config.hasReturnCallbackSecret) {
  if (config.hasServiceSecret) {
    warnings.push('ROUTE_A_RETURN_CALLBACK_SECRET_SHARED: using KUBER_ALPHA_SERVICE_SECRET fallback; dedicated ROUTE_A_RETURN_CALLBACK_SECRET recommended');
  } else {
    blockers.push('ROUTE_A_RETURN_CALLBACK_SECRET_MISSING');
  }
}
if (!signoffRefConfigured && !signoffFileValid) blockers.push('ROUTE_A_PAPER_SIGNOFF_MISSING');

const readyForPaperE2E = blockers.length === 0 && health.status === 'READY';
const report = {
  mode: 'PAPER_E2E_PREFLIGHT',
  generatedAt: new Date().toISOString(),
  readyForPaperE2E,
  blockers,
  warnings,
  health: {
    status: health.status,
    flagsEnabledCount: health.flagsEnabledCount,
    configurationErrors: health.configurationErrors,
    healthBlockers: health.blockers,
  },
  config: health.config,
  inputs: {
    flagsEnabled: flagMap,
    allowlistCount: config.paperStrategyAllowlist.length,
    sourceIdsCount: config.sourceIds.length,
    defaultOwnerSubLoginConfigured: Boolean(config.defaultOwnerSubLogin),
    hasServiceSecret: config.hasServiceSecret,
    hasReturnCallbackSecret: config.hasReturnCallbackSecret,
    signoffRefConfigured,
    signoffFilePresent,
    signoffFileValid,
  },
  externalInputsStillRequired: [
    'E1 PAPER S6 push enablement / PO-9 service principal + shared secret verification',
    'E2 Main Kuber Alpha Route A RC1 endpoints (POST /api/v2/route-a/signals, GET .../status) + PAPER base URL',
    'E3 ownerSubLogin/sourceId mapping rules + externalStrategyId convention + 27-strategy mapping',
    'E4 real source owner APIs/credentials/contracts (Aalap, Stock Options, Spread Watch, Delta Screener)',
    'E5 PAPER test strategies / expected Rulebook & Risk outcomes / source event examples',
    'E6 formal RC1 acceptance / PAPER_APPROVED + contract change sign-off',
    'E7 callback secret/key choice + callback network allowlist + reconciliation expectations',
    'E8 Kuber identity/Vega explicit operator mapping confirmation for PAPER',
  ],
  noExternalCallsMade: true,
  noFlagsChanged: true,
  gate4: 'NOT_SIGNED',
};

console.log(JSON.stringify(report, null, 2));
process.exit(readyForPaperE2E ? 0 : 1);
