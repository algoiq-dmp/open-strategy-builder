/**
 * Standalone server-side screenshot capture for Strategy Quality & Safety reports.
 *
 * Usage:
 *   REPORT_SCREENSHOT_LOGIN_ID=... REPORT_SCREENSHOT_PASSWORD=... \
 *   npx ts-node scripts/capture-testing-screenshots.ts --strategy <strategyId> --out <dir> [--version v1] [--name "Strategy Name"]
 *
 * Captures real authenticated Strategy Factory pages with Playwright chromium
 * into the output directory and writes screenshots.json + README.txt. No secrets
 * are printed. If Playwright or credentials are unavailable it records
 * SKIPPED/FAILED honestly (exit code 0 unless the manifest could not be written).
 */

import * as path from 'path';
import * as dotenv from 'dotenv';
import { captureReportScreenshots, resolveScreenshotConfig, screenshotTargets } from '../src/modules/strategy-testing/report-screenshots';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local'), override: true });

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  const prefixed = process.argv.find((a) => a.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : undefined;
}

(async () => {
  const strategyId = arg('--strategy');
  const outDir = arg('--out');
  const version = arg('--version') ?? 'v1';
  const strategyName = arg('--name');
  if (!strategyId || !outDir) {
    console.error('usage: capture-testing-screenshots --strategy <strategyId> --out <dir> [--version v1]');
    process.exitCode = 2;
    return;
  }
  const config = resolveScreenshotConfig(process.env);
  console.log(JSON.stringify({
    event: 'screenshot_capture_start',
    strategyId,
    outDir: path.resolve(outDir),
    enabled: config.enabled,
    reason: config.reason ?? null,
    baseUrl: config.baseUrl,
    viewport: config.viewport,
    targets: screenshotTargets(strategyId).map((t) => t.route),
    hasLogin: Boolean(config.loginId && config.password),
    hasToken: Boolean(config.token),
  }));
  const manifest = await captureReportScreenshots({
    screenshotsDir: path.resolve(outDir),
    strategyId,
    strategyName,
    reportVersion: version,
  });
  const summary = {
    event: 'screenshot_capture_complete',
    enabled: manifest.enabled,
    reason: manifest.reason ?? null,
    captured: manifest.screenshots.filter((s) => s.status === 'CAPTURED').length,
    failed: manifest.screenshots.filter((s) => s.status === 'FAILED').length,
    skipped: manifest.screenshots.filter((s) => s.status === 'SKIPPED').length,
    screenshots: manifest.screenshots.map((s) => ({ name: s.name, status: s.status, fileName: s.fileName, bytes: s.bytes ?? 0, error: s.error ?? null })),
  };
  console.log(JSON.stringify(summary, null, 2));
})().catch((err) => {
  console.error('capture-testing-screenshots failed:', err?.message ?? err);
  process.exitCode = 1;
});
