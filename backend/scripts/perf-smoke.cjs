#!/usr/bin/env node
/**
 * Sprint 2 read-endpoint performance smoke gate.
 *
 * Warms up and samples GET /health (public) and GET /strategies (authenticated)
 * against a running Strategy Factory API, reports p50/p95/p99 latency and fails
 * the CI job when the p95 budgets are exceeded or any request is non-2xx.
 *
 * Environment:
 *   PERF_URL                     default http://127.0.0.1:8031/api
 *   PERF_LOGIN_ID / PERF_PASSWORD (or PERF_TOKEN) required for /strategies
 *   PERF_SAMPLES                 default 20
 *   PERF_HEALTH_P95_BUDGET_MS    default 1000
 *   PERF_STRATEGIES_P95_BUDGET_MS default 3000
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const BASE_URL = String(process.env.PERF_URL || 'http://127.0.0.1:8031/api').replace(/\/+$/, '');
const SAMPLES = Math.max(3, Number(process.env.PERF_SAMPLES || 20));
const HEALTH_BUDGET = Number(process.env.PERF_HEALTH_P95_BUDGET_MS || 1000);
const STRATEGIES_BUDGET = Number(process.env.PERF_STRATEGIES_P95_BUDGET_MS || 3000);
const LOGIN_ID = process.env.PERF_LOGIN_ID || process.env.E2E_LOGIN_ID || '';
const PASSWORD = process.env.PERF_PASSWORD || process.env.E2E_LOGIN_PASSWORD || '';
let TOKEN = process.env.PERF_TOKEN || '';

function request(method, routePath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${BASE_URL}${routePath}`);
    const transport = url.protocol === 'https:' ? https : http;
    const raw = body ? JSON.stringify(body) : null;
    const started = process.hrtime.bigint();
    const req = transport.request(
      url.href,
      {
        method,
        headers: {
          Accept: 'application/json',
          ...(raw ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } : {}),
          ...headers,
        },
        timeout: 15000,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk.toString()));
        res.on('end', () => {
          const ms = Number(process.hrtime.bigint() - started) / 1e6;
          let json = null;
          try { json = JSON.parse(data); } catch { /* text */ }
          resolve({ status: res.statusCode || 0, ms, json, text: data, headers: res.headers });
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('request timed out'));
    });
    if (raw) req.write(raw);
    req.end();
  });
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 100) / 100;
}

async function sample(label, routePath, headers) {
  // Warm-up request (not counted).
  await request('GET', routePath, undefined, headers);
  const latencies = [];
  const failures = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const res = await request('GET', routePath, undefined, headers);
    if (res.status < 200 || res.status >= 300) failures.push({ index: i, status: res.status });
    else latencies.push(res.ms);
  }
  latencies.sort((a, b) => a - b);
  const stats = {
    label,
    path: routePath,
    samples: SAMPLES,
    successes: latencies.length,
    failures: failures.length,
    avgMs: latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : 0,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    maxMs: latencies.length ? Math.round(latencies[latencies.length - 1] * 100) / 100 : 0,
  };
  return { stats, failures };
}

async function main() {
  if (!TOKEN) {
    if (!LOGIN_ID || !PASSWORD) {
      console.error('[perf-smoke] PERF_TOKEN or PERF_LOGIN_ID/PERF_PASSWORD is required.');
      process.exit(1);
    }
    const login = await request('POST', '/auth/login', { loginId: LOGIN_ID, password: PASSWORD }, { Origin: 'http://localhost:8030' });
    if (login.status < 200 || login.status >= 300) {
      console.error(`[perf-smoke] login failed: HTTP ${login.status}`);
      process.exit(1);
    }
    TOKEN = login.json?.token || login.json?.accessToken || '';
    if (!TOKEN) {
      console.error('[perf-smoke] login response did not include an access token.');
      process.exit(1);
    }
  }

  const health = await sample('GET /health', '/health', {});
  const strategies = await sample('GET /strategies', '/strategies', { Authorization: `Bearer ${TOKEN}` });

  const checks = [
    {
      name: 'health',
      ok: health.failures.length === 0 && health.stats.p95Ms <= HEALTH_BUDGET,
      actualP95Ms: health.stats.p95Ms,
      budgetMs: HEALTH_BUDGET,
    },
    {
      name: 'strategies',
      ok: strategies.failures.length === 0 && strategies.stats.p95Ms <= STRATEGIES_BUDGET,
      actualP95Ms: strategies.stats.p95Ms,
      budgetMs: STRATEGIES_BUDGET,
    },
  ];
  const result = {
    url: BASE_URL,
    timestampUtc: new Date().toISOString(),
    samples: SAMPLES,
    budgetsMs: { healthP95: HEALTH_BUDGET, strategiesP95: STRATEGIES_BUDGET },
    results: [health.stats, strategies.stats],
    checks,
    passed: checks.every((c) => c.ok),
  };
  console.log(JSON.stringify(result, null, 2));

  const out = process.env.PERF_OUTPUT_PATH;
  if (out) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n', 'utf8');
  }
  if (!result.passed) {
    const failed = checks.filter((c) => !c.ok).map((c) => `${c.name}: p95 ${c.actualP95Ms}ms > budget ${c.budgetMs}ms or non-2xx`);
    console.error(`[perf-smoke] FAILED: ${failed.join('; ')}`);
    process.exit(1);
  }
  console.log('[perf-smoke] OK');
}

main().catch((error) => {
  console.error(`[perf-smoke] ERROR: ${error && error.message ? error.message : error}`);
  process.exit(1);
});
