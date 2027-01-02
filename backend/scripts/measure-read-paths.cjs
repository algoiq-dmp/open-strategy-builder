#!/usr/bin/env node
/**
 * Sprint 3 local read-path measurement harness.
 * Measures monitoring metrics (<100ms target), strategy-testing overview and
 * readiness-related strategy sync status p95 (<200ms target), applies a short
 * burst and reports event-loop lag p95/p99 (<50ms target).
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const BASE_URL = String(process.env.MEASURE_URL || 'http://127.0.0.1:8031/api').replace(/\/+$/, '');
let TOKEN = process.env.MEASURE_TOKEN || process.env.PERF_TOKEN || '';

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
          try { json = JSON.parse(data); } catch { /* ignore */ }
          resolve({ status: res.statusCode || 0, ms, json, text: data });
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    if (raw) req.write(raw);
    req.end();
  });
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 100) / 100;
}

async function sample(label, routePath, headers, count, warmup = true) {
  if (warmup) await request('GET', routePath, undefined, headers).catch(() => undefined);
  const latencies = [];
  const failures = [];
  for (let i = 0; i < count; i += 1) {
    const res = await request('GET', routePath, undefined, headers);
    if (res.status >= 200 && res.status < 300) latencies.push(res.ms);
    else failures.push({ index: i, status: res.status });
  }
  latencies.sort((a, b) => a - b);
  return {
    label,
    path: routePath,
    samples: count,
    successes: latencies.length,
    failures: failures.length,
    avgMs: latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : 0,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    maxMs: latencies.length ? Math.round(latencies[latencies.length - 1] * 100) / 100 : 0,
    failureDetails: failures.slice(0, 5),
  };
}

async function main() {
  if (!TOKEN) {
    const loginId = process.env.MEASURE_LOGIN_ID || process.env.E2E_LOGIN_ID;
    const password = process.env.MEASURE_PASSWORD || process.env.E2E_LOGIN_PASSWORD;
    if (!loginId || !password) {
      console.error('[measure] MEASURE_TOKEN or MEASURE_LOGIN_ID/MEASURE_PASSWORD required');
      process.exit(1);
    }
    const login = await request('POST', '/auth/login', { loginId, password }, { Origin: 'http://localhost:8030' });
    if (login.status < 200 || login.status >= 300) {
      console.error(`[measure] login failed HTTP ${login.status}`);
      process.exit(1);
    }
    TOKEN = login.json?.token || login.json?.accessToken || '';
  }
  const auth = { Authorization: `Bearer ${TOKEN}` };
  const metrics = await sample('GET /monitoring/metrics', '/monitoring/metrics', auth, 25);
  const testingOverview = await sample('GET /strategy-testing/overview', '/strategy-testing/overview', auth, 15);
  const syncStatus = await sample('GET /strategy-sync/status', '/strategy-sync/status?limit=200', auth, 15);

  // Short burst (public health endpoint) to measure event-loop lag under load.
  const burstStart = process.hrtime.bigint();
  const burstCount = 120;
  const burstResponses = await Promise.all(
    Array.from({ length: burstCount }, () => request('GET', '/health').catch((error) => ({ status: 0, ms: 0, error }))),
  );
  const burstMs = Number(process.hrtime.bigint() - burstStart) / 1e6;
  const burstStatuses = {};
  for (const r of burstResponses) burstStatuses[r.status] = (burstStatuses[r.status] || 0) + 1;

  // Wait for the 5s metrics cache TTL so the event-loop histogram snapshot is fresh.
  await new Promise((resolve) => setTimeout(resolve, 5600));
  const afterLoad = await request('GET', '/monitoring/metrics', undefined, auth);
  const lag = afterLoad.json?.eventLoopLagMs || null;

  const result = {
    timestampUtc: new Date().toISOString(),
    url: BASE_URL,
    results: { monitoringMetrics: metrics, testingOverview, syncStatus },
    load: {
      burstRequests: burstCount,
      burstWallMs: Math.round(burstMs * 100) / 100,
      statuses: burstStatuses,
      throughputPerSec: Math.round((burstCount / (burstMs / 1000)) * 10) / 10,
    },
    eventLoopLagAfterLoadMs: lag,
    checks: {
      monitoringMetricsUnder100ms: metrics.failures === 0 && metrics.p95Ms < 100,
      testingOverviewUnder200ms: testingOverview.failures === 0 && testingOverview.p95Ms < 200,
      syncStatusUnder200ms: syncStatus.failures === 0 && syncStatus.p95Ms < 200,
      eventLoopLagP95Under50ms: !!lag && lag.p95 < 50,
      eventLoopLagP99Under50ms: !!lag && lag.p99 < 50,
    },
  };
  console.log(JSON.stringify(result, null, 2));
  const out = process.env.MEASURE_OUTPUT_PATH || path.resolve(__dirname, '..', '..', 'docs', 'sprints', 'sprint3-measurements-2026-12-31.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n', 'utf8');
  if (!Object.values(result.checks).every(Boolean)) {
    console.error('[measure] one or more Sprint 3 targets were not met; see JSON output.');
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(`[measure] ERROR: ${error && error.message ? error.message : error}`);
  process.exit(1);
});
