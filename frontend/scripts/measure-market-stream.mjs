/**
 * Sprint 4 market tick→UI latency measurement (Playwright, local running app).
 *
 * Opens /connectivity with an authenticated cookie, waits for the SSE push
 * transport, then samples the diagnostics exposed by the live stream panel:
 *   data-transport, data-latency-ms (server frame sentAtUtc → browser receipt),
 *   data-tick-to-ui-ms (server tick receivedAt → browser state update),
 *   data-frames-received, data-tick-age-seconds.
 *
 * Also verifies that hiding the page pauses the stream (new frames stop and
 * data-transport becomes "paused"), then restores visibility.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = String(process.env.E2E_BASE_URL || "http://localhost:8030").replace(/\/+$/, "");
const TOKEN = process.env.E2E_AUTH_TOKEN || process.env.MEASURE_TOKEN || "";
const SAMPLES = Math.max(8, Number(process.env.STREAM_SAMPLES || "40"));
const INTERVAL_MS = Math.max(100, Number(process.env.STREAM_SAMPLE_INTERVAL_MS || "250"));

const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[Math.max(0, idx)] * 100) / 100;
};
const stats = (values) => {
  const sorted = [...values].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return { samples: 0, median: null, p95: null, max: null, min: null };
  return {
    samples: sorted.length,
    median: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1],
    min: sorted[0],
  };
};

async function readPanel(page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-testid="market-live-stream"]');
    if (!el) return null;
    const num = (name) => {
      const raw = el.getAttribute(name);
      if (raw === null || raw === "") return null;
      const value = Number(raw);
      return Number.isFinite(value) ? value : null;
    };
    return {
      transport: el.getAttribute("data-transport"),
      latencyMs: num("data-latency-ms"),
      tickToUiMs: num("data-tick-to-ui-ms"),
      maxTickToUiMs: num("data-max-tick-to-ui-ms"),
      framesReceived: num("data-frames-received"),
      tickAgeSeconds: num("data-tick-age-seconds"),
    };
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (TOKEN) {
    const url = new URL(BASE_URL);
    await context.addCookies([
      { name: "osf_token", value: TOKEN, domain: url.hostname, path: "/", httpOnly: true, sameSite: "Lax" },
    ]);
  }
  const page = await context.newPage();
  const result = {
    timestampUtc: new Date().toISOString(),
    baseUrl: BASE_URL,
    samplesRequested: SAMPLES,
    sampleIntervalMs: INTERVAL_MS,
  };
  try {
    await page.goto(`${BASE_URL}/connectivity`, { waitUntil: "load", timeout: 60000 });
    await page.waitForSelector('[data-testid="market-live-stream"]', { timeout: 30000 });
    await page
      .waitForFunction(
        () => document.querySelector('[data-testid="market-live-stream"]')?.getAttribute("data-transport") === "sse",
        null,
        { timeout: 15000 },
      )
      .catch(() => undefined);

    const tickLatencies = [];
    const pushLatencies = [];
    const transports = new Set();
    let framesStart = null;
    let framesEnd = null;
    let lastPanel = null;
    for (let i = 0; i < SAMPLES; i += 1) {
      await page.waitForTimeout(INTERVAL_MS);
      const panel = await readPanel(page);
      if (!panel) continue;
      lastPanel = panel;
      transports.add(panel.transport);
      if (framesStart === null && panel.framesReceived !== null) framesStart = panel.framesReceived;
      if (panel.framesReceived !== null) framesEnd = panel.framesReceived;
      if (panel.transport === "sse") {
        if (panel.tickToUiMs !== null) tickLatencies.push(panel.tickToUiMs);
        if (panel.latencyMs !== null) pushLatencies.push(panel.latencyMs);
      }
    }

    // Visibility pause check: override the Page Visibility API getter in the
    // page and dispatch visibilitychange (headless Chromium keeps tabs visible).
    const before = await readPanel(page);
    await page.evaluate(() => {
      window.__sprint4Visibility = "hidden";
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => window.__sprint4Visibility,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(300);
    const hiddenPanel = await readPanel(page).catch(() => null);
    const hiddenFramesStart = hiddenPanel?.framesReceived ?? null;
    await page.waitForTimeout(1800);
    const hiddenPanelLater = await readPanel(page).catch(() => null);
    await page.evaluate(() => {
      window.__sprint4Visibility = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(1200);
    const resumed = await readPanel(page).catch(() => null);

    const tickStats = stats(tickLatencies);
    const pushStats = stats(pushLatencies);
    result.stream = {
      transportsObserved: [...transports],
      framesStart,
      framesEnd,
      framesObservedDelta: framesStart !== null && framesEnd !== null ? framesEnd - framesStart : null,
      tickToUiMs: tickStats,
      pushLatencyMs: pushStats,
      lastPanel,
    };
    result.visibility = {
      before: before ?? null,
      hidden: hiddenPanel,
      hiddenLater: hiddenPanelLater,
      framesWhileHidden:
        hiddenFramesStart !== null && hiddenPanelLater?.framesReceived !== null && hiddenPanelLater?.framesReceived !== undefined
          ? hiddenPanelLater.framesReceived - hiddenFramesStart
          : null,
      resumedTransport: resumed?.transport ?? null,
      resumedFrames: resumed?.framesReceived ?? null,
    };
    result.checks = {
      ssePrimaryTransport: transports.has("sse") && result.stream.transportsObserved[0] === "sse",
      tickToUiUnder200msTypical: tickStats.median !== null && tickStats.median < 200 && tickStats.p95 !== null && tickStats.p95 < 200,
      pushLatencyUnder200msTypical: pushStats.median !== null && pushStats.median < 200,
      framesReceivedDuringSample: (result.stream.framesObservedDelta ?? 0) > 0,
      noFramesWhileHidden: hiddenPanel?.transport === "paused" && (result.visibility.framesWhileHidden ?? 0) === 0,
      resumesAfterVisible: resumed?.transport === "sse",
    };
  } catch (error) {
    result.error = String(error && error.message ? error.message : error);
    result.checks = { completed: false };
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(result, null, 2));
  const out = process.env.STREAM_MEASURE_OUTPUT || path.resolve(__dirname, "..", "..", "docs", "sprints", "sprint4-market-stream-2026-12-31.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n", "utf8");
  if (result.error || !Object.values(result.checks).every(Boolean)) {
    console.error("[market-stream] one or more in-page checks did not pass; see JSON artifact.");
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
