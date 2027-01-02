#!/usr/bin/env node
/**
 * Sprint 6 — bounded soak / reliability harness (Strategy Factory API).
 *
 * Default duration is 24 hours for the formal soak; pass --duration=<seconds>
 * (or SOAK_DURATION_SECONDS) for a short local smoke. It rotates read-only
 * endpoints at a throttle-safe cadence, records latency percentiles, failures,
 * client RSS, and the API's own event-loop/memory snapshot, then writes a JSON
 * summary. No mutations, no strategy activation, no orders.
 *
 * Usage:
 *   $env:SOAK_TOKEN="<admin jwt>"
 *   node scripts/soak-test.cjs --duration=30 --intervalMs=1500
 *   node scripts/soak-test.cjs --duration=86400            # formal 24h run
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const arg = (name, fallback) => {
  const entry = process.argv.find((a) => a.startsWith(`--${name}=`));
  return entry ? entry.slice(name.length + 3) : fallback;
};

const BASE_URL = String(arg('url', process.env.SOAK_BASE_URL || 'http://127.0.0.1:8031/api')).replace(/\/+$/, '');
const TOKEN = process.env.SOAK_TOKEN || process.env.MEASURE_TOKEN || process.env.E2E_AUTH_TOKEN || '';
const DURATION_SECONDS = Math.max(1, Number(arg('duration', process.env.SOAK_DURATION_SECONDS || '86400')));
const INTERVAL_MS = Math.max(250, Number(arg('intervalMs', process.env.SOAK_INTERVAL_MS || '1500')));
const OUTPUT = arg(
  'output',
  process.env.SOAK_OUTPUT || path.resolve(__dirname, '..', '..', 'docs', 'sprints', `sprint6-soak-${new Date().toISOString().slice(0, 10)}.json`),
);

const ENDPOINTS = [
  { path: '/health', auth: false },
  { path: '/strategies', auth: true },
  { path: '/strategy-testing/overview', auth: true },
  { path: '/monitoring/metrics', auth: true },
];

function request(method, routePath, token) {
  return new Promise((resolve) => {
    const url = new URL(`${BASE_URL}${routePath}`);
    const transport = url.protocol === 'https:' ? https : http;
    const started = process.hrtime.bigint();
    const req = transport.request(
      url.href,
      {
        method,
        headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        timeout: 10000,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk.toString()));
        res.on('end', () => {
          const ms = Number(process.hrtime.bigint() - started) / 1e6;
          let json = null;
          try { json = JSON.parse(data); } catch { /* ignore */ }
          resolve({ status: res.statusCode || 0, ms, json });
        });
      },
    );
    req.on('error', (error) => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      resolve({ status: 0, ms, error: error.message });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 100) / 100;
};

async function main() {
  const startedAt = Date.now();
  const deadline = startedAt + DURATION_SECONDS * 1000;
  const rssStart = process.memoryUsage().rss;
  const latencies = [];
  const statuses = {};
  const errors = [];
  let requests = 0;
  let tick = 0;
  while (Date.now() < deadline) {
    const endpoint = ENDPOINTS[tick % ENDPOINTS.length];
    tick += 1;
    if (endpoint.auth && !TOKEN) {
      await sleep(INTERVAL_MS);
      continue;
    }
    const res = await request('GET', endpoint.path, endpoint.auth ? TOKEN : '');
    requests += 1;
    const key = `${endpoint.path}:${res.status}`;
    statuses[key] = (statuses[key] || 0) + 1;
    if (res.status >= 200 && res.status < 300) latencies.push(res.ms);
    else if (res.status !== 429) errors.push({ path: endpoint.path, status: res.status, error: res.error || null, atUtc: new Date().toISOString() });
    await sleep(INTERVAL_MS);
  }
  latencies.sort((a, b) => a - b);
  let serverMetrics = null;
  if (TOKEN) {
    const metrics = await request('GET', '/monitoring/metrics', TOKEN);
    if (metrics.status >= 200 && metrics.status < 300 && metrics.json) {
      serverMetrics = {
        apiStatus: metrics.json.apiStatus,
        eventLoopLagMs: metrics.json.eventLoopLagMs,
        memoryUsage: metrics.json.memoryUsage,
        requests: metrics.json.requests,
        errorRate: metrics.json.errorRate,
        latencyMs: metrics.json.latencyMs,
      };
    }
  }
  const summary = {
    timestampUtc: new Date().toISOString(),
    baseUrl: BASE_URL,
    durationSeconds: Math.round((Date.now() - startedAt) / 1000),
    intervalMs: INTERVAL_MS,
    endpoints: ENDPOINTS.map((e) => e.path),
    requests,
    successes: latencies.length,
    throttled: Object.entries(statuses).filter(([k]) => k.endsWith(':429')).reduce((s, [, v]) => s + v, 0),
    errors: errors.length,
    errorSamples: errors.slice(0, 10),
    statuses,
    latencyMs: {
      avg: latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : 0,
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: latencies.length ? Math.round(latencies[latencies.length - 1] * 100) / 100 : 0,
    },
    clientRssBytes: { start: rssStart, end: process.memoryUsage().rss },
    serverMetrics,
    checks: {
      zeroErrors: errors.length === 0,
      allResponsesFast: latencies.length === 0 || percentile(latencies, 99) < 500,
      serverEventLoopLagP95MsUnder50: !serverMetrics?.eventLoopLagMs || Number(serverMetrics.eventLoopLagMs.p95) < 50,
    },
  };
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
  if (!Object.values(summary.checks).every(Boolean)) process.exitCode = 2;
}

main().catch((error) => { console.error(error); process.exit(1); });
