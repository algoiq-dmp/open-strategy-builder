/**
 * Server-side browser screenshot evidence for Strategy Quality & Safety reports.
 *
 * Captures real authenticated Strategy Factory pages (dashboard, strategy
 * details, strategy testing detail and testing overview) into the report's
 * `Screenshots/` folder with a manifest. Execution is fail-soft: when Playwright
 * or credentials are unavailable the manifest records SKIPPED/FAILED honestly
 * and report generation still completes with structured execution logs.
 *
 * Environment:
 *   STRATEGY_TESTING_SCREENSHOTS=true|false   (auto-enabled when credentials are set)
 *   REPORT_SCREENSHOT_BASE_URL=http://localhost:8030
 *   REPORT_SCREENSHOT_LOGIN_ID / REPORT_SCREENSHOT_PASSWORD
 *   REPORT_SCREENSHOT_TOKEN=...              (pre-issued osf_token cookie)
 *   REPORT_SCREENSHOT_VIEWPORT=1600x1000
 *   PLAYWRIGHT_MODULE_PATH=...               (optional explicit playwright module path)
 */

import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { createRequire } from 'module';

export type ScreenshotStatus = 'CAPTURED' | 'FAILED' | 'SKIPPED';

export interface ScreenshotManifestEntry {
  name: string;
  fileName: string;
  route: string;
  url: string;
  status: ScreenshotStatus;
  capturedAt: string;
  bytes?: number;
  width?: number;
  height?: number;
  sha256?: string;
  error?: string;
}

export interface ScreenshotManifest {
  schemaVersion: '1.0';
  strategyId: string;
  strategyName?: string;
  reportVersion: string;
  generatedAt: string;
  baseUrl: string;
  enabled: boolean;
  reason?: string;
  screenshots: ScreenshotManifestEntry[];
}

export interface ScreenshotConfig {
  enabled: boolean;
  reason?: string;
  baseUrl: string;
  apiUrl: string;
  loginId?: string;
  password?: string;
  token?: string;
  viewport: { width: number; height: number };
  timeoutMs: number;
  modulePath?: string;
}

export interface ScreenshotTarget {
  name: string;
  route: string;
}

export function parseViewport(raw: string | undefined): { width: number; height: number } {
  const m = /^(\d{3,4})x(\d{3,4})$/i.exec(String(raw ?? '').trim());
  if (!m) return { width: 1600, height: 1000 };
  const width = Math.max(800, Math.min(3840, Number(m[1])));
  const height = Math.max(600, Math.min(2400, Number(m[2])));
  return { width, height };
}

export function resolveScreenshotConfig(env: NodeJS.ProcessEnv = process.env): ScreenshotConfig {
  const flag = String(env.STRATEGY_TESTING_SCREENSHOTS ?? '').trim().toLowerCase();
  const baseUrl = String(
    env.REPORT_SCREENSHOT_BASE_URL || env.STRATEGY_FACTORY_WEB_URL || env.APP_BASE_URL || 'http://localhost:8030',
  )
    .trim()
    .replace(/\/+$/, '');
  const apiUrl = String(
    env.REPORT_SCREENSHOT_API_URL ||
      env.NEXT_PUBLIC_API_URL ||
      `http://localhost:${env.PORT || 8031}/api`,
  )
    .trim()
    .replace(/\/+$/, '');
  const loginId = String(env.REPORT_SCREENSHOT_LOGIN_ID ?? '').trim() || undefined;
  const password = String(env.REPORT_SCREENSHOT_PASSWORD ?? '').trim() || undefined;
  const token = String(env.REPORT_SCREENSHOT_TOKEN ?? '').trim() || undefined;
  const timeoutRaw = Number(env.REPORT_SCREENSHOT_TIMEOUT_MS ?? 45000);
  const timeoutMs = Number.isFinite(timeoutRaw) ? Math.max(5000, Math.min(120000, timeoutRaw)) : 45000;
  const hasAuth = Boolean(token || (loginId && password));
  let enabled = false;
  let reason: string | undefined;
  if (flag === 'false' || flag === '0' || flag === 'off') {
    enabled = false;
    reason = 'STRATEGY_TESTING_SCREENSHOTS disabled';
  } else if (flag === 'true' || flag === '1' || flag === 'on') {
    enabled = true;
    if (!hasAuth) reason = 'enabled but no screenshot credentials/token configured (login page capture attempted)';
  } else if (hasAuth) {
    enabled = true;
  } else {
    enabled = false;
    reason = 'no screenshot credentials/token configured (set REPORT_SCREENSHOT_LOGIN_ID/PASSWORD or REPORT_SCREENSHOT_TOKEN, or STRATEGY_TESTING_SCREENSHOTS=true)';
  }
  return {
    enabled,
    reason,
    baseUrl,
    apiUrl,
    loginId,
    password,
    token,
    viewport: parseViewport(env.REPORT_SCREENSHOT_VIEWPORT),
    timeoutMs,
    modulePath: String(env.PLAYWRIGHT_MODULE_PATH ?? '').trim() || undefined,
  };
}

const screenshotTokenCache = new Map<string, { token: string; expiresAtMs: number }>();

export function clearScreenshotAuthCache(): void {
  screenshotTokenCache.clear();
}

function jwtExpiryMs(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Resolve an authenticated osf_token cookie. When only login credentials are
 * configured, obtain a JWT once through the API and cache it across report
 * captures so repeated captures for 27 strategies do not trip the login rate
 * limiter (5/min) or race each other on the /login page.
 */
async function resolveScreenshotToken(config: ScreenshotConfig): Promise<string | null> {
  if (config.token) return config.token;
  if (!config.loginId || !config.password) return null;
  const cacheKey = `${config.apiUrl}|${config.loginId}`;
  const cached = screenshotTokenCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now() + 10_000) return cached.token;
  let response: any;
  try {
    response = await fetch(`${config.apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ loginId: config.loginId, password: config.password }),
    });
  } catch (error: any) {
    throw new Error(`SCREENSHOT_API_LOGIN_UNREACHABLE: ${error?.message ?? 'fetch failed'}`);
  }
  if (!response?.ok) {
    throw new Error(`SCREENSHOT_LOGIN_FAILED: HTTP ${response?.status ?? 'unknown'}`);
  }
  const body = await response.json().catch(() => ({}));
  const token = body?.token || body?.accessToken;
  if (!token || typeof token !== 'string') {
    throw new Error('SCREENSHOT_LOGIN_FAILED: missing token');
  }
  const expMs = jwtExpiryMs(token);
  const expiresAtMs = Math.min(expMs ?? Date.now() + 5 * 60_000, Date.now() + 15 * 60_000);
  screenshotTokenCache.set(cacheKey, { token, expiresAtMs });
  return token;
}

export function screenshotTargets(strategyId: string): ScreenshotTarget[] {
  const id = encodeURIComponent(strategyId);
  return [
    { name: 'dashboard', route: '/dashboard' },
    { name: 'strategy-details', route: `/strategies/${id}/docs` },
    { name: 'strategy-testing-detail', route: `/testing/${id}` },
    { name: 'testing-overview', route: '/testing' },
  ];
}

export function screenshotFileName(name: string, reportVersion: string): string {
  const safeName = String(name || 'screenshot').replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeVersion = String(reportVersion || 'v1').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${safeName}-${safeVersion}.png`;
}

/**
 * Loads Playwright core/chromium without adding it as a backend dependency.
 * Looks in common monorepo locations (frontend/node_modules) as well as NODE_PATH.
 */
export function loadPlaywrightChromium(modulePath?: string): any | null {
  const candidates = [
    modulePath,
    process.env.PLAYWRIGHT_MODULE_PATH,
    path.resolve(process.cwd(), 'node_modules', 'playwright-core'),
    path.resolve(process.cwd(), 'node_modules', 'playwright'),
    path.resolve(process.cwd(), '..', 'frontend', 'node_modules', 'playwright-core'),
    path.resolve(process.cwd(), 'frontend', 'node_modules', 'playwright-core'),
    path.resolve(__dirname, '..', '..', '..', '..', 'frontend', 'node_modules', 'playwright-core'),
    'playwright-core',
    'playwright',
  ].filter(Boolean) as string[];
  const req = createRequire(path.join(process.cwd(), 'noop-screenshot-loader.js'));
  for (const candidate of candidates) {
    try {
      const loaded = req(candidate);
      const mod = loaded?.chromium ? loaded : loaded?.default;
      if (mod?.chromium) return mod.chromium;
    } catch {
      /* try next location */
    }
  }
  return null;
}

export function renderScreenshotReadme(manifest: ScreenshotManifest): string {
  const lines = [
    'UI screenshot evidence captured by the server-side Playwright runner.',
    `Strategy: ${manifest.strategyName ? `${manifest.strategyName} (${manifest.strategyId})` : manifest.strategyId}`,
    `Report version: ${manifest.reportVersion}`,
    `Generated: ${manifest.generatedAt}`,
    `Base URL: ${manifest.baseUrl}`,
    `Enabled: ${manifest.enabled ? 'yes' : 'no'}${manifest.reason ? ` (${manifest.reason})` : ''}`,
    '',
  ];
  if (manifest.screenshots.length === 0) {
    lines.push('No screenshots were requested.');
  } else {
    for (const entry of manifest.screenshots) {
      const detail = entry.status === 'CAPTURED'
        ? `${entry.fileName} (${entry.width ?? '?'}x${entry.height ?? '?'}, ${entry.bytes ?? 0} bytes, sha256 ${String(entry.sha256 ?? '').slice(0, 12)}...)`
        : `${entry.fileName} [${entry.status}]${entry.error ? ` - ${entry.error}` : ''}`;
      lines.push(`- ${entry.name}: ${entry.route} -> ${detail}`);
    }
  }
  lines.push('');
  lines.push('Manifest: screenshots.json (machine-readable). Screenshots are real browser captures of the running app; no synthetic images are generated.');
  return `${lines.join('\n')}\n`;
}

async function writeManifest(screenshotsDir: string, manifest: ScreenshotManifest) {
  await fs.mkdir(screenshotsDir, { recursive: true });
  await fs.writeFile(path.join(screenshotsDir, 'screenshots.json'), JSON.stringify(manifest, null, 2), 'utf8');
  await fs.writeFile(path.join(screenshotsDir, 'README.txt'), renderScreenshotReadme(manifest), 'utf8');
}

export interface CaptureScreenshotsOptions {
  screenshotsDir: string;
  strategyId: string;
  strategyName?: string;
  reportVersion: string;
  config?: ScreenshotConfig;
  chromium?: any;
  now?: () => Date;
}

// Serialize real browser captures in-process. Report generation can run for
// several strategies concurrently (Test All with concurrency > 1); launching
// several authenticated Chromium sessions against the same web/API at once can
// hit login/navigation timeouts and leave captured screenshots missing.
let realCaptureQueue: Promise<void> = Promise.resolve();

async function withCaptureLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = realCaptureQueue;
  let release!: () => void;
  realCaptureQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function captureReportScreenshots(opts: CaptureScreenshotsOptions): Promise<ScreenshotManifest> {
  const config = opts.config ?? resolveScreenshotConfig();
  if (!config.enabled) return captureReportScreenshotsCore(opts, config);
  return withCaptureLock(() => captureReportScreenshotsCore(opts, config));
}

async function captureReportScreenshotsCore(
  opts: CaptureScreenshotsOptions,
  config: ScreenshotConfig,
): Promise<ScreenshotManifest> {
  const now = opts.now ?? (() => new Date());
  const generatedAt = now().toISOString();
  const targets = screenshotTargets(opts.strategyId);
  const manifest: ScreenshotManifest = {
    schemaVersion: '1.0',
    strategyId: opts.strategyId,
    strategyName: opts.strategyName,
    reportVersion: opts.reportVersion,
    generatedAt,
    baseUrl: config.baseUrl,
    enabled: config.enabled,
    ...(config.reason ? { reason: config.reason } : {}),
    screenshots: [],
  };

  if (!config.enabled) {
    manifest.screenshots = targets.map((t) => ({
      name: t.name,
      fileName: screenshotFileName(t.name, opts.reportVersion),
      route: t.route,
      url: `${config.baseUrl}${t.route}`,
      status: 'SKIPPED' as const,
      capturedAt: generatedAt,
      error: config.reason,
    }));
    await writeManifest(opts.screenshotsDir, manifest);
    return manifest;
  }

  const chromium = opts.chromium !== undefined ? opts.chromium : loadPlaywrightChromium(config.modulePath);
  if (!chromium || typeof chromium.launch !== 'function') {
    manifest.screenshots = targets.map((t) => ({
      name: t.name,
      fileName: screenshotFileName(t.name, opts.reportVersion),
      route: t.route,
      url: `${config.baseUrl}${t.route}`,
      status: 'FAILED' as const,
      capturedAt: now().toISOString(),
      error: 'Playwright chromium module not available (install playwright-core or set PLAYWRIGHT_MODULE_PATH)',
    }));
    await writeManifest(opts.screenshotsDir, manifest);
    return manifest;
  }

  let browser: any;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: config.viewport });
    const page = await context.newPage();
    page.setDefaultTimeout?.(config.timeoutMs);
    page.setDefaultNavigationTimeout?.(config.timeoutMs);

    // Authentication: pre-issued cookie token or credentials exchanged once
    // for a cached API token (fallback: real UI login if the API URL is not
    // reachable from this runtime).
    const sessionToken = await resolveScreenshotToken(config).catch(async (error: any) => {
      if (!config.loginId || !config.password || !String(error?.message ?? '').includes('UNREACHABLE')) {
        throw error;
      }
      await page.goto(`${config.baseUrl}/login`, { waitUntil: 'domcontentloaded', timeout: config.timeoutMs });
      await page.fill('#loginId', config.loginId);
      await page.fill('#password', config.password);
      await Promise.all([
        page.waitForURL((current: URL) => !new URL(current.toString()).pathname.startsWith('/login'), { timeout: config.timeoutMs }),
        page.click('button[type="submit"]'),
      ]);
      return null;
    });
    if (sessionToken) {
      const url = new URL(config.baseUrl);
      await context.addCookies([
        { name: 'osf_token', value: sessionToken, domain: url.hostname, path: '/', httpOnly: true, sameSite: 'Lax' },
      ]);
    }

    for (const target of targets) {
      const url = `${config.baseUrl}${target.route}`;
      const fileName = screenshotFileName(target.name, opts.reportVersion);
      const filePath = path.join(opts.screenshotsDir, fileName);
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: config.timeoutMs });
        await page.waitForTimeout(1200);
        const finalUrl = typeof page.url === 'function' ? page.url() : url;
        if (/\/login(\?|$)/.test(finalUrl)) {
          throw new Error('AUTH_REQUIRED: redirected to /login');
        }
        await fs.mkdir(opts.screenshotsDir, { recursive: true });
        await page.screenshot({ path: filePath, type: 'png', fullPage: false });
        const buffer = await fs.readFile(filePath);
        manifest.screenshots.push({
          name: target.name,
          fileName,
          route: target.route,
          url,
          status: 'CAPTURED',
          capturedAt: now().toISOString(),
          bytes: buffer.length,
          width: config.viewport.width,
          height: config.viewport.height,
          sha256: createHash('sha256').update(buffer).digest('hex'),
        });
      } catch (error: any) {
        manifest.screenshots.push({
          name: target.name,
          fileName,
          route: target.route,
          url,
          status: 'FAILED',
          capturedAt: now().toISOString(),
          error: error?.message ? String(error.message).slice(0, 300) : 'screenshot failed',
        });
      }
    }
  } catch (error: any) {
    const message = error?.message ? String(error.message).slice(0, 300) : 'browser capture failed';
    if (manifest.screenshots.length === 0) {
      manifest.screenshots = targets.map((t) => ({
        name: t.name,
        fileName: screenshotFileName(t.name, opts.reportVersion),
        route: t.route,
        url: `${config.baseUrl}${t.route}`,
        status: 'FAILED' as const,
        capturedAt: now().toISOString(),
        error: message,
      }));
    }
  } finally {
    try {
      await browser?.close?.();
    } catch {
      /* ignore close failure */
    }
  }

  await writeManifest(opts.screenshotsDir, manifest);
  return manifest;
}
