import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  parseViewport,
  renderScreenshotReadme,
  resolveScreenshotConfig,
  screenshotFileName,
  screenshotTargets,
  captureReportScreenshots,
  clearScreenshotAuthCache,
} from '../modules/strategy-testing/report-screenshots';

const TMP = path.join(os.tmpdir(), `sf-shot-test-${process.pid}`);

describe('report screenshots (R-03)', () => {
  beforeEach(async () => {
    await fs.rm(TMP, { recursive: true, force: true });
    await fs.mkdir(TMP, { recursive: true });
  });
  afterEach(async () => {
    await fs.rm(TMP, { recursive: true, force: true }).catch(() => undefined);
  });

  it('parses viewport safely with defaults and clamps', () => {
    expect(parseViewport(undefined)).toEqual({ width: 1600, height: 1000 });
    expect(parseViewport('bad')).toEqual({ width: 1600, height: 1000 });
    expect(parseViewport('1920x1080')).toEqual({ width: 1920, height: 1080 });
    expect(parseViewport('100x100')).toEqual({ width: 800, height: 600 });
    expect(parseViewport('9999x9999')).toEqual({ width: 3840, height: 2400 });
  });

  it('resolves config: disabled by default without credentials, enabled with auth or forced', () => {
    const off = resolveScreenshotConfig({});
    expect(off.enabled).toBe(false);
    expect(off.reason).toMatch(/no screenshot credentials/i);
    expect(off.baseUrl).toBe('http://localhost:8030');

    const withCreds = resolveScreenshotConfig({ REPORT_SCREENSHOT_LOGIN_ID: 'u', REPORT_SCREENSHOT_PASSWORD: 'p' });
    expect(withCreds.enabled).toBe(true);
    expect(withCreds.loginId).toBe('u');

    const withToken = resolveScreenshotConfig({ REPORT_SCREENSHOT_TOKEN: 'tok' });
    expect(withToken.enabled).toBe(true);

    const forcedOff = resolveScreenshotConfig({
      STRATEGY_TESTING_SCREENSHOTS: 'false',
      REPORT_SCREENSHOT_LOGIN_ID: 'u',
      REPORT_SCREENSHOT_PASSWORD: 'p',
    });
    expect(forcedOff.enabled).toBe(false);
    expect(forcedOff.reason).toContain('disabled');

    const forced = resolveScreenshotConfig({
      STRATEGY_TESTING_SCREENSHOTS: 'true',
      REPORT_SCREENSHOT_BASE_URL: 'http://example.test:9999/',
    });
    expect(forced.enabled).toBe(true);
    expect(forced.baseUrl).toBe('http://example.test:9999');
  });

  it('builds versioned file names and four authenticated routes', () => {
    expect(screenshotFileName('dashboard', 'v2')).toBe('dashboard-v2.png');
    expect(screenshotFileName('a/b', 'v 3')).toBe('a_b-v_3.png');
    const targets = screenshotTargets('mst-01');
    expect(targets.map((t) => t.name)).toEqual(['dashboard', 'strategy-details', 'strategy-testing-detail', 'testing-overview']);
    expect(targets[1].route).toBe('/strategies/mst-01/docs');
    expect(targets[2].route).toBe('/testing/mst-01');
  });

  it('writes honest SKIPPED manifest + README when disabled', async () => {
    const manifest = await captureReportScreenshots({
      screenshotsDir: path.join(TMP, 'Screenshots'),
      strategyId: 'strategy-1',
      strategyName: 'Test Strategy',
      reportVersion: 'v1',
      config: resolveScreenshotConfig({ STRATEGY_TESTING_SCREENSHOTS: 'false' }),
      now: () => new Date('2026-12-22T00:00:00.000Z'),
    });
    expect(manifest.enabled).toBe(false);
    expect(manifest.screenshots).toHaveLength(4);
    expect(manifest.screenshots.every((s) => s.status === 'SKIPPED')).toBe(true);
    const dir = path.join(TMP, 'Screenshots');
    const readme = await fs.readFile(path.join(dir, 'README.txt'), 'utf8');
    expect(readme).toContain('SKIPPED');
    expect(readme).toContain('Test Strategy (strategy-1)');
    const json = JSON.parse(await fs.readFile(path.join(dir, 'screenshots.json'), 'utf8'));
    expect(json.screenshots).toHaveLength(4);
    expect(readme).toBe(renderScreenshotReadme(manifest));
  });

  it('records FAILED honestly when chromium is unavailable (never throws)', async () => {
    const manifest = await captureReportScreenshots({
      screenshotsDir: path.join(TMP, 'Screenshots'),
      strategyId: 'strategy-2',
      reportVersion: 'v3',
      config: resolveScreenshotConfig({ STRATEGY_TESTING_SCREENSHOTS: 'true', REPORT_SCREENSHOT_TOKEN: 'tok' }),
      chromium: null,
    });
    expect(manifest.enabled).toBe(true);
    expect(manifest.screenshots.every((s) => s.status === 'FAILED')).toBe(true);
    expect(manifest.screenshots[0].error).toMatch(/Playwright/);
  });

  it('captures real PNG bytes through an injected chromium implementation', async () => {
    const written: string[] = [];
    const fakePage = {
      setDefaultTimeout() {},
      setDefaultNavigationTimeout() {},
      async goto(_url: string) { /* ok */ },
      async waitForTimeout() { /* ok */ },
      url: () => 'http://localhost:8030/dashboard',
      async screenshot(opts: { path: string }) {
        written.push(opts.path);
        // Minimal valid PNG signature + payload bytes (fake browser capture).
        await fs.writeFile(opts.path, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(opts.path)]));
      },
    };
    const fakeBrowser = {
      async newContext() {
        return { addCookies: async () => undefined, newPage: async () => fakePage };
      },
      async close() {},
    };
    const chromium = { async launch() { return fakeBrowser; } };
    const manifest = await captureReportScreenshots({
      screenshotsDir: path.join(TMP, 'Screenshots'),
      strategyId: 'strategy-3',
      strategyName: 'Fake Capture',
      reportVersion: 'v1',
      config: resolveScreenshotConfig({ STRATEGY_TESTING_SCREENSHOTS: 'true', REPORT_SCREENSHOT_TOKEN: 'tok' }),
      chromium,
    });
    expect(manifest.screenshots).toHaveLength(4);
    expect(manifest.screenshots.every((s) => s.status === 'CAPTURED')).toBe(true);
    expect(written).toHaveLength(4);
    for (const shot of manifest.screenshots) {
      expect(shot.bytes).toBeGreaterThan(8);
      expect(shot.sha256).toMatch(/^[a-f0-9]{64}$/);
      const bytes = await fs.readFile(path.join(TMP, 'Screenshots', shot.fileName));
      expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
  });

  it('exchanges login credentials for one cached API token and reuses the cookie across captures', async () => {
    clearScreenshotAuthCache();
    let loginCalls = 0;
    const cookies: any[] = [];
    vi.stubGlobal('fetch', async (url: any) => {
      if (String(url).endsWith('/auth/login')) {
        loginCalls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: 'e30.eyJleHAiOjk5OTk5OTk5OTl9.signature' }),
        };
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const fakePage = {
      setDefaultTimeout() {},
      setDefaultNavigationTimeout() {},
      async goto() {},
      async waitForTimeout() {},
      url: () => 'http://localhost:8030/dashboard',
      async screenshot(opts: { path: string }) {
        await fs.writeFile(opts.path, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      },
    };
    const chromium = {
      async launch() {
        return {
          async newContext() {
            return {
              addCookies: async (list: any[]) => { cookies.push(...list); },
              newPage: async () => fakePage,
            };
          },
          async close() {},
        };
      },
    };
    const config = resolveScreenshotConfig({
      STRATEGY_TESTING_SCREENSHOTS: 'true',
      REPORT_SCREENSHOT_LOGIN_ID: 'u',
      REPORT_SCREENSHOT_PASSWORD: 'p',
    });
    try {
      const first = await captureReportScreenshots({
        screenshotsDir: path.join(TMP, 'tok-a'),
        strategyId: 'a',
        reportVersion: 'v1',
        config,
        chromium,
      });
      const second = await captureReportScreenshots({
        screenshotsDir: path.join(TMP, 'tok-b'),
        strategyId: 'b',
        reportVersion: 'v1',
        config,
        chromium,
      });
      expect(first.screenshots.every((s) => s.status === 'CAPTURED')).toBe(true);
      expect(second.screenshots.every((s) => s.status === 'CAPTURED')).toBe(true);
      expect(loginCalls).toBe(1);
      expect(cookies.filter((c) => c.name === 'osf_token')).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
      clearScreenshotAuthCache();
    }
  });

  it('serializes concurrent real browser captures to avoid login/navigation contention', async () => {
    let activeLaunches = 0;
    let maxActiveLaunches = 0;
    const fakePage = {
      setDefaultTimeout() {},
      setDefaultNavigationTimeout() {},
      async goto() {},
      async waitForTimeout() {},
      url: () => 'http://localhost:8030/dashboard',
      async screenshot(opts: { path: string }) {
        await fs.writeFile(opts.path, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      },
    };
    const chromium = {
      async launch() {
        activeLaunches += 1;
        maxActiveLaunches = Math.max(maxActiveLaunches, activeLaunches);
        return {
          async newContext() {
            return { addCookies: async () => undefined, newPage: async () => fakePage };
          },
          async close() {
            await new Promise((resolve) => setTimeout(resolve, 15));
            activeLaunches -= 1;
          },
        };
      },
    };
    const common = {
      config: resolveScreenshotConfig({ STRATEGY_TESTING_SCREENSHOTS: 'true', REPORT_SCREENSHOT_TOKEN: 'tok' }),
      chromium,
    };
    const manifests = await Promise.all([
      captureReportScreenshots({ ...common, screenshotsDir: path.join(TMP, 'a'), strategyId: 'a', reportVersion: 'v1' }),
      captureReportScreenshots({ ...common, screenshotsDir: path.join(TMP, 'b'), strategyId: 'b', reportVersion: 'v1' }),
    ]);
    expect(manifests.every((m) => m.screenshots.every((s) => s.status === 'CAPTURED'))).toBe(true);
    expect(maxActiveLaunches).toBe(1);
  });

  it('marks AUTH_REQUIRED when redirected to /login', async () => {
    const fakePage = {
      setDefaultTimeout() {},
      setDefaultNavigationTimeout() {},
      async goto() {},
      async waitForTimeout() {},
      url: () => 'http://localhost:8030/login?redirect=%2Fdashboard',
      async screenshot() {},
    };
    const fakeBrowser = {
      async newContext() { return { addCookies: async () => undefined, newPage: async () => fakePage }; },
      async close() {},
    };
    const manifest = await captureReportScreenshots({
      screenshotsDir: path.join(TMP, 'Screenshots'),
      strategyId: 'strategy-4',
      reportVersion: 'v1',
      config: resolveScreenshotConfig({ STRATEGY_TESTING_SCREENSHOTS: 'true', REPORT_SCREENSHOT_TOKEN: 'tok' }),
      chromium: { async launch() { return fakeBrowser; } },
    });
    expect(manifest.screenshots.every((s) => s.status === 'FAILED' && /AUTH_REQUIRED/.test(String(s.error)))).toBe(true);
  });
});
