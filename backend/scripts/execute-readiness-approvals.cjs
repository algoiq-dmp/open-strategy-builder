#!/usr/bin/env node
/**
 * Guarded governance approval executor (Sprint 14).
 *
 * Dry-run default: only reads dashboards and prints planned steps.
 * Real approval execution requires --execute --confirm EXECUTE plus distinct
 * role-account credentials supplied via environment variables. This script
 * never prints or stores passwords/tokens; it records no sign-offs unless the
 * authenticated role accounts actually submit them.
 *
 * Environment (execute mode):
 *   SF_API_URL (default http://localhost:8031)
 *   SF_RELEASE_LOGIN_ID / SF_RELEASE_PASSWORD   (trader/admin; PAPER_APPROVE + morning check)
 *   SF_DEV_LOGIN_ID / SF_DEV_PASSWORD           (trader/admin; DEVELOPER_SIGN_OFF)
 *   SF_QA_LOGIN_ID / SF_QA_PASSWORD             (analyst/admin; independent QA_APPROVE; must differ from dev)
 *
 * P0 governance change (31 Dec 2026): automated LIVE_APPROVE is disabled.
 * This script executes at most through PAPER_APPROVED + post-PAPER morning
 * check. LIVE_APPROVED must be performed manually by an authorized admin via
 * the UI/API after PAPER validation; --live is rejected.
 *
 * Dry-run requires SF_RELEASE_LOGIN_ID/SF_RELEASE_PASSWORD (or SF_DEV_* fallback).
 *
 * Usage:
 *   node backend/scripts/execute-readiness-approvals.cjs [--strategy-ids id1,id2] [--evidence <json>]
 *   node backend/scripts/execute-readiness-approvals.cjs --execute --confirm EXECUTE --strategy-ids <batch>
 *
 * Throttle note: the API rate limit is 60 requests/min per IP; run in small
 * batches (e.g. 6-8 strategies) or wait between batches.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');

const API = String(process.env.SF_API_URL || 'http://localhost:8031').replace(/\/+$/, '');
const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
};

if (hasFlag('--help') || hasFlag('-h')) {
  console.log(`Guarded readiness approval executor\n\n` +
    `Dry-run (default): set SF_RELEASE_LOGIN_ID/SF_RELEASE_PASSWORD (or SF_DEV_* fallback)\n` +
    `Execute: --execute --confirm EXECUTE and set SF_DEV_*, SF_QA_*, SF_RELEASE_* (distinct accounts)\n` +
    `Optional: --strategy-ids id1,id2  --evidence <json>  SF_API_URL\n` +
    `P0 governance: --live is disabled; LIVE_APPROVE must be a manual admin UI/API action after PAPER validation.\n` +
    `Never prints passwords/tokens; dry-run default; batches recommended due to 60 req/min throttle.`);
  process.exit(0);
}

const execute = hasFlag('--execute');
const confirm = argValue('--confirm');
if (hasFlag('--live')) {
  console.error('P0 governance policy: automated LIVE approval is disabled. LIVE_APPROVE must be performed manually by an authorized admin via UI/API after PAPER validation.');
  process.exit(2);
}
const strategyIdsArg = argValue('--strategy-ids');
const evidencePath = argValue('--evidence');
if (execute && confirm !== 'EXECUTE') {
  console.error('Refusing to execute without --confirm EXECUTE');
  process.exit(2);
}

function envCreds(prefix) {
  const id = String(process.env[`${prefix}_LOGIN_ID`] || '').trim();
  const password = String(process.env[`${prefix}_PASSWORD`] || '');
  return id && password ? { id, password } : null;
}

const releaseCreds = envCreds('SF_RELEASE') || envCreds('SF_DEV');
const devCreds = envCreds('SF_DEV');
const qaCreds = envCreds('SF_QA');

if (!releaseCreds) {
  console.error('Missing SF_RELEASE_LOGIN_ID/SF_RELEASE_PASSWORD (or SF_DEV_* fallback)');
  process.exit(2);
}
if (execute) {
  if (!devCreds || !qaCreds) {
    console.error('Execute mode requires SF_DEV_* and SF_QA_* credentials');
    process.exit(2);
  }
  if (devCreds.id.toLowerCase() === qaCreds.id.toLowerCase()) {
    console.error('Developer sign-off and independent QA approval must use different accounts');
    process.exit(2);
  }
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function apiFetch(urlPath, init = {}, token = null, attempt = 0) {
  const headers = { 'content-type': 'application/json', ...(init.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${urlPath}`, { ...init, headers });
  if (res.status === 429 && attempt < 3) {
    const retryAfter = Number(res.headers.get('retry-after'));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 20000;
    await sleep(Math.min(waitMs, 61000));
    return apiFetch(urlPath, init, token, attempt + 1);
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 300) }; }
  return { status: res.status, ok: res.ok, body };
}

async function login(label, creds) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ loginId: creds.id, password: creds.password }),
  });
  const token = res.body?.token || res.body?.accessToken || res.body?.access_token;
  if (!res.ok || !token) throw new Error(`${label} login failed: HTTP ${res.status}`);
  return { token, loginId: creds.id };
}

async function main() {
  const planOnly = !execute;
  const releaseSession = await login('release', releaseCreds);
  const devSession = execute ? await login('developer', devCreds) : null;
  const qaSession = execute ? await login('qa', qaCreds) : null;

  const overviewRes = await apiFetch('/api/strategy-testing/overview', {}, releaseSession.token);
  if (!overviewRes.ok) throw new Error(`overview failed: HTTP ${overviewRes.status}`);
  const overview = overviewRes.body;
  const requested = strategyIdsArg ? new Set(strategyIdsArg.split(',').map((s) => s.trim()).filter(Boolean)) : null;
  const strategies = (overview.strategies || []).filter((s) => !requested || requested.has(s.strategyId));
  if (strategies.length === 0) throw new Error('No matching strategies found');

  const results = [];
  let processed = 0;
  for (const s of strategies) {
    const id = s.strategyId;
    const entry = { strategyId: id, name: s.name, plannedSteps: [], executed: [], skipped: null, final: null };
    try {
      const dashRes = await apiFetch(`/api/strategy-testing/strategies/${encodeURIComponent(id)}`, {}, releaseSession.token);
      if (!dashRes.ok) throw new Error(`dashboard failed HTTP ${dashRes.status}`);
      const dash = dashRes.body;
      const daily = dash.dailyCheck;
      const blockingDaily = Boolean(daily && daily.status === 'FAILED' && Array.isArray(daily.items) && daily.items.some((i) => i && i.passed === false && i.key !== 'approval_status_verified'));
      const approval = dash.approval || {};
      const releaseStatus = String(dash.releaseStatus || '').toUpperCase();
      if (daily && daily.status === 'FAILED' && !Array.isArray(daily.items)) {
        entry.skipped = 'DAILY_CHECK_ITEMS_UNAVAILABLE_FAIL_CLOSED';
        results.push(entry);
        continue;
      }
      if (blockingDaily) {
        entry.skipped = 'FRESH_MARKET_DAILY_CHECK_REQUIRED';
        entry.dailyFailureKeys = daily.items.filter((i) => i && i.passed === false).map((i) => i.key);
        results.push(entry);
        continue;
      }
      if (!approval.developerSignoffBy) entry.plannedSteps.push('DEVELOPER_SIGN_OFF');
      if (!approval.qaApprovedBy) entry.plannedSteps.push('INDEPENDENT_QA_APPROVE');
      if (!['PAPER_APPROVED', 'LIVE_APPROVED'].includes(releaseStatus)) entry.plannedSteps.push('PAPER_APPROVE');
      if (!daily || daily.status !== 'PASSED') entry.plannedSteps.push('RUN_MORNING_CHECK');
      if (!daily || daily.status !== 'PASSED') entry.plannedSteps.push('RERUN_MORNING_CHECK_AFTER_PAPER_APPROVAL');
      if (!['LIVE_APPROVED'].includes(releaseStatus)) entry.plannedSteps.push('MANUAL_ADMIN_LIVE_APPROVAL_ONLY');

      if (planOnly) {
        entry.final = { releaseStatus: dash.releaseStatus, dailyStatus: daily?.status ?? null, healthScore: dash.currentHealthScore, blockers: dash.eligibility?.blockers ?? [] };
        results.push(entry);
        continue;
      }

      const morningCheck = async () => {
        const r = await apiFetch(`/api/strategy-testing/strategies/${encodeURIComponent(id)}/morning-check`, { method: 'POST', body: '{}' }, releaseSession.token);
        entry.executed.push({ action: 'MORNING_CHECK', status: r.status, result: r.body?.status ?? null, passedCount: r.body?.passedCount ?? null, totalCount: r.body?.totalCount ?? null, failedItems: (r.body?.items || []).filter((i) => i && i.passed === false).map((i) => i.key) });
        return r;
      };
      const approvalPost = async (token, action, actorLabel) => {
        const r = await apiFetch(`/api/strategy-testing/strategies/${encodeURIComponent(id)}/approval`, {
          method: 'POST',
          body: JSON.stringify({ action, notes: `Sprint 14 guarded ${actorLabel} action: ${action}` }),
        }, token);
        entry.executed.push({ action, status: r.status, ok: r.ok, releaseStatus: r.body?.releaseStatus ?? null, error: r.ok ? null : (r.body?.error || r.body?.message || null) });
        return r;
      };

      // Prefer running a fresh morning check first; if it fails for non-approval reasons, stop before any sign-off.
      const initialMorning = await morningCheck();
      const failedKeys = (initialMorning.body?.items || []).filter((i) => i && i.passed === false).map((i) => i.key);
      if (initialMorning.body?.status !== 'PASSED' && failedKeys.some((k) => k !== 'approval_status_verified')) {
        entry.skipped = 'MORNING_CHECK_OPERATIONAL_FAILURE';
        entry.final = { releaseStatus: dash.releaseStatus, dailyStatus: initialMorning.body?.status ?? null, healthScore: dash.currentHealthScore };
        results.push(entry);
        continue;
      }
      if (!approval.developerSignoffBy) {
        const r = await approvalPost(devSession.token, 'DEVELOPER_SIGN_OFF', 'developer');
        if (!r.ok) { entry.skipped = 'DEVELOPER_SIGNOFF_FAILED'; results.push(entry); continue; }
      }
      if (!approval.qaApprovedBy) {
        const r = await approvalPost(qaSession.token, 'QA_APPROVE', 'QA');
        if (!r.ok) { entry.skipped = 'QA_APPROVAL_FAILED'; results.push(entry); continue; }
      }
      if (!['PAPER_APPROVED', 'LIVE_APPROVED'].includes(releaseStatus)) {
        const r = await approvalPost(releaseSession.token, 'PAPER_APPROVE', 'release');
        if (!r.ok) { entry.skipped = 'PAPER_APPROVAL_FAILED'; results.push(entry); continue; }
      }
      const postPaperMorning = await morningCheck();
      if (postPaperMorning.body?.status !== 'PASSED') {
        entry.skipped = 'POST_PAPER_MORNING_CHECK_NOT_PASSED';
        const after = await apiFetch(`/api/strategy-testing/strategies/${encodeURIComponent(id)}`, {}, releaseSession.token);
        entry.final = { releaseStatus: after.body?.releaseStatus ?? null, dailyStatus: after.body?.dailyCheck?.status ?? null, healthScore: after.body?.currentHealthScore ?? null, blockers: after.body?.eligibility?.blockers ?? [] };
        results.push(entry);
        continue;
      }
      const finalRes = await apiFetch(`/api/strategy-testing/strategies/${encodeURIComponent(id)}`, {}, releaseSession.token);
      entry.final = {
        releaseStatus: finalRes.body?.releaseStatus ?? null,
        dailyStatus: finalRes.body?.dailyCheck?.status ?? null,
        healthScore: finalRes.body?.currentHealthScore ?? null,
        blockers: finalRes.body?.eligibility?.blockers ?? [],
      };
      processed += 1;
    } catch (err) {
      entry.skipped = 'ERROR';
      entry.error = err?.message || String(err);
    }
    results.push(entry);
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    api: API,
    mode: planOnly ? 'DRY_RUN' : 'EXECUTE_UP_TO_PAPER_ONLY',
    requested: strategies.length,
    processed,
    skipped: results.filter((r) => r.skipped).length,
    results,
  };
  if (evidencePath) {
    const out = path.resolve(ROOT, evidencePath);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }
  console.log(JSON.stringify({
    generatedAt: summary.generatedAt,
    mode: summary.mode,
    api: summary.api,
    requested: summary.requested,
    processed: summary.processed,
    skipped: summary.skipped,
    summary: results.reduce((acc, r) => {
      const key = r.skipped || (planOnly ? 'PLANNED' : 'EXECUTED');
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {}),
    sample: results.slice(0, 3),
  }, null, 2));
}

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
