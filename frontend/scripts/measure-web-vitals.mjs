/**
 * Sprint 4 web-vitals measurement harness (Playwright, local running app).
 *
 * Measures, per route in a fresh browser context:
 *  - LCP (Largest Contentful Paint, ms)
 *  - TBT proxy (sum of long-task time above 50 ms, ms)
 *  - input responsiveness proxy (pointerdown -> two animation frames, ms)
 *  - script transfer bytes (PerformanceResourceTiming transferSize for JS)
 *
 * Usage:
 *   $env:E2E_AUTH_TOKEN="<jwt>"   # admin JWT for protected app routes
 *   node scripts/measure-web-vitals.mjs
 *   node scripts/measure-web-vitals.mjs --routes=/dashboard,/builder --runs=3
 *
 * Output defaults to ../docs/sprints/sprint4-web-vitals-<tag>.json where tag is
 * WEB_VITALS_TAG or "current".
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = String(process.env.WEB_VITALS_BASE_URL || process.env.E2E_BASE_URL || "http://localhost:8030").replace(/\/+$/, "");
const TOKEN = process.env.E2E_AUTH_TOKEN || process.env.MEASURE_TOKEN || "";
const TAG = process.env.WEB_VITALS_TAG || "current";

const argValue = (name, fallback) => {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
};

const ALL_ROUTES = [
  "/dashboard",
  "/strategies",
  "/readiness",
  "/builder",
  "/knowledge",
  "/connectivity",
  "/strategy-factory/testing/svl",
  "/strategy-factory/troubleshooting",
];
const ROUTES = String(argValue("routes", ALL_ROUTES.join(",")))
  .split(",")
  .map((r) => r.trim())
  .filter(Boolean);
const RUNS = Math.max(1, Number(argValue("runs", "3")));
const SETTLE_MS = Math.max(300, Number(argValue("settle", "1800")));

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 100) / 100;
}

const mean = (values) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : 0);

async function measureRoute(browser, route) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    bypassCSP: true,
  });
  if (TOKEN) {
    const url = new URL(BASE_URL);
    await context.addCookies([
      {
        name: "osf_token",
        value: TOKEN,
        domain: url.hostname,
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
  }
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__sprint4Metrics = { lcp: 0, longTasks: [], cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (typeof entry.startTime === "number") {
            window.__sprint4Metrics.lcp = Math.max(window.__sprint4Metrics.lcp, entry.startTime);
          }
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__sprint4Metrics.longTasks.push({
            start: Math.round(entry.startTime),
            duration: Math.round(entry.duration),
          });
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__sprint4Metrics.cls += entry.value || 0;
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
  });

  const startedAt = Date.now();
  const response = await page.goto(`${BASE_URL}${route}`, { waitUntil: "load", timeout: 60000 });
  const status = response ? response.status() : 0;
  await page.waitForTimeout(SETTLE_MS);

  const data = await page.evaluate(async () => {
    const m = window.__sprint4Metrics || { lcp: 0, longTasks: [], cls: 0 };
    const nav = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource");
    let scriptBytes = 0;
    let scriptCount = 0;
    for (const r of resources) {
      const name = r.name || "";
      if (r.initiatorType === "script" || /\.js(\?|$)/.test(name)) {
        scriptBytes += r.transferSize || r.encodedBodySize || 0;
        scriptCount += 1;
      }
    }
    const longTasks = m.longTasks || [];
    const tbt = longTasks.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0);
    // Input responsiveness proxy: pointerdown at the viewport center -> two animation frames.
    const samples = [];
    for (let i = 0; i < 3; i += 1) {
      const t0 = performance.now();
      const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2) || document.body;
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }));
      el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    return {
      title: document.title,
      url: location.pathname,
      lcpMs: Math.round((m.lcp || 0) * 100) / 100,
      cls: Math.round((m.cls || 0) * 10000) / 10000,
      longTaskCount: longTasks.length,
      tbtMs: Math.round(tbt * 100) / 100,
      maxLongTaskMs: longTasks.reduce((max, task) => Math.max(max, task.duration), 0),
      inputLatencyMs: Math.round((samples[1] ?? samples[0] ?? 0) * 100) / 100,
      inputLatencyMaxMs: Math.round((samples[samples.length - 1] ?? 0) * 100) / 100,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
      scriptBytes,
      scriptCount,
    };
  });

  await context.close();
  return { route, status, wallMs: Date.now() - startedAt, ...data };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const route of ROUTES) {
      for (let run = 1; run <= RUNS; run += 1) {
        try {
          const row = await measureRoute(browser, route);
          rows.push({ ...row, run });
          console.log(
            `[vitals] ${route} run ${run}: status=${row.status} lcp=${row.lcpMs}ms tbt=${row.tbtMs}ms input=${row.inputLatencyMs}ms script=${(row.scriptBytes / 1024).toFixed(1)}KiB`,
          );
        } catch (error) {
          console.error(`[vitals] ${route} run ${run} failed: ${error && error.message ? error.message : error}`);
          rows.push({ route, run, status: 0, error: String(error && error.message ? error.message : error) });
        }
      }
    }
  } finally {
    await browser.close();
  }

  const summary = ROUTES.map((route) => {
    const ok = rows.filter((r) => r.route === route && r.status >= 200 && r.status < 400);
    const lcps = ok.map((r) => r.lcpMs).sort((a, b) => a - b);
    const tbt = ok.map((r) => r.tbtMs).sort((a, b) => a - b);
    const input = ok.map((r) => r.inputLatencyMs).sort((a, b) => a - b);
    const scriptBytes = ok.map((r) => r.scriptBytes).sort((a, b) => a - b);
    return {
      route,
      runs: ok.length,
      failures: rows.filter((r) => r.route === route && r.status === 0).length,
      lcpMs: { median: percentile(lcps, 50), p95: percentile(lcps, 95), min: lcps[0] ?? 0, max: lcps[lcps.length - 1] ?? 0 },
      tbtMs: { median: percentile(tbt, 50), p95: percentile(tbt, 95), mean: mean(tbt) },
      inputLatencyMs: { median: percentile(input, 50), p95: percentile(input, 95), mean: mean(input) },
      scriptKib: { median: Math.round((percentile(scriptBytes, 50) / 1024) * 10) / 10, max: Math.round(((scriptBytes[scriptBytes.length - 1] ?? 0) / 1024) * 10) / 10 },
    };
  });

  const result = {
    timestampUtc: new Date().toISOString(),
    tag: TAG,
    baseUrl: BASE_URL,
    viewport: "1440x900",
    runsPerRoute: RUNS,
    settleMs: SETTLE_MS,
    summary,
    raw: rows,
  };
  const out = process.env.WEB_VITALS_OUTPUT || path.resolve(__dirname, "..", "..", "docs", "sprints", `sprint4-web-vitals-${TAG}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log(`[vitals] wrote ${out}`);
  console.table(summary.map((s) => ({
    route: s.route,
    runs: s.runs,
    lcpMedian: s.lcpMs.median,
    tbtMedian: s.tbtMs.median,
    inputMedian: s.inputLatencyMs.median,
    scriptKiB: s.scriptKib.median,
  })));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
