/**
 * Simple load/stress test script for Strategy Factory API.
 *
 * Usage:
 *   npx ts-node scripts/load-test.ts [--url http://localhost:4000/api]
 *
 * Tests:
 *   1. 100 concurrent GET /api/strategies requests
 *   2. 50 sequential POST requests to /api/strategies
 *   3. Latency distribution reporting (min, max, avg, p50, p95, p99)
 */

import * as http from 'http';
import * as https from 'https';

interface LatencyStats {
  min: number;
  max: number;
  avg: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
  total: number;
  successCount: number;
  failCount: number;
}

// ── Configuration ───────────────────────────────────────────

const args = process.argv.slice(2);
const urlFlag = args.indexOf('--url');
const BASE_URL = urlFlag !== -1 ? args[urlFlag + 1] : 'http://localhost:8031/api';
const concurrencyFlag = args.indexOf('--concurrency');
const CONCURRENT_GETS = Math.max(
  1,
  Number(concurrencyFlag !== -1 ? args[concurrencyFlag + 1] : process.env.LOAD_TEST_CONCURRENCY || 100) || 100,
);
const SEQUENTIAL_POSTS = 50;
const tokenFlag = args.indexOf('--token');
const TOKEN = tokenFlag !== -1 ? args[tokenFlag + 1] : process.env.LOAD_TEST_TOKEN;
// Use --get-only to avoid writing 50 strategies during a read-only load check.
const GET_ONLY = args.includes('--get-only') || process.env.LOAD_TEST_GET_ONLY === '1';

// ── HTTP Helpers ────────────────────────────────────────────

function makeRequest(method: string, path: string, body?: string): Promise<{ status: number; data: string; latencyMs: number }> {
  return new Promise((resolve, reject) => {
    // Sprint 33 fix: new URL('/path', 'http://host/api') drops '/api'; join
    // explicitly so /api-prefixed bases hit the real routes.
    const base = BASE_URL.replace(/\/+$/, '');
    const url = new URL(`${base}${path.startsWith('/') ? path : `/${path}`}`);
    const transport = url.protocol === 'https:' ? https : http;
    const start = performance.now();

    const req = transport.request(
      url.href,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
          ...(body ? { 'Content-Length': Buffer.byteLength(body).toString() } : {}),
        },
        timeout: 15000,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk: Buffer) => (data += chunk.toString()));
        res.on('end', () => {
          const latencyMs = Math.round((performance.now() - start) * 100) / 100;
          resolve({ status: res.statusCode ?? 0, data, latencyMs });
        });
      },
    );

    req.on('error', (err: Error) => {
      const latencyMs = Math.round((performance.now() - start) * 100) / 100;
      reject({ error: err.message, latencyMs });
    });

    req.on('timeout', () => {
      const latencyMs = Math.round((performance.now() - start) * 100) / 100;
      req.destroy();
      reject({ error: 'Request timed out (15s)', latencyMs });
    });

    if (body) req.write(body);
    req.end();
  });
}

// ── Stats Computation ──────────────────────────────────────

function computeStats(latencies: number[], failures: number): LatencyStats {
  if (latencies.length === 0) {
    return {
      min: 0, max: 0, avg: 0,
      p50: 0, p75: 0, p90: 0, p95: 0, p99: 0,
      total: 0, successCount: 0, failCount: failures,
    };
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);

  const percentile = (p: number) => {
    const idx = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.max(0, idx)];
  };

  return {
    min: Math.round(sorted[0] * 100) / 100,
    max: Math.round(sorted[sorted.length - 1] * 100) / 100,
    avg: Math.round((sum / sorted.length) * 100) / 100,
    p50: Math.round(percentile(50) * 100) / 100,
    p75: Math.round(percentile(75) * 100) / 100,
    p90: Math.round(percentile(90) * 100) / 100,
    p95: Math.round(percentile(95) * 100) / 100,
    p99: Math.round(percentile(99) * 100) / 100,
    total: sorted.length + failures,
    successCount: sorted.length,
    failCount: failures,
  };
}

function formatDuration(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function printStats(label: string, stats: LatencyStats): void {
  console.log(`\n  ${label}`);
  console.log('  ' + '─'.repeat(50));
  console.log(`  Total:         ${stats.total}`);
  console.log(`  Success:       ${stats.successCount}`);
  console.log(`  Failed:        ${stats.failCount}`);
  console.log(`  Min:           ${formatDuration(stats.min)}`);
  console.log(`  Max:           ${formatDuration(stats.max)}`);
  console.log(`  Avg:           ${formatDuration(stats.avg)}`);
  console.log(`  P50 (median):  ${formatDuration(stats.p50)}`);
  console.log(`  P75:           ${formatDuration(stats.p75)}`);
  console.log(`  P90:           ${formatDuration(stats.p90)}`);
  console.log(`  P95:           ${formatDuration(stats.p95)}`);
  console.log(`  P99:           ${formatDuration(stats.p99)}`);
}

function printBarChart(latencies: number[], maxBarWidth = 40): void {
  if (latencies.length === 0) return;

  const bins = [0, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, Infinity];
  const binLabels = ['0-10ms', '10-25ms', '25-50ms', '50-100ms', '100-250ms', '250-500ms', '500ms-1s', '1s-2.5s', '2.5s-5s', '5s+'];
  const counts = new Array(bins.length - 1).fill(0);

  for (const lat of latencies) {
    for (let i = 0; i < bins.length - 1; i++) {
      if (lat >= bins[i] && lat < bins[i + 1]) {
        counts[i]++;
        break;
      }
    }
  }

  const maxCount = Math.max(...counts, 1);

  console.log('\n  Latency Distribution:');
  console.log('  ' + '─'.repeat(60));
  for (let i = 0; i < counts.length; i++) {
    const barWidth = Math.round((counts[i] / maxCount) * maxBarWidth);
    const bar = '█'.repeat(barWidth) + (barWidth === 0 ? '' : ` ${counts[i]}`);
    console.log(`  ${binLabels[i].padEnd(12)} │ ${bar}`);
  }
}

// ── Test 1: 100 Concurrent GET Requests ───────────────────

async function testConcurrentGets(): Promise<LatencyStats> {
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`TEST 1: ${CONCURRENT_GETS} Concurrent GET /strategies`);
  console.log(`${'═'.repeat(60)}`);

  const latencies: number[] = [];
  let failCount = 0;

  const requests = Array.from({ length: CONCURRENT_GETS }, (_, i) =>
    makeRequest('GET', '/strategies')
      .then((r) => {
        if (r.status >= 400) {
          failCount++;
          console.error(`    [FAIL #${i + 1}] GET /strategies -> HTTP ${r.status} (${formatDuration(r.latencyMs)})`);
        } else {
          latencies.push(r.latencyMs);
        }
        return r;
      })
      .catch((err) => {
        failCount++;
        console.error(`    [FAIL #${i + 1}] GET /strategies — ${err.error} (${formatDuration(err.latencyMs)})`);
        return null;
      }),
  );

  const startTime = performance.now();
  await Promise.all(requests);
  const totalTime = performance.now() - startTime;

  console.log(`  Total wall time: ${formatDuration(totalTime)}`);
  console.log(`  Throughput: ${Math.round(latencies.length / (totalTime / 1000))} req/s`);

  return computeStats(latencies, failCount);
}

// ── Test 2: 50 Sequential POST Requests ──────────────────

async function testSequentialPosts(): Promise<LatencyStats> {
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`TEST 2: ${SEQUENTIAL_POSTS} Sequential POST /strategies`);
  console.log(`${'═'.repeat(60)}`);

  const latencies: number[] = [];
  let failCount = 0;

  for (let i = 0; i < SEQUENTIAL_POSTS; i++) {
    const body = JSON.stringify({
      name: `Load Test Strategy ${i + 1} (${Date.now()})`,
      family: 'CUSTOM',
      description: 'Auto-generated by load-test script',
      legs: [
        {
          action: 'SELL',
          side: i % 2 === 0 ? 'CE' : 'PE',
          strikeMethod: 'ATM',
          strikeDistance: 0,
          expiry: 'WEEKLY',
          quantity: 1,
        },
      ],
    });

    try {
      const result = await makeRequest('POST', '/strategies', body);
      if (result.status >= 400) failCount++;
      else latencies.push(result.latencyMs);
      process.stdout.write(`\r  [${String(i + 1).padStart(2)}/${SEQUENTIAL_POSTS}] Status: ${result.status}  Latency: ${formatDuration(result.latencyMs)}`);
    } catch (err: any) {
      failCount++;
      process.stdout.write(`\r  [${String(i + 1).padStart(2)}/${SEQUENTIAL_POSTS}] FAIL: ${err.error}  Latency: ${formatDuration(err.latencyMs)}`);
    }
  }

  console.log('');

  return computeStats(latencies, failCount);
}

// ── Test 3: Health Check ──────────────────────────────────

async function testHealthCheck(): Promise<boolean> {
  console.log(`\n${'═'.repeat(60)}`);
  console.log('TEST 0: Health Check');
  console.log(`${'═'.repeat(60)}`);

  try {
    const result = await makeRequest('GET', '/health');
    console.log(`  Status: ${result.status}`);
    console.log(`  Latency: ${formatDuration(result.latencyMs)}`);
    return result.status < 400;
  } catch (err: any) {
    console.log(`  FAIL: ${err.error}`);
    return false;
  }
}

// ── Main ──────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log('╔═══════════════════════════════════════════════════════╗');
  console.log('║       Strategy Factory API — Load / Stress Test       ║');
  console.log('╚═══════════════════════════════════════════════════════╝');
  console.log(`\n  Target URL: ${BASE_URL}`);
  console.log(`  Start time: ${new Date().toISOString()}`);

  const healthy = await testHealthCheck();

  if (!healthy) {
    console.log('\n  Backend is not reachable. Skipping load tests.');
    console.log('  Make sure the backend is running: node dist/main.js');
    console.log('  Or specify a different URL with: --url http://localhost:4000/api');
    console.log();
    return;
  }

  const getStats = await testConcurrentGets();
  printStats('GET /strategies (Concurrent)', getStats);
  printBarChart(
    getStats.successCount > 0
      ? // Re-run to collect latencies for chart
        await (async () => {
          const lats: number[] = [];
          await Promise.all(
            Array.from({ length: CONCURRENT_GETS }, () =>
              makeRequest('GET', '/strategies')
                .then((r) => lats.push(r.latencyMs))
                .catch(() => {}),
            ),
          );
          return lats;
        })()
      : [],
  );

  const postStats = GET_ONLY
    ? { min: 0, max: 0, avg: 0, p50: 0, p75: 0, p90: 0, p95: 0, p99: 0, total: 0, successCount: 0, failCount: 0 }
    : await testSequentialPosts();
  if (GET_ONLY) {
    console.log('\n  POST test skipped (--get-only).');
  } else {
    printStats('POST /strategies (Sequential)', postStats);
  }

  // ── Summary ─────────────────────────────────────────────
  console.log(`\n${'═'.repeat(60)}`);
  console.log('SUMMARY');
  console.log(`${'═'.repeat(60)}`);
  console.log(`  GET  — ${getStats.successCount}/${getStats.total} succeeded  Avg: ${formatDuration(getStats.avg)}  P95: ${formatDuration(getStats.p95)}`);
  console.log(`  POST — ${postStats.successCount}/${postStats.total} succeeded  Avg: ${formatDuration(postStats.avg)}  P95: ${formatDuration(postStats.p95)}`);
  console.log(`  End time: ${new Date().toISOString()}`);
  console.log();
}

main().catch((err) => {
  console.error('Load test aborted:', err.message);
  process.exit(1);
});
